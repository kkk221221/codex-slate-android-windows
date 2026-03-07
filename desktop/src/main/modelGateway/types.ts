import type { Server } from "node:http";

export interface GatewayToolDefinition {
  type?: string;
  name?: string;
  description?: string;
  parameters?: unknown;
  input_schema?: unknown;
}

export interface ModelCatalogEntry {
  id?: string;
  vendor?: string;
  model?: string;
  supportsTools: boolean;
  description?: string;
  displayName?: string;
  priority?: number;
  contextWindow?: number;
  supportsParallelToolCalls?: boolean;
}

export interface GatewayModelInfo {
  slug: string;
  display_name: string;
  description: string | null;
  default_reasoning_level: "medium";
  supported_reasoning_levels: Array<{
    effort: "low" | "medium" | "high";
    description: string;
  }>;
  shell_type: "shell_command";
  visibility: "list";
  supported_in_api: true;
  priority: number;
  availability_nux: null;
  upgrade: null;
  base_instructions: string;
  model_messages: null;
  supports_reasoning_summaries: false;
  default_reasoning_summary: "auto";
  support_verbosity: false;
  default_verbosity: null;
  apply_patch_tool_type: null;
  truncation_policy: {
    mode: "bytes";
    limit: number;
  };
  supports_parallel_tool_calls: boolean;
  context_window: number | null;
  auto_compact_token_limit: number | null;
  effective_context_window_percent: number;
  experimental_supported_tools: string[];
  input_modalities: Array<"text" | "image">;
  prefer_websockets: false;
}

export interface GatewayModel {
  slug: string;
  vendor: string;
  model: string;
  supportsTools: true;
  description?: string;
  priority: number;
  info: GatewayModelInfo;
}

export interface ModelsListPayload {
  models: GatewayModelInfo[];
}

export interface FunctionCallOutputInput {
  type: "function_call_output";
  call_id: string;
  output?: unknown;
}

export interface ResponsesCreateRequest {
  model?: string;
  stream?: boolean;
  store?: boolean;
  instructions?: string;
  max_output_tokens?: number;
  tools?: GatewayToolDefinition[];
  tool_choice?: unknown;
  parallel_tool_calls?: boolean;
  input?: unknown;
  reasoning?: unknown;
  include?: unknown;
  prompt_cache_key?: unknown;
  text?: unknown;
  [key: string]: unknown;
}

export interface AnthropicAdapterOptions {
  baseUrl?: string;
  apiKey?: string;
  version?: string;
  timeoutMs?: number;
  maxImageBytes?: number;
  fetchFn?: typeof fetch;
}

export interface OpenAiAdapterOptions {
  baseUrl?: string;
  chatgptBaseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  headers?: Record<string, string>;
}

export interface ModelGatewayOptions {
  host?: string;
  port?: number;
  models?: readonly ModelCatalogEntry[];
  anthropic?: AnthropicAdapterOptions;
  openai?: OpenAiAdapterOptions;
}

export interface ModelGatewayServer {
  readonly server: Server;
  readonly host: string;
  readonly port: number;
  readonly url: string;
  readonly models: GatewayModel[];
  reloadFromEnv(): void;
  start(): Promise<void>;
  stop(): Promise<void>;
  close(): Promise<void>;
}
