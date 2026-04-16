import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useTurnLifecycle } from "../session/useTurnLifecycle";

describe("useTurnLifecycle", () => {
  it("starts a thread with dynamicTools before turn/start when no active thread exists", async () => {
    const state = createInitialState();
    state.settings.config = {
      desktop: {
        embedded_browser: {
          enabled: true,
        },
      },
    } as typeof state.settings.config;
    state.session.promptDraft = "hello dynamic tool";
    state.session.threadId = null;
    state.session.running = false;
    state.session.projects = [
      {
        id: "project-1",
        name: "codex",
        roots: ["D:/github/codex", "D:/github/codex/core"],
        primaryRoot: "D:/github/codex/core",
        createdAt: 1,
        updatedAt: 2,
      },
    ];
    state.session.selectedProjectId = "project-1";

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
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: state.session.projects,
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-1": "project-1" },
    }));

    window.codex = {
      startThread: startThreadMock,
      request: requestMock,
      assignThreadWorkspaceProject,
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
        cwd: "D:/github/codex/core",
        ephemeral: false,
        dynamicTools: expect.arrayContaining([
          expect.objectContaining({ name: "desktop.execCommand" }),
          expect.objectContaining({ name: "desktop.openExternal" }),
          expect.objectContaining({ name: "desktop.echo" }),
          expect.objectContaining({ name: "embedded_browser" }),
        ]),
      }),
    );
    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-1",
      }),
    );
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-1",
      projectId: "project-1",
    });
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

  it("uses the selected existing thread before creating a replacement thread", async () => {
    const state = createInitialState();
    state.session.promptDraft = "send to selected thread";
    state.session.threadId = null;
    state.session.selectedThreadId = "thread-selected";
    state.session.running = false;

    const startThreadMock = vi.fn();
    const requestMock = vi.fn(async (method: string, params: { threadId: string }) => {
      if (method === "turn/start") {
        return {
          turn: {
            id: "turn-selected",
            status: "inProgress",
            error: null,
            items: [],
          },
        };
      }
      throw new Error(`unexpected request method ${method} for ${params.threadId}`);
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

    expect(startThreadMock).not.toHaveBeenCalled();
    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-selected",
      }),
    );
  });

  it("can start execution with an explicit prompt and override collaboration mode", async () => {
    const state = createInitialState();
    state.session.promptDraft = "stale draft";
    state.session.threadId = "thread-live";
    state.session.running = false;
    state.session.startDraft.model = "openai:gpt-5.3-codex";
    state.session.startDraft.collaborationMode = {
      mode: "plan",
      settings: {
        model: "openai:gpt-5.3-codex",
        reasoning_effort: "medium",
        developer_instructions: null,
      },
    };
    const executionMode = {
      mode: "default" as const,
      settings: {
        model: "openai:gpt-5.3-codex",
        reasoning_effort: "medium" as const,
        developer_instructions: null,
      },
    };

    const requestMock = vi.fn(async (method: string) => {
      if (method === "turn/start") {
        return {
          turn: {
            id: "turn-execute",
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
      await hook.result.current.runTurnWithOverrides({
        prompt: "Approve and execute the proposed plan.",
        startDraftPatch: {
          collaborationMode: executionMode,
        },
      });
    });

    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-live",
        model: "openai:gpt-5.3-codex",
        collaborationMode: executionMode,
        input: [
          expect.objectContaining({
            text: "Approve and execute the proposed plan.",
          }),
        ],
      }),
    );
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session/turn/start",
        threadId: "thread-live",
        turnId: "turn-execute",
        prompt: "Approve and execute the proposed plan.",
      }),
    );
  });

  it("recovers by creating a fresh thread when turn/start reports thread not found", async () => {
    const state = createInitialState();
    state.session.promptDraft = "retry this";
    state.session.threadId = "thread-stale";
    state.session.selectedThreadId = "thread-stale";
    state.session.running = false;

    const startThreadMock = vi.fn(async () => ({
      thread: {
        id: "thread-replacement",
        preview: "retry this",
        name: null,
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 3,
        updatedAt: 4,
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
    const createWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-replacement",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-replacement",
      threadProjectIdsByThreadId: {},
    }));
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-replacement",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-replacement",
      threadProjectIdsByThreadId: { "thread-replacement": "project-replacement" },
    }));
    const requestMock = vi.fn(async (_method: string, params: { threadId: string }) => {
      if (params.threadId === "thread-stale") {
        throw new Error('app-server error response for id=29: {"code":-32600,"message":"thread not found: thread-stale"}');
      }
      return {
        turn: {
          id: "turn-retry",
          status: "inProgress",
          error: null,
          items: [],
        },
      };
    });

    window.codex = {
      startThread: startThreadMock,
      createWorkspaceProject,
      assignThreadWorkspaceProject,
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

    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      "turn/start",
      expect.objectContaining({ threadId: "thread-stale" }),
    );
    expect(startThreadMock).toHaveBeenCalledTimes(1);
    expect(createWorkspaceProject).toHaveBeenCalledWith({
      rootPath: "D:/github/codex",
      name: null,
    });
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-replacement",
      projectId: "project-replacement",
    });
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      "turn/start",
      expect.objectContaining({ threadId: "thread-replacement" }),
    );
    expect(dispatch).toHaveBeenCalledWith({ type: "session/thread/closed", threadId: "thread-stale" });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session/newThread/reset",
        threadId: "thread-replacement",
      }),
    );
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session/turn/start",
        threadId: "thread-replacement",
        turnId: "turn-retry",
        prompt: "retry this",
      }),
    );
  });

  it("auto-creates a directory group for a new thread when no selected directory exists", async () => {
    const state = createInitialState();
    state.session.promptDraft = "hello from scratch";
    state.session.threadId = null;
    state.session.running = false;

    const startThreadMock = vi.fn(async () => ({
      thread: {
        id: "thread-auto",
        preview: "hello",
        name: null,
        modelProvider: "openai",
        cwd: "D:/github/codex/codex-full",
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
    const createWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-auto",
          name: "codex-full",
          roots: ["D:/github/codex/codex-full"],
          primaryRoot: "D:/github/codex/codex-full",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-auto",
      threadProjectIdsByThreadId: {},
    }));
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-auto",
          name: "codex-full",
          roots: ["D:/github/codex/codex-full"],
          primaryRoot: "D:/github/codex/codex-full",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-auto",
      threadProjectIdsByThreadId: { "thread-auto": "project-auto" },
    }));
    const requestMock = vi.fn(async (method: string) => {
      if (method === "turn/start") {
        return {
          turn: {
            id: "turn-auto",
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
      createWorkspaceProject,
      assignThreadWorkspaceProject,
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

    expect(createWorkspaceProject).toHaveBeenCalledWith({
      rootPath: "D:/github/codex/codex-full",
      name: null,
    });
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-auto",
      projectId: "project-auto",
    });
    expect(requestMock).toHaveBeenCalledWith(
      "turn/start",
      expect.objectContaining({
        threadId: "thread-auto",
      }),
    );
  });
});

