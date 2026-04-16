import { useCallback } from "react";
import type { Thread } from "../../../protocol/v2/Thread";
import { parseErrorMessage } from "../eventFlow";
import type { AppAction, AppState, ThreadListEntry } from "../appTypes";
import { toThreadListEntryFromProtocol } from "../threadTime";
import { getDynamicToolsForConfig } from "./dynamicTools";
import { resolvePreferredProjectRoot, resolveThreadProjectId } from "./workspaceProjects";

export interface UseTurnLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface TurnLifecycleApi {
  runTurn: () => Promise<void>;
  runTurnWithOverrides: (options: {
    prompt: string;
    startDraftPatch?: Partial<AppState["session"]["startDraft"]>;
  }) => Promise<void>;
  interruptTurn: () => Promise<void>;
  steerTurn: () => Promise<void>;
}

function toThreadListEntry(thread: Thread): ThreadListEntry {
  return toThreadListEntryFromProtocol(thread, false);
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

  const runTurnWithOverrides = useCallback(async ({
    prompt: rawPrompt,
    startDraftPatch,
  }: {
    prompt: string;
    startDraftPatch?: Partial<AppState["session"]["startDraft"]>;
  }) => {
    if (!ready || state.session.running) {
      return;
    }

    const prompt = rawPrompt.trim();
    if (!prompt) {
      return;
    }

    const draft = {
      ...state.session.startDraft,
      ...startDraftPatch,
    };

    let threadId = state.session.selectedThreadId ?? state.session.threadId;
    const buildTurnStartParams = (resolvedThreadId: string) => ({
      threadId: resolvedThreadId,
      input: [asUserText(prompt)],
      ...(draft.cwd !== null ? { cwd: draft.cwd } : {}),
      ...(draft.model !== null ? { model: draft.model } : {}),
      ...(draft.effort !== null ? { effort: draft.effort } : {}),
      ...(draft.summary !== null ? { summary: draft.summary } : {}),
      ...(draft.personality !== null ? { personality: draft.personality } : {}),
      ...(draft.outputSchema !== null ? { outputSchema: draft.outputSchema } : {}),
      ...(draft.collaborationMode !== null ? { collaborationMode: draft.collaborationMode } : {}),
      ...(draft.approvalPolicy !== null ? { approvalPolicy: draft.approvalPolicy } : {}),
      ...(draft.sandboxPolicy !== null ? { sandboxPolicy: draft.sandboxPolicy } : {}),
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
        dynamicTools: getDynamicToolsForConfig(state.settings.config),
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
    state.session.projects,
    state.session.running,
    state.session.selectedProjectId,
    state.session.startDraft,
    state.session.selectedThreadId,
    state.session.threadId,
    state.settings.config,
    ensureThreadWorkspaceProject,
  ]);

  const runTurn = useCallback(async () => {
    await runTurnWithOverrides({
      prompt: state.session.promptDraft,
    });
  }, [
    state.session.promptDraft,
    runTurnWithOverrides,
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
    runTurnWithOverrides,
    interruptTurn,
    steerTurn,
  };
}
