import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppAction } from "../appTypes";
import { useGitWorker } from "../session/useGitWorker";

describe("useGitWorker", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as Partial<Window>).electronBridge;
  });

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

  it("accepts a direct invoke response when no worker event is delivered", async () => {
    const sendWorkerMessageFromView = vi.fn(async (_workerId: string, payload: unknown) => {
      const typed = payload as {
        type: string;
        request?: { id: string; method: string };
      };
      if (typed.type !== "worker-request" || !typed.request) {
        return null;
      }
      return {
        type: "worker-response",
        workerId: "git",
        response: {
          id: typed.request.id,
          method: typed.request.method,
          result: {
            type: "ok",
            value: { repositoryInitialized: false },
          },
        },
      };
    });

    (window as unknown as { electronBridge: unknown }).electronBridge = {
      sendWorkerMessageFromView,
      subscribeToWorkerMessages: vi.fn(() => () => {}),
    };

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() => useGitWorker({ dispatch, ready: true }));

    let result: unknown;
    await act(async () => {
      result = await hook.result.current.runGitMethod("synced-branch-state", { cwd: "D:/github/codex" });
    });

    expect(result).toEqual({ repositoryInitialized: false });
    expect(dispatch.mock.calls.some(([action]) => action.type === "session/git/requestSuccess")).toBe(true);
  });

  it("uses the direct git invoke bridge when available", async () => {
    const invokeGitMethod = vi.fn(async (method: string, params?: unknown) => ({
      method,
      params,
      repositoryInitialized: false,
    }));

    (window as unknown as { electronBridge: unknown }).electronBridge = {
      invokeGitMethod,
      sendWorkerMessageFromView: vi.fn(async () => {
        throw new Error("legacy worker bridge should not be used");
      }),
      subscribeToWorkerMessages: vi.fn(() => () => {}),
    };

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() => useGitWorker({ dispatch, ready: true }));

    let result: unknown;
    await act(async () => {
      result = await hook.result.current.runGitMethod("synced-branch-state", { cwd: "D:/github/codex" });
    });

    expect(invokeGitMethod).toHaveBeenCalledWith("synced-branch-state", { cwd: "D:/github/codex" });
    expect(result).toEqual({
      method: "synced-branch-state",
      params: { cwd: "D:/github/codex" },
      repositoryInitialized: false,
    });
  });

  it("exposes stable metadata, init repo, commit dialog, push, and pull request helpers", async () => {
    const listeners = new Set<(payload: unknown) => void>();
    const sendWorkerMessageFromView = vi.fn(async (_workerId: string, payload: unknown) => {
      const typed = payload as {
        type: string;
        request?: { id: string; method: string };
      };
      if (typed.type !== "worker-request" || !typed.request) {
        return;
      }
      const value =
        typed.request.method === "stable-metadata"
          ? { isGitRepository: false, root: "D:/github/codex" }
          : typed.request.method === "git-init-repo"
          ? { status: "success" }
          : typed.request.method === "commit-dialog-state"
          ? { branchName: "main", hasChanges: true }
          : typed.request.method === "push"
            ? { status: "success" }
            : { status: "success", message: "https://github.com/example/repo/pull/123" };
      for (const listener of listeners) {
        listener({
          type: "worker-response",
          workerId: "git",
          response: {
            id: typed.request.id,
            method: typed.request.method,
            result: {
              type: "ok",
              value,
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

    let stableMetadata: unknown;
    let initRepoResult: unknown;
    let commitDialogState: unknown;
    let pushResult: unknown;
    let pullRequestResult: unknown;
    await act(async () => {
      stableMetadata = await hook.result.current.readStableMetadata("D:/github/codex");
      initRepoResult = await hook.result.current.initializeRepository("D:/github/codex");
      commitDialogState = await hook.result.current.readCommitDialogState("D:/github/codex");
      pushResult = await hook.result.current.pushChanges({ cwd: "D:/github/codex" });
      pullRequestResult = await hook.result.current.createPullRequest({
        cwd: "D:/github/codex",
        title: "feat: improve commit flow",
      });
    });

    expect(stableMetadata).toEqual({ isGitRepository: false, root: "D:/github/codex" });
    expect(initRepoResult).toEqual({ status: "success" });
    expect(commitDialogState).toEqual({ branchName: "main", hasChanges: true });
    expect(pushResult).toEqual({ status: "success" });
    expect(pullRequestResult).toEqual({
      status: "success",
      message: "https://github.com/example/repo/pull/123",
    });
    expect(sendWorkerMessageFromView).toHaveBeenNthCalledWith(
      1,
      "git",
      expect.objectContaining({
        request: expect.objectContaining({ method: "stable-metadata" }),
      }),
    );
    expect(sendWorkerMessageFromView).toHaveBeenNthCalledWith(
      2,
      "git",
      expect.objectContaining({
        request: expect.objectContaining({ method: "git-init-repo" }),
      }),
    );
    expect(sendWorkerMessageFromView).toHaveBeenNthCalledWith(
      3,
      "git",
      expect.objectContaining({
        request: expect.objectContaining({ method: "commit-dialog-state" }),
      }),
    );
    expect(sendWorkerMessageFromView).toHaveBeenNthCalledWith(
      4,
      "git",
      expect.objectContaining({
        request: expect.objectContaining({ method: "push" }),
      }),
    );
    expect(sendWorkerMessageFromView).toHaveBeenNthCalledWith(
      5,
      "git",
      expect.objectContaining({
        request: expect.objectContaining({ method: "create-pull-request" }),
      }),
    );
  });

  it("dispatches request error and end when a git worker response never arrives", async () => {
    vi.useFakeTimers();

    (window as unknown as { electronBridge: unknown }).electronBridge = {
      sendWorkerMessageFromView: vi.fn(async () => {}),
      subscribeToWorkerMessages: vi.fn(() => () => {}),
    };

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() => useGitWorker({ dispatch, ready: true }));

    let requestPromise: Promise<unknown> | null = null;
    let handledRejection: Promise<unknown> | null = null;
    await act(async () => {
      requestPromise = hook.result.current.runGitMethod("synced-branch-state", { cwd: "D:/github/codex" });
      handledRejection = requestPromise.catch((error) => error);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    await expect(handledRejection).resolves.toEqual(
      expect.objectContaining({
        message: "Git worker request timed out after 15000ms: synced-branch-state",
      }),
    );
    expect(
      dispatch.mock.calls.some(
        ([action]) =>
          action.type === "session/git/requestError" &&
          action.method === "synced-branch-state" &&
          action.error.includes("Git worker request timed out after 15000ms"),
      ),
    ).toBe(true);
    expect(
      dispatch.mock.calls.some(
        ([action]) => action.type === "session/git/requestEnd" && action.method === "synced-branch-state",
      ),
    ).toBe(true);
  });

  it("returns consistent browser fallback diffs for changes panel methods", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() => useGitWorker({ dispatch, ready: true }));

    let trackedChanges: unknown;
    let untrackedChanges: unknown;
    await act(async () => {
      trackedChanges = await hook.result.current.runGitMethod("staged-and-unstaged-changes", { cwd: "D:/github/codex" });
      untrackedChanges = await hook.result.current.runGitMethod("untracked-changes", { cwd: "D:/github/codex" });
    });

    expect(trackedChanges).toEqual(
      expect.objectContaining({
        stagedChanges: expect.objectContaining({ type: "success" }),
        unstagedChanges: expect.objectContaining({ type: "success" }),
      }),
    );
    expect(untrackedChanges).toEqual(
      expect.objectContaining({
        untrackedChanges: expect.objectContaining({ type: "success" }),
      }),
    );
    expect(
      dispatch.mock.calls.some(
        ([action]) => action.type === "session/git/requestSuccess" && action.method === "staged-and-unstaged-changes",
      ),
    ).toBe(true);
    expect(
      dispatch.mock.calls.some(
        ([action]) => action.type === "session/git/requestSuccess" && action.method === "untracked-changes",
      ),
    ).toBe(true);
  });
});
