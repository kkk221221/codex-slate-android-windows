import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppServerNotification } from "../../../shared/appserver";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useSessionController } from "../session/useSessionController";

vi.mock("../session/useThreadLifecycle", () => ({
  useThreadLifecycle: () => ({
    loadThreads: async () => {},
    startNewThreadNow: async () => {},
    hydrateThread: async () => {},
    resumeSelectedThread: async () => {},
    forkSelectedThread: async () => {},
    archiveSelectedThread: async () => {},
    unarchiveSelectedThread: async () => {},
    rollbackSelectedThread: async () => {},
  }),
}));

vi.mock("../session/useTurnLifecycle", () => ({
  useTurnLifecycle: () => ({
    runTurn: async () => {},
    interruptTurn: async () => {},
    steerTurn: async () => {},
  }),
}));

vi.mock("../session/useApprovalLifecycle", () => ({
  useApprovalLifecycle: () => ({
    submitApproval: async () => {},
  }),
}));

vi.mock("../session/useGitWorker", () => ({
  useGitWorker: () => ({
    runGitMethod: async () => ({}),
    refreshSyncedBranchState: async () => ({}),
    commitChanges: async () => ({}),
    createWorktree: async () => ({}),
  }),
}));

let notificationHandler: ((notification: AppServerNotification) => void) | null = null;

describe("useSessionController ingress pipeline", () => {
  beforeEach(() => {
    notificationHandler = null;
    window.codex = {
      onNotification: vi.fn((handler: (notification: AppServerNotification) => void) => {
        notificationHandler = handler;
        return () => {
          notificationHandler = null;
        };
      }),
      readAccount: vi.fn(async () => ({
        account: {
          type: "chatgpt",
          email: "kkk@example.com",
          planType: "plus",
        },
        requiresOpenaiAuth: false,
      })),
      readAccountRateLimits: vi.fn(async () => ({
        rateLimits: {
          limitId: "codex",
          limitName: "Codex",
          primary: null,
          secondary: null,
          credits: null,
          planType: null,
        },
        rateLimitsByLimitId: {},
      })),
    } as unknown as Window["codex"];
  });

  it("forwards valid notifications to eventFlow", () => {
    const state = createInitialState();
    const dispatch = vi.fn<(action: AppAction) => void>();

    renderHook(() =>
      useSessionController({
        state,
        dispatch,
        ready: true,
      }),
    );

    if (!notificationHandler) {
      throw new Error("Notification handler was not registered");
    }

    act(() => {
      notificationHandler?.({
        method: "thread/closed",
        params: {
          threadId: "thread-1",
        },
      } as unknown as AppServerNotification);
    });

    const actions = dispatch.mock.calls.map(([action]) => action);
    expect(actions).toHaveLength(2);
    expect(actions[0].type).toBe("log/add");
    if (actions[0].type !== "log/add") {
      throw new Error("Expected first action to be log/add");
    }
    expect(actions[0].entry.label).toBe("Thread closed");
    expect(actions[1].type).toBe("session/thread/closed");
    if (actions[1].type !== "session/thread/closed") {
      throw new Error("Expected second action to be session/thread/closed");
    }
    expect(actions[1].threadId).toBe("thread-1");
  });

  it("drops malformed payloads and emits system log", () => {
    const state = createInitialState();
    const dispatch = vi.fn<(action: AppAction) => void>();

    renderHook(() =>
      useSessionController({
        state,
        dispatch,
        ready: true,
      }),
    );

    if (!notificationHandler) {
      throw new Error("Notification handler was not registered");
    }

    act(() => {
      notificationHandler?.({
        method: 123,
        params: {},
      } as unknown as AppServerNotification);
    });

    const actions = dispatch.mock.calls.map(([action]) => action);
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe("log/add");
    if (actions[0].type !== "log/add") {
      throw new Error("Expected log/add for rejected ingress payload");
    }
    expect(actions[0].entry.label).toBe("Ingress notification dropped");
    expect(actions[0].entry.detail).toContain("reason=schema");
  });

  it("drops orphan turn-scoped payloads before eventFlow", () => {
    const state = createInitialState();
    state.session.threadId = "thread-live";
    state.session.activeTurnId = "turn-live";
    const dispatch = vi.fn<(action: AppAction) => void>();

    renderHook(() =>
      useSessionController({
        state,
        dispatch,
        ready: true,
      }),
    );

    if (!notificationHandler) {
      throw new Error("Notification handler was not registered");
    }

    act(() => {
      notificationHandler?.({
        method: "item/plan/delta",
        params: {
          threadId: "thread-old",
          turnId: "turn-old",
          itemId: "item-1",
          delta: "stale",
        },
      } as unknown as AppServerNotification);
    });

    const actions = dispatch.mock.calls.map(([action]) => action);
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe("log/add");
    if (actions[0].type !== "log/add") {
      throw new Error("Expected log/add for rejected orphan payload");
    }
    expect(actions[0].entry.label).toBe("Ingress notification dropped");
    expect(actions[0].entry.detail).toContain("reason=orphan");
    expect(actions.find((action) => action.type === "session/turn/planDelta")).toBeUndefined();
  });

  it("refreshes account state after successful browser login completion", async () => {
    const state = createInitialState();
    const dispatch = vi.fn<(action: AppAction) => void>();

    renderHook(() =>
      useSessionController({
        state,
        dispatch,
        ready: true,
      }),
    );

    if (!notificationHandler) {
      throw new Error("Notification handler was not registered");
    }

    await act(async () => {
      notificationHandler?.({
        method: "account/login/completed",
        params: {
          loginId: "login-1",
          success: true,
          error: null,
        },
      } as unknown as AppServerNotification);
      await Promise.resolve();
      await Promise.resolve();
    });

    const actionTypes = dispatch.mock.calls.map(([action]) => action.type);
    expect(actionTypes).toContain("settings/account/login/completed");
    expect(actionTypes).toContain("settings/account/load/start");
    expect(actionTypes).toContain("settings/account/load/success");
    expect(actionTypes).toContain("settings/account/rateLimits/load/start");
    expect(actionTypes).toContain("settings/account/rateLimits/load/success");
  });
});

