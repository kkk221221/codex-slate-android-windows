import { useCallback } from "react";
import type { Thread } from "../../../protocol/v2/Thread";
import { parseErrorMessage } from "../eventFlow";
import { hydrateFromTurns } from "./sessionModel";
import type { AppAction, AppState, ThreadListEntry } from "../appTypes";
import { DEFAULT_DYNAMIC_TOOLS } from "./dynamicTools";
import { resolvePreferredProjectRoot, resolveThreadProjectId } from "./workspaceProjects";

export interface UseThreadLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface ThreadLifecycleApi {
  loadThreads: (options?: { includeArchived?: boolean }) => Promise<void>;
  loadWorkspaceProjects: () => Promise<void>;
  selectWorkspaceProject: (projectId: string | null) => Promise<void>;
  createWorkspaceProjectFromDirectory: (rootPath: string, name?: string | null) => Promise<void>;
  renameWorkspaceProject: (projectId: string, name: string) => Promise<void>;
  addDirectoryToSelectedProject: (rootPath: string) => Promise<void>;
  removeWorkspaceProjectRoot: (projectId: string, rootPath: string) => Promise<void>;
  setWorkspaceProjectPrimaryRoot: (projectId: string, rootPath: string) => Promise<void>;
  startNewThreadNow: (cwd?: string | null) => Promise<void>;
  renameSelectedThread: (name: string) => Promise<void>;
  compactSelectedThread: () => Promise<void>;
  hydrateThread: (threadId?: string | null) => Promise<void>;
  resumeSelectedThread: () => Promise<void>;
  forkSelectedThread: () => Promise<void>;
  archiveSelectedThread: () => Promise<void>;
  unarchiveSelectedThread: () => Promise<void>;
  rollbackSelectedThread: () => Promise<void>;
}

function toThreadListEntry(thread: Thread, archived: boolean): ThreadListEntry {
  return {
    id: thread.id,
    preview: thread.preview,
    name: thread.name,
    modelProvider: thread.modelProvider,
    cwd: thread.cwd,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    status: thread.status,
    archived,
    ephemeral: thread.ephemeral,
  };
}

function mergeThreads(items: ThreadListEntry[]): ThreadListEntry[] {
  const map = new Map<string, ThreadListEntry>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

function resolveArchivedFromState(
  state: AppState,
  threadId: string,
  fallback = false,
): boolean {
  return state.session.threads.find((thread) => thread.id === threadId)?.archived ?? fallback;
}

function asPositiveInt(value: string, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

function isUnmaterializedThreadIncludeTurnsError(message: string): boolean {
  return /includeTurns is unavailable before first user message/i.test(message);
}

export function useThreadLifecycle({
  state,
  dispatch,
  ready,
}: UseThreadLifecycleParams): ThreadLifecycleApi {
  const ensureThreadWorkspaceProject = useCallback(
    async (thread: ThreadListEntry): Promise<string | null> => {
      if (typeof window.codex.assignThreadWorkspaceProject !== "function") {
        return resolveThreadProjectId(
          thread,
          state.session.projects,
          state.session.threadProjectIdsByThreadId,
        );
      }

      let projects = state.session.projects;
      let threadProjectIdsByThreadId = state.session.threadProjectIdsByThreadId;
      let projectId =
        state.session.selectedProjectId ??
        resolveThreadProjectId(thread, projects, threadProjectIdsByThreadId);

      if (!projectId && thread.cwd.trim() && typeof window.codex.createWorkspaceProject === "function") {
        const snapshot = await window.codex.createWorkspaceProject({ rootPath: thread.cwd, name: null });
        projects = snapshot.projects;
        threadProjectIdsByThreadId = snapshot.threadProjectIdsByThreadId;
        dispatch({
          type: "session/projects/load/success",
          projects: snapshot.projects,
          selectedProjectId: snapshot.selectedProjectId,
          threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
        });
        projectId = resolveThreadProjectId(thread, projects, threadProjectIdsByThreadId);
      }

      if (!projectId) {
        return null;
      }

      await window.codex.assignThreadWorkspaceProject({
        threadId: thread.id,
        projectId,
      });
      dispatch({
        type: "session/project/threadAssignment",
        threadId: thread.id,
        projectId,
      });
      return projectId;
    },
    [
      dispatch,
      state.session.projects,
      state.session.selectedProjectId,
      state.session.threadProjectIdsByThreadId,
    ],
  );

  const fetchThreadPages = useCallback(
    async (archived: boolean): Promise<ThreadListEntry[]> => {
      const threads: ThreadListEntry[] = [];
      let cursor: string | null = null;

      do {
        const response = await window.codex.listThreads({
          archived,
          cursor,
          sortKey: "updated_at",
          limit: 50,
        });
        threads.push(...response.data.map((thread) => toThreadListEntry(thread, archived)));
        cursor = response.nextCursor;
      } while (cursor);

      return threads;
    },
    [],
  );

  const loadThreads = useCallback(
    async (options?: { includeArchived?: boolean }) => {
      if (!ready) {
        return;
      }
      dispatch({ type: "session/threads/load/start" });
      try {
        const includeArchived = options?.includeArchived ?? state.session.showArchivedThreads;
        const activeThreads = await fetchThreadPages(false);
        const archivedThreads = includeArchived
          ? await fetchThreadPages(true)
          : [];
        const fetchedThreads = mergeThreads([...activeThreads, ...archivedThreads]);
        const currentThreadIdsToKeep = new Set(
          [state.session.threadId, state.session.selectedThreadId].filter(
            (threadId): threadId is string => typeof threadId === "string" && threadId.length > 0,
          ),
        );
        const localThreadsToKeep = state.session.threads.filter(
          (thread) =>
            currentThreadIdsToKeep.has(thread.id) &&
            !fetchedThreads.some((candidate) => candidate.id === thread.id),
        );
        const threads = mergeThreads([...fetchedThreads, ...localThreadsToKeep]);
        dispatch({
          type: "session/threads/load/success",
          threads,
        });
      } catch (error) {
        dispatch({
          type: "session/threads/load/error",
          error: parseErrorMessage(error),
        });
      }
    },
    [
      dispatch,
      fetchThreadPages,
      ready,
      state.session.selectedThreadId,
      state.session.showArchivedThreads,
      state.session.threadId,
      state.session.threads,
    ],
  );

  const loadWorkspaceProjects = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "session/projects/load/start" });
    try {
      const snapshot = await window.codex.listWorkspaceProjects();
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/projects/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const selectWorkspaceProject = useCallback(async (projectId: string | null) => {
    if (!ready) {
      return;
    }
    try {
      const snapshot = await window.codex.selectWorkspaceProject({ projectId });
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const createWorkspaceProjectFromDirectory = useCallback(async (rootPath: string, name?: string | null) => {
    if (!ready) {
      return;
    }
    try {
      const snapshot = await window.codex.createWorkspaceProject({ rootPath, name: name ?? null });
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const renameWorkspaceProject = useCallback(async (projectId: string, name: string) => {
    if (!ready) {
      return;
    }
    try {
      const snapshot = await window.codex.renameWorkspaceProject({ projectId, name });
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const addDirectoryToSelectedProject = useCallback(async (rootPath: string) => {
    await createWorkspaceProjectFromDirectory(rootPath);
  }, [createWorkspaceProjectFromDirectory]);

  const removeWorkspaceProjectRoot = useCallback(async (projectId: string, rootPath: string) => {
    if (!ready) {
      return;
    }
    try {
      const snapshot = await window.codex.removeWorkspaceProjectRoot({ projectId, rootPath });
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const setWorkspaceProjectPrimaryRoot = useCallback(async (projectId: string, rootPath: string) => {
    if (!ready) {
      return;
    }
    try {
      const snapshot = await window.codex.setWorkspaceProjectPrimaryRoot({ projectId, rootPath });
      dispatch({
        type: "session/projects/load/success",
        projects: snapshot.projects,
        selectedProjectId: snapshot.selectedProjectId,
        threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const startNewThreadNow = useCallback(async (cwd?: string | null) => {
    if (!ready) {
      return;
    }
    try {
      const selectedProjectRoot = resolvePreferredProjectRoot(
        state.session.projects,
        state.session.selectedProjectId,
      );
      const effectiveCwd = cwd && cwd.trim() ? cwd.trim() : selectedProjectRoot;
      const response = await window.codex.startThread({
        ...(effectiveCwd ? { cwd: effectiveCwd } : {}),
        ephemeral: false,
        experimentalRawEvents: false,
        persistExtendedHistory: true,
        dynamicTools: DEFAULT_DYNAMIC_TOOLS,
      });
      await ensureThreadWorkspaceProject(toThreadListEntry(response.thread, false));
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(response.thread, false),
      });
      dispatch({
        type: "session/newThread/reset",
        threadId: response.thread.id,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ensureThreadWorkspaceProject, ready, state.session.projects, state.session.selectedProjectId]);

  const renameSelectedThread = useCallback(async (name: string) => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: "Thread name cannot be empty.",
      });
      return;
    }
    try {
      await window.codex.setThreadName({
        threadId: selectedThreadId,
        name: trimmedName,
      });
      // Optimistically reflect rename; server notification keeps this authoritative.
      dispatch({
        type: "session/thread/name",
        threadId: selectedThreadId,
        name: trimmedName,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.session.selectedThreadId, state.session.threadId]);

  const compactSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      await window.codex.startThreadCompaction({
        threadId: selectedThreadId,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.session.selectedThreadId, state.session.threadId]);

  const hydrateThread = useCallback(
    async (threadId = state.session.selectedThreadId ?? state.session.threadId) => {
      if (!ready || !threadId) {
        return;
      }
      const thread = state.session.threads.find((candidate) => candidate.id === threadId) ?? null;
      if (thread?.ephemeral) {
        return;
      }
      try {
        const response = await window.codex.readThread({
          threadId,
          includeTurns: true,
        });
        const hydrated = hydrateFromTurns(response.thread.id, response.thread.turns);
        dispatch({
          type: "session/thread/upsert",
          thread: toThreadListEntry(
            response.thread,
            resolveArchivedFromState(state, response.thread.id),
          ),
        });
        dispatch({
          type: "session/thread/hydrate",
          threadId: response.thread.id,
          transcript: hydrated.transcript,
          toolEvents: hydrated.toolEvents,
          toolItems: hydrated.toolItems,
        });
      } catch (error) {
        const parsed = parseErrorMessage(error);
        if (isUnmaterializedThreadIncludeTurnsError(parsed)) {
          return;
        }
        dispatch({
          type: "session/error",
          threadId,
          error: parsed,
        });
      }
    },
    [dispatch, ready, state],
  );

  const resumeSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      const response = await window.codex.resumeThread({
        threadId: selectedThreadId,
        persistExtendedHistory: true,
      });
      const hydrated = hydrateFromTurns(response.thread.id, response.thread.turns);
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(
          response.thread,
          resolveArchivedFromState(state, response.thread.id),
        ),
      });
      dispatch({
        type: "session/thread/hydrate",
        threadId: response.thread.id,
        transcript: hydrated.transcript,
        toolEvents: hydrated.toolEvents,
        toolItems: hydrated.toolItems,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state]);

  const forkSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      const response = await window.codex.forkThread({
        threadId: selectedThreadId,
        persistExtendedHistory: true,
      });
      await ensureThreadWorkspaceProject(toThreadListEntry(response.thread, false));
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(response.thread, false),
      });
      dispatch({
        type: "session/thread",
        threadId: response.thread.id,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ensureThreadWorkspaceProject, ready, state.session.selectedThreadId, state.session.threadId]);

  const archiveSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      await window.codex.archiveThread({ threadId: selectedThreadId });
      dispatch({
        type: "session/thread/archiveState",
        threadId: selectedThreadId,
        archived: true,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.session.selectedThreadId, state.session.threadId]);

  const unarchiveSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      const response = await window.codex.unarchiveThread({ threadId: selectedThreadId });
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(response.thread, false),
      });
      dispatch({
        type: "session/thread/archiveState",
        threadId: selectedThreadId,
        archived: false,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.session.selectedThreadId, state.session.threadId]);

  const rollbackSelectedThread = useCallback(async () => {
    const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
    if (!ready || !selectedThreadId) {
      return;
    }
    try {
      const response = await window.codex.rollbackThread({
        threadId: selectedThreadId,
        numTurns: asPositiveInt(state.session.rollbackDraft, 1),
      });
      const hydrated = hydrateFromTurns(response.thread.id, response.thread.turns);
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(
          response.thread,
          resolveArchivedFromState(state, response.thread.id),
        ),
      });
      dispatch({
        type: "session/thread/hydrate",
        threadId: response.thread.id,
        transcript: hydrated.transcript,
        toolEvents: hydrated.toolEvents,
        toolItems: hydrated.toolItems,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId: selectedThreadId,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state]);

  return {
    loadThreads,
    loadWorkspaceProjects,
    selectWorkspaceProject,
    createWorkspaceProjectFromDirectory,
    renameWorkspaceProject,
    addDirectoryToSelectedProject,
    removeWorkspaceProjectRoot,
    setWorkspaceProjectPrimaryRoot,
    startNewThreadNow,
    renameSelectedThread,
    compactSelectedThread,
    hydrateThread,
    resumeSelectedThread,
    forkSelectedThread,
    archiveSelectedThread,
    unarchiveSelectedThread,
    rollbackSelectedThread,
  };
}
