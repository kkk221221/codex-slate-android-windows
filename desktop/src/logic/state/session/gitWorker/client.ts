import type {
  GitWorkerCancelMessage,
  GitWorkerRequestMessage,
  GitWorkerResponseMessage,
} from "./types";
import { isGitWorkerResponseMessage } from "./types";

interface ElectronBridgeLike {
  invokeGitMethod?: (method: string, params?: unknown) => Promise<unknown>;
  sendWorkerMessageFromView: (workerId: string, payload: unknown) => Promise<unknown>;
  subscribeToWorkerMessages: (workerId: string, listener: (payload: unknown) => void) => () => void;
}

interface PendingResolver {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

const GIT_WORKER_REQUEST_TIMEOUT_MS = 15_000;

function resolveElectronBridge(): ElectronBridgeLike {
  const candidate = (window as unknown as { electronBridge?: ElectronBridgeLike }).electronBridge;
  if (!candidate) {
    throw new Error("electronBridge is unavailable in this renderer context");
  }
  if (
    typeof candidate.invokeGitMethod !== "function" &&
    (typeof candidate.sendWorkerMessageFromView !== "function" ||
      typeof candidate.subscribeToWorkerMessages !== "function")
  ) {
    throw new Error("electronBridge git worker APIs are unavailable");
  }
  return candidate;
}

export class GitWorkerClient {
  private readonly bridge: ElectronBridgeLike;

  private readonly pending = new Map<string, PendingResolver>();

  private readonly unsubscribe: () => void;

  constructor() {
    this.bridge = resolveElectronBridge();
    this.unsubscribe =
      typeof this.bridge.subscribeToWorkerMessages === "function"
        ? this.bridge.subscribeToWorkerMessages("git", (payload) => {
            this.handleMessage(payload);
          })
        : () => {};
  }

  async request(id: string, method: string, params?: unknown): Promise<unknown> {
    if (!id || !method) {
      throw new Error("git worker request id and method are required");
    }

    const request: GitWorkerRequestMessage = {
      type: "worker-request",
      workerId: "git",
      request: {
        id,
        method,
        ...(typeof params === "undefined" ? {} : { params }),
      },
    };

    if (typeof this.bridge.invokeGitMethod === "function") {
      return await this.requestViaDirectInvoke(id, method, params);
    }

    const resultPromise = new Promise<unknown>((resolve, reject) => {
      let settled = false;
      let timeout: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        timeout = null;
        if (settled) {
          return;
        }
        settled = true;
        this.pending.delete(id);
        reject(new Error(`Git worker request timed out after ${GIT_WORKER_REQUEST_TIMEOUT_MS}ms: ${method}`));
      }, GIT_WORKER_REQUEST_TIMEOUT_MS);
      const finalize = (callback: () => void) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timeout) {
          clearTimeout(timeout);
          timeout = null;
        }
        callback();
      };
      this.pending.set(id, {
        resolve: (value) => finalize(() => resolve(value)),
        reject: (error) => finalize(() => reject(error)),
      });
    });

    try {
      const directResponse = await this.bridge.sendWorkerMessageFromView("git", request);
      if (isGitWorkerResponseMessage(directResponse)) {
        this.handleMessage(directResponse);
      }
    } catch (error) {
      const pending = this.pending.get(id);
      if (pending) {
        this.pending.delete(id);
        pending.reject(new Error(error instanceof Error ? error.message : String(error)));
      }
      throw error;
    }

    return await resultPromise;
  }

  async cancel(id: string): Promise<void> {
    const payload: GitWorkerCancelMessage = {
      type: "worker-request-cancel",
      workerId: "git",
      id,
    };
    await this.bridge.sendWorkerMessageFromView("git", payload);
    const pending = this.pending.get(id);
    if (pending) {
      this.pending.delete(id);
      pending.reject(new Error(`Git worker request cancelled: ${id}`));
    }
  }

  dispose() {
    this.unsubscribe();
    for (const [id, pending] of this.pending.entries()) {
      pending.reject(new Error(`Git worker client disposed with pending request: ${id}`));
    }
    this.pending.clear();
  }

  private handleMessage(payload: unknown) {
    if (!isGitWorkerResponseMessage(payload)) {
      return;
    }
    const message = payload as GitWorkerResponseMessage;
    if (message.workerId !== "git") {
      return;
    }
    const pending = this.pending.get(message.response.id);
    if (!pending) {
      return;
    }
    this.pending.delete(message.response.id);
    if (message.response.result.type === "ok") {
      pending.resolve(message.response.result.value);
      return;
    }
    pending.reject(new Error(message.response.result.error.message));
  }

  private async requestViaDirectInvoke(id: string, method: string, params?: unknown): Promise<unknown> {
    return await new Promise<unknown>((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        reject(new Error(`Git worker request timed out after ${GIT_WORKER_REQUEST_TIMEOUT_MS}ms: ${method}`));
      }, GIT_WORKER_REQUEST_TIMEOUT_MS);

      void this.bridge
        .invokeGitMethod?.(method, params)
        .then((value) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timeout);
          resolve(value);
        })
        .catch((error) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timeout);
          reject(new Error(error instanceof Error ? error.message : String(error)));
        });
    });
  }
}
