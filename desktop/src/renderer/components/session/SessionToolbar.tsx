import { SessionIcon } from "./SessionIcon";

interface SessionToolbarProps {
  title: string;
  gitBusy: boolean;
  gitPrimaryActionBusy: boolean;
  gitPrimaryActionLabel: string;
  gitPrimaryActionIcon: "git-commit" | "git-branch-plus";
  diffAdded: number;
  diffRemoved: number;
  showWorktree: boolean;
  onOpenWorkspace: () => void;
  onGitPrimaryAction: () => void;
  onOpenChangesPanel: () => void;
  onCreateWorktree: () => void;
  onOpenToolPanel: () => void;
  onToggleRightPanel: () => void;
}

export function SessionToolbar({
  title,
  gitBusy,
  gitPrimaryActionBusy,
  gitPrimaryActionLabel,
  gitPrimaryActionIcon,
  diffAdded,
  diffRemoved,
  showWorktree,
  onOpenWorkspace,
  onGitPrimaryAction,
  onOpenChangesPanel,
  onCreateWorktree,
  onOpenToolPanel,
  onToggleRightPanel,
}: SessionToolbarProps) {
  return (
    <header className="session-toolbar">
      <span className="session-toolbar__title">{title}</span>
      <div className="session-toolbar__right">
        <div className="session-toolbar__btn-group">
          <button type="button" className="soft-btn" onClick={onOpenWorkspace}>
            <span className="soft-btn__icon-badge"><SessionIcon name="hammer" size={12} /></span>
            <span>Open</span>
            <span className="soft-btn__tail"><SessionIcon name="chevron-down" size={12} /></span>
          </button>
          <button type="button" className="soft-btn" disabled={gitPrimaryActionBusy} onClick={onGitPrimaryAction}>
            <span className="soft-btn__icon soft-btn__icon--line"><SessionIcon name={gitPrimaryActionIcon} size={16} /></span>
            <span>{gitPrimaryActionLabel}</span>
            <span className="soft-btn__tail"><SessionIcon name="chevron-down" size={12} /></span>
          </button>
        </div>
        <span className="session-toolbar__divider" />
        <div className="session-toolbar__status-group">
          <button
            type="button"
            className="soft-btn soft-btn--small soft-btn--icon-only session-toolbar__status-btn"
            disabled={gitBusy}
            onClick={onOpenToolPanel}
            aria-label="Open activity panel"
            title="Open activity panel"
          >
            <span className="soft-btn__icon soft-btn__icon--line"><SessionIcon name="terminal" size={14} /></span>
          </button>
          {showWorktree ? (
            <button
              type="button"
              className="soft-btn soft-btn--small session-toolbar__status-btn"
              disabled={gitBusy}
              onClick={onCreateWorktree}
            >
              <span className="soft-btn__icon soft-btn__icon--line"><SessionIcon name="square-plus" size={14} /></span>
              <span>Worktree</span>
            </button>
          ) : null}
          <button
            type="button"
            className="diffs diffs--button"
            onClick={onOpenChangesPanel}
            aria-label={`Toggle changes panel (+${diffAdded} -${diffRemoved})`}
          >
            <span className="diffs__add">+{diffAdded}</span>
            <span className="diffs__remove">-{diffRemoved}</span>
          </button>
          <button
            type="button"
            className="soft-btn soft-btn--small soft-btn--icon-only session-toolbar__status-btn"
            onClick={onToggleRightPanel}
            aria-label="Toggle right panel"
            title="Toggle panel"
          >
            <span className="soft-btn__icon soft-btn__icon--line"><SessionIcon name="panel-right" size={14} /></span>
          </button>
        </div>
      </div>
    </header>
  );
}
