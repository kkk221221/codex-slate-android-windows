import type { AppServerRequest } from "../shared/appserver";

export interface PendingServerRequestBinding {
  requestId: AppServerRequest["id"];
  method: AppServerRequest["method"];
  threadId: string | null;
  receivedAt: number;
}

export interface ServerRequestResponseContext {
  method: AppServerRequest["method"];
  threadId: string | null;
}

const THREAD_SCOPED_METHODS = new Set<AppServerRequest["method"]>([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
  "item/tool/requestUserInput",
  "item/tool/call",
  "applyPatchApproval",
  "execCommandApproval",
]);

function normalizeThreadId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function extractServerRequestThreadId(request: AppServerRequest): string | null {
  switch (request.method) {
    case "item/commandExecution/requestApproval":
    case "item/fileChange/requestApproval":
    case "item/tool/requestUserInput":
    case "item/tool/call":
      return normalizeThreadId(request.params.threadId);
    case "applyPatchApproval":
    case "execCommandApproval":
      return normalizeThreadId(request.params.conversationId);
    case "account/chatgptAuthTokens/refresh":
      return null;
    default:
      return null;
  }
}

function validateThreadBinding(request: AppServerRequest) {
  if (!THREAD_SCOPED_METHODS.has(request.method)) {
    return;
  }
  const threadId = extractServerRequestThreadId(request);
  if (threadId) {
    return;
  }
  throw new Error(`Missing thread binding for server request method=${request.method}`);
}

export function parseServerRequestResponseContext(
  value: unknown,
): ServerRequestResponseContext | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const method = (value as { method?: unknown }).method;
  if (typeof method !== "string") {
    return null;
  }
  const threadId = normalizeThreadId((value as { threadId?: unknown }).threadId);
  return {
    method: method as AppServerRequest["method"],
    threadId,
  };
}

export class PendingServerRequestRegistry {
  private readonly bindings = new Map<AppServerRequest["id"], PendingServerRequestBinding>();

  register(request: AppServerRequest): PendingServerRequestBinding {
    validateThreadBinding(request);
    const binding: PendingServerRequestBinding = {
      requestId: request.id,
      method: request.method,
      threadId: extractServerRequestThreadId(request),
      receivedAt: Date.now(),
    };
    this.bindings.set(request.id, binding);
    return binding;
  }

  clear() {
    this.bindings.clear();
  }

  delete(requestId: AppServerRequest["id"]) {
    this.bindings.delete(requestId);
  }

  consume(
    requestId: AppServerRequest["id"],
    context?: ServerRequestResponseContext | null,
  ): PendingServerRequestBinding {
    const binding = this.bindings.get(requestId);
    if (!binding) {
      throw new Error(`No pending server request found for id=${String(requestId)}`);
    }
    if (context) {
      if (context.method !== binding.method) {
        throw new Error(
          `Server request method mismatch for id=${String(requestId)} expected=${binding.method} actual=${context.method}`,
        );
      }
      if (binding.threadId !== context.threadId) {
        throw new Error(
          `Server request thread mismatch for id=${String(requestId)} expected=${binding.threadId ?? "none"} actual=${context.threadId ?? "none"}`,
        );
      }
    }
    this.bindings.delete(requestId);
    return binding;
  }
}

