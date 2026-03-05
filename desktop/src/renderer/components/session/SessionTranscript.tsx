import type { TranscriptEntry } from "../../../logic";

interface SessionTranscriptProps {
  transcript: TranscriptEntry[];
  liveAssistantMarkdown: string;
  error: string | null;
  gitError: string | null;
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

export function SessionTranscript({
  transcript,
  liveAssistantMarkdown,
  error,
  gitError,
}: SessionTranscriptProps) {
  if (transcript.length === 0 && !liveAssistantMarkdown) {
    return (
      <section className="session-transcript session-transcript--empty">
        {error ? <p className="error">{error}</p> : null}
        {gitError ? <p className="error">{gitError}</p> : null}
        <div className="welcome-panel">
          <div className="welcome-panel__icon">cloud</div>
          <div className="welcome-panel__title">How can I help you today?</div>
          <div className="welcome-panel__subtitle">
            Give Codex a task, or choose one of these starters.
          </div>
        </div>
        <div className="suggestion-row">
          <article className="suggestion-card">
            <span className="suggestion-card__icon">gamepad-2</span>
            <span>Create a classic snake game</span>
          </article>
          <article className="suggestion-card">
            <span className="suggestion-card__icon suggestion-card__icon--blue">search</span>
            <span>Find and fix bugs in my code</span>
          </article>
          <article className="suggestion-card">
            <span className="suggestion-card__icon">file-text</span>
            <span>Summarize this app in a pdf</span>
          </article>
        </div>
      </section>
    );
  }

  return (
    <section className="session-transcript">
      {error ? <p className="error">{error}</p> : null}
      {gitError ? <p className="error">{gitError}</p> : null}
      {transcript.map((entry) => (
        <article key={entry.id} className={`message message--${entry.role}`}>
          <div className="message__meta">
            <span>{entry.role}</span>
            <span>{formatTimestamp(entry.timestamp)}</span>
          </div>
          <pre className="message__body">{entry.markdown}</pre>
        </article>
      ))}
      {liveAssistantMarkdown ? (
        <article className="message message--assistant">
          <div className="message__meta">
            <span>assistant</span>
            <span>...</span>
          </div>
          <pre className="message__body">{liveAssistantMarkdown}</pre>
        </article>
      ) : null}
    </section>
  );
}

