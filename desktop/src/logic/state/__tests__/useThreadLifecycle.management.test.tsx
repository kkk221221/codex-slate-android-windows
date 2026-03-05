import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useThreadLifecycle } from "../session/useThreadLifecycle";

describe("useThreadLifecycle management actions", () => {
  it("renames selected thread and updates local state optimistically", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-1";
    state.session.selectedThreadId = "thread-1";
    state.session.threads = [
      {
        id: "thread-1",
        preview: "preview",
        name: "old name",
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: true,
      },
    ];

    const setThreadName = vi.fn(async () => ({}));
    window.codex = {
      setThreadName,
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
      await hook.result.current.renameSelectedThread("new name");
    });

    expect(setThreadName).toHaveBeenCalledWith({
      threadId: "thread-1",
      name: "new name",
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "session/thread/name",
      threadId: "thread-1",
      name: "new name",
    });
  });

  it("fails closed on empty thread name", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-1";
    state.session.selectedThreadId = "thread-1";

    const setThreadName = vi.fn(async () => ({}));
    window.codex = {
      setThreadName,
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
      await hook.result.current.renameSelectedThread("   ");
    });

    expect(setThreadName).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({
      type: "session/error",
      threadId: "thread-1",
      error: "Thread name cannot be empty.",
    });
  });

  it("starts compaction for selected thread", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-1";
    state.session.selectedThreadId = "thread-1";

    const startThreadCompaction = vi.fn(async () => ({}));
    window.codex = {
      startThreadCompaction,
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
      await hook.result.current.compactSelectedThread();
    });

    expect(startThreadCompaction).toHaveBeenCalledWith({
      threadId: "thread-1",
    });
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/error" }),
    );
  });
});

