import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { ThreadListEntry } from "../../../logic";
import { resolveThreadProjectId } from "../../../logic/state/session/workspaceProjects";
import type { WorkspaceProject } from "../../../shared/appserver";
import type { AnchorRect } from "../shared/AnchoredMenu";
import { AnchoredMenu } from "../shared/AnchoredMenu";
import { SessionIcon } from "./SessionIcon";

interface SessionSidebarProps {
  collapsed?: boolean;
  onToggleCollapsed: () => void;
  projects: WorkspaceProject[];
  selectedProjectId: string | null;
  threadProjectIdsByThreadId: Record<string, string>;
  pinnedThreadIdsByThreadId: Record<string, boolean>;
  threads: ThreadListEntry[];
  selectedThreadId: string | null;
  loading: boolean;
  error: string | null;
  projectsLoading?: boolean;
  projectsError?: string | null;
  selectedRowStyle?: "filled" | "outlined";
  selectedRowActions?: "archive" | "running";
  rollbackDraft: string;
  onRollbackDraftChange: (value: string) => void;
  onStartNewThread: () => void;
  onRefreshThreads: () => void;
  onOpenAutomations: () => void;
  showArchivedThreads: boolean;
  onToggleShowArchived: () => void;
  onSelectProject: (projectId: string) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onOpenProjectRoot: (rootPath: string) => void;
  onRemoveWorkspaceProjectRoot: (projectId: string, rootPath: string) => void;
  onSelectThread: (threadId: string) => void;
  onRenameSelectedThread: (name: string) => void;
  onResumeSelectedThread: () => void;
  onForkSelectedThread: () => void;
  onCompactSelectedThread: () => void;
  onRollbackSelectedThread: () => void;
  onToggleArchiveSelected: () => void;
  onToggleArchiveThread: (threadId: string) => void;
  onTogglePinnedThread: (threadId: string) => void;
  onCreateSelectedWorktree: () => void;
  onCreateWorktreeForThread: (cwd: string) => void;
  onAddDirectory: () => void;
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
  cwd: string;
  pinned: boolean;
  fromThreadId: string | null;
}

interface DirectorySection {
  id: string;
  projectId: string | null;
  title: string;
  rootPath: string;
  rows: DisplayThreadRow[];
  removable: boolean;
}

interface RowMenuState {
  anchorRect: AnchorRect;
  threadId: string;
  title: string;
  mode: "menu" | "rename" | "rollback";
  renameDraft: string;
}

interface DirectoryMenuState {
  anchorRect: AnchorRect;
  projectId: string;
  rootPath: string;
  title: string;
  mode: "menu" | "rename";
  renameDraft: string;
  removable: boolean;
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

function basenameFromPath(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized.split("/").filter(Boolean).at(-1) ?? path;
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

function sortThreadsByPinnedAndUpdatedAt(
  threads: ThreadListEntry[],
  pinnedThreadIdsByThreadId: Record<string, boolean>,
): ThreadListEntry[] {
  return [...threads].sort((left, right) => {
    const leftPinned = pinnedThreadIdsByThreadId[left.id] === true;
    const rightPinned = pinnedThreadIdsByThreadId[right.id] === true;
    if (leftPinned !== rightPinned) {
      return leftPinned ? -1 : 1;
    }
    return right.updatedAt - left.updatedAt;
  });
}

function toDisplayThreadRow(thread: ThreadListEntry, pinned: boolean): DisplayThreadRow {
  return {
    id: `thread-${thread.id}`,
    title: thread.name?.trim() || thread.preview.trim() || "Untitled thread",
    meta: null,
    stats: formatThreadMeta(thread),
    archived: thread.archived,
    cwd: thread.cwd,
    pinned,
    fromThreadId: thread.id,
  };
}

function buildDirectorySections(
  projects: WorkspaceProject[],
  threads: ThreadListEntry[],
  threadProjectIdsByThreadId: Record<string, string>,
  pinnedThreadIdsByThreadId: Record<string, boolean>,
  showArchivedThreads: boolean,
): DirectorySection[] {
  const sections = new Map<string, DirectorySection>();
  const orderedIds: string[] = [];

  for (const project of projects) {
    const rootPath = project.primaryRoot || project.roots[0] || "";
    sections.set(project.id, {
      id: project.id,
      projectId: project.id,
      title: project.name?.trim() || basenameFromPath(rootPath),
      rootPath,
      rows: [],
      removable: true,
    });
    orderedIds.push(project.id);
  }

  for (const thread of sortThreadsByPinnedAndUpdatedAt(threads, pinnedThreadIdsByThreadId)) {
    if (thread.archived && !showArchivedThreads) {
      continue;
    }
    const projectId = resolveThreadProjectId(thread, projects, threadProjectIdsByThreadId);
    if (projectId && sections.has(projectId)) {
      sections.get(projectId)?.rows.push(toDisplayThreadRow(thread, pinnedThreadIdsByThreadId[thread.id] === true));
    }
  }

  return orderedIds.map((id) => sections.get(id)).filter((entry): entry is DirectorySection => entry !== undefined);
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
            { id: "rename", label: "Rename", icon: "edit", onSelect: () => setState({ ...state, mode: "rename" }) },
            { id: "resume", label: "Resume", icon: "redo", onSelect: () => { onResumeSelectedThread(); onClose(); } },
            { id: "fork", label: "Fork", icon: "git-branch-plus", onSelect: () => { onForkSelectedThread(); onClose(); } },
            { id: "compact", label: "Compact", icon: "scan", onSelect: () => { onCompactSelectedThread(); onClose(); } },
            { id: "create-worktree", label: "Create worktree", icon: "square-plus", onSelect: () => { onCreateSelectedWorktree(); onClose(); } },
            { id: "rollback", label: "Roll back...", icon: "undo", onSelect: () => setState({ ...state, mode: "rollback" }) },
            { id: "archive-toggle", label: archived ? "Unarchive" : "Archive", icon: "archive", onSelect: () => { onToggleArchiveSelected(); onClose(); } },
          ]
        : [],
    [archived, onClose, onCompactSelectedThread, onCreateSelectedWorktree, onForkSelectedThread, onResumeSelectedThread, onToggleArchiveSelected, setState, state],
  );

  return (
    <AnchoredMenu open={open} anchorRect={state?.anchorRect ?? null} onClose={onClose} width={216} align="end">
      <div className="session-sidebar__thread-menu">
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
              <button type="button" className="secondary-btn" onClick={() => setState({ ...state, mode: "menu" })}>Back</button>
              <button type="submit" className="secondary-btn secondary-btn--primary" disabled={state.renameDraft.trim().length === 0}>Save</button>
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
              <button type="button" className="secondary-btn" onClick={() => setState({ ...state, mode: "menu" })}>Back</button>
              <button type="button" className="secondary-btn secondary-btn--primary" disabled={!canRollback} onClick={() => { onRollbackSelectedThread(); onClose(); }}>Apply</button>
            </div>
          </div>
        ) : null}

        {state?.mode === "menu" ? <RovingMenuItems actions={actions} menuLabel="Thread actions" onRequestClose={onClose} /> : null}
      </div>
    </AnchoredMenu>
  );
}

function DirectoryActionMenu({
  open,
  state,
  onClose,
  onRenameProject,
  onOpenProjectRoot,
  onRemoveWorkspaceProjectRoot,
  setState,
}: {
  open: boolean;
  state: DirectoryMenuState | null;
  onClose: () => void;
  onRenameProject: (projectId: string, name: string) => void;
  onOpenProjectRoot: (rootPath: string) => void;
  onRemoveWorkspaceProjectRoot: (projectId: string, rootPath: string) => void;
  setState: (next: DirectoryMenuState | null) => void;
}) {
  const actions = useMemo<MenuAction[]>(
    () =>
      state
        ? [
            { id: "rename", label: "Rename directory", icon: "edit", onSelect: () => setState({ ...state, mode: "rename" }) },
            { id: "open", label: "Open directory", icon: "external-link", onSelect: () => { onOpenProjectRoot(state.rootPath); onClose(); } },
            ...(state.removable ? [{ id: "remove", label: "Remove directory", icon: "x" as const, onSelect: () => { onRemoveWorkspaceProjectRoot(state.projectId, state.rootPath); onClose(); } }] : []),
          ]
        : [],
    [onClose, onOpenProjectRoot, onRemoveWorkspaceProjectRoot, setState, state],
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
            onRenameProject(state.projectId, nextName);
            onClose();
          }}
        >
          <div className="anchor-menu__title">Rename directory</div>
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
            <button type="button" className="secondary-btn" onClick={() => setState({ ...state, mode: "menu" })}>Back</button>
            <button type="submit" className="secondary-btn secondary-btn--primary" disabled={state.renameDraft.trim().length === 0}>Save</button>
          </div>
        </form>
      ) : null}

      {state?.mode === "menu" ? <RovingMenuItems actions={actions} menuLabel="Directory actions" onRequestClose={onClose} /> : null}
    </AnchoredMenu>
  );
}

export function SessionSidebar({
  collapsed = false,
  onToggleCollapsed,
  projects,
  selectedProjectId,
  threadProjectIdsByThreadId,
  pinnedThreadIdsByThreadId,
  threads,
  selectedThreadId,
  loading,
  error,
  projectsLoading = false,
  projectsError = null,
  selectedRowStyle = "filled",
  selectedRowActions = "archive",
  rollbackDraft,
  onRollbackDraftChange,
  onStartNewThread,
  onOpenAutomations,
  showArchivedThreads,
  onToggleShowArchived,
  onSelectProject,
  onRenameProject,
  onOpenProjectRoot,
  onRemoveWorkspaceProjectRoot,
  onSelectThread,
  onRenameSelectedThread,
  onResumeSelectedThread,
  onForkSelectedThread,
  onCompactSelectedThread,
  onRollbackSelectedThread,
  onToggleArchiveSelected,
  onToggleArchiveThread,
  onTogglePinnedThread,
  onCreateSelectedWorktree,
  onCreateWorktreeForThread,
  onAddDirectory,
  onToggleSkills,
  skillsActive = false,
  onOpenSettings,
  settingsActive = false,
}: SessionSidebarProps) {
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const [directoryMenu, setDirectoryMenu] = useState<DirectoryMenuState | null>(null);
  const [collapsedDirectoryIds, setCollapsedDirectoryIds] = useState<Record<string, boolean>>({});
  const sections = useMemo(
    () =>
      buildDirectorySections(
        projects,
        threads,
        threadProjectIdsByThreadId,
        pinnedThreadIdsByThreadId,
        showArchivedThreads,
      ),
    [projects, threads, threadProjectIdsByThreadId, pinnedThreadIdsByThreadId, showArchivedThreads],
  );
  const effectiveSelectedRowId = selectedThreadId !== null ? `thread-${selectedThreadId}` : null;
  const selectedThread = useMemo(() => threads.find((thread) => thread.id === selectedThreadId) ?? null, [selectedThreadId, threads]);

  const closeMenus = () => {
    setRowMenu(null);
    setDirectoryMenu(null);
  };

  const toggleDirectoryCollapsed = (sectionId: string) => {
    setCollapsedDirectoryIds((current) => ({
      ...current,
      [sectionId]: !current[sectionId],
    }));
  };

  const openRowMenu = (event: MouseEvent<HTMLElement>, threadId: string, title: string) => {
    const anchorRect = toAnchorRect(event.currentTarget);
    if (!anchorRect) {
      return;
    }
    onSelectThread(threadId);
    setDirectoryMenu(null);
    setRowMenu({ anchorRect, threadId, title, mode: "menu", renameDraft: title });
  };

  const openDirectoryMenu = (event: MouseEvent<HTMLElement>, section: DirectorySection) => {
    if (!section.projectId) {
      return;
    }
    const anchorRect = toAnchorRect(event.currentTarget);
    if (!anchorRect) {
      return;
    }
    onSelectProject(section.projectId);
    setRowMenu(null);
    setDirectoryMenu({
      anchorRect,
      projectId: section.projectId,
      rootPath: section.rootPath,
      title: section.title,
      mode: "menu",
      renameDraft: section.title,
      removable: section.removable,
    });
  };

  return (
    <aside
      className={`session-sidebar${collapsed ? " is-collapsed" : ""}`}
      data-selected-row-style={selectedRowStyle}
      data-selected-row-actions={selectedRowActions}
    >
      {collapsed ? (
        <div className="session-sidebar__header-row">
          <button
            type="button"
            className="session-sidebar__toggle-btn"
            aria-label="Expand sidebar"
            onClick={onToggleCollapsed}
          >
            <SessionIcon name="panel-right" size={14} />
          </button>
        </div>
      ) : null}
      <div className="session-sidebar__top-nav">
        {!collapsed ? (
          <div className="session-sidebar__primary-row">
            <button
              type="button"
              className="nav-btn nav-btn--primary nav-btn--new-thread session-sidebar__primary-nav-btn"
              onClick={onStartNewThread}
              aria-label="New thread"
            >
              <span className="nav-btn__group">
                <SessionIcon name="edit" className="nav-btn__icon-svg" />
                <span>New thread</span>
              </span>
            </button>
            <button
              type="button"
              className="session-sidebar__inline-toggle"
              aria-label="Collapse sidebar"
              onClick={onToggleCollapsed}
            >
              <SessionIcon name="panel-left" className="nav-btn__tail-svg" size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="nav-btn nav-btn--primary nav-btn--new-thread nav-btn--icon-only"
            onClick={onStartNewThread}
            aria-label="New thread"
          >
            <span className="nav-btn__group">
              <SessionIcon name="edit" className="nav-btn__icon-svg" />
            </span>
          </button>
        )}
        <button
          type="button"
          className={`nav-btn${collapsed ? " nav-btn--icon-only" : ""}`}
          onClick={onOpenAutomations}
          aria-label="Automations"
        >
          <SessionIcon name="schedule" className="nav-btn__icon-svg" />
          {!collapsed ? <span>Automations</span> : null}
        </button>
        <button
          type="button"
          className={`nav-btn${skillsActive ? " is-selected" : ""}${collapsed ? " nav-btn--icon-only" : ""}`}
          onClick={onToggleSkills}
          aria-current={skillsActive ? "page" : undefined}
          aria-label="Skills"
        >
          <SessionIcon name="layers" className="nav-btn__icon-svg" />
          {!collapsed ? <span>Skills</span> : null}
        </button>
      </div>

      {!collapsed ? (
        <div className="session-sidebar__threads-header">
          <div className="session-sidebar__threads-heading">
            <span>Threads</span>
          </div>
          <div className="session-sidebar__threads-actions">
            <button type="button" className="session-sidebar__thread-tool-btn" onClick={onAddDirectory} aria-label="Add directory">
              <SessionIcon name="folder-plus" size={14} />
            </button>
            <button
              type="button"
              className={`session-sidebar__thread-tool-btn${showArchivedThreads ? " is-selected" : ""}`}
              onClick={onToggleShowArchived}
              aria-label={showArchivedThreads ? "Hide archived threads" : "Show archived threads"}
              aria-pressed={showArchivedThreads ? "true" : "false"}
            >
              <SessionIcon name="list-filter" size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="session-sidebar__collapsed-actions">
          <button
            type="button"
            className="session-sidebar__thread-tool-btn"
            onClick={onAddDirectory}
            aria-label="Add directory"
          >
            <SessionIcon name="folder-plus" size={14} />
          </button>
          <button
            type="button"
            className={`session-sidebar__thread-tool-btn${showArchivedThreads ? " is-selected" : ""}`}
            onClick={onToggleShowArchived}
            aria-label={showArchivedThreads ? "Hide archived threads" : "Show archived threads"}
            aria-pressed={showArchivedThreads ? "true" : "false"}
          >
            <SessionIcon name="list-filter" size={14} />
          </button>
        </div>
      )}

      {!collapsed ? (
        <div className="session-sidebar__threads-list">
        {projectsLoading && sections.length === 0 ? <p className="muted">Loading directories...</p> : null}
        {projectsError ? <p className="error">{projectsError}</p> : null}
        {loading && sections.length === 0 ? <p className="muted">Loading threads...</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {!projectsLoading && !projectsError && !loading && !error && sections.length === 0 ? <p className="muted">No directories yet.</p> : null}
        {sections.map((section) => {
          const directorySelected = section.projectId !== null && section.projectId === selectedProjectId;
          const directoryCollapsed = collapsedDirectoryIds[section.id] === true;
          return (
            <section
              key={section.id}
              className={`directory-section${directorySelected ? " is-selected" : ""}`}
              aria-current={directorySelected ? "true" : undefined}
              data-collapsed={directoryCollapsed ? "true" : "false"}
            >
              <div className="directory-section__header">
                <button
                  type="button"
                  className="directory-section__toggle"
                  aria-label={`${directoryCollapsed ? "Expand" : "Collapse"} directory ${section.title}`}
                  aria-pressed={directoryCollapsed ? "true" : "false"}
                  aria-expanded={directoryCollapsed ? "false" : "true"}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    toggleDirectoryCollapsed(section.id);
                  }}
                >
                  <span className="directory-section__toggle-icon directory-section__toggle-icon--folder">
                    <SessionIcon name="folder" size={14} />
                  </span>
                  <span className="directory-section__toggle-icon directory-section__toggle-icon--expand">
                    <SessionIcon name="chevron-right" size={14} />
                  </span>
                  <span className="directory-section__toggle-icon directory-section__toggle-icon--collapse">
                    <SessionIcon name="chevron-down" size={14} />
                  </span>
                </button>
                <button
                  type="button"
                  className="directory-section__select"
                  onClick={() => {
                    closeMenus();
                    if (section.projectId) {
                      onSelectProject(section.projectId);
                    }
                  }}
                  aria-pressed={directorySelected ? "true" : "false"}
                >
                  <span className="directory-section__copy">
                    <span className="directory-section__title-row" title={section.rootPath}>
                      <span className="directory-section__title">{section.title}</span>
                    </span>
                  </span>
                </button>
                <span className="directory-section__actions">
                  <button
                    type="button"
                    className="thread-row__action-btn thread-row__action-btn--muted"
                    aria-label={`Open ${section.rootPath}`}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onOpenProjectRoot(section.rootPath);
                    }}
                  >
                    <SessionIcon name="external-link" size={14} />
                  </button>
                  {section.projectId ? (
                    <button
                      type="button"
                      className="thread-row__action-btn thread-row__action-btn--muted"
                      aria-label={`More actions for ${section.title}`}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        openDirectoryMenu(event, section);
                      }}
                    >
                      <SessionIcon name="ellipsis-vertical" size={14} />
                    </button>
                  ) : null}
                </span>
              </div>

              <div
                className="directory-section__threads"
                hidden={directoryCollapsed}
                aria-hidden={directoryCollapsed ? "true" : "false"}
              >
                {section.rows.length === 0 ? <p className="directory-section__empty muted">No threads</p> : null}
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
                      className={`thread-row thread-row--nested${active ? " is-active" : ""}${active && selectedRowStyle === "outlined" ? " thread-row--outlined" : ""}`}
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
                      <span className="thread-row__lead">
                        {interactive ? (
                          <button
                            type="button"
                            className={`thread-row__lead-btn${thread.pinned ? " is-pinned" : ""}`}
                            aria-label={thread.pinned ? "Unpin thread" : "Pin thread"}
                            aria-pressed={thread.pinned ? "true" : "false"}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              if (thread.fromThreadId) {
                                onTogglePinnedThread(thread.fromThreadId);
                              }
                            }}
                          >
                            <SessionIcon name="pin" size={14} />
                          </button>
                        ) : null}
                      </span>
                      <span className="thread-row__title">{thread.title}</span>
                      <span className="thread-row__meta">
                        {thread.meta ? <span className="thread-row__meta-primary">{thread.meta}</span> : null}
                        {thread.stats ? <span className="thread-row__meta-secondary">{thread.stats}</span> : null}
                      </span>
                      <span className="thread-row__actions" aria-hidden={!interactive}>
                        {interactive && selectedRowActions === "running" ? (
                          <button
                            type="button"
                            className="thread-row__action-btn thread-row__action-btn--muted"
                            aria-label="Create worktree"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              if (thread.cwd) {
                                onCreateWorktreeForThread(thread.cwd);
                              } else {
                                onCreateSelectedWorktree();
                              }
                            }}
                          >
                            <SessionIcon name="git-branch-plus" size={14} />
                          </button>
                        ) : null}
                        {interactive && selectedRowActions === "archive" ? (
                          <button
                            type="button"
                            className="thread-row__action-btn thread-row__action-btn--muted"
                            aria-label={thread.archived ? "Unarchive thread" : "Archive thread"}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              if (thread.fromThreadId) {
                                onToggleArchiveThread(thread.fromThreadId);
                              } else {
                                onToggleArchiveSelected();
                              }
                            }}
                          >
                            <SessionIcon name="archive" size={14} />
                          </button>
                        ) : null}
                        {interactive ? (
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
            </section>
          );
        })}
        </div>
      ) : null}

      <div className="session-sidebar__footer">
        <button
          type="button"
          className={`nav-btn${settingsActive ? " is-selected" : ""}${collapsed ? " nav-btn--icon-only" : ""}`}
          onClick={onOpenSettings}
          aria-current={settingsActive ? "page" : undefined}
          aria-label="Settings"
        >
          <SessionIcon name="settings" className="nav-btn__icon-svg" />
          {!collapsed ? <span>Settings</span> : null}
        </button>
      </div>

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

      <DirectoryActionMenu
        open={directoryMenu !== null}
        state={directoryMenu}
        onClose={() => setDirectoryMenu(null)}
        onRenameProject={onRenameProject}
        onOpenProjectRoot={onOpenProjectRoot}
        onRemoveWorkspaceProjectRoot={onRemoveWorkspaceProjectRoot}
        setState={setDirectoryMenu}
      />
    </aside>
  );
}
