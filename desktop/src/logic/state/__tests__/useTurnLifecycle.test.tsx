import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useTurnLifecycle } from "../session/useTurnLifecycle";

describe("useTurnLifecycle", () => {
  it("starts a thread with dynamicTools before turn/start when no active thread exists", async () => {
    const state = createInitialState();
    state.session.promptDraft = "hello dynamic tool";
    state.session.threadId = null;
    state.session.running = false;

    const startThreadMock = vi.fn(async () => ({
      thread: {
        id: "thread-1",
        preview: "hello",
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
    const requestMock = vi.fn(async (method: string) => {
      if (method === "turn/start") {
        return {
          turn: {
            id: "turn-1",
            status: "inProgress",
            error: null,
            items: [],
          },
        };
      }
      throw new Error(`unexpected request method ${method}`);
    });

    window.codex = {
      startThread: startThreadMock,
      request: requestMock,
    } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useTurnLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.runTurn();
    });

    expect(startThreadMock).toHaveBeenCalledTimes(1);
    expect(startThreadMock).toHaveBeenCalledWith(
      expect.objectContaining({
        ephemeral: true,
        dynamicTools: expect.arrayContaining([
          expect.objectContaining({ name: "desktop.execCommand" }),
          expect.objectContaining({ name: "desktop.openExternal" }),
          expect.objectContaining({ name: "desktop.echo" }),
        ]),
      }),
    );
    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-1",
      }),
    );
  });

  it("passes turn/start override fields when session startDraft is set", async () => {
    const state = createInitialState();
    state.session.promptDraft = "hello override";
    state.session.threadId = "thread-live";
    state.session.running = false;
    state.session.startDraft.model = "anthropic:claude-sonnet-4-5";
    state.session.startDraft.cwd = "C:/Users/kkk/Desktop/11";
    state.session.startDraft.effort = "high";
    state.session.startDraft.summary = "detailed";
    state.session.startDraft.personality = "pragmatic";
    state.session.startDraft.outputSchema = {
      type: "object",
      properties: {
        answer: { type: "string" },
      },
      required: ["answer"],
    };
    state.session.startDraft.collaborationMode = {
      mode: "plan",
      settings: {
        model: "anthropic:claude-sonnet-4-5",
        reasoning_effort: "medium",
        developer_instructions: null,
      },
    };
    state.session.startDraft.approvalPolicy = "on-request";
    state.session.startDraft.sandboxPolicy = { type: "dangerFullAccess" };

    const requestMock = vi.fn(async (method: string) => {
      if (method === "turn/start") {
        return {
          turn: {
            id: "turn-2",
            status: "inProgress",
            error: null,
            items: [],
          },
        };
      }
      throw new Error(`unexpected request method ${method}`);
    });

    window.codex = {
      request: requestMock,
    } as unknown as Window["codex"];

    const dispatch = vi.fn<(action: AppAction) => void>();
    const hook = renderHook(() =>
      useTurnLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.runTurn();
    });

    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-live",
        model: "anthropic:claude-sonnet-4-5",
        cwd: "C:/Users/kkk/Desktop/11",
        effort: "high",
        summary: "detailed",
        personality: "pragmatic",
        outputSchema: expect.objectContaining({
          type: "object",
        }),
        collaborationMode: expect.objectContaining({ mode: "plan" }),
        approvalPolicy: "on-request",
        sandboxPolicy: { type: "dangerFullAccess" },
      }),
    );
  });
});

