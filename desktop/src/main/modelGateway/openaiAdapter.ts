import type { GatewayModel, OpenAiAdapterOptions, ResponsesCreateRequest } from "./types";

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_TIMEOUT_MS = 60_000;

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
  const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY ?? "";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const headers = options.headers ?? {};
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    timeoutMs,
    fetchFn,
    headers,
  };
}

function buildOpenAiBody(model: GatewayModel, request: ResponsesCreateRequest, stream: boolean) {
  // Forward Responses payload as-is, but strip our `vendor:` prefix from `model`.
  const body: Record<string, unknown> = {
    ...request,
    model: model.model,
    stream,
  };
  return body;
}

export interface OpenAiAdapter {
  invoke(model: GatewayModel, request: ResponsesCreateRequest): Promise<OpenAiAdapterResult>;
  stream(model: GatewayModel, request: ResponsesCreateRequest, signal: AbortSignal): Promise<Response>;
}

export function createOpenAiAdapter(options: OpenAiAdapterOptions = {}): OpenAiAdapter {
  const config = resolveOpenAiConfig(options);

  function requireApiKey() {
    if (!config.apiKey) {
      throw new OpenAiAdapterError(503, "OPENAI_API_KEY is required for openai models");
    }
  }

  function authHeaders(): Record<string, string> {
    return {
      authorization: `Bearer ${config.apiKey}`,
      ...config.headers,
    };
  }

  return {
    async invoke(model: GatewayModel, request: ResponsesCreateRequest): Promise<OpenAiAdapterResult> {
      requireApiKey();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const response = await config.fetchFn(`${config.baseUrl}/responses`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...authHeaders(),
          },
          body: JSON.stringify(buildOpenAiBody(model, request, false)),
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
          outputItems: Array.isArray(payload.output) ? payload.output : [],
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

    async stream(model: GatewayModel, request: ResponsesCreateRequest, signal: AbortSignal): Promise<Response> {
      requireApiKey();
      const response = await config.fetchFn(`${config.baseUrl}/responses`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          ...authHeaders(),
        },
        body: JSON.stringify(buildOpenAiBody(model, request, true)),
        signal,
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new OpenAiAdapterError(
          response.status,
          `OpenAI upstream error ${response.status}: ${errorText || "unknown error"}`,
        );
      }
      return response;
    },
  };
}

