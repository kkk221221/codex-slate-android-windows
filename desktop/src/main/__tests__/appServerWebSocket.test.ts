// @vitest-environment node
import { createServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectWebSocketWithRetry,
  parseWebSocketMessageData,
  reserveLoopbackWebSocketUrl,
  sendWebSocketJson,
} from "../appServerWebSocket";

class FakeWebSocket extends EventTarget {
  public readyState = 0;
  public sent: string[] = [];

  constructor(private readonly behavior: "open" | "error" | "hang") {
    super();
    queueMicrotask(() => {
      if (this.behavior === "open") {
        this.readyState = 1;
        this.dispatchEvent(new Event("open"));
        return;
      }
      if (this.behavior === "error") {
        this.readyState = 3;
        this.dispatchEvent(new Event("error"));
        this.dispatchEvent(new Event("close"));
      }
    });
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("appServerWebSocket", () => {
  it("reserves a reusable loopback websocket port", async () => {
    const url = await reserveLoopbackWebSocketUrl();
    expect(url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+$/);

    const port = Number.parseInt(url.split(":").at(-1) ?? "", 10);
    const server = createServer();

    await expect(
      new Promise<void>((resolve, reject) => {
        server.listen(port, "127.0.0.1", () => resolve());
        server.once("error", reject);
      }),
    ).resolves.toBeUndefined();

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  });

  it("retries websocket connections until one succeeds", async () => {
    const createWebSocket = vi
      .fn<(url: string) => FakeWebSocket>()
      .mockImplementationOnce(() => new FakeWebSocket("error"))
      .mockImplementationOnce(() => new FakeWebSocket("error"))
      .mockImplementationOnce(() => new FakeWebSocket("open"));

    const socket = await connectWebSocketWithRetry("ws://127.0.0.1:40123", {
      createWebSocket,
      connectTimeoutMs: 500,
      retryDelayMs: 0,
    });

    expect(createWebSocket).toHaveBeenCalledTimes(3);
    expect(socket).toBeInstanceOf(FakeWebSocket);
    expect((socket as FakeWebSocket).readyState).toBe(1);
  });

  it("stops retrying when the caller aborts startup", async () => {
    const createWebSocket = vi.fn<(url: string) => FakeWebSocket>().mockImplementation(() => new FakeWebSocket("hang"));

    await expect(
      connectWebSocketWithRetry("ws://127.0.0.1:40124", {
        createWebSocket,
        connectTimeoutMs: 500,
        retryDelayMs: 0,
        shouldAbort: () => "app-server exited before websocket connected",
      }),
    ).rejects.toThrow("app-server exited before websocket connected");

    expect(createWebSocket).not.toHaveBeenCalled();
  });

  it("parses websocket message payloads from string and binary inputs", () => {
    expect(parseWebSocketMessageData('{"ok":true}')).toBe('{"ok":true}');
    expect(parseWebSocketMessageData(Buffer.from('{"buffer":true}', "utf8"))).toBe('{"buffer":true}');

    const bytes = new TextEncoder().encode('{"typed":true}');
    expect(parseWebSocketMessageData(bytes)).toBe('{"typed":true}');
    expect(parseWebSocketMessageData(bytes.buffer)).toBe('{"typed":true}');
    expect(parseWebSocketMessageData({ nope: true })).toBeNull();
  });

  it("serializes JSON-RPC payloads onto an open websocket", () => {
    const socket = new FakeWebSocket("hang");
    socket.readyState = 1;

    sendWebSocketJson(socket, { id: 1, method: "initialize" });

    expect(socket.sent).toEqual(['{"id":1,"method":"initialize"}']);
  });

  it("rejects sends while the websocket is not open", () => {
    const socket = new FakeWebSocket("hang");

    expect(() => sendWebSocketJson(socket, { id: 1 })).toThrow("app-server websocket is not open");
  });
});
