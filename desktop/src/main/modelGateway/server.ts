import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { buildGatewayModels, DEFAULT_MODEL_CATALOG, isVendorModelId, parseVendorModelId, toModelsListPayload } from "./catalog";
import { decideFallbackApproval } from "./fallback";
import { AnthropicAdapterError, createAnthropicAdapter } from "./anthropicAdapter";
import { OpenAiAdapterError, createOpenAiAdapter } from "./openaiAdapter";
import type { GatewayModel, ModelGatewayOptions, ModelGatewayServer, ResponsesCreateRequest } from "./types";

const MAX_REQUEST_BODY_BYTES = 2 * 1024 * 1024;
const SESSION_ID_HEADER = "session_id";
const TURN_STATE_HEADER = "x-codex-turn-state";
const ANTHROPIC_COMPATIBLE_VENDORS = new Set(["anthropic", "deepseek", "glm"]);
const HOP_BY_HOP_REQUEST_HEADERS = new Set(["connection", "content-length", "host", "transfer-encoding"]);

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type PendingConfirmationTurnKind = "fallback" | "model_switch";

interface PendingConfirmationTurn {
  kind: PendingConfirmationTurnKind;
  callId: string;
  fromModelId: string;
  toModel: GatewayModel;
  originalRequest: ResponsesCreateRequest;
}

interface GatewayEvent {
  type: string;
  [key: string]: unknown;
}

interface SseStreamWriter {
  write(event: GatewayEvent): void;
  end(): void;
  readonly closed: boolean;
}

interface TurnContext {
  sessionId: string;
  turnState: string;
  turnKey: string;
}

function normalizeVendorEnvToken(vendor: string): string {
  return vendor.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function isAnthropicCompatibleVendor(vendor: string): boolean {
  return ANTHROPIC_COMPATIBLE_VENDORS.has(vendor);
}

function resolveResponsesCompatibleUpstream(vendor: string): { baseUrl: string; apiKey: string } {
  const token = normalizeVendorEnvToken(vendor);
  const baseUrl = process.env[`CODEX_VENDOR_${token}_BASE_URL`]?.trim() ?? "";
  const apiKey = process.env[`CODEX_VENDOR_${token}_API_KEY`]?.trim() ?? "";
  if (!baseUrl) {
    throw new HttpError(503, `CODEX_VENDOR_${token}_BASE_URL is required for ${vendor} models`);
  }
  if (!apiKey) {
    throw new HttpError(503, `CODEX_VENDOR_${token}_API_KEY is required for ${vendor} models`);
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey };
}

function resolveVendorAnthropicUpstream(
  vendor: string,
): { baseUrl: string; apiKey: string; version?: string } {
  const token = normalizeVendorEnvToken(vendor);
  const baseUrl =
    process.env[`CODEX_VENDOR_${token}_ANTHROPIC_BASE_URL`]?.trim() ??
    process.env[`CODEX_VENDOR_${token}_BASE_URL`]?.trim() ??
    "";
  const apiKey =
    process.env[`CODEX_VENDOR_${token}_ANTHROPIC_API_KEY`]?.trim() ??
    process.env[`CODEX_VENDOR_${token}_API_KEY`]?.trim() ??
    "";
  const version = process.env[`CODEX_VENDOR_${token}_ANTHROPIC_VERSION`]?.trim() ?? "";
  if (!baseUrl) {
    throw new HttpError(
      503,
      `CODEX_VENDOR_${token}_ANTHROPIC_BASE_URL (or CODEX_VENDOR_${token}_BASE_URL) is required for ${vendor} models`,
    );
  }
  if (!apiKey) {
    throw new HttpError(
      503,
      `CODEX_VENDOR_${token}_ANTHROPIC_API_KEY (or CODEX_VENDOR_${token}_API_KEY) is required for ${vendor} models`,
    );
  }
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    ...(version ? { version } : {}),
  };
}

async function invokeResponsesCompatibleOnce(
  model: GatewayModel,
  request: ResponsesCreateRequest,
  requestHeaders: Record<string, string>,
): Promise<{ output: unknown[]; usage: ReturnType<typeof usageStub> }> {
  const upstream = resolveResponsesCompatibleUpstream(model.vendor);
  const body = {
    ...request,
    model: model.model,
    stream: false,
  };

  let response: Response;
  try {
    response = await fetch(`${upstream.baseUrl}/responses`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...buildUpstreamHeaders(requestHeaders, upstream.apiKey),
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, `Upstream ${model.vendor} fetch failed: ${message}`);
  }

  if (!response.ok) {
    const text = await response.text();
    throw new HttpError(
      response.status,
      `Upstream ${model.vendor} error ${response.status}: ${text || "unknown error"}`,
    );
  }

  const payload = (await response.json()) as { output?: unknown[]; usage?: ReturnType<typeof usageStub> };
  return {
    output: Array.isArray(payload.output) ? payload.output : [],
    usage: payload.usage ?? usageStub(),
  };
}

async function streamResponsesCompatiblePassthrough(
  response: ServerResponse,
  turnState: string,
  model: GatewayModel,
  request: ResponsesCreateRequest,
  requestHeaders: Record<string, string>,
): Promise<void> {
  const upstream = resolveResponsesCompatibleUpstream(model.vendor);
  const abort = new AbortController();
  response.once("close", () => abort.abort());

  const body = {
    ...request,
    model: model.model,
    stream: true,
  };

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(`${upstream.baseUrl}/responses`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        ...buildUpstreamHeaders(requestHeaders, upstream.apiKey),
      },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, `Upstream ${model.vendor} stream failed: ${message}`);
  }

  if (!upstreamResponse.ok) {
    const text = await upstreamResponse.text();
    throw new HttpError(
      upstreamResponse.status,
      `Upstream ${model.vendor} error ${upstreamResponse.status}: ${text || "unknown error"}`,
    );
  }

  prepareSsePassthrough(response, turnState, upstreamResponse.headers.get("content-type"));
  await pipeWebBodyToNodeResponse(upstreamResponse.body, response, abort.signal);
}

function findFunctionCallOutputForCallId(
  input: unknown,
  callId: string,
): { type: "function_call_output"; call_id: string; output?: unknown } | null {
  if (!Array.isArray(input)) {
    return null;
  }
  for (const item of input) {
    if (
      typeof item === "object" &&
      item !== null &&
      "type" in item &&
      "call_id" in item &&
      (item as { type?: unknown }).type === "function_call_output" &&
      (item as { call_id?: unknown }).call_id === callId
    ) {
      return item as { type: "function_call_output"; call_id: string; output?: unknown };
    }
  }
  return null;
}

function usageStub() {
  return {
    input_tokens: 0,
    input_tokens_details: null,
    output_tokens: 0,
    output_tokens_details: null,
    total_tokens: 0,
  };
}

interface ModelExecutionResult {
  outputItems: unknown[];
  usage: ReturnType<typeof usageStub>;
  modelSlug: string;
}

function setTurnStateHeader(response: ServerResponse, turnState: string) {
  response.setHeader(TURN_STATE_HEADER, turnState);
}

function sendJson(response: ServerResponse, statusCode: number, payload: unknown, turnState: string | null = null) {
  const body = JSON.stringify(payload);
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("content-length", Buffer.byteLength(body).toString());
  if (turnState) {
    setTurnStateHeader(response, turnState);
  }
  response.end(body);
}

function writeSseEvent(response: ServerResponse, event: GatewayEvent) {
  response.write(`event: ${event.type}\n`);
  response.write(`data: ${JSON.stringify(event)}\n\n`);
}

function sendSse(response: ServerResponse, events: readonly GatewayEvent[], turnState: string) {
  response.statusCode = 200;
  response.setHeader("content-type", "text/event-stream; charset=utf-8");
  response.setHeader("cache-control", "no-cache");
  response.setHeader("connection", "keep-alive");
  setTurnStateHeader(response, turnState);

  for (const event of events) {
    writeSseEvent(response, event);
  }
  response.end();
}

function beginSseStream(response: ServerResponse, turnState: string) {
  response.statusCode = 200;
  response.setHeader("content-type", "text/event-stream; charset=utf-8");
  response.setHeader("cache-control", "no-cache");
  response.setHeader("connection", "keep-alive");
  setTurnStateHeader(response, turnState);
  response.flushHeaders?.();

  let ended = false;
  return {
    write(event: GatewayEvent) {
      if (ended) {
        return;
      }
      writeSseEvent(response, event);
    },
    end() {
      if (ended) {
        return;
      }
      ended = true;
      response.end();
    },
    get closed() {
      return ended || response.writableEnded;
    },
  };
}

function prepareSsePassthrough(response: ServerResponse, turnState: string, upstreamContentType: string | null) {
  response.statusCode = 200;
  response.setHeader("content-type", upstreamContentType ?? "text/event-stream; charset=utf-8");
  response.setHeader("cache-control", "no-cache");
  response.setHeader("connection", "keep-alive");
  setTurnStateHeader(response, turnState);
  response.flushHeaders?.();
}

async function pipeWebBodyToNodeResponse(
  body: ReadableStream<Uint8Array> | null,
  response: ServerResponse,
  signal: AbortSignal,
) {
  if (!body) {
    response.end();
    return;
  }
  const reader = body.getReader();
  try {
    while (true) {
      if (signal.aborted) {
        break;
      }
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        response.write(Buffer.from(value));
      }
    }
  } finally {
    response.end();
  }
}

function getHeaderValue(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value[0];
  }
  return undefined;
}

function readTurnContext(request: IncomingMessage): TurnContext {
  const sessionId = getHeaderValue(request, SESSION_ID_HEADER) ?? "session_anonymous";
  const turnState = getHeaderValue(request, TURN_STATE_HEADER) ?? `turn_${randomUUID()}`;
  return {
    sessionId,
    turnState,
    turnKey: `${sessionId}::${turnState}`,
  };
}

function readUpstreamRequestHeaders(request: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, rawValue] of Object.entries(request.headers)) {
    if (HOP_BY_HOP_REQUEST_HEADERS.has(name)) {
      continue;
    }
    if (typeof rawValue === "string" && rawValue.length > 0) {
      headers[name] = rawValue;
      continue;
    }
    if (Array.isArray(rawValue) && rawValue.length > 0) {
      headers[name] = rawValue.join(", ");
    }
  }
  return headers;
}

function buildUpstreamHeaders(
  requestHeaders: Record<string, string>,
  fallbackApiKey?: string,
): Record<string, string> {
  const headers = {
    ...requestHeaders,
  };
  if (!headers.authorization && fallbackApiKey) {
    headers.authorization = `Bearer ${fallbackApiKey}`;
  }
  return headers;
}

async function parseJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_REQUEST_BODY_BYTES) {
      throw new HttpError(413, "Request body is too large");
    }
    chunks.push(buffer);
  }
  const rawBody = Buffer.concat(chunks).toString("utf8").trim();
  if (rawBody.length === 0) {
    return {};
  }
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
}

function normalizeResponsesRequest(body: unknown): ResponsesCreateRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const parsed = body as Record<string, unknown>;
  if (typeof parsed.model !== "undefined" && typeof parsed.model !== "string") {
    throw new HttpError(400, "Field `model` must be a string when provided");
  }
  if (typeof parsed.stream !== "undefined" && typeof parsed.stream !== "boolean") {
    throw new HttpError(400, "Field `stream` must be a boolean when provided");
  }
  if (typeof parsed.store !== "undefined" && typeof parsed.store !== "boolean") {
    throw new HttpError(400, "Field `store` must be a boolean when provided");
  }
  if (
    typeof parsed.max_output_tokens !== "undefined" &&
    typeof parsed.max_output_tokens !== "number"
  ) {
    throw new HttpError(400, "Field `max_output_tokens` must be a number when provided");
  }
  if (typeof parsed.instructions !== "undefined" && typeof parsed.instructions !== "string") {
    throw new HttpError(400, "Field `instructions` must be a string when provided");
  }
  if (typeof parsed.tools !== "undefined" && !Array.isArray(parsed.tools)) {
    throw new HttpError(400, "Field `tools` must be an array when provided");
  }
  if (
    typeof parsed.parallel_tool_calls !== "undefined" &&
    typeof parsed.parallel_tool_calls !== "boolean"
  ) {
    throw new HttpError(400, "Field `parallel_tool_calls` must be a boolean when provided");
  }
  return {
    ...parsed,
    model: parsed.model as string | undefined,
    stream: parsed.stream as boolean | undefined,
    store: parsed.store as boolean | undefined,
    instructions: parsed.instructions as string | undefined,
    max_output_tokens: parsed.max_output_tokens as number | undefined,
    tools: parsed.tools as ResponsesCreateRequest["tools"],
    tool_choice: parsed.tool_choice as ResponsesCreateRequest["tool_choice"],
    parallel_tool_calls: parsed.parallel_tool_calls as boolean | undefined,
    input: parsed.input,
  };
}

function selectFallbackTarget(models: readonly GatewayModel[], requestedModel: string): GatewayModel | null {
  const parsed = parseVendorModelId(requestedModel);
  if (!parsed) {
    return null;
  }
  return models.find((model) => model.vendor === parsed.vendor) ?? null;
}

function resolveLegacyOpenAiAlias(
  models: readonly GatewayModel[],
  requestedModel: string,
): GatewayModel | null {
  if (isVendorModelId(requestedModel)) {
    return null;
  }
  const openAiBaseModel = models.find((model) => model.vendor === "openai");
  if (!openAiBaseModel) {
    return null;
  }
  return {
    ...openAiBaseModel,
    slug: requestedModel,
    model: requestedModel,
    info: {
      ...openAiBaseModel.info,
      slug: requestedModel,
      display_name: requestedModel,
      description:
        openAiBaseModel.info.description ??
        openAiBaseModel.description ??
        `${requestedModel} (OpenAI-compatible alias)`,
    },
  };
}

function resolveModelRoute(
  models: readonly GatewayModel[],
  requestedModel: string | undefined,
):
  | { kind: "direct"; model: GatewayModel }
  | { kind: "fallback"; fromModelId: string; toModel: GatewayModel } {
  if (models.length === 0) {
    throw new HttpError(503, "No supportsTools=true model is available in the gateway catalog");
  }
  if (typeof requestedModel === "undefined") {
    return { kind: "direct", model: models[0] };
  }
  if (!isVendorModelId(requestedModel)) {
    const alias = resolveLegacyOpenAiAlias(models, requestedModel);
    if (alias) {
      return { kind: "direct", model: alias };
    }
    throw new HttpError(400, "Field `model` must use the `vendor:model` format");
  }
  const exact = models.find((model) => model.slug === requestedModel);
  if (exact) {
    return { kind: "direct", model: exact };
  }
  const fallback = selectFallbackTarget(models, requestedModel);
  if (!fallback) {
    throw new HttpError(404, `Model not found in tool-capable catalog: ${requestedModel}`);
  }
  return {
    kind: "fallback",
    fromModelId: requestedModel,
    toModel: fallback,
  };
}

function createResponseCreatedEvent(responseId: string): GatewayEvent {
  return {
    type: "response.created",
    response: {
      id: responseId,
    },
  };
}

function createResponseDoneEvent(responseId: string, usage: ReturnType<typeof usageStub>): GatewayEvent {
  return {
    type: "response.done",
    response: {
      id: responseId,
      usage,
    },
  };
}

function createRequestUserInputFunctionCallEvent(callId: string, fromModelId: string, toModelId: string): GatewayEvent {
  const args = {
    questions: [
      {
        id: "fallback_confirmation",
        header: "Model switch confirm",
        question: `Model change required: ${fromModelId} -> ${toModelId}. Continue in this turn?`,
        options: [
          {
            label: "Yes (Recommended)",
            description: "Continue this turn with the fallback model.",
          },
          {
            label: "No",
            description: "Abort this turn without model switch.",
          },
        ],
      },
    ],
  };

  return {
    type: "response.output_item.done",
    item: {
      type: "function_call",
      call_id: callId,
      name: "request_user_input",
      arguments: JSON.stringify(args),
    },
  };
}

function createAssistantOutputEvent(text: string): GatewayEvent {
  return {
    type: "response.output_item.done",
    item: {
      type: "message",
      id: `msg_${randomUUID()}`,
      role: "assistant",
      content: [
        {
          type: "output_text",
          text,
        },
      ],
    },
  };
}

function createAssistantMessageAddedEvent(itemId: string): GatewayEvent {
  return {
    type: "response.output_item.added",
    item: {
      type: "message",
      id: itemId,
      role: "assistant",
      content: [
        {
          type: "output_text",
          text: "",
        },
      ],
    },
  };
}

function createOutputTextDeltaEvent(delta: string): GatewayEvent {
  return {
    type: "response.output_text.delta",
    delta,
  };
}

function createAssistantMessageDoneEvent(itemId: string, text: string): GatewayEvent {
  return {
    type: "response.output_item.done",
    item: {
      type: "message",
      id: itemId,
      role: "assistant",
      content: [
        {
          type: "output_text",
          text,
        },
      ],
    },
  };
}

function createFunctionCallDoneEvent(callId: string, name: string, args: string): GatewayEvent {
  return {
    type: "response.output_item.done",
    item: {
      type: "function_call",
      call_id: callId,
      name,
      arguments: args,
    },
  };
}

function eventsFromOutputItems(items: readonly unknown[]): GatewayEvent[] {
  return items.map((item) => ({
    type: "response.output_item.done",
    item,
  }));
}

async function executeModelRequest(
  model: GatewayModel,
  request: ResponsesCreateRequest,
  resolveAnthropicAdapterForModel: (model: GatewayModel) => ReturnType<typeof createAnthropicAdapter>,
  openaiAdapter: ReturnType<typeof createOpenAiAdapter>,
  requestHeaders: Record<string, string>,
): Promise<ModelExecutionResult> {
  if (isAnthropicCompatibleVendor(model.vendor)) {
    const adapterResult = await resolveAnthropicAdapterForModel(model).invoke(model, request);
    return {
      outputItems: adapterResult.outputItems,
      usage: adapterResult.usage,
      modelSlug: model.slug,
    };
  }

  if (model.vendor === "openai") {
    const adapterResult = await openaiAdapter.invoke(model, request, {
      headers: requestHeaders,
    });
    return {
      outputItems: adapterResult.outputItems,
      usage: adapterResult.usage,
      modelSlug: model.slug,
    };
  }

  const compatible = await invokeResponsesCompatibleOnce(model, request, requestHeaders);
  return {
    outputItems: compatible.output,
    usage: compatible.usage,
    modelSlug: model.slug,
  };
}

async function streamAnthropicRequestAsResponses(
  writer: SseStreamWriter,
  responseId: string,
  model: GatewayModel,
  request: ResponsesCreateRequest,
  anthropicAdapter: ReturnType<typeof createAnthropicAdapter>,
  options?: { signal?: AbortSignal },
): Promise<ReturnType<typeof usageStub>> {
  let activeMessageId: string | null = null;
  let activeMessageText = "";

  function ensureMessageAdded() {
    if (activeMessageId) {
      return;
    }
    activeMessageId = `msg_${randomUUID()}`;
    writer.write(createAssistantMessageAddedEvent(activeMessageId));
  }

  function flushMessageDoneIfAny() {
    if (!activeMessageId) {
      return;
    }
    writer.write(createAssistantMessageDoneEvent(activeMessageId, activeMessageText));
    activeMessageId = null;
    activeMessageText = "";
  }

  for await (const chunk of anthropicAdapter.streamInvoke(model, request, options)) {
    if (writer.closed) {
      break;
    }
    if (chunk.type === "text_delta") {
      ensureMessageAdded();
      activeMessageText += chunk.delta;
      writer.write(createOutputTextDeltaEvent(chunk.delta));
      continue;
    }
    if (chunk.type === "tool_use") {
      flushMessageDoneIfAny();
      writer.write(createFunctionCallDoneEvent(chunk.id, chunk.name, JSON.stringify(chunk.input)));
      continue;
    }
    if (chunk.type === "done") {
      flushMessageDoneIfAny();
      writer.write(createResponseDoneEvent(responseId, chunk.usage));
      writer.end();
      return chunk.usage;
    }
  }

  flushMessageDoneIfAny();
  const usage = usageStub();
  writer.write(createResponseDoneEvent(responseId, usage));
  writer.end();
  return usage;
}

function sendResponsesPayload(
  response: ServerResponse,
  request: ResponsesCreateRequest,
  modelSlug: string,
  events: GatewayEvent[],
  usage: ReturnType<typeof usageStub>,
  turnState: string,
) {
  const isStream = request.stream !== false;
  if (isStream) {
    sendSse(response, events, turnState);
    return;
  }

  const outputItems: unknown[] = [];
  for (const event of events) {
    if (event.type === "response.output_item.done" && "item" in event) {
      outputItems.push(event.item);
    }
  }
  const responseCreated = events.find((event) => event.type === "response.created");
  const responseId =
    typeof responseCreated === "object" &&
    responseCreated !== null &&
    "response" in responseCreated &&
    typeof responseCreated.response === "object" &&
    responseCreated.response !== null &&
    "id" in responseCreated.response &&
    typeof responseCreated.response.id === "string"
      ? responseCreated.response.id
      : `resp_${randomUUID()}`;

  sendJson(
    response,
    200,
    {
      id: responseId,
      object: "response",
      model: modelSlug,
      status: "completed",
      output: outputItems,
      usage,
    },
    turnState,
  );
}

function parseRequestPath(request: IncomingMessage): string {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  return url.pathname;
}

export function createModelGatewayServer(options: ModelGatewayOptions = {}): ModelGatewayServer {
  const host = options.host ?? "127.0.0.1";
  const configuredPort = options.port ?? 0;
  const models = buildGatewayModels(options.models ?? DEFAULT_MODEL_CATALOG);
  const pendingConfirmationsByTurn = new Map<string, PendingConfirmationTurn>();
  const lastModelBySession = new Map<string, string>();
  let anthropicAdapter = createAnthropicAdapter(options.anthropic ?? {});
  const vendorAnthropicAdapters = new Map<string, ReturnType<typeof createAnthropicAdapter>>();
  let openaiAdapter = createOpenAiAdapter(options.openai ?? {});

  function resolveAnthropicAdapterForModel(model: GatewayModel): ReturnType<typeof createAnthropicAdapter> {
    if (model.vendor === "anthropic") {
      return anthropicAdapter;
    }
    const cached = vendorAnthropicAdapters.get(model.vendor);
    if (cached) {
      return cached;
    }
    const resolved = resolveVendorAnthropicUpstream(model.vendor);
    const created = createAnthropicAdapter({
      ...(options.anthropic ?? {}),
      ...resolved,
    });
    vendorAnthropicAdapters.set(model.vendor, created);
    return created;
  }

  const server = createServer(async (request, response) => {
    try {
      const path = parseRequestPath(request);
      if (request.method === "GET" && path === "/v1/models") {
        sendJson(response, 200, toModelsListPayload(models));
        return;
      }

      if (request.method === "POST" && path === "/v1/responses") {
        const turnContext = readTurnContext(request);
        const requestHeaders = readUpstreamRequestHeaders(request);
        const body = await parseJsonBody(request);
        const parsedRequest = normalizeResponsesRequest(body);
        const responseId = `resp_${randomUUID()}`;
        const isStream = parsedRequest.stream !== false;
        const events: GatewayEvent[] = [createResponseCreatedEvent(responseId)];

        const pending = pendingConfirmationsByTurn.get(turnContext.turnKey);
        if (pending) {
          const pendingOutput = findFunctionCallOutputForCallId(parsedRequest.input, pending.callId);
          if (!pendingOutput) {
            throw new HttpError(
              409,
              pending.kind === "fallback"
                ? "Pending fallback confirmation required before continuing"
                : "Pending model switch confirmation required before continuing",
            );
          }
          const decision = decideFallbackApproval(pendingOutput.output);
          if (decision === "approve") {
            pendingConfirmationsByTurn.delete(turnContext.turnKey);
            const execRequest: ResponsesCreateRequest = {
              ...pending.originalRequest,
              stream: parsedRequest.stream,
            };

            if (isStream && pending.toModel.vendor === "openai") {
              const abort = new AbortController();
              response.once("close", () => abort.abort());
              const upstream = await openaiAdapter.stream(pending.toModel, execRequest, abort.signal, {
                headers: requestHeaders,
              });
              prepareSsePassthrough(response, turnContext.turnState, upstream.headers.get("content-type"));
              await pipeWebBodyToNodeResponse(upstream.body, response, abort.signal);
              lastModelBySession.set(turnContext.sessionId, pending.toModel.slug);
              return;
            }

            if (isStream && isAnthropicCompatibleVendor(pending.toModel.vendor)) {
              const writer = beginSseStream(response, turnContext.turnState);
              writer.write(createResponseCreatedEvent(responseId));
              const abort = new AbortController();
              response.once("close", () => abort.abort());
              try {
                await streamAnthropicRequestAsResponses(
                  writer,
                  responseId,
                  pending.toModel,
                  execRequest,
                  resolveAnthropicAdapterForModel(pending.toModel),
                  { signal: abort.signal },
                );
              } catch (error) {
                if (!writer.closed) {
                  const message = error instanceof Error ? error.message : String(error);
                  writer.write({
                    type: "response.failed",
                    response: { id: responseId, error: { message } },
                  });
                  writer.end();
                }
              }
              lastModelBySession.set(turnContext.sessionId, pending.toModel.slug);
              return;
            }

            if (isStream) {
              await streamResponsesCompatiblePassthrough(
                response,
                turnContext.turnState,
                pending.toModel,
                execRequest,
                requestHeaders,
              );
              lastModelBySession.set(turnContext.sessionId, pending.toModel.slug);
              return;
            }

            const execution = await executeModelRequest(
              pending.toModel,
              execRequest,
              resolveAnthropicAdapterForModel,
              openaiAdapter,
              requestHeaders,
            );
            events.push(...eventsFromOutputItems(execution.outputItems));
            events.push(createResponseDoneEvent(responseId, execution.usage));
            sendResponsesPayload(
              response,
              execRequest,
              execution.modelSlug,
              events,
              execution.usage,
              turnContext.turnState,
            );
            lastModelBySession.set(turnContext.sessionId, pending.toModel.slug);
            return;
          }

          pendingConfirmationsByTurn.delete(turnContext.turnKey);
          events.push(
            createAssistantOutputEvent(
              `${pending.kind === "fallback" ? "Fallback" : "Model switch"} rejected. Turn aborted (requested switch ${pending.fromModelId} -> ${pending.toModel.slug}).`,
            ),
          );
          const usage = usageStub();
          events.push(createResponseDoneEvent(responseId, usage));
          sendResponsesPayload(
            response,
            parsedRequest,
            pending.fromModelId,
            events,
            usage,
            turnContext.turnState,
          );
          return;
        }

        // No pending confirmation in this turn:
        // keep function_call_output items as normal tool_result context for vendor adapters.
        const requestedModel =
          parsedRequest.model ??
          lastModelBySession.get(turnContext.sessionId) ??
          undefined;
        const route = resolveModelRoute(models, requestedModel);
        if (route.kind === "fallback") {
          const callId = `fallback_confirm_${randomUUID()}`;
          pendingConfirmationsByTurn.set(turnContext.turnKey, {
            kind: "fallback",
            callId,
            fromModelId: route.fromModelId,
            toModel: route.toModel,
            originalRequest: parsedRequest,
          });
          events.push(createRequestUserInputFunctionCallEvent(callId, route.fromModelId, route.toModel.slug));
          const usage = usageStub();
          events.push(createResponseDoneEvent(responseId, usage));
          sendResponsesPayload(
            response,
            parsedRequest,
            route.fromModelId,
            events,
            usage,
            turnContext.turnState,
          );
          return;
        }

        const explicitModel = typeof parsedRequest.model === "string" ? parsedRequest.model : null;
        const lastModel = lastModelBySession.get(turnContext.sessionId) ?? null;
        if (explicitModel && lastModel && explicitModel !== lastModel) {
          const callId = `model_switch_confirm_${randomUUID()}`;
          pendingConfirmationsByTurn.set(turnContext.turnKey, {
            kind: "model_switch",
            callId,
            fromModelId: lastModel,
            toModel: route.model,
            originalRequest: parsedRequest,
          });
          events.push(createRequestUserInputFunctionCallEvent(callId, lastModel, route.model.slug));
          const usage = usageStub();
          events.push(createResponseDoneEvent(responseId, usage));
          sendResponsesPayload(
            response,
            parsedRequest,
            lastModel,
            events,
            usage,
            turnContext.turnState,
          );
          return;
        }

        if (isStream && route.model.vendor === "openai") {
          const abort = new AbortController();
          response.once("close", () => abort.abort());
          const upstream = await openaiAdapter.stream(route.model, parsedRequest, abort.signal, {
            headers: requestHeaders,
          });
          prepareSsePassthrough(response, turnContext.turnState, upstream.headers.get("content-type"));
          await pipeWebBodyToNodeResponse(upstream.body, response, abort.signal);
          lastModelBySession.set(turnContext.sessionId, route.model.slug);
          return;
        }

        if (isStream && !isAnthropicCompatibleVendor(route.model.vendor)) {
          await streamResponsesCompatiblePassthrough(
            response,
            turnContext.turnState,
            route.model,
            parsedRequest,
            requestHeaders,
          );
          lastModelBySession.set(turnContext.sessionId, route.model.slug);
          return;
        }

        if (isStream && isAnthropicCompatibleVendor(route.model.vendor)) {
          const writer = beginSseStream(response, turnContext.turnState);
          writer.write(createResponseCreatedEvent(responseId));
          const abort = new AbortController();
          response.once("close", () => abort.abort());
          try {
            await streamAnthropicRequestAsResponses(
              writer,
              responseId,
              route.model,
              parsedRequest,
              resolveAnthropicAdapterForModel(route.model),
              { signal: abort.signal },
            );
          } catch (error) {
            if (!writer.closed) {
              const message = error instanceof Error ? error.message : String(error);
              writer.write({
                type: "response.failed",
                response: { id: responseId, error: { message } },
              });
              writer.end();
            }
          }
          lastModelBySession.set(turnContext.sessionId, route.model.slug);
          return;
        }

        const execution = await executeModelRequest(
          route.model,
          parsedRequest,
          resolveAnthropicAdapterForModel,
          openaiAdapter,
          requestHeaders,
        );
        events.push(...eventsFromOutputItems(execution.outputItems));
        events.push(createResponseDoneEvent(responseId, execution.usage));
        sendResponsesPayload(
          response,
          parsedRequest,
          execution.modelSlug,
          events,
          execution.usage,
          turnContext.turnState,
        );
        lastModelBySession.set(turnContext.sessionId, route.model.slug);
        return;
      }

      sendJson(response, 404, { error: "Not found" });
    } catch (error) {
      if (error instanceof HttpError) {
        const turnState = getHeaderValue(request, TURN_STATE_HEADER) ?? null;
        sendJson(response, error.status, { error: error.message }, turnState);
        return;
      }
      if (error instanceof AnthropicAdapterError) {
        const turnState = getHeaderValue(request, TURN_STATE_HEADER) ?? null;
        sendJson(response, error.status, { error: error.message }, turnState);
        return;
      }
      if (error instanceof OpenAiAdapterError) {
        const turnState = getHeaderValue(request, TURN_STATE_HEADER) ?? null;
        sendJson(response, error.status, { error: error.message }, turnState);
        return;
      }
      const message = error instanceof Error ? error.message : "Internal server error";
      const turnState = getHeaderValue(request, TURN_STATE_HEADER) ?? null;
      sendJson(response, 500, { error: message }, turnState);
    }
  });

  let startPromise: Promise<void> | null = null;

  async function start(): Promise<void> {
    if (server.listening) {
      return;
    }
    if (startPromise !== null) {
      await startPromise;
      return;
    }
    startPromise = new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off("listening", onListening);
        startPromise = null;
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        startPromise = null;
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(configuredPort, host);
    });
    await startPromise;
  }

  async function stop(): Promise<void> {
    pendingConfirmationsByTurn.clear();
    lastModelBySession.clear();
    vendorAnthropicAdapters.clear();
    if (!server.listening) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  return {
    server,
    host,
    get port() {
      const address = server.address();
      if (typeof address === "object" && address !== null) {
        return address.port;
      }
      return configuredPort;
    },
    get url() {
      return `http://${host}:${this.port}`;
    },
    models,
    reloadFromEnv() {
      anthropicAdapter = createAnthropicAdapter(options.anthropic ?? {});
      openaiAdapter = createOpenAiAdapter(options.openai ?? {});
      vendorAnthropicAdapters.clear();
    },
    start,
    stop,
    close: stop,
  };
}

export async function startModelGateway(options: ModelGatewayOptions = {}): Promise<ModelGatewayServer> {
  const gateway = createModelGatewayServer(options);
  await gateway.start();
  return gateway;
}

export async function stopModelGateway(gateway: Pick<ModelGatewayServer, "stop">): Promise<void> {
  await gateway.stop();
}
