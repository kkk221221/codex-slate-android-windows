import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppAction } from "../appTypes";
import { useGitWorker } from "../session/useGitWorker";

describe("useGitWorker", () => {
  it("dispatches request lifecycle for successful git worker call", async () => {
    const listeners = new Set<(payload: unknown) => void>();
    const sendWorkerMessageFromView = vi.fn(async (_workerId: string, payload: unknown) => {
      const typed = payload as {
        type: string;
        request?: { id: string; method: string };
      };
      if (typed.type !== "worker-request" || !typed.request) {
        return;
      }
      for (const listener of listeners) {
        listener({
          type: "worker-response",
          workerId: "git",
          response: {
            id: typed.request.id,
            method: typed.request.method,
            result: {
              type: "ok",
              value: { status: "success" },
            },
          },
        });
      }
    });

    (window as unknown as { electronBridge: unknown }).electronBridge = {
      sendWorkerMessageFromView,
      subscribeToWorkerMessages: vi.fn((_workerId: string, listener: (payload: unknown) => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }),
    };

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() => useGitWorker({ dispatch, ready: true }));

    let result: unknown;
    await act(async () => {
      result = await hook.result.current.runGitMethod("synced-branch-state", { cwd: "D:/github/codex" });
    });

    expect(result).toEqual({ status: "success" });
    expect(dispatch.mock.calls.some(([action]) => action.type === "session/git/requestStart")).toBe(true);
    expect(dispatch.mock.calls.some(([action]) => action.type === "session/git/requestSuccess")).toBe(true);
    expect(dispatch.mock.calls.some(([action]) => action.type === "session/git/requestEnd")).toBe(true);
    expect(sendWorkerMessageFromView).toHaveBeenCalled();
  });
});
