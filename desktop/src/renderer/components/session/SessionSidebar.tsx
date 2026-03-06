import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { ThreadListEntry } from "../../../logic";
import type { AnchorRect } from "../shared/AnchoredMenu";
import { AnchoredMenu } from "../shared/AnchoredMenu";
import { SessionIcon } from "./SessionIcon";

interface SessionSidebarProps {
  threads: ThreadListEntry[];
  selectedThreadId: string | null;
  loading: boolean;
  error: string | null;
  selectedRowStyle?: "filled" | "outlined";
  selectedRowActions?: "archive" | "running";
  rollbackDraft: string;
  onRollbackDraftChange: (value: string) => void;
  onStartNewThread: () => void;
  onRefreshThreads: () => void;
  onOpenAutomations: () => void;
  showArchivedThreads: boolean;
  onToggleShowArchived: () => void;
  onSelectThread: (threadId: string) => void;
  onRenameSelectedThread: (name: string) => void;
  onResumeSelectedThread: () => void;
  onForkSelectedThread: () => void;
  onCompactSelectedThread: () => void;
  onRollbackSelectedThread: () => void;
  onToggleArchiveSelected: () => void;
  onCreateSelectedWorktree: () => void;
  onToggleSkills: () => void;
  skillsActive?: boolean;
  onOpenSettings: () => void;
  settingsActive?: boolean;
}

interface DisplayThreadRow {
  id: string;
  title: string;
  meta: string | null;
  stats: string | null;
  archived: boolean;
  fromThreadId: string | null;
}

interface ThreadSection {
  id: string;
  title: string;
  rows: DisplayThreadRow[];
}

interface HeaderMenuState {
  anchorRect: AnchorRect;
}

interface RowMenuState {
  anchorRect: AnchorRect;
  threadId: string;
  title: string;
  mode: "menu" | "rename" | "rollback";
  renameDraft: string;
}

interface MenuAction {
  id: string;
  label: string;
  icon: React.ComponentProps<typeof SessionIcon>["name"];
  onSelect: () => void;
}

function toAnchorRect(target: EventTarget | null): AnchorRect | null {
  if (!(target instanceof HTMLElement)) {
    return null;
  }
  const rect = target.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

function formatThreadMeta(thread: ThreadListEntry): string {
  const deltaMs = Date.now() - thread.updatedAt;
  const minutes = Math.max(1, Math.floor(deltaMs / 60_000));
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d`;
  }
  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

function sortThreadsByUpdatedAt(threads: ThreadListEntry[]): ThreadListEntry[] {
  return [...threads].sort((left, right) => right.updatedAt - left.updatedAt);
}

function toDisplayThreadRow(thread: ThreadListEntry): DisplayThreadRow {
  return {
    id: `thread-${thread.id}`,
    title: thread.name?.trim() || thread.preview.trim() || "Untitled thread",
    meta: null,
    stats: formatThreadMeta(thread),
    archived: thread.archived,
    fromThreadId: thread.id,
  };
}

function buildSections(threads: ThreadListEntry[]): ThreadSection[] {
  const activeRows = sortThreadsByUpdatedAt(threads.filter((thread) => !thread.archived)).map(toDisplayThreadRow);
  const archivedRows = sortThreadsByUpdatedAt(threads.filter((thread) => thread.archived)).map(toDisplayThreadRow);
  const sections: ThreadSection[] = [];
  if (activeRows.length > 0) {
    sections.push({ id: "recent", title: "Recent", rows: activeRows });
  }
  if (archivedRows.length > 0) {
    sections.push({ id: "archived", title: "Archived", rows: archivedRows });
  }
  return sections;
}

function RovingMenuItems({
  actions,
  menuLabel,
  onRequestClose,
}: {
  actions: MenuAction[];
  menuLabel: string;
  onRequestClose: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.focus();
  }, [activeIndex]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (actions.length === 0) {
      return;
    }
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % actions.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + actions.length) % actions.length);
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(actions.length - 1);
        break;
      case "Tab":
        onRequestClose();
        break;
      default:
        break;
    }
  };

  return (
    <div className="anchor-menu__group" role="menu" aria-label={menuLabel} aria-orientation="vertical" onKeyDown={onKeyDown}>
      {actions.map((action, index) => (
        <button
          key={action.id}
          ref={(node) => {
            itemRefs.current[index] = node;
          }}
          type="button"
          role="menuitem"
          tabIndex={index === activeIndex ? 0 : -1}
          className="anchor-menu__item"
          onFocus={() => setActiveIndex(index)}
          onClick={action.onSelect}
        >
          <SessionIcon name={action.icon} size={14} />
          <span>{action.label}</span>
        </button>
      ))}
    </div>
  );
}

function HeaderActionMenu({
  open,
  anchorRect,
  showArchivedThreads,
  onClose,
  onStartNewThread,
  onRefreshThreads,
  onToggleShowArchived,
}: {
  open: boolean;
  anchorRect: AnchorRect | null;
  showArchivedThreads: boolean;
  onClose: () => void;
  onStartNewThread: () => void;
  onRefreshThreads: () => void;
  onToggleShowArchived: () => void;
}) {
  const actions = useMemo<MenuAction[]>(
    () => [
      {
        id: "new-thread",
        label: "New thread",
        icon: "edit",
        onSelect: () => {
          onStartNewThread();
          onClose();
        },
      },
      {
        id: "refresh-threads",
        label: "Refresh threads",
        icon: "refresh-cw",
        onSelect: () => {
          onRefreshThreads();
          onClose();
        },
      },
      {
        id: "toggle-archived",
        label: showArchivedThreads ? "Hide archived" : "Show archived",
        icon: "list-filter",
        onSelect: () => {
          onToggleShowArchived();
          onClose();
        },
      },
    ],
    [onClose, onRefreshThreads, onStartNewThread, onToggleShowArchived, showArchivedThreads],
  );

  return (
    <AnchoredMenu open={open} anchorRect={anchorRect} onClose={onClose} width={208} align="end">
      <RovingMenuItems actions={actions} menuLabel="Thread tools" onRequestClose={onClose} />
    </AnchoredMenu>
  );
}

function RowActionMenu({
  open,
  state,
  archived,
  rollbackDraft,
  onRollbackDraftChange,
  onClose,
  onRenameSelectedThread,
  onResumeSelectedThread,
  onForkSelectedThread,
  onCompactSelectedThread,
  onRollbackSelectedThread,
  onToggleArchiveSelected,
  onCreateSelectedWorktree,
  setState,
}: {
  open: boolean;
  state: RowMenuState | null;
  archived: boolean;
  rollbackDraft: string;
  onRollbackDraftChange: (value: string) => void;
  onClose: () => void;
  onRenameSelectedThread: (name: string) => void;
  onResumeSelectedThread: () => void;
  onForkSelectedThread: () => void;
  onCompactSelectedThread: () => void;
  onRollbackSelectedThread: () => void;
  onToggleArchiveSelected: () => void;
  onCreateSelectedWorktree: () => void;
  setState: (next: RowMenuState | null) => void;
}) {
  const canRollback = /^[1-9]\d*$/.test(rollbackDraft.trim());
  const actions = useMemo<MenuAction[]>(
    () =>
      state
        ? [
            {
              id: "rename",
              label: "Rename",
              icon: "edit",
              onSelect: () => setState({ ...state, mode: "rename" }),
            },
            {
              id: "resume",
              label: "Resume",
              icon: "redo",
              onSelect: () => {
                onResumeSelectedThread();
                onClose();
              },
            },
            {
              id: "fork",
              label: "Fork",
              icon: "git-branch-plus",
              onSelect: () => {
                onForkSelectedThread();
                onClose();
              },
            },
            {
              id: "compact",
              label: "Compact",
              icon: "scan",
              onSelect: () => {
                onCompactSelectedThread();
                onClose();
              },
            },
            {
              id: "create-worktree",
              label: "Create worktree",
              icon: "square-plus",
              onSelect: () => {
                onCreateSelectedWorktree();
                onClose();
              },
            },
            {
              id: "rollback",
              label: "Roll back...",
              icon: "undo",
              onSelect: () => setState({ ...state, mode: "rollback" }),
            },
            {
              id: "archive-toggle",
              label: archived ? "Unarchive" : "Archive",
              icon: "archive",
              onSelect: () => {
                onToggleArchiveSelected();
                onClose();
              },
            },
          ]
        : [],
    [
      archived,
      onClose,
      onCompactSelectedThread,
      onCreateSelectedWorktree,
      onForkSelectedThread,
      onResumeSelectedThread,
      onToggleArchiveSelected,
      setState,
      state,
    ],
  );

  return (
    <AnchoredMenu open={open} anchorRect={state?.anchorRect ?? null} onClose={onClose} width={248} align="end">
      {state?.mode === "rename" ? (
        <form
          className="anchor-menu__form"
          onSubmit={(event) => {
            event.preventDefault();
            const nextName = state.renameDraft.trim();
            if (!nextName) {
              return;
            }
            onRenameSelectedThread(nextName);
            onClose();
          }}
        >
          <div className="anchor-menu__title">Rename thread</div>
          <input
            className="modal-input"
            value={state.renameDraft}
            autoFocus
            onChange={(event) => setState({ ...state, renameDraft: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setState({ ...state, mode: "menu" });
              }
            }}
            placeholder={state.title}
          />
          <div className="anchor-menu__form-actions">
            <button type="button" className="secondary-btn" onClick={() => setState({ ...state, mode: "menu" })}>
              Back
            </button>
            <button type="submit" className="secondary-btn secondary-btn--primary" disabled={state.renameDraft.trim().length === 0}>
              Save
            </button>
          </div>
        </form>
      ) : null}

      {state?.mode === "rollback" ? (
        <div className="anchor-menu__form">
          <div className="anchor-menu__title">Roll back thread</div>
          <input
            className="modal-input"
            value={rollbackDraft}
            autoFocus
            inputMode="numeric"
            onChange={(event) => onRollbackDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setState({ ...state, mode: "menu" });
              }
            }}
            placeholder="1"
          />
          <div className="anchor-menu__form-actions">
            <button type="button" className="secondary-btn" onClick={() => setState({ ...state, mode: "menu" })}>
              Back
            </button>
            <button
              type="button"
              className="secondary-btn secondary-btn--primary"
              disabled={!canRollback}
              onClick={() => {
                onRollbackSelectedThread();
                onClose();
              }}
            >
              Apply
            </button>
          </div>
        </div>
      ) : null}

      {state?.mode === "menu" ? (
        <RovingMenuItems actions={actions} menuLabel="Thread actions" onRequestClose={onClose} />
      ) : null}
    </AnchoredMenu>
  );
}

export function SessionSidebar({
  threads,
  selectedThreadId,
  loading,
  error,
  selectedRowStyle = "filled",
  selectedRowActions = "archive",
  rollbackDraft,
  onRollbackDraftChange,
  onStartNewThread,
  onRefreshThreads,
  onOpenAutomations,
  showArchivedThreads,
  onToggleShowArchived,
  onSelectThread,
  onRenameSelectedThread,
  onResumeSelectedThread,
  onForkSelectedThread,
  onCompactSelectedThread,
  onRollbackSelectedThread,
  onToggleArchiveSelected,
  onCreateSelectedWorktree,
  onToggleSkills,
  skillsActive = false,
  onOpenSettings,
  settingsActive = false,
}: SessionSidebarProps) {
  const [headerMenu, setHeaderMenu] = useState<HeaderMenuState | null>(null);
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const sections = useMemo(() => buildSections(threads), [threads]);
  const threadCount = threads.length;
  const fallbackSelectedRowId = useMemo(() => {
    for (const section of sections) {
      const interactiveRow = section.rows.find((row) => row.fromThreadId !== null);
      if (interactiveRow) {
        return interactiveRow.id;
      }
    }
    return null;
  }, [sections]);
  const effectiveSelectedRowId =
    selectedThreadId !== null ? `thread-${selectedThreadId}` : fallbackSelectedRowId;
  const selectedThread = useMemo(
    () => threads.find((thread) => thread.id === selectedThreadId) ?? null,
    [selectedThreadId, threads],
  );

  const closeMenus = () => {
    setHeaderMenu(null);
    setRowMenu(null);
  };

  const openHeaderMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const anchorRect = toAnchorRect(event.currentTarget);
    if (!anchorRect) {
      return;
    }
    setRowMenu(null);
    setHeaderMenu({ anchorRect });
  };

  const openRowMenu = (event: MouseEvent<HTMLElement>, threadId: string, title: string) => {
    const anchorRect = toAnchorRect(event.currentTarget);
    if (!anchorRect) {
      return;
    }
    onSelectThread(threadId);
    setHeaderMenu(null);
    setRowMenu({
      anchorRect,
      threadId,
      title,
      mode: "menu",
      renameDraft: title,
    });
  };

  return (
    <aside className="session-sidebar" data-selected-row-style={selectedRowStyle} data-selected-row-actions={selectedRowActions}>
      <div className="session-sidebar__top-nav">
        <button
          type="button"
          className="nav-btn nav-btn--primary nav-btn--with-tail nav-btn--new-thread"
          onClick={onStartNewThread}
        >
          <span className="nav-btn__group">
            <SessionIcon name="edit" className="nav-btn__icon-svg" />
            <span>New thread</span>
          </span>
          <SessionIcon name="panel-left" className="nav-btn__tail-svg" />
        </button>
        <button type="button" className="nav-btn" onClick={onOpenAutomations}>
          <SessionIcon name="schedule" className="nav-btn__icon-svg" />
          <span>Automations</span>
        </button>
        <button
          type="button"
          className={`nav-btn${skillsActive ? " is-selected" : ""}`}
          onClick={onToggleSkills}
          aria-current={skillsActive ? "page" : undefined}
        >
          <SessionIcon name="layers" className="nav-btn__icon-svg" />
          <span>Skills</span>
        </button>
      </div>

      <div className="session-sidebar__threads-header">
        <div className="session-sidebar__threads-heading">
          <span>Threads</span>
          <span className="session-sidebar__threads-count">{threadCount}</span>
        </div>
        <div className="session-sidebar__threads-actions">
          <button
            type="button"
            className="soft-btn soft-btn--small session-sidebar__thread-tool-btn"
            onClick={openHeaderMenu}
            aria-label="Thread tools"
          >
            <span className="soft-btn__icon soft-btn__icon--line">
              <SessionIcon name="folder-plus" size={14} />
            </span>
            <span>Manage</span>
          </button>
          <button
            type="button"
            className={`soft-btn soft-btn--small session-sidebar__thread-tool-btn${showArchivedThreads ? " is-selected" : ""}`}
            onClick={onToggleShowArchived}
            aria-label={showArchivedThreads ? "Hide archived threads" : "Show archived threads"}
            aria-pressed={showArchivedThreads ? "true" : "false"}
          >
            <span className="soft-btn__icon soft-btn__icon--line">
              <SessionIcon name="list-filter" size={14} />
            </span>
            <span>Archived</span>
          </button>
        </div>
      </div>

      <div className="session-sidebar__threads-list">
        {loading ? <p className="muted">Loading threads...</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {!loading && !error && sections.length === 0 ? <p className="muted">No threads yet.</p> : null}
        {sections.map((section) => (
          <div key={section.id} className="thread-section">
            <div className="thread-section__title">
              <SessionIcon name="folder" className="thread-section__folder-icon" />
              <span className="thread-section__title-text">{section.title}</span>
            </div>
            {section.rows.map((thread) => {
              const active = thread.id === effectiveSelectedRowId;
              const interactive = thread.fromThreadId !== null;
              return (
                <div
                  key={thread.id}
                  role={interactive ? "button" : undefined}
                  tabIndex={interactive ? 0 : -1}
                  aria-disabled={interactive ? undefined : "true"}
                  aria-current={active ? "true" : undefined}
                  className={`thread-row${active ? " is-active" : ""}${active && selectedRowStyle === "outlined" ? " thread-row--outlined" : ""}`}
                  onClick={() => {
                    if (interactive && thread.fromThreadId) {
                      closeMenus();
                      onSelectThread(thread.fromThreadId);
                    }
                  }}
                  onContextMenu={(event) => {
                    if (!interactive || !thread.fromThreadId) {
                      return;
                    }
                    event.preventDefault();
                    openRowMenu(event, thread.fromThreadId, thread.title);
                  }}
                  onKeyDown={(event) => {
                    if (!interactive) {
                      return;
                    }
                    if (event.key !== "Enter" && event.key !== " ") {
                      return;
                    }
                    event.preventDefault();
                    if (thread.fromThreadId) {
                      closeMenus();
                      onSelectThread(thread.fromThreadId);
                    }
                  }}
                >
                  <span className="thread-row__lead">{active ? <SessionIcon name="pin" size={12} /> : null}</span>
                  <span className="thread-row__title">{thread.title}</span>
                  <span className="thread-row__meta">
                    {thread.meta ? <span className="thread-row__meta-primary">{thread.meta}</span> : null}
                    {thread.stats ? <span className="thread-row__meta-secondary">{thread.stats}</span> : null}
                  </span>
                  <span className="thread-row__actions" aria-hidden={!(active && interactive)}>
                    {active && interactive && selectedRowActions === "running" ? (
                      <button
                        type="button"
                        className="thread-row__action-btn thread-row__action-btn--muted"
                        aria-label="Create worktree"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onCreateSelectedWorktree();
                        }}
                      >
                        <SessionIcon name="git-branch-plus" size={14} />
                      </button>
                    ) : null}
                    {active && interactive && selectedRowActions === "archive" ? (
                      <button
                        type="button"
                        className="thread-row__action-btn thread-row__action-btn--muted"
                        aria-label={thread.archived ? "Unarchive thread" : "Archive thread"}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onToggleArchiveSelected();
                        }}
                      >
                        <SessionIcon name="archive" size={14} />
                      </button>
                    ) : null}
                    {active && interactive ? (
                      <button
                        type="button"
                        className="thread-row__action-btn thread-row__action-btn--muted"
                        aria-label="More actions"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          if (thread.fromThreadId) {
                            openRowMenu(event, thread.fromThreadId, thread.title);
                          }
                        }}
                      >
                        <SessionIcon name="ellipsis-vertical" size={14} />
                      </button>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="session-sidebar__footer">
        <button
          type="button"
          className={`nav-btn${settingsActive ? " is-selected" : ""}`}
          onClick={onOpenSettings}
          aria-current={settingsActive ? "page" : undefined}
        >
          <SessionIcon name="settings" className="nav-btn__icon-svg" />
          <span>Settings</span>
        </button>
      </div>

      <HeaderActionMenu
        open={headerMenu !== null}
        anchorRect={headerMenu?.anchorRect ?? null}
        showArchivedThreads={showArchivedThreads}
        onClose={() => setHeaderMenu(null)}
        onStartNewThread={onStartNewThread}
        onRefreshThreads={onRefreshThreads}
        onToggleShowArchived={onToggleShowArchived}
      />

      <RowActionMenu
        open={rowMenu !== null && selectedThread?.id === rowMenu?.threadId}
        state={rowMenu}
        archived={selectedThread?.archived ?? false}
        rollbackDraft={rollbackDraft}
        onRollbackDraftChange={onRollbackDraftChange}
        onClose={() => setRowMenu(null)}
        onRenameSelectedThread={onRenameSelectedThread}
        onResumeSelectedThread={onResumeSelectedThread}
        onForkSelectedThread={onForkSelectedThread}
        onCompactSelectedThread={onCompactSelectedThread}
        onRollbackSelectedThread={onRollbackSelectedThread}
        onToggleArchiveSelected={onToggleArchiveSelected}
        onCreateSelectedWorktree={onCreateSelectedWorktree}
        setState={setRowMenu}
      />
    </aside>
  );
}
