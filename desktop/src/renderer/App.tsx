import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import type { CollaborationMode } from "../protocol/CollaborationMode";
import type { ReasoningEffort } from "../protocol/ReasoningEffort";
import {
  AppStoreProvider,
  parseErrorMessage,
  useAppStore,
  useSessionController,
} from "../logic";
import { SessionComposer } from "./components/session/SessionComposer";
import { SessionSidebar } from "./components/session/SessionSidebar";
import { SessionToolbar } from "./components/session/SessionToolbar";
import { SessionTranscript } from "./components/session/SessionTranscript";

const CLIENT_INFO = {
  name: "codex-full",
  title: "Codex Full",
  version: "0.1.0",
} as const;

const INIT_MAX_ATTEMPTS = 3;
const INIT_RETRY_DELAY_MS = 1_500;
const EFFORT_CYCLE: ReasoningEffort[] = ["minimal", "low", "medium", "high", "xhigh", "none"];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function extractDiffStats(value: unknown): { added: number; removed: number } {
  const record = asRecord(value);
  if (!record) {
    return { added: 0, removed: 0 };
  }
  const statsRecord = asRecord(record.localUncommittedDiffStats);
  if (!statsRecord) {
    return { added: 0, removed: 0 };
  }
  const rawAdded = statsRecord.linesAdded;
  const rawRemoved = statsRecord.linesRemoved;
  const added = typeof rawAdded === "number" && Number.isFinite(rawAdded) ? rawAdded : 0;
  const removed = typeof rawRemoved === "number" && Number.isFinite(rawRemoved) ? rawRemoved : 0;
  return { added, removed };
}

function modeLabel(mode: CollaborationMode | null): string {
  return mode?.mode === "plan" ? "Plan" : "Code";
}

function nextMode(current: CollaborationMode | null, model: string, effort: ReasoningEffort | null): CollaborationMode {
  const mode = current?.mode === "plan" ? "default" : "plan";
  return {
    mode,
    settings: {
      model,
      reasoning_effort: effort,
      developer_instructions: null,
    },
  };
}

function nextEffort(current: ReasoningEffort | null): ReasoningEffort {
  const base = current ?? "medium";
  const idx = EFFORT_CYCLE.indexOf(base);
  if (idx < 0) {
    return "medium";
  }
  return EFFORT_CYCLE[(idx + 1) % EFFORT_CYCLE.length] ?? "medium";
}

function SessionApp() {
  const { state, dispatch } = useAppStore();
  const ready = state.connection === "ready";
  const controller = useSessionController({ state, dispatch, ready });
  const mountedRef = useRef(false);
  const hydratedThreadRef = useRef<string | null>(null);
  const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;

  useEffect(() => {
    if (mountedRef.current) {
      return;
    }
    mountedRef.current = true;
    if (!window.codex?.initialize) {
      dispatch({ type: "init/error", error: "window.codex.initialize is unavailable" });
      return;
    }
    dispatch({ type: "init/start" });

    void (async () => {
      let lastError: unknown = null;
      for (let attempt = 1; attempt <= INIT_MAX_ATTEMPTS; attempt += 1) {
        try {
          await window.codex.initialize(CLIENT_INFO, {
            capabilities: { experimentalApi: true },
          });
          dispatch({ type: "init/success" });
          return;
        } catch (error) {
          lastError = error;
          if (attempt < INIT_MAX_ATTEMPTS) {
            await sleep(INIT_RETRY_DELAY_MS * attempt);
          }
        }
      }
      dispatch({
        type: "init/error",
        error: `Initialize failed after ${INIT_MAX_ATTEMPTS} attempts: ${parseErrorMessage(lastError)}`,
      });
    })();
  }, [dispatch]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    void controller.loadThreads({ includeArchived: state.session.showArchivedThreads });
  }, [controller, ready, state.session.showArchivedThreads]);

  useEffect(() => {
    if (!ready || !selectedThreadId || hydratedThreadRef.current === selectedThreadId) {
      return;
    }
    hydratedThreadRef.current = selectedThreadId;
    void controller.hydrateThread(selectedThreadId);
  }, [controller, ready, selectedThreadId]);

  const selectedThread = useMemo(() => {
    if (!selectedThreadId) {
      return null;
    }
    return state.session.threads.find((thread) => thread.id === selectedThreadId) ?? null;
  }, [selectedThreadId, state.session.threads]);
  const currentCwd = selectedThread?.cwd ?? null;

  useEffect(() => {
    if (!ready || !currentCwd) {
      return;
    }
    void controller.refreshSyncedBranchState(currentCwd).catch((error) => {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    });
  }, [controller, currentCwd, dispatch, ready, selectedThreadId]);

  const diffStats = extractDiffStats(state.session.git.lastSyncedBranchState);
  const gitBusy =
    Boolean(state.session.git.requestingByMethod["synced-branch-state"]) ||
    Boolean(state.session.git.requestingByMethod.commit) ||
    Boolean(state.session.git.requestingByMethod["create-worktree"]);
  const gitError =
    state.session.git.errorByMethod["synced-branch-state"] ??
    state.session.git.errorByMethod.commit ??
    state.session.git.errorByMethod["create-worktree"] ??
    null;

  const onPromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void controller.runTurn();
    }
  };

  const onRefreshGit = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for git refresh" });
      return;
    }
    void controller.refreshSyncedBranchState(currentCwd).catch((error) => {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    });
  };

  const onCommit = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for commit" });
      return;
    }
    const message = window.prompt("Commit message", "chore: update");
    if (!message) {
      return;
    }
    void controller
      .commitChanges({
        cwd: currentCwd,
        message,
        includeUnstaged: true,
      })
      .then(() => controller.refreshSyncedBranchState(currentCwd))
      .catch((error) => {
        dispatch({ type: "session/error", error: parseErrorMessage(error) });
      });
  };

  const onCreateWorktree = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for worktree create" });
      return;
    }
    void controller
      .createWorktree({ cwd: currentCwd })
      .then(() => controller.refreshSyncedBranchState(currentCwd))
      .catch((error) => {
        dispatch({ type: "session/error", error: parseErrorMessage(error) });
      });
  };

  const onToggleArchiveSelected = () => {
    if (!selectedThreadId) {
      return;
    }
    if (selectedThread?.archived) {
      void controller.unarchiveSelectedThread();
      return;
    }
    void controller.archiveSelectedThread();
  };

  const onCycleMode = () => {
    const model = state.session.startDraft.model ?? "gpt-5.2-codex";
    controller.updateTurnStartDraft({
      collaborationMode: nextMode(state.session.startDraft.collaborationMode, model, state.session.startDraft.effort),
    });
  };

  const onCycleEffort = () => {
    controller.updateTurnStartDraft({
      effort: nextEffort(state.session.startDraft.effort),
    });
  };

  return (
    <div className="session-layout">
      <SessionSidebar
        threads={state.session.threads}
        selectedThreadId={selectedThreadId}
        loading={state.session.threadsLoading}
        error={state.session.threadsError}
        showArchived={state.session.showArchivedThreads}
        onToggleArchived={(value) => dispatch({ type: "session/threads/showArchived", value })}
        onStartNewThread={() => void controller.startNewThreadNow()}
        onRefreshThreads={() => void controller.loadThreads({ includeArchived: state.session.showArchivedThreads })}
        onSelectThread={(threadId) => {
          dispatch({ type: "session/thread/select", threadId });
          dispatch({ type: "session/thread", threadId });
        }}
        onToggleArchiveSelected={onToggleArchiveSelected}
      />

      <main className="session-main">
        <SessionToolbar
          title={selectedThread?.name ?? "New thread"}
          gitBusy={gitBusy}
          diffAdded={diffStats.added}
          diffRemoved={diffStats.removed}
          onRefreshGit={onRefreshGit}
          onCommit={onCommit}
          onCreateWorktree={onCreateWorktree}
          onOpenToolPanel={() => {
            controller.setPanelOpen(true);
            controller.selectPanelTab("toolEvents");
          }}
          onToggleRightPanel={() => controller.setPanelOpen(!state.session.panelOpen)}
        />

        <SessionTranscript
          transcript={state.session.transcript}
          liveAssistantMarkdown={state.session.liveAssistantMarkdown}
          error={state.session.error}
          gitError={gitError}
        />

        <SessionComposer
          ready={ready}
          running={state.session.running}
          promptDraft={state.session.promptDraft}
          modelDraft={state.session.startDraft.model}
          effortDraft={state.session.startDraft.effort}
          modeLabel={modeLabel(state.session.startDraft.collaborationMode)}
          cwdLabel={currentCwd ?? "workspace"}
          onPromptChange={(prompt) => dispatch({ type: "session/prompt", prompt })}
          onPromptKeyDown={onPromptKeyDown}
          onSend={() => void controller.runTurn()}
          onStop={() => void controller.interruptTurn()}
          onCycleMode={onCycleMode}
          onModelInput={(model) =>
            controller.updateTurnStartDraft({ model: model.trim() || null })
          }
          onCycleEffort={onCycleEffort}
        />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppStoreProvider>
      <SessionApp />
    </AppStoreProvider>
  );
}

