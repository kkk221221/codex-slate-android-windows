import { describe, expect, it, vi } from "vitest";
import type { AppServerNotification, CodexDesktopApi } from "../../shared/appserver";
import { bootstrapWindowsSandbox } from "../windowsSandboxBootstrap";

function createCodexStub() {
  const listeners = new Set<(notification: AppServerNotification) => void>();
  const requestMock = vi.fn();
  const onNotificationMock = vi.fn(
    (listener: (notification: AppServerNotification) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  );
  const codex = {
    request: requestMock as Pick<CodexDesktopApi, "request">["request"],
    onNotification: onNotificationMock as Pick<CodexDesktopApi, "onNotification">["onNotification"],
  } satisfies Pick<CodexDesktopApi, "request" | "onNotification">;

  return {
    codex,
    requestMock,
    onNotificationMock,
    emit(notification: AppServerNotification) {
      for (const listener of listeners) {
        listener(notification);
      }
    },
  };
}

describe("bootstrapWindowsSandbox", () => {
  it("skips bootstrap outside Windows desktop sessions", async () => {
    const { codex, requestMock, onNotificationMock } = createCodexStub();

    const result = await bootstrapWindowsSandbox(codex, {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      windowType: "electron",
    });

    expect(result).toEqual({ status: "skipped", error: null });
    expect(requestMock).not.toHaveBeenCalled();
    expect(onNotificationMock).not.toHaveBeenCalled();
  });

  it("waits for setupCompleted and reports ready when Windows sandbox setup succeeds", async () => {
    const { codex, emit, requestMock } = createCodexStub();
    requestMock.mockResolvedValue({ started: true });

    const resultPromise = bootstrapWindowsSandbox(codex, {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      windowType: "electron",
      timeoutMs: 1_000,
    });

    emit({
      method: "windowsSandbox/setupCompleted",
      params: {
        mode: "unelevated",
        success: true,
        error: null,
      },
    });

    await expect(resultPromise).resolves.toEqual({ status: "ready", error: null });
    expect(requestMock).toHaveBeenCalledWith("windowsSandbox/setupStart", { mode: "unelevated" });
  });

  it("falls back when Windows sandbox setup reports failure", async () => {
    const { codex, emit, requestMock } = createCodexStub();
    requestMock.mockResolvedValue({ started: true });

    const resultPromise = bootstrapWindowsSandbox(codex, {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      windowType: "electron",
      timeoutMs: 1_000,
    });

    emit({
      method: "windowsSandbox/setupCompleted",
      params: {
        mode: "unelevated",
        success: false,
        error: "windows sandbox: spawn setup refresh",
      },
    });

    await expect(resultPromise).resolves.toEqual({
      status: "fallback",
      error: "windows sandbox: spawn setup refresh",
    });
  });

  it("falls back when setupStart rejects before the notification arrives", async () => {
    const { codex, requestMock } = createCodexStub();
    requestMock.mockRejectedValue(new Error("request failed"));

    await expect(
      bootstrapWindowsSandbox(codex, {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        windowType: "electron",
        timeoutMs: 1_000,
      }),
    ).resolves.toEqual({
      status: "fallback",
      error: "request failed",
    });
  });
});
