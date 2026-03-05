import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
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

function SessionApp() {
  const { state, dispatch } = useAppStore();
  const ready = state.connection === "ready";
  const controller = useSessionController({ state, dispatch, ready });
  const [initializing, setInitializing] = useState(false);
  const mountedRef = useRef(false);
  const threadsLoadedRef = useRef(false);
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

    setInitializing(true);
    dispatch({ type: "init/start" });

    void (async () => {
      try {
        await window.codex.initialize(CLIENT_INFO, {
          capabilities: { experimentalApi: true },
        });
        dispatch({ type: "init/success" });
      } catch (error) {
        dispatch({ type: "init/error", error: parseErrorMessage(error) });
      } finally {
        setInitializing(false);
      }
    })();
  }, [dispatch]);

  useEffect(() => {
    if (!ready || threadsLoadedRef.current) {
      return;
    }
    threadsLoadedRef.current = true;
    void controller.loadThreads({ includeArchived: state.session.showArchivedThreads });
  }, [controller, ready, state.session.showArchivedThreads]);

  const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;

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

  const onPromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void controller.runTurn();
    }
  };

  return (
    <div className="renderer-shell">
      <aside className="thread-pane">
        <div className="thread-pane__header">
          <button type="button" className="btn btn--ghost" onClick={() => void controller.startNewThreadNow()}>
            New Thread
          </button>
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
                  dispatch({ type: "session/thread", threadId: thread.id });
                  hydratedThreadRef.current = thread.id;
                  void controller.hydrateThread(thread.id);
                }}
              >
                <span className="thread-row__title">{label}</span>
                <span className="thread-row__meta">{formatTimestamp(thread.updatedAt)}</span>
              </button>
            );
          })}
        </div>
      </aside>

      <main className="session-pane">
        <header className="session-pane__header">
          <h1>{selectedThread?.name ?? "Session"}</h1>
          <span className="muted">
            {initializing ? "Initializing..." : state.connection}
          </span>
        </header>

        <section className="transcript">
          {state.session.error ? <p className="error">{state.session.error}</p> : null}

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
          <div className="composer__row">
            <label htmlFor="model-input">Model</label>
            <input
              id="model-input"
              value={state.session.startDraft.model ?? ""}
              placeholder="Optional model id"
              onChange={(event) =>
                controller.updateTurnStartDraft({
                  model: event.target.value.trim() || null,
                })
              }
            />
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
