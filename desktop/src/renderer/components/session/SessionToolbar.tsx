interface SessionToolbarProps {
  title: string;
  gitBusy: boolean;
  diffAdded: number;
  diffRemoved: number;
  onRefreshGit: () => void;
  onCommit: () => void;
  onCreateWorktree: () => void;
  onOpenToolPanel: () => void;
  onToggleRightPanel: () => void;
}

export function SessionToolbar({
  title,
  gitBusy,
  diffAdded,
  diffRemoved,
  onRefreshGit,
  onCommit,
  onCreateWorktree,
  onOpenToolPanel,
  onToggleRightPanel,
}: SessionToolbarProps) {
  return (
    <header className="session-toolbar">
      <span className="session-toolbar__title">{title}</span>
      <div className="session-toolbar__right">
        <div className="session-toolbar__btn-group">
          <button type="button" className="soft-btn" disabled={gitBusy} onClick={onRefreshGit}>
            <span className="soft-btn__icon-badge">hammer</span>
            <span>Open</span>
            <span className="soft-btn__tail">chevron-down</span>
          </button>
          <button type="button" className="soft-btn" disabled={gitBusy} onClick={onCommit}>
            <span className="soft-btn__icon">git-commit</span>
            <span>Commit</span>
            <span className="soft-btn__tail">chevron-down</span>
          </button>
        </div>
        <span className="session-toolbar__divider" />
        <div className="session-toolbar__status-group">
          <button type="button" className="icon-btn" disabled={gitBusy} onClick={onOpenToolPanel}>
            terminal
          </button>
          <button type="button" className="icon-btn" disabled={gitBusy} onClick={onCreateWorktree}>
            square-plus
          </button>
          <span className="diffs">
            <span className="diffs__add">+{diffAdded}</span>
            <span className="diffs__remove">-{diffRemoved}</span>
          </span>
          <button type="button" className="icon-btn" onClick={onToggleRightPanel}>
            panel-right
          </button>
        </div>
      </div>
    </header>
  );
}

