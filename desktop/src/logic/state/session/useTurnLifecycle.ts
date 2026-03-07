import { useCallback } from "react";
import type { Thread } from "../../../protocol/v2/Thread";
import { parseErrorMessage } from "../eventFlow";
import type { AppAction, AppState, ThreadListEntry } from "../appTypes";
import { DEFAULT_DYNAMIC_TOOLS } from "./dynamicTools";
import { resolvePreferredProjectRoot, resolveThreadProjectId } from "./workspaceProjects";

export interface UseTurnLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface TurnLifecycleApi {
  runTurn: () => Promise<void>;
  interruptTurn: () => Promise<void>;
  steerTurn: () => Promise<void>;
}

function toThreadListEntry(thread: Thread): ThreadListEntry {
  return {
    id: thread.id,
    preview: thread.preview,
    name: thread.name,
    modelProvider: thread.modelProvider,
    cwd: thread.cwd,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    status: thread.status,
    archived: false,
    ephemeral: thread.ephemeral,
  };
}

function asUserText(text: string) {
  return {
    type: "text" as const,
    text,
    text_elements: [],
  };
}

function isMissingThreadError(message: string): boolean {
  return /thread not found:/i.test(message);
}

export function useTurnLifecycle({
  state,
  dispatch,
  ready,
}: UseTurnLifecycleParams): TurnLifecycleApi {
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

  const runTurn = useCallback(async () => {
    if (!ready || state.session.running) {
      return;
    }

    const prompt = state.session.promptDraft.trim();
    if (!prompt) {
      return;
    }

    let threadId = state.session.threadId;
    const buildTurnStartParams = (resolvedThreadId: string) => ({
      threadId: resolvedThreadId,
      input: [asUserText(prompt)],
      ...(state.session.startDraft.cwd !== null ? { cwd: state.session.startDraft.cwd } : {}),
      ...(state.session.startDraft.model !== null ? { model: state.session.startDraft.model } : {}),
      ...(state.session.startDraft.effort !== null ? { effort: state.session.startDraft.effort } : {}),
      ...(state.session.startDraft.summary !== null ? { summary: state.session.startDraft.summary } : {}),
      ...(state.session.startDraft.personality !== null
        ? { personality: state.session.startDraft.personality }
        : {}),
      ...(state.session.startDraft.outputSchema !== null
        ? { outputSchema: state.session.startDraft.outputSchema }
        : {}),
      ...(state.session.startDraft.collaborationMode !== null
        ? { collaborationMode: state.session.startDraft.collaborationMode }
        : {}),
      ...(state.session.startDraft.approvalPolicy !== null
        ? { approvalPolicy: state.session.startDraft.approvalPolicy }
        : {}),
      ...(state.session.startDraft.sandboxPolicy !== null
        ? { sandboxPolicy: state.session.startDraft.sandboxPolicy }
        : {}),
    });
    const startPersistentThread = async () => {
      const projectRoot = resolvePreferredProjectRoot(
        state.session.projects,
        state.session.selectedProjectId,
      );
      const response = await window.codex.startThread({
        ...(projectRoot ? { cwd: projectRoot } : {}),
        ephemeral: false,
        experimentalRawEvents: false,
        persistExtendedHistory: true,
        dynamicTools: DEFAULT_DYNAMIC_TOOLS,
      });
      await ensureThreadWorkspaceProject(toThreadListEntry(response.thread));
      dispatch({
        type: "session/thread/upsert",
        thread: toThreadListEntry(response.thread),
      });
      dispatch({
        type: "session/newThread/reset",
        threadId: response.thread.id,
      });
      return response.thread.id;
    };

    try {
      if (!threadId) {
        threadId = await startPersistentThread();
      }

      const turnResponse = await window.codex.request("turn/start", buildTurnStartParams(threadId));

      dispatch({
        type: "session/turn/start",
        threadId,
        turnId: turnResponse.turn.id,
        prompt,
      });
    } catch (error) {
      const parsed = parseErrorMessage(error);
      if (threadId && isMissingThreadError(parsed)) {
        dispatch({ type: "session/thread/closed", threadId });
        try {
          const replacementThreadId = await startPersistentThread();
          const retryTurnResponse = await window.codex.request(
            "turn/start",
            buildTurnStartParams(replacementThreadId),
          );
          dispatch({
            type: "session/turn/start",
            threadId: replacementThreadId,
            turnId: retryTurnResponse.turn.id,
            prompt,
          });
          return;
        } catch (retryError) {
          dispatch({
            type: "session/error",
            threadId: undefined,
            error: parseErrorMessage(retryError),
          });
          return;
        }
      }
      dispatch({
        type: "session/error",
        threadId: threadId ?? undefined,
        error: parsed,
      });
    }
  }, [
    dispatch,
    ready,
    state.session.promptDraft,
    state.session.running,
    state.session.startDraft.approvalPolicy,
    state.session.startDraft.collaborationMode,
    state.session.startDraft.cwd,
    state.session.startDraft.effort,
    state.session.startDraft.outputSchema,
    state.session.startDraft.personality,
    state.session.startDraft.summary,
    state.session.startDraft.model,
    state.session.startDraft.sandboxPolicy,
    state.session.selectedProjectId,
    state.session.projects,
    state.session.threadProjectIdsByThreadId,
    state.session.threadId,
    ensureThreadWorkspaceProject,
  ]);

  const interruptTurn = useCallback(async () => {
    const threadId = state.session.threadId;
    const turnId = state.session.activeTurnId;
    if (!ready || !threadId || !turnId) {
      return;
    }
    dispatch({ type: "session/interrupt/start" });
    try {
      await window.codex.interruptTurn({ threadId, turnId });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId,
        error: parseErrorMessage(error),
      });
    } finally {
      dispatch({ type: "session/interrupt/end" });
    }
  }, [dispatch, ready, state.session.activeTurnId, state.session.threadId]);

  const steerTurn = useCallback(async () => {
    const threadId = state.session.threadId;
    const turnId = state.session.activeTurnId;
    const steerText = state.session.steerDraft.trim();
    if (!ready || !threadId || !turnId || !steerText) {
      return;
    }
    dispatch({ type: "session/steer/start" });
    try {
      await window.codex.steerTurn({
        threadId,
        expectedTurnId: turnId,
        input: [asUserText(steerText)],
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId,
        error: parseErrorMessage(error),
      });
    } finally {
      dispatch({ type: "session/steer/end" });
    }
  }, [
    dispatch,
    ready,
    state.session.activeTurnId,
    state.session.steerDraft,
    state.session.threadId,
  ]);

  return {
    runTurn,
    interruptTurn,
    steerTurn,
  };
}
