import { useCallback } from "react";
import type { Thread } from "../../../protocol/v2/Thread";
import { parseErrorMessage } from "../eventFlow";
import { hydrateFromTurns } from "./sessionModel";
import type { AppAction, AppState, ThreadListEntry } from "../appTypes";
import { DEFAULT_DYNAMIC_TOOLS } from "./dynamicTools";

export interface UseThreadLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface ThreadLifecycleApi {
  loadThreads: (options?: { includeArchived?: boolean }) => Promise<void>;
  startNewThreadNow: () => Promise<void>;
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

export function useThreadLifecycle({
  state,
  dispatch,
  ready,
}: UseThreadLifecycleParams): ThreadLifecycleApi {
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
        dispatch({
          type: "session/threads/load/success",
          threads: mergeThreads([...activeThreads, ...archivedThreads]),
        });
      } catch (error) {
        dispatch({
          type: "session/threads/load/error",
          error: parseErrorMessage(error),
        });
      }
    },
    [dispatch, fetchThreadPages, ready, state.session.showArchivedThreads],
  );

  const startNewThreadNow = useCallback(async () => {
    if (!ready) {
      return;
    }
    try {
      const response = await window.codex.startThread({
        ephemeral: true,
        experimentalRawEvents: false,
        persistExtendedHistory: true,
        dynamicTools: DEFAULT_DYNAMIC_TOOLS,
      });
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
  }, [dispatch, ready]);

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
        });
      } catch (error) {
        dispatch({
          type: "session/error",
          threadId,
          error: parseErrorMessage(error),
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
  }, [dispatch, ready, state.session.selectedThreadId, state.session.threadId]);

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
