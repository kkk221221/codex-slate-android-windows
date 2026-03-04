import type {
  GatewayModel,
  GatewayModelInfo,
  ModelCatalogEntry,
  ModelsListPayload,
} from "./types";

const MODEL_ID_PATTERN = /^[^:\s]+:[^:\s]+$/;
const DEFAULT_CONTEXT_WINDOW = 272_000;
const DEFAULT_TRUNCATION_LIMIT = 200_000;

export const DEFAULT_MODEL_CATALOG: readonly ModelCatalogEntry[] = Object.freeze([
  {
    vendor: "openai",
    model: "gpt-5",
    supportsTools: true,
    description: "OpenAI GPT-5 (tool-capable via gateway).",
    displayName: "OpenAI GPT-5",
    priority: 1,
    supportsParallelToolCalls: true,
  },
  {
    vendor: "anthropic",
    model: "claude-sonnet-4-5",
    supportsTools: true,
    description: "Anthropic Sonnet (adapted to Responses wire).",
    displayName: "Anthropic Claude Sonnet 4.5",
    priority: 2,
    supportsParallelToolCalls: true,
  },
  {
    vendor: "deepseek",
    model: "deepseek-chat",
    supportsTools: true,
    description: "DeepSeek Chat (adapted via Anthropic Messages wire).",
    displayName: "DeepSeek Chat",
    priority: 3,
    supportsParallelToolCalls: true,
  },
  {
    vendor: "glm",
    model: "glm-5",
    supportsTools: true,
    description: "GLM-5 (adapted via Anthropic Messages wire).",
    displayName: "GLM-5",
    priority: 4,
    supportsParallelToolCalls: true,
  },
  {
    vendor: "qwen",
    model: "qwen-max",
    supportsTools: true,
    description: "Qwen Max (OpenAI-compatible Responses passthrough).",
    displayName: "Qwen Max",
    priority: 5,
    supportsParallelToolCalls: true,
  },
  {
    vendor: "openai",
    model: "gpt-4o-mini",
    supportsTools: false,
    description: "Filtered from /v1/models because tools are not supported.",
  },
]);

export function isVendorModelId(value: string): boolean {
  return MODEL_ID_PATTERN.test(value);
}

export function parseVendorModelId(modelId: string): { vendor: string; model: string } | null {
  if (!isVendorModelId(modelId)) {
    return null;
  }
  const separatorIndex = modelId.indexOf(":");
  return {
    vendor: modelId.slice(0, separatorIndex),
    model: modelId.slice(separatorIndex + 1),
  };
}

function toTitleCase(value: string): string {
  return value
    .split(/[-_]+/g)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function toVendorModelId(entry: ModelCatalogEntry): string | null {
  if (typeof entry.id === "string" && entry.id.trim().length > 0) {
    return entry.id.trim();
  }
  if (typeof entry.vendor === "string" && typeof entry.model === "string") {
    const vendor = entry.vendor.trim();
    const model = entry.model.trim();
    if (vendor.length > 0 && model.length > 0) {
      return `${vendor}:${model}`;
    }
  }
  return null;
}

function toGatewayModelInfo(entry: ModelCatalogEntry, slug: string, priority: number): GatewayModelInfo {
  const parsed = parseVendorModelId(slug);
  if (parsed === null) {
    throw new Error(`Invalid gateway model slug: ${slug}`);
  }
  const vendorLabel = toTitleCase(parsed.vendor);
  const displayName = entry.displayName ?? `${vendorLabel} ${parsed.model}`;
  const description = entry.description ?? `${displayName} (tool-capable via gateway).`;

  return {
    slug,
    display_name: displayName,
    description,
    default_reasoning_level: "medium",
    supported_reasoning_levels: [
      { effort: "low", description: "Lower latency." },
      { effort: "medium", description: "Balanced default." },
      { effort: "high", description: "Higher quality, higher latency." },
    ],
    shell_type: "shell_command",
    visibility: "list",
    supported_in_api: true,
    priority,
    availability_nux: null,
    upgrade: null,
    base_instructions: "",
    model_messages: null,
    supports_reasoning_summaries: false,
    default_reasoning_summary: "auto",
    support_verbosity: false,
    default_verbosity: null,
    apply_patch_tool_type: null,
    truncation_policy: {
      mode: "bytes",
      limit: DEFAULT_TRUNCATION_LIMIT,
    },
    supports_parallel_tool_calls: entry.supportsParallelToolCalls ?? true,
    context_window: entry.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    auto_compact_token_limit: null,
    effective_context_window_percent: 95,
    experimental_supported_tools: ["shell_command", "apply_patch", "request_user_input"],
    input_modalities: ["text", "image"],
    prefer_websockets: false,
  };
}

export function buildGatewayModels(
  sourceCatalog: readonly ModelCatalogEntry[],
): GatewayModel[] {
  const byId = new Map<string, GatewayModel>();

  for (const [index, entry] of sourceCatalog.entries()) {
    if (entry.supportsTools !== true) {
      continue;
    }
    const slug = toVendorModelId(entry);
    if (slug === null) {
      continue;
    }
    const parsed = parseVendorModelId(slug);
    if (parsed === null) {
      continue;
    }
    const priority = entry.priority ?? index + 1;
    const existing = byId.get(slug);
    if (existing && existing.priority <= priority) {
      continue;
    }
    byId.set(slug, {
      slug,
      vendor: parsed.vendor,
      model: parsed.model,
      supportsTools: true,
      description: entry.description,
      priority,
      info: toGatewayModelInfo(entry, slug, priority),
    });
  }

  return [...byId.values()].sort((left, right) => {
    if (left.priority !== right.priority) {
      return left.priority - right.priority;
    }
    return left.slug.localeCompare(right.slug);
  });
}

export function toModelsListPayload(models: readonly GatewayModel[]): ModelsListPayload {
  return {
    models: models.map((model) => model.info),
  };
}
