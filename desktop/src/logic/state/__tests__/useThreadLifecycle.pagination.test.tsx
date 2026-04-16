import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useThreadLifecycle } from "../session/useThreadLifecycle";

function makeThread(id: string, updatedAt: number) {
  return {
    id,
    preview: `preview-${id}`,
    name: `name-${id}`,
    modelProvider: "openai",
    cwd: "D:/github/codex",
    createdAt: updatedAt - 10,
    updatedAt,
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
  };
}

describe("useThreadLifecycle pagination", () => {
  it("loads active threads via cursor pagination", async () => {
    const state = createInitialState();
    state.page = "settings";
    state.session.showArchivedThreads = false;

    const listThreads = vi
      .fn()
      .mockResolvedValueOnce({
        data: [makeThread("thread-1", 100)],
        nextCursor: "cursor-1",
      })
      .mockResolvedValueOnce({
        data: [makeThread("thread-2", 200)],
        nextCursor: null,
      });

    window.codex = { listThreads } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.loadThreads();
    });

    expect(listThreads).toHaveBeenCalledTimes(2);
    expect(listThreads).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ archived: false, cursor: null, sortKey: "updated_at", limit: 50 }),
    );
    expect(listThreads).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        archived: false,
        cursor: "cursor-1",
        sortKey: "updated_at",
        limit: 50,
      }),
    );

    const successAction = dispatch.mock.calls
      .map(([action]) => action)
      .find((action) => action.type === "session/threads/load/success");
    expect(successAction).toBeDefined();
    if (!successAction || successAction.type !== "session/threads/load/success") {
      throw new Error("Expected load success action");
    }
    expect(successAction.threads.map((item) => item.id)).toEqual(["thread-2", "thread-1"]);
  });

  it("loads archived pages when showArchivedThreads is enabled", async () => {
    const state = createInitialState();
    state.page = "settings";
    state.session.showArchivedThreads = true;

    const listThreads = vi
      .fn()
      .mockResolvedValueOnce({
        data: [makeThread("active-1", 100)],
        nextCursor: null,
      })
      .mockResolvedValueOnce({
        data: [makeThread("archived-1", 90)],
        nextCursor: null,
      });

    window.codex = { listThreads } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.loadThreads();
    });

    expect(listThreads).toHaveBeenCalledTimes(2);
    expect(listThreads).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ archived: false }),
    );
    expect(listThreads).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ archived: true }),
    );
  });

  it("keeps the current local thread when a refresh returns stale thread pages", async () => {
    const state = createInitialState();
    state.session.threadId = "thread-current";
    state.session.selectedThreadId = "thread-current";
    state.session.threads = [
      {
        id: "thread-current",
        preview: "current-preview",
        name: "Current thread",
        modelProvider: "openai",
        cwd: "\\\\?\\D:\\github\\codex\\codex-full\\11",
        createdAt: 900_000,
        updatedAt: 1_000_000,
        status: { type: "idle" },
        archived: false,
        ephemeral: true,
      },
    ];

    const listThreads = vi.fn().mockResolvedValue({
      data: [
        {
          ...makeThread("thread-existing", 500),
          cwd: "D:/github/codex",
        },
      ],
      nextCursor: null,
    });

    window.codex = {
      listThreads,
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
      await hook.result.current.loadThreads();
    });

    const successAction = dispatch.mock.calls
      .map(([action]) => action)
      .find((action) => action.type === "session/threads/load/success");
    expect(successAction).toBeDefined();
    if (!successAction || successAction.type !== "session/threads/load/success") {
      throw new Error("Expected load success action");
    }
    expect(successAction.threads.map((thread) => thread.id)).toEqual(["thread-current", "thread-existing"]);
  });
});

