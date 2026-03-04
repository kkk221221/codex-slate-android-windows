import type {
  AnthropicAdapterOptions,
  GatewayModel,
  GatewayToolDefinition,
  ResponsesCreateRequest,
} from "./types";

const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const DEFAULT_ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 2_048;
const DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

interface AnthropicContentText {
  type: "text";
  text: string;
}

interface AnthropicContentImage {
  type: "image";
  source: {
    type: "base64";
    media_type: string;
    data: string;
  };
}

interface AnthropicContentToolUse {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}

interface AnthropicContentToolResult {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

type AnthropicInputContent =
  | AnthropicContentText
  | AnthropicContentImage
  | AnthropicContentToolUse
  | AnthropicContentToolResult;

interface AnthropicMessage {
  role: "user" | "assistant";
  content: AnthropicInputContent[];
}

interface AnthropicToolDefinition {
  name: string;
  description?: string;
  input_schema: unknown;
}

interface AnthropicResponseBlockText {
  type: "text";
  text: string;
}

interface AnthropicResponseBlockToolUse {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}

type AnthropicResponseBlock = AnthropicResponseBlockText | AnthropicResponseBlockToolUse;

interface AnthropicMessageResponse {
  id: string;
  content?: AnthropicResponseBlock[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

interface AnthropicStreamMessageStart {
  type: "message_start";
  message?: {
    id?: string;
    usage?: { input_tokens?: number };
  };
}

interface AnthropicStreamContentBlockStart {
  type: "content_block_start";
  index: number;
  content_block: { type: "text"; text?: string } | { type: "tool_use"; id: string; name: string; input?: unknown };
}

interface AnthropicStreamContentBlockDelta {
  type: "content_block_delta";
  index: number;
  delta:
    | { type: "text_delta"; text: string }
    | { type: "input_json_delta"; partial_json: string };
}

interface AnthropicStreamContentBlockStop {
  type: "content_block_stop";
  index: number;
}

interface AnthropicStreamMessageDelta {
  type: "message_delta";
  usage?: { output_tokens?: number };
}

interface AnthropicStreamMessageStop {
  type: "message_stop";
}

interface AnthropicStreamError {
  type: "error";
  error?: { message?: string };
}

type AnthropicStreamPayload =
  | AnthropicStreamMessageStart
  | AnthropicStreamContentBlockStart
  | AnthropicStreamContentBlockDelta
  | AnthropicStreamContentBlockStop
  | AnthropicStreamMessageDelta
  | AnthropicStreamMessageStop
  | AnthropicStreamError
  | { type: "ping" };

export interface GatewayUsage {
  input_tokens: number;
  input_tokens_details: null;
  output_tokens: number;
  output_tokens_details: null;
  total_tokens: number;
}

export type GatewayOutputItem =
  | {
      type: "message";
      role: "assistant";
      content: Array<{ type: "output_text"; text: string }>;
    }
  | {
      type: "function_call";
      call_id: string;
      name: string;
      arguments: string;
    };

export interface AnthropicAdapterResult {
  outputItems: GatewayOutputItem[];
  usage: GatewayUsage;
}

export type AnthropicStreamChunk =
  | { type: "text_delta"; delta: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "done"; usage: GatewayUsage };

export class AnthropicAdapterError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toTextOutput(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    if (
      value.length === 1 &&
      isRecord(value[0]) &&
      value[0].type === "input_text" &&
      typeof value[0].text === "string"
    ) {
      return value[0].text;
    }
    return JSON.stringify(value);
  }
  if (isRecord(value)) {
    if (typeof value.content === "string") {
      return value.content;
    }
    return JSON.stringify(value);
  }
  return "";
}

function parseDataUrl(dataUrl: string): { mediaType: string; base64Data: string } | null {
  const match = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    return null;
  }
  return {
    mediaType: match[1],
    base64Data: match[2],
  };
}

function normalizeImageUrl(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (isRecord(value) && typeof value.url === "string") {
    const trimmed = value.url.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function inferImageMediaTypeFromUrl(url: URL): string | null {
  const pathname = url.pathname.toLowerCase();
  if (pathname.endsWith(".png")) {
    return "image/png";
  }
  if (pathname.endsWith(".jpg") || pathname.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (pathname.endsWith(".webp")) {
    return "image/webp";
  }
  if (pathname.endsWith(".gif")) {
    return "image/gif";
  }
  return null;
}

function parseContentTypeHeader(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const normalized = value.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!normalized.startsWith("image/")) {
    return null;
  }
  return normalized;
}

async function resolveAnthropicImage(
  imageUrl: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  maxImageBytes: number,
  signal?: AbortSignal,
): Promise<AnthropicContentImage> {
  const parsedDataUrl = parseDataUrl(imageUrl);
  if (parsedDataUrl) {
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: parsedDataUrl.mediaType,
        data: parsedDataUrl.base64Data,
      },
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw new AnthropicAdapterError(400, "Invalid image_url for anthropic input");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new AnthropicAdapterError(400, "Only data: or http(s) image_url are supported for anthropic input");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromExternal = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", abortFromExternal, { once: true });
    }
  }

  try {
    const response = await fetchFn(parsedUrl.toString(), {
      method: "GET",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new AnthropicAdapterError(
        400,
        `Failed to fetch image_url for anthropic input (${response.status})`,
      );
    }

    const declaredLength = Number(response.headers.get("content-length") ?? "");
    if (Number.isFinite(declaredLength) && declaredLength > maxImageBytes) {
      throw new AnthropicAdapterError(
        400,
        `image_url exceeds maximum size (${declaredLength} > ${maxImageBytes})`,
      );
    }

    const contentType = parseContentTypeHeader(response.headers.get("content-type"));
    const mediaType = contentType ?? inferImageMediaTypeFromUrl(parsedUrl);
    if (!mediaType) {
      throw new AnthropicAdapterError(400, "image_url must point to an image/* resource");
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxImageBytes) {
      throw new AnthropicAdapterError(
        400,
        `image_url exceeds maximum size (${bytes.length} > ${maxImageBytes})`,
      );
    }

    return {
      type: "image",
      source: {
        type: "base64",
        media_type: mediaType,
        data: bytes.toString("base64"),
      },
    };
  } catch (error) {
    if (error instanceof AnthropicAdapterError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new AnthropicAdapterError(400, "Timed out fetching image_url for anthropic input");
    }
    throw new AnthropicAdapterError(
      400,
      error instanceof Error ? error.message : "Failed to fetch image_url for anthropic input",
    );
  } finally {
    clearTimeout(timeout);
    if (signal) {
      signal.removeEventListener("abort", abortFromExternal);
    }
  }
}

async function mapMessageContent(
  content: unknown,
  fetchFn: typeof fetch,
  timeoutMs: number,
  maxImageBytes: number,
  signal?: AbortSignal,
): Promise<AnthropicInputContent[]> {
  if (!Array.isArray(content)) {
    return [];
  }
  const mapped: AnthropicInputContent[] = [];
  for (const item of content) {
    if (!isRecord(item) || typeof item.type !== "string") {
      continue;
    }
    if ((item.type === "input_text" || item.type === "output_text") && typeof item.text === "string") {
      mapped.push({ type: "text", text: item.text });
      continue;
    }
    if (item.type === "input_image") {
      const imageUrl = normalizeImageUrl(item.image_url);
      if (!imageUrl) {
        throw new AnthropicAdapterError(400, "input_image.image_url must be a string or {url}");
      }
      mapped.push(await resolveAnthropicImage(imageUrl, fetchFn, timeoutMs, maxImageBytes, signal));
    }
  }
  return mapped;
}

async function toAnthropicMessages(
  input: unknown,
  fetchFn: typeof fetch,
  timeoutMs: number,
  maxImageBytes: number,
  signal?: AbortSignal,
): Promise<AnthropicMessage[]> {
  if (!Array.isArray(input)) {
    return [];
  }

  const messages: AnthropicMessage[] = [];
  for (const item of input) {
    if (!isRecord(item) || typeof item.type !== "string") {
      continue;
    }

    if (item.type === "message") {
      const role = item.role === "assistant" ? "assistant" : "user";
      const content = await mapMessageContent(item.content, fetchFn, timeoutMs, maxImageBytes, signal);
      if (content.length > 0) {
        messages.push({ role, content });
      }
      continue;
    }

    if (item.type === "function_call") {
      const callId = typeof item.call_id === "string" ? item.call_id : null;
      const name = typeof item.name === "string" ? item.name : null;
      if (!callId || !name) {
        continue;
      }
      let parsedInput: Record<string, unknown> = {};
      if (typeof item.arguments === "string" && item.arguments.length > 0) {
        try {
          const parsed = JSON.parse(item.arguments);
          if (isRecord(parsed)) {
            parsedInput = parsed;
          }
        } catch {
          parsedInput = { raw_arguments: item.arguments };
        }
      }
      messages.push({
        role: "assistant",
        content: [{ type: "tool_use", id: callId, name, input: parsedInput }],
      });
      continue;
    }

    if (item.type === "function_call_output") {
      const callId = typeof item.call_id === "string" ? item.call_id : null;
      if (!callId) {
        continue;
      }
      const isError =
        isRecord(item.output) && item.output.success === false ? true : false;
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: callId,
            content: toTextOutput(item.output),
            ...(isError ? { is_error: true } : {}),
          },
        ],
      });
    }
  }

  return messages;
}

function toAnthropicTools(tools: readonly GatewayToolDefinition[] | undefined): AnthropicToolDefinition[] {
  if (!tools || tools.length === 0) {
    return [];
  }
  const converted: AnthropicToolDefinition[] = [];
  for (const tool of tools) {
    if (!tool || typeof tool.name !== "string" || tool.name.length === 0) {
      continue;
    }
    converted.push({
      name: tool.name,
      description: typeof tool.description === "string" ? tool.description : undefined,
      input_schema: tool.input_schema ?? tool.parameters ?? { type: "object", properties: {} },
    });
  }
  return converted;
}

function toAnthropicToolChoice(toolChoice: unknown, hasTools: boolean): unknown {
  if (!hasTools) {
    return undefined;
  }
  if (toolChoice === "none") {
    return { type: "none" };
  }
  if (toolChoice === "required") {
    return { type: "any" };
  }
  if (typeof toolChoice === "string" && toolChoice !== "auto") {
    return { type: "tool", name: toolChoice };
  }
  if (isRecord(toolChoice) && typeof toolChoice.name === "string") {
    return { type: "tool", name: toolChoice.name };
  }
  return { type: "auto" };
}

function toGatewayUsage(payload: AnthropicMessageResponse): GatewayUsage {
  const inputTokens = payload.usage?.input_tokens ?? 0;
  const outputTokens = payload.usage?.output_tokens ?? 0;
  return {
    input_tokens: inputTokens,
    input_tokens_details: null,
    output_tokens: outputTokens,
    output_tokens_details: null,
    total_tokens: inputTokens + outputTokens,
  };
}

function toGatewayOutputItems(payload: AnthropicMessageResponse): GatewayOutputItem[] {
  const content = payload.content ?? [];
  const output: GatewayOutputItem[] = [];
  for (const block of content) {
    if (!isRecord(block) || typeof block.type !== "string") {
      continue;
    }
    if (block.type === "text" && typeof block.text === "string" && block.text.length > 0) {
      output.push({
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: block.text }],
      });
      continue;
    }
    if (
      block.type === "tool_use" &&
      typeof block.id === "string" &&
      typeof block.name === "string"
    ) {
      output.push({
        type: "function_call",
        call_id: block.id,
        name: block.name,
        arguments: JSON.stringify(isRecord(block.input) ? block.input : {}),
      });
    }
  }

  if (output.length === 0) {
    output.push({
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: "" }],
    });
  }
  return output;
}

function resolveAnthropicConfig(options: AnthropicAdapterOptions) {
  const baseUrl =
    options.baseUrl ??
    process.env.ANTHROPIC_BASE_URL ??
    process.env.CODEX_ANTHROPIC_BASE_URL ??
    DEFAULT_ANTHROPIC_BASE_URL;
  const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "";
  const version = options.version ?? process.env.ANTHROPIC_VERSION ?? DEFAULT_ANTHROPIC_VERSION;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputTokensFromEnv = Number(process.env.ANTHROPIC_MAX_TOKENS ?? "");
  const maxOutputTokens = Number.isFinite(maxOutputTokensFromEnv) && maxOutputTokensFromEnv > 0
    ? Math.floor(maxOutputTokensFromEnv)
    : DEFAULT_MAX_OUTPUT_TOKENS;
  const maxImageBytesFromEnv = Number(process.env.ANTHROPIC_MAX_IMAGE_BYTES ?? "");
  const maxImageBytes =
    Number.isFinite(maxImageBytesFromEnv) && maxImageBytesFromEnv > 0
      ? Math.floor(maxImageBytesFromEnv)
      : options.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES;
  const fetchFn = options.fetchFn ?? fetch;
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    version,
    timeoutMs,
    maxOutputTokens,
    maxImageBytes,
    fetchFn,
  };
}

async function buildAnthropicBody(
  model: GatewayModel,
  request: ResponsesCreateRequest,
  fetchFn: typeof fetch,
  timeoutMs: number,
  maxOutputTokens: number,
  maxImageBytes: number,
  stream: boolean,
  signal?: AbortSignal,
) {
  const messages = await toAnthropicMessages(
    request.input,
    fetchFn,
    timeoutMs,
    maxImageBytes,
    signal,
  );
  const tools = toAnthropicTools(request.tools);
  const toolChoice = toAnthropicToolChoice(request.tool_choice, tools.length > 0);

  const body: Record<string, unknown> = {
    model: model.model,
    max_tokens:
      typeof request.max_output_tokens === "number" && request.max_output_tokens > 0
        ? Math.floor(request.max_output_tokens)
        : maxOutputTokens,
    messages,
    stream,
  };

  if (typeof request.instructions === "string" && request.instructions.length > 0) {
    body.system = request.instructions;
  }
  if (tools.length > 0) {
    body.tools = tools;
    if (toolChoice) {
      body.tool_choice = toolChoice;
    }
  }

  return body;
}

export interface AnthropicAdapter {
  invoke(model: GatewayModel, request: ResponsesCreateRequest): Promise<AnthropicAdapterResult>;
  streamInvoke(
    model: GatewayModel,
    request: ResponsesCreateRequest,
    options?: { signal?: AbortSignal },
  ): AsyncGenerator<AnthropicStreamChunk>;
}

function parseSseBlock(block: string): { event: string | null; data: string | null } {
  const lines = block.replace(/\r\n/g, "\n").split("\n");
  let event: string | null = null;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim() || null;
      continue;
    }
    if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
      continue;
    }
  }
  const data = dataLines.length > 0 ? dataLines.join("\n") : null;
  return { event, data };
}

async function* readSseEvents(
  body: ReadableStream<Uint8Array> | null,
  signal: AbortSignal,
): AsyncGenerator<{ event: string | null; data: string }> {
  if (!body) {
    return;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    if (signal.aborted) {
      // Node fetch abort uses DOMException("AbortError") semantics.
      throw new DOMException("Aborted", "AbortError");
    }
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    while (true) {
      const lfIndex = buffer.indexOf("\n\n");
      const crlfIndex = buffer.indexOf("\r\n\r\n");
      const sepIndex =
        lfIndex < 0 ? crlfIndex : crlfIndex < 0 ? lfIndex : Math.min(lfIndex, crlfIndex);
      if (sepIndex < 0) {
        break;
      }
      const sepLen = sepIndex === crlfIndex ? 4 : 2;
      const block = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + sepLen);
      const parsed = parseSseBlock(block);
      if (!parsed.data || parsed.data.length === 0) {
        continue;
      }
      if (parsed.data === "[DONE]") {
        return;
      }
      yield { event: parsed.event, data: parsed.data };
    }
  }
}

export function createAnthropicAdapter(options: AnthropicAdapterOptions = {}): AnthropicAdapter {
  const config = resolveAnthropicConfig(options);

  return {
    async invoke(model: GatewayModel, request: ResponsesCreateRequest): Promise<AnthropicAdapterResult> {
      if (!config.apiKey) {
        throw new AnthropicAdapterError(503, "ANTHROPIC_API_KEY is required for anthropic models");
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const response = await config.fetchFn(`${config.baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": config.apiKey,
            "anthropic-version": config.version,
          },
          body: JSON.stringify(
            await buildAnthropicBody(
              model,
              request,
              config.fetchFn,
              config.timeoutMs,
              config.maxOutputTokens,
              config.maxImageBytes,
              false,
              controller.signal,
            ),
          ),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new AnthropicAdapterError(
            response.status,
            `Anthropic upstream error ${response.status}: ${errorText || "unknown error"}`,
          );
        }

        const payload = (await response.json()) as AnthropicMessageResponse;
        return {
          outputItems: toGatewayOutputItems(payload),
          usage: toGatewayUsage(payload),
        };
      } catch (error) {
        if (error instanceof AnthropicAdapterError) {
          throw error;
        }
        if (error instanceof Error && error.name === "AbortError") {
          throw new AnthropicAdapterError(504, "Anthropic upstream timeout");
        }
        const message = error instanceof Error ? error.message : "Unknown Anthropic adapter error";
        throw new AnthropicAdapterError(502, message);
      } finally {
        clearTimeout(timeout);
      }
    },

    async *streamInvoke(
      model: GatewayModel,
      request: ResponsesCreateRequest,
      options?: { signal?: AbortSignal },
    ): AsyncGenerator<AnthropicStreamChunk> {
      if (!config.apiKey) {
        throw new AnthropicAdapterError(503, "ANTHROPIC_API_KEY is required for anthropic models");
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      const externalSignal = options?.signal;
      if (externalSignal) {
        if (externalSignal.aborted) {
          controller.abort(externalSignal.reason);
        } else {
          externalSignal.addEventListener("abort", () => controller.abort(externalSignal.reason), { once: true });
        }
      }
      try {
        const response = await config.fetchFn(`${config.baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "text/event-stream",
            "x-api-key": config.apiKey,
            "anthropic-version": config.version,
          },
          body: JSON.stringify(
            await buildAnthropicBody(
              model,
              request,
              config.fetchFn,
              config.timeoutMs,
              config.maxOutputTokens,
              config.maxImageBytes,
              true,
              controller.signal,
            ),
          ),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new AnthropicAdapterError(
            response.status,
            `Anthropic upstream error ${response.status}: ${errorText || "unknown error"}`,
          );
        }

        let inputTokens = 0;
        let outputTokens = 0;
        const toolJsonByIndex = new Map<number, { id: string; name: string; json: string; hadInitialObject: boolean }>();
        let sawMessageStop = false;

        for await (const sse of readSseEvents(response.body, controller.signal)) {
          const payload = JSON.parse(sse.data) as AnthropicStreamPayload;
          const kind =
            payload && typeof payload === "object" && "type" in payload && typeof payload.type === "string"
              ? payload.type
              : (sse.event ?? "");

          if (kind === "ping") {
            continue;
          }
          if (kind === "error") {
            const errPayload = payload as AnthropicStreamError;
            throw new AnthropicAdapterError(502, errPayload.error?.message ?? "Anthropic stream error");
          }
          if (kind === "message_start") {
            const start = payload as AnthropicStreamMessageStart;
            inputTokens = Number(start.message?.usage?.input_tokens ?? 0) || 0;
            continue;
          }
          if (kind === "message_delta") {
            const delta = payload as AnthropicStreamMessageDelta;
            outputTokens = Number(delta.usage?.output_tokens ?? outputTokens) || outputTokens;
            continue;
          }
          if (kind === "content_block_start") {
            const block = payload as AnthropicStreamContentBlockStart;
            if (block.content_block.type === "text") {
              const initial = typeof block.content_block.text === "string" ? block.content_block.text : "";
              if (initial) {
                yield { type: "text_delta", delta: initial };
              }
              continue;
            }
            if (block.content_block.type === "tool_use") {
              const input = block.content_block.input;
              if (isRecord(input)) {
                toolJsonByIndex.set(block.index, {
                  id: block.content_block.id,
                  name: block.content_block.name,
                  json: JSON.stringify(input),
                  hadInitialObject: true,
                });
              } else {
                toolJsonByIndex.set(block.index, {
                  id: block.content_block.id,
                  name: block.content_block.name,
                  json: "",
                  hadInitialObject: false,
                });
              }
            }
            continue;
          }
          if (kind === "content_block_delta") {
            const block = payload as AnthropicStreamContentBlockDelta;
            if (block.delta.type === "text_delta") {
              yield { type: "text_delta", delta: block.delta.text };
              continue;
            }
            if (block.delta.type === "input_json_delta") {
              const entry = toolJsonByIndex.get(block.index);
              if (entry && !entry.hadInitialObject) {
                entry.json += block.delta.partial_json;
              }
            }
            continue;
          }
          if (kind === "content_block_stop") {
            const stop = payload as AnthropicStreamContentBlockStop;
            const entry = toolJsonByIndex.get(stop.index);
            if (entry) {
              toolJsonByIndex.delete(stop.index);
              let input: unknown = {};
              if (entry.json.length > 0) {
                try {
                  input = JSON.parse(entry.json);
                } catch (error) {
                  const message = error instanceof Error ? error.message : String(error);
                  throw new AnthropicAdapterError(502, `Anthropic tool_use JSON parse failed: ${message}`);
                }
              }
              yield {
                type: "tool_use",
                id: entry.id,
                name: entry.name,
                input: isRecord(input) ? input : {},
              };
            }
            continue;
          }
          if (kind === "message_stop") {
            sawMessageStop = true;
            break;
          }
        }

        if (!sawMessageStop) {
          throw new AnthropicAdapterError(502, "Anthropic stream ended before message_stop");
        }

        yield {
          type: "done",
          usage: {
            input_tokens: inputTokens,
            input_tokens_details: null,
            output_tokens: outputTokens,
            output_tokens_details: null,
            total_tokens: inputTokens + outputTokens,
          },
        };
      } catch (error) {
        if (error instanceof AnthropicAdapterError) {
          throw error;
        }
        if (error instanceof Error && error.name === "AbortError") {
          throw new AnthropicAdapterError(504, "Anthropic upstream timeout");
        }
        const message = error instanceof Error ? error.message : "Unknown Anthropic adapter error";
        throw new AnthropicAdapterError(502, message);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
