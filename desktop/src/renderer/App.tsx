import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { ReasoningEffort } from "../protocol/ReasoningEffort";
import {
  AppStoreProvider,
  parseErrorMessage,
  useAppStore,
  useSessionController,
} from "../logic";

const CLIENT_INFO = {
  name: "codex-full",
  title: "Codex Full",
  version: "0.1.0",
} as const;

const INIT_MAX_ATTEMPTS = 3;
const INIT_RETRY_DELAY_MS = 1_500;
const EFFORT_OPTIONS: ReasoningEffort[] = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatTimestamp(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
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

function SessionApp() {
  const { state, dispatch } = useAppStore();
  const ready = state.connection === "ready";
  const controller = useSessionController({ state, dispatch, ready });
  const [workspaceCwd, setWorkspaceCwd] = useState<string | null>(null);
  const mountedRef = useRef(false);
  const hydratedThreadRef = useRef<string | null>(null);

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
    if (!ready) {
      return;
    }
    void (async () => {
      try {
        const paths = await window.codex.readWorkspacePaths();
        setWorkspaceCwd(paths.cwd);
      } catch {
        setWorkspaceCwd(null);
      }
    })();
  }, [ready]);

  const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
  const selectedThread = useMemo(() => {
    if (!selectedThreadId) {
      return null;
    }
    return state.session.threads.find((thread) => thread.id === selectedThreadId) ?? null;
  }, [selectedThreadId, state.session.threads]);
  const currentCwd = selectedThread?.cwd ?? workspaceCwd;

  useEffect(() => {
    if (!ready || !selectedThreadId || hydratedThreadRef.current === selectedThreadId) {
      return;
    }
    hydratedThreadRef.current = selectedThreadId;
    void controller.hydrateThread(selectedThreadId);
  }, [controller, ready, selectedThreadId]);

  useEffect(() => {
    if (!ready || !currentCwd) {
      return;
    }
    void controller.refreshSyncedBranchState(currentCwd).catch((error) => {
      dispatch({
        type: "session/error",
        error: parseErrorMessage(error),
      });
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

  const toggleArchived = (value: boolean) => {
    dispatch({ type: "session/threads/showArchived", value });
  };

  return (
    <div className="renderer-shell">
      <aside className="thread-pane">
        <div className="thread-pane__header">
          <button type="button" className="btn btn--ghost" onClick={() => void controller.startNewThreadNow()}>
            New Thread
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!ready}
            onClick={() => void controller.loadThreads({ includeArchived: state.session.showArchivedThreads })}
          >
            Refresh
          </button>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.session.showArchivedThreads}
              onChange={(event) => toggleArchived(event.target.checked)}
            />
            <span>Archived</span>
          </label>
        </div>

        <div className="thread-pane__list">
          {state.session.threadsLoading ? <p className="muted">Loading threads...</p> : null}
          {state.session.threadsError ? <p className="error">{state.session.threadsError}</p> : null}

          {state.session.threads.map((thread) => {
            const active = thread.id === selectedThreadId;
            const label = thread.name ?? thread.preview ?? thread.id;

            return (
              <button
                key={thread.id}
                type="button"
                className={`thread-row${active ? " is-active" : ""}`}
                onClick={() => {
                  dispatch({ type: "session/thread/select", threadId: thread.id });
                  dispatch({ type: "session/thread", threadId: thread.id });
                }}
              >
                <span className="thread-row__title">{label}</span>
                <span className="thread-row__meta">
                  {formatTimestamp(thread.updatedAt)} {thread.archived ? "archived" : ""}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      <main className="session-pane">
        <header className="session-pane__header">
          <div className="session-pane__title">
            <h1>{selectedThread?.name ?? "Session"}</h1>
            <span className="muted">
              {state.connection}
            </span>
          </div>
          <div className="toolbar">
            <button type="button" className="btn" disabled={!ready || !currentCwd || gitBusy} onClick={onRefreshGit}>
              Open
            </button>
            <button type="button" className="btn" disabled={!ready || !currentCwd || gitBusy} onClick={onCommit}>
              Commit
            </button>
            <button type="button" className="btn" disabled={!ready || !currentCwd || gitBusy} onClick={onCreateWorktree}>
              +
            </button>
            <span className="diff-stats">+{diffStats.added} -{diffStats.removed}</span>
          </div>
        </header>

        <section className="session-actions">
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() => void controller.hydrateThread(selectedThreadId)}
          >
            Reload
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() => {
              const nextName = window.prompt("Thread name", selectedThread?.name ?? "");
              if (!nextName) return;
              void controller.renameSelectedThread(nextName);
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() => void controller.forkSelectedThread()}
          >
            Fork
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() => void controller.compactSelectedThread()}
          >
            Compact
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() => void controller.rollbackSelectedThread()}
          >
            Rollback
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || !selectedThreadId}
            onClick={() =>
              void (selectedThread?.archived
                ? controller.unarchiveSelectedThread()
                : controller.archiveSelectedThread())
            }
          >
            {selectedThread?.archived ? "Unarchive" : "Archive"}
          </button>
        </section>

        <section className="transcript">
          {state.session.error ? <p className="error">{state.session.error}</p> : null}
          {gitError ? <p className="error">{gitError}</p> : null}

          {state.session.transcript.length === 0 ? (
            <p className="muted">No transcript yet.</p>
          ) : (
            state.session.transcript.map((entry) => (
              <article key={entry.id} className={`message message--${entry.role}`}>
                <div className="message__meta">
                  <span>{entry.role}</span>
                  <span>{formatTimestamp(entry.timestamp)}</span>
                </div>
                <pre className="message__body">{entry.markdown}</pre>
              </article>
            ))
          )}

          {state.session.liveAssistantMarkdown ? (
            <article className="message message--assistant">
              <div className="message__meta">
                <span>assistant</span>
                <span>...</span>
              </div>
              <pre className="message__body">{state.session.liveAssistantMarkdown}</pre>
            </article>
          ) : null}
        </section>

        <footer className="composer">
          <div className="composer-grid">
            <div className="composer__row">
              <label htmlFor="model-input">Model</label>
              <input
                id="model-input"
                value={state.session.startDraft.model ?? ""}
                placeholder="vendor:model"
                onChange={(event) =>
                  controller.updateTurnStartDraft({
                    model: event.target.value.trim() || null,
                  })
                }
              />
            </div>
            <div className="composer__row">
              <label htmlFor="cwd-input">Cwd</label>
              <input
                id="cwd-input"
                value={state.session.startDraft.cwd ?? ""}
                placeholder={currentCwd ?? "Workspace cwd"}
                onChange={(event) =>
                  controller.updateTurnStartDraft({
                    cwd: event.target.value.trim() || null,
                  })
                }
              />
            </div>
            <div className="composer__row">
              <label htmlFor="effort-select">Effort</label>
              <select
                id="effort-select"
                value={state.session.startDraft.effort ?? ""}
                onChange={(event) =>
                  controller.updateTurnStartDraft({
                    effort: (event.target.value || null) as ReasoningEffort | null,
                  })
                }
              >
                <option value="">Default</option>
                {EFFORT_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            className="composer__prompt"
            value={state.session.promptDraft}
            placeholder={ready ? "Type your prompt" : "Waiting for connection..."}
            disabled={!ready || state.session.running}
            onChange={(event) => dispatch({ type: "session/prompt", prompt: event.target.value })}
            onKeyDown={onPromptKeyDown}
          />

          <div className="composer__actions">
            <button
              type="button"
              className="btn"
              disabled={!ready}
              onClick={() => controller.resetTurnStartDraft()}
            >
              Reset Draft
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!ready || state.session.running || state.session.promptDraft.trim().length === 0}
              onClick={() => void controller.runTurn()}
            >
              Send
            </button>
            <button
              type="button"
              className="btn"
              disabled={!state.session.running}
              onClick={() => void controller.interruptTurn()}
            >
              Stop
            </button>
          </div>
        </footer>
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
