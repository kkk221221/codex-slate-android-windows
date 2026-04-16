import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useThreadLifecycle } from "../session/useThreadLifecycle";

describe("useThreadLifecycle startNewThreadNow", () => {
  it("creates a new thread immediately and resets active session view", async () => {
    const state = createInitialState();
    state.settings.config = {
      desktop: {
        embedded_browser: {
          enabled: true,
        },
      },
    } as typeof state.settings.config;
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
          id: "project-new",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-new",
      threadProjectIdsByThreadId: {},
    }));
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-new",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-new",
      threadProjectIdsByThreadId: { "thread-new": "project-new" },
    }));

    window.codex = {
      startThread,
      createWorkspaceProject,
      assignThreadWorkspaceProject,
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
    expect(startThread).toHaveBeenCalledWith(
      expect.objectContaining({
        dynamicTools: expect.arrayContaining([
          expect.objectContaining({ name: "desktop.execCommand" }),
          expect.objectContaining({ name: "embedded_browser" }),
        ]),
      }),
    );
    expect(createWorkspaceProject).toHaveBeenCalledWith({
      rootPath: "D:/github/codex",
      name: null,
    });
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-new",
      projectId: "project-new",
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "session/thread/upsert" }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: "session/newThread/reset",
      threadId: "thread-new",
    });
  });

  it("passes a selected cwd when creating a new thread for a chosen directory", async () => {
    const state = createInitialState();
    const dispatch = vi.fn<(action: AppAction) => void>();

    const startThread = vi.fn(async () => ({
      thread: {
        id: "thread-dir",
        preview: "workspace",
        name: null,
        modelProvider: "openai",
        cwd: "D:/github/other-repo",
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
          id: "project-dir",
          name: "other-repo",
          roots: ["D:/github/other-repo"],
          primaryRoot: "D:/github/other-repo",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-dir",
      threadProjectIdsByThreadId: {},
    }));
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: [
        {
          id: "project-dir",
          name: "other-repo",
          roots: ["D:/github/other-repo"],
          primaryRoot: "D:/github/other-repo",
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      selectedProjectId: "project-dir",
      threadProjectIdsByThreadId: { "thread-dir": "project-dir" },
    }));

    window.codex = {
      startThread,
      createWorkspaceProject,
      assignThreadWorkspaceProject,
    } as unknown as Window["codex"];

    const hook = renderHook(() =>
      useThreadLifecycle({
        state,
        dispatch,
        ready: true,
      }),
    );

    await act(async () => {
      await hook.result.current.startNewThreadNow("D:/github/other-repo");
    });

    expect(startThread).toHaveBeenCalledWith(
      expect.objectContaining({
        cwd: "D:/github/other-repo",
      }),
    );
    expect(createWorkspaceProject).toHaveBeenCalledWith({
      rootPath: "D:/github/other-repo",
      name: null,
    });
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-dir",
      projectId: "project-dir",
    });
  });

  it("uses the selected project primary root and persists the thread assignment", async () => {
    const baseState = createInitialState();
    const state = {
      ...baseState,
      session: {
        ...baseState.session,
        projects: [
          {
            id: "project-1",
            name: "codex",
            roots: ["D:/github/codex", "D:/github/codex/core"],
            primaryRoot: "D:/github/codex/core",
            createdAt: 1,
            updatedAt: 2,
          },
        ],
        selectedProjectId: "project-1",
      },
    };
    const dispatch = vi.fn<(action: AppAction) => void>();

    const startThread = vi.fn(async () => ({
      thread: {
        id: "thread-project",
        preview: "workspace",
        name: null,
        modelProvider: "openai",
        cwd: "D:/github/codex/core",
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
    const assignThreadWorkspaceProject = vi.fn(async () => ({
      projects: state.session.projects,
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-project": "project-1" },
    }));

    window.codex = {
      startThread,
      assignThreadWorkspaceProject,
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

    expect(startThread).toHaveBeenCalledWith(
      expect.objectContaining({
        cwd: "D:/github/codex/core",
      }),
    );
    expect(assignThreadWorkspaceProject).toHaveBeenCalledWith({
      threadId: "thread-project",
      projectId: "project-1",
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "session/project/threadAssignment",
      threadId: "thread-project",
      projectId: "project-1",
    });
  });
});
