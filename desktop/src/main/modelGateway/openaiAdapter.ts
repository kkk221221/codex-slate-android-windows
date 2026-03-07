import type { GatewayModel, OpenAiAdapterOptions, ResponsesCreateRequest } from "./types";

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_CHATGPT_OPENAI_BASE_URL = "https://chatgpt.com/backend-api/codex";
const DEFAULT_TIMEOUT_MS = 60_000;
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export interface GatewayUsage {
  input_tokens: number;
  input_tokens_details: null;
  output_tokens: number;
  output_tokens_details: null;
  total_tokens: number;
}

export interface OpenAiAdapterResult {
  outputItems: unknown[];
  usage: GatewayUsage;
}

export class OpenAiAdapterError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function usageStub(): GatewayUsage {
  return {
    input_tokens: 0,
    input_tokens_details: null,
    output_tokens: 0,
    output_tokens_details: null,
    total_tokens: 0,
  };
}

function resolveOpenAiConfig(options: OpenAiAdapterOptions) {
  const baseUrl =
    options.baseUrl ??
    process.env.OPENAI_BASE_URL ??
    process.env.CODEX_OPENAI_BASE_URL ??
    DEFAULT_OPENAI_BASE_URL;
  const chatgptBaseUrl =
    options.chatgptBaseUrl ??
    process.env.CODEX_CHATGPT_BASE_URL ??
    process.env.CHATGPT_BASE_URL ??
    DEFAULT_CHATGPT_OPENAI_BASE_URL;
  const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY ?? "";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const headers = options.headers ?? {};
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    chatgptBaseUrl: chatgptBaseUrl.replace(/\/+$/, ""),
    apiKey,
    timeoutMs,
    fetchFn,
    headers,
  };
}

function shouldUseChatGptBaseUrl(headers?: Record<string, string>): boolean {
  const accountId = headers?.["chatgpt-account-id"];
  return typeof accountId === "string" && accountId.trim().length > 0;
}

interface ToolNameRewritePlan {
  request: ResponsesCreateRequest;
  restoreOutputItems(items: unknown[]): unknown[];
  transformSseResponse(response: Response): Response;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeToolName(name: string, used: Set<string>): string {
  if (TOOL_NAME_PATTERN.test(name) && !used.has(name)) {
    used.add(name);
    return name;
  }

  const base = `tool_${Buffer.from(name, "utf8").toString("hex")}`;
  let candidate = base;
  let suffix = 1;
  while (used.has(candidate)) {
    suffix += 1;
    candidate = `${base}_${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function rewriteToolChoice(
  toolChoice: unknown,
  nameByOriginal: Map<string, string>,
  used: Set<string>,
): unknown {
  if (typeof toolChoice === "string") {
    if (toolChoice === "auto" || toolChoice === "none" || toolChoice === "required") {
      return toolChoice;
    }
    return nameByOriginal.get(toolChoice) ?? sanitizeToolName(toolChoice, used);
  }

  if (isRecord(toolChoice) && typeof toolChoice.name === "string") {
    return {
      ...toolChoice,
      name: nameByOriginal.get(toolChoice.name) ?? sanitizeToolName(toolChoice.name, used),
    };
  }

  return toolChoice;
}

function restoreToolNameInValue(value: unknown, originalBySanitized: Map<string, string>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => restoreToolNameInValue(item, originalBySanitized));
  }

  if (!isRecord(value)) {
    return value;
  }

  const restored: Record<string, unknown> = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    if (
      key === "name" &&
      value.type === "function_call" &&
      typeof nestedValue === "string" &&
      originalBySanitized.has(nestedValue)
    ) {
      restored[key] = originalBySanitized.get(nestedValue) ?? nestedValue;
      continue;
    }
    restored[key] = restoreToolNameInValue(nestedValue, originalBySanitized);
  }
  return restored;
}

function restoreSseEventBlock(rawBlock: string, originalBySanitized: Map<string, string>): string {
  const trimmed = rawBlock.trim();
  if (!trimmed) {
    return rawBlock;
  }

  const lines = trimmed.split(/\r?\n/);
  const dataLines = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trimStart());
  if (dataLines.length === 0) {
    return `${trimmed}\n\n`;
  }

  try {
    const parsed = JSON.parse(dataLines.join("\n")) as unknown;
    const restored = restoreToolNameInValue(parsed, originalBySanitized);
    const prefixLines = lines.filter((line) => !line.startsWith("data:"));
    return `${[...prefixLines, `data: ${JSON.stringify(restored)}`].join("\n")}\n\n`;
  } catch {
    return `${trimmed}\n\n`;
  }
}

function transformSseBody(
  body: ReadableStream<Uint8Array> | null,
  originalBySanitized: Map<string, string>,
): ReadableStream<Uint8Array> | null {
  if (!body || originalBySanitized.size === 0) {
    return body;
  }

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = body.getReader();
      let buffered = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }
          buffered += decoder.decode(value, { stream: true });
          let separatorIndex = buffered.indexOf("\n\n");
          while (separatorIndex >= 0) {
            const block = buffered.slice(0, separatorIndex);
            buffered = buffered.slice(separatorIndex + 2);
            controller.enqueue(encoder.encode(restoreSseEventBlock(block, originalBySanitized)));
            separatorIndex = buffered.indexOf("\n\n");
          }
        }
        buffered += decoder.decode();
        if (buffered.length > 0) {
          controller.enqueue(encoder.encode(restoreSseEventBlock(buffered, originalBySanitized)));
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

function buildToolNameRewritePlan(request: ResponsesCreateRequest): ToolNameRewritePlan {
  if (!Array.isArray(request.tools) || request.tools.length === 0) {
    return {
      request,
      restoreOutputItems(items: unknown[]) {
        return items;
      },
      transformSseResponse(response: Response) {
        return response;
      },
    };
  }

  const used = new Set<string>();
  const nameByOriginal = new Map<string, string>();
  const originalBySanitized = new Map<string, string>();
  let rewroteAny = false;

  const rewrittenTools = request.tools.map((tool) => {
    if (!tool || typeof tool.name !== "string" || tool.name.length === 0) {
      return tool;
    }
    const sanitized = sanitizeToolName(tool.name, used);
    if (sanitized !== tool.name) {
      rewroteAny = true;
      nameByOriginal.set(tool.name, sanitized);
      originalBySanitized.set(sanitized, tool.name);
      return {
        ...tool,
        name: sanitized,
      };
    }
    nameByOriginal.set(tool.name, tool.name);
    return tool;
  });

  if (!rewroteAny) {
    return {
      request,
      restoreOutputItems(items: unknown[]) {
        return items;
      },
      transformSseResponse(response: Response) {
        return response;
      },
    };
  }

  return {
    request: {
      ...request,
      tools: rewrittenTools,
      tool_choice: rewriteToolChoice(request.tool_choice, nameByOriginal, used),
    },
    restoreOutputItems(items: unknown[]) {
      return items.map((item) => restoreToolNameInValue(item, originalBySanitized));
    },
    transformSseResponse(response: Response) {
      const transformedBody = transformSseBody(response.body, originalBySanitized);
      if (transformedBody === response.body) {
        return response;
      }
      return new Response(transformedBody, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    },
  };
}

function buildOpenAiBody(
  model: GatewayModel,
  request: ResponsesCreateRequest,
  stream: boolean,
  requestHeaders?: Record<string, string>,
) {
  // Forward Responses payload as-is, but strip our `vendor:` prefix from `model`.
  const body: Record<string, unknown> = {
    ...request,
    model: model.model,
    stream,
  };
  if (shouldUseChatGptBaseUrl(requestHeaders)) {
    body.store = false;
  }
  return body;
}

export interface OpenAiAdapter {
  invoke(
    model: GatewayModel,
    request: ResponsesCreateRequest,
    options?: { headers?: Record<string, string> },
  ): Promise<OpenAiAdapterResult>;
  stream(
    model: GatewayModel,
    request: ResponsesCreateRequest,
    signal: AbortSignal,
    options?: { headers?: Record<string, string> },
  ): Promise<Response>;
}

function hasAuthorizationHeader(headers?: Record<string, string>): boolean {
  const authorization = headers?.authorization;
  return typeof authorization === "string" && authorization.trim().length > 0;
}

export function createOpenAiAdapter(options: OpenAiAdapterOptions = {}): OpenAiAdapter {
  const config = resolveOpenAiConfig(options);

  function requireApiKey(headers?: Record<string, string>) {
    if (!hasAuthorizationHeader(headers) && !config.apiKey) {
      throw new OpenAiAdapterError(503, "OPENAI_API_KEY is required for openai models");
    }
  }

  function authHeaders(requestHeaders?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      ...(config.headers ?? {}),
      ...(requestHeaders ?? {}),
    };
    if (!hasAuthorizationHeader(headers)) {
      headers.authorization = `Bearer ${config.apiKey}`;
    }
    return headers;
  }

  function targetBaseUrl(requestHeaders?: Record<string, string>): string {
    return shouldUseChatGptBaseUrl(requestHeaders) ? config.chatgptBaseUrl : config.baseUrl;
  }

  return {
    async invoke(
      model: GatewayModel,
      request: ResponsesCreateRequest,
      options?: { headers?: Record<string, string> },
    ): Promise<OpenAiAdapterResult> {
      requireApiKey(options?.headers);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const rewritePlan = buildToolNameRewritePlan(request);
        const baseUrl = targetBaseUrl(options?.headers);
        const response = await config.fetchFn(`${baseUrl}/responses`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...authHeaders(options?.headers),
          },
          body: JSON.stringify(buildOpenAiBody(model, rewritePlan.request, false, options?.headers)),
          signal: controller.signal,
        });
        if (!response.ok) {
          const errorText = await response.text();
          throw new OpenAiAdapterError(
            response.status,
            `OpenAI upstream error ${response.status}: ${errorText || "unknown error"}`,
          );
        }
        const payload = (await response.json()) as { output?: unknown[]; usage?: Partial<GatewayUsage> };
        const usage = payload.usage
          ? {
              input_tokens: Number(payload.usage.input_tokens ?? 0) || 0,
              input_tokens_details: null,
              output_tokens: Number(payload.usage.output_tokens ?? 0) || 0,
              output_tokens_details: null,
              total_tokens: Number(payload.usage.total_tokens ?? 0) || 0,
            }
          : usageStub();
        if (usage.total_tokens === 0) {
          usage.total_tokens = usage.input_tokens + usage.output_tokens;
        }
        return {
          outputItems: Array.isArray(payload.output) ? rewritePlan.restoreOutputItems(payload.output) : [],
          usage,
        };
      } catch (error) {
        if (error instanceof OpenAiAdapterError) {
          throw error;
        }
        if (error instanceof Error && error.name === "AbortError") {
          throw new OpenAiAdapterError(504, "OpenAI upstream timeout");
        }
        const message = error instanceof Error ? error.message : "Unknown OpenAI adapter error";
        throw new OpenAiAdapterError(502, message);
      } finally {
        clearTimeout(timeout);
      }
    },

    async stream(
      model: GatewayModel,
      request: ResponsesCreateRequest,
      signal: AbortSignal,
      options?: { headers?: Record<string, string> },
    ): Promise<Response> {
      requireApiKey(options?.headers);
      const rewritePlan = buildToolNameRewritePlan(request);
      const baseUrl = targetBaseUrl(options?.headers);
      const response = await config.fetchFn(`${baseUrl}/responses`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          ...authHeaders(options?.headers),
        },
        body: JSON.stringify(buildOpenAiBody(model, rewritePlan.request, true, options?.headers)),
        signal,
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new OpenAiAdapterError(
          response.status,
          `OpenAI upstream error ${response.status}: ${errorText || "unknown error"}`,
        );
      }
      return rewritePlan.transformSseResponse(response);
    },
  };
}
