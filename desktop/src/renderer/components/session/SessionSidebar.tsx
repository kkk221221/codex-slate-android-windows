import type { ThreadListEntry } from "../../../logic";

interface SessionSidebarProps {
  threads: ThreadListEntry[];
  selectedThreadId: string | null;
  loading: boolean;
  error: string | null;
  showArchived: boolean;
  onToggleArchived: (value: boolean) => void;
  onStartNewThread: () => void;
  onRefreshThreads: () => void;
  onSelectThread: (threadId: string) => void;
  onToggleArchiveSelected: () => void;
}

function formatThreadMeta(thread: ThreadListEntry): string {
  const date = new Date(thread.updatedAt);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function SessionSidebar({
  threads,
  selectedThreadId,
  loading,
  error,
  showArchived,
  onToggleArchived,
  onStartNewThread,
  onRefreshThreads,
  onSelectThread,
  onToggleArchiveSelected,
}: SessionSidebarProps) {
  return (
    <aside className="session-sidebar">
      <div className="session-sidebar__top-nav">
        <button type="button" className="nav-btn nav-btn--primary" onClick={onStartNewThread}>
          <span className="nav-btn__icon">edit</span>
          <span>New thread</span>
          <span className="nav-btn__tail">panel-left</span>
        </button>
        <button type="button" className="nav-btn" disabled>
          <span className="nav-btn__icon">schedule</span>
          <span>Automations</span>
        </button>
        <button type="button" className="nav-btn" disabled>
          <span className="nav-btn__icon">layers</span>
          <span>Skills</span>
        </button>
      </div>

      <div className="session-sidebar__threads-header">
        <span>Threads</span>
        <div className="session-sidebar__threads-actions">
          <button type="button" className="icon-btn" onClick={onRefreshThreads}>
            folder-plus
          </button>
          <label className="archive-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => onToggleArchived(event.target.checked)}
            />
            <span>archived</span>
          </label>
        </div>
      </div>

      <div className="session-sidebar__threads-list">
        {loading ? <p className="muted">Loading threads...</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {threads.map((thread) => {
          const active = thread.id === selectedThreadId;
          const title = thread.name ?? thread.preview ?? "Untitled";
          return (
            <button
              key={thread.id}
              type="button"
              className={`thread-row${active ? " is-active" : ""}`}
              onClick={() => onSelectThread(thread.id)}
            >
              <span className="thread-row__lead">folder</span>
              <span className="thread-row__title">{title}</span>
              <span className="thread-row__meta">
                {thread.archived ? "archived" : formatThreadMeta(thread)}
              </span>
              <span className="thread-row__action" onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggleArchiveSelected();
              }}
              >
                archive
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
