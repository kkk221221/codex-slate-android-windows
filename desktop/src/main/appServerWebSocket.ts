import { createServer } from "node:net";

const OPEN_WEBSOCKET_READY_STATE = 1;
const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAY_MS = 50;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 500;

interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

interface ConnectWebSocketWithRetryOptions {
  connectTimeoutMs?: number;
  retryDelayMs?: number;
  createWebSocket?: (url: string) => WebSocketLike;
  shouldAbort?: () => string | null;
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createDefaultWebSocket(url: string): WebSocketLike {
  return new WebSocket(url);
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

async function openWebSocket(
  url: string,
  createWebSocket: (url: string) => WebSocketLike,
  attemptTimeoutMs: number,
): Promise<WebSocketLike> {
  return await new Promise((resolve, reject) => {
    const socket = createWebSocket(url);
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      socket.removeEventListener("open", handleOpen);
      socket.removeEventListener("error", handleError);
      socket.removeEventListener("close", handleClose);
    };

    const fail = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      try {
        socket.close();
      } catch {
        // ignore cleanup errors
      }
      reject(error);
    };

    const handleOpen = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(socket);
    };

    const handleError = () => {
      fail(new Error(`Failed to connect to ${url}`));
    };

    const handleClose = () => {
      fail(new Error(`WebSocket closed before connection was established: ${url}`));
    };

    const timeout = setTimeout(() => {
      fail(new Error(`Timed out connecting to ${url}`));
    }, attemptTimeoutMs);

    socket.addEventListener("open", handleOpen);
    socket.addEventListener("error", handleError);
    socket.addEventListener("close", handleClose);
  });
}

export async function reserveLoopbackWebSocketUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });

  if (!address || typeof address === "string") {
    throw new Error("Failed to reserve a loopback websocket port");
  }

  return `ws://127.0.0.1:${address.port}`;
}

export async function connectWebSocketWithRetry(
  url: string,
  options: ConnectWebSocketWithRetryOptions = {},
): Promise<WebSocketLike> {
  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const createWebSocket = options.createWebSocket ?? createDefaultWebSocket;
  const deadline = Date.now() + connectTimeoutMs;
  let lastError: Error | null = null;

  while (Date.now() < deadline) {
    const abortReason = options.shouldAbort?.();
    if (abortReason) {
      throw new Error(abortReason);
    }

    const remainingMs = deadline - Date.now();
    const attemptTimeoutMs = Math.max(
      1,
      Math.min(remainingMs, Math.max(DEFAULT_ATTEMPT_TIMEOUT_MS, retryDelayMs)),
    );

    try {
      return await openWebSocket(url, createWebSocket, attemptTimeoutMs);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(toErrorMessage(error));
    }

    const waitMs = Math.min(retryDelayMs, Math.max(0, deadline - Date.now()));
    if (waitMs > 0) {
      await wait(waitMs);
    }
  }

  const suffix = lastError ? `: ${lastError.message}` : "";
  throw new Error(`Failed to connect to app-server websocket at ${url}${suffix}`);
}

export function parseWebSocketMessageData(data: unknown): string | null {
  if (typeof data === "string") {
    return data;
  }
  if (Buffer.isBuffer(data)) {
    return data.toString("utf8");
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data).toString("utf8");
  }
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
  }
  return null;
}

export function sendWebSocketJson(socket: WebSocketLike, payload: unknown): void {
  if (socket.readyState !== OPEN_WEBSOCKET_READY_STATE) {
    throw new Error("app-server websocket is not open");
  }
  socket.send(JSON.stringify(payload));
}
