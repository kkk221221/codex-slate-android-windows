import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useThreadLifecycle } from "../session/useThreadLifecycle";

describe("useThreadLifecycle hydrateThread", () => {
  it("skips includeTurns hydration for ephemeral threads", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-ephemeral";
    state.session.selectedThreadId = "thread-ephemeral";
    state.session.threads = [
      {
        id: "thread-ephemeral",
        preview: "preview",
        name: "ephemeral",
        modelProvider: "ollama",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: true,
      },
    ];

    const readThread = vi.fn();
    window.codex = {
      readThread,
    } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.hydrateThread("thread-ephemeral");
    });

    expect(readThread).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/error" }),
    );
  });

  it("hydrates persisted threads with includeTurns enabled", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-persisted";
    state.session.selectedThreadId = "thread-persisted";
    state.session.threads = [
      {
        id: "thread-persisted",
        preview: "preview",
        name: "persisted",
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: false,
      },
    ];

    const readThread = vi.fn(async () => ({
      thread: {
        id: "thread-persisted",
        preview: "preview",
        name: "persisted",
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: false,
        path: null,
        cliVersion: "0.1.0",
        source: "appServer",
        agentNickname: null,
        agentRole: null,
        gitInfo: null,
        turns: [],
      },
    }));
    window.codex = {
      readThread,
    } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.hydrateThread("thread-persisted");
    });

    expect(readThread).toHaveBeenCalledWith({
      threadId: "thread-persisted",
      includeTurns: true,
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session/thread/hydrate",
        threadId: "thread-persisted",
      }),
    );
  });

  it("suppresses includeTurns errors for persistent threads that are not materialized yet", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-pending";
    state.session.selectedThreadId = "thread-pending";
    state.session.threads = [
      {
        id: "thread-pending",
        preview: "",
        name: "pending",
        modelProvider: "openai",
        cwd: "C:/Users/kkk/Desktop/11",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: false,
      },
    ];

    const readThread = vi.fn(async () => {
      throw new Error(
        'app-server error response for id=9: {"code":-32600,"message":"thread thread-pending is not materialized yet; includeTurns is unavailable before first user message"}',
      );
    });
    window.codex = {
      readThread,
    } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.hydrateThread("thread-pending");
    });

    expect(readThread).toHaveBeenCalledWith({
      threadId: "thread-pending",
      includeTurns: true,
    });
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/error" }),
    );
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/thread/hydrate" }),
    );
  });
});
