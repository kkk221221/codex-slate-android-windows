export interface GitWorkerRequestMessage {
  type: "worker-request";
  workerId: "git";
  request: {
    id: string;
    method: string;
    params?: unknown;
  };
}

export interface GitWorkerCancelMessage {
  type: "worker-request-cancel";
  workerId: "git";
  id: string;
}

export interface GitWorkerOkResponse {
  type: "ok";
  value: unknown;
}

export interface GitWorkerErrorResponse {
  type: "error";
  error: {
    message: string;
  };
}

export interface GitWorkerResponseMessage {
  type: "worker-response";
  workerId: string;
  response: {
    id: string;
    method: string;
    result: GitWorkerOkResponse | GitWorkerErrorResponse;
  };
}

export function isGitWorkerResponseMessage(value: unknown): value is GitWorkerResponseMessage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const payload = value as { type?: unknown; response?: unknown; workerId?: unknown };
  if (payload.type !== "worker-response" || typeof payload.workerId !== "string") {
    return false;
  }
  if (!payload.response || typeof payload.response !== "object") {
    return false;
  }
  const response = payload.response as {
    id?: unknown;
    method?: unknown;
    result?: unknown;
  };
  if (typeof response.id !== "string" || typeof response.method !== "string") {
    return false;
  }
  if (!response.result || typeof response.result !== "object") {
    return false;
  }
  const result = response.result as { type?: unknown; error?: unknown };
  if (result.type === "ok") {
    return true;
  }
  if (result.type === "error" && result.error && typeof result.error === "object") {
    return typeof (result.error as { message?: unknown }).message === "string";
  }
  return false;
}
