import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useThreadLifecycle } from "../session/useThreadLifecycle";

describe("useThreadLifecycle startNewThreadNow", () => {
  it("creates a new thread immediately and resets active session view", async () => {
    const state = createInitialState();
    const dispatch = vi.fn<(action: AppAction) => void>();

    const startThread = vi.fn(async () => ({
      thread: {
        id: "thread-new",
        preview: "new",
        name: null,
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "idle" },
        archived: false,
        ephemeral: true,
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
      startThread,
    } as unknown as Window["codex"];

    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.startNewThreadNow();
    });

    expect(startThread).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/thread/upsert" }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: "session/newThread/reset",
      threadId: "thread-new",
    });
  });
});
