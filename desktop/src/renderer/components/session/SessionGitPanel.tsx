import { useEffect, useMemo, useRef, useState } from "react";
import { SessionIcon } from "./SessionIcon";
import {
  buildGitChangesFileTree,
  buildGitDiffSplitRows,
  filterGitChangesFiles,
  parseGitChangesViewModel,
  summarizeGitDiffFiles,
  type GitChangeScope,
  type GitChangesFileTreeNode,
  type GitDiffFileViewModel,
  type GitDiffHunkViewModel,
  type GitDiffLineViewModel,
  type GitDiffSplitRow,
} from "./gitDiffViewModel";

export interface SessionGitPanelData {
  cwd: string | null;
  repositoryInitialized: boolean | null;
  loading: boolean;
  error: string | null;
  actionBusy: boolean;
  actionError: string | null;
  stagedDiff: string;
  unstagedDiff: string;
  untrackedDiff: string;
  branchDiff: string;
  branchBaseLabel: string | null;
  branchHeadLabel: string | null;
}

interface SessionGitPanelProps {
  open: boolean;
  turnDiff: string;
  changesPanel: SessionGitPanelData;
  onRefreshChanges: () => void;
  onStageChanges: (paths: string[]) => void;
  onUnstageChanges: (paths: string[]) => void;
  onRestoreChanges: (paths: string[]) => void;
}

type ChangesViewMode = "unstaged" | "staged" | "branch" | "turn";

const CHANGE_SCOPE_LABELS: Record<GitChangeScope, string> = {
  staged: "Staged",
  unstaged: "Unstaged",
  untracked: "Untracked",
};

const CHANGESET_LABELS: Record<ChangesViewMode, string> = {
  unstaged: "Unstaged",
  staged: "Staged",
  branch: "All branch changes",
  turn: "Last turn changes",
};

interface ChangesDataset {
  id: ChangesViewMode;
  label: string;
  count: number;
  files: GitDiffFileViewModel[];
  summary: { files: number; added: number; removed: number };
  rawDiff: string;
  emptyLabel: string;
  subtitle: string;
}

function datasetHasVisibleChanges(dataset: ChangesDataset): boolean {
  return dataset.files.length > 0 || dataset.rawDiff.trim().length > 0;
}

function pickPreferredChangesMode(
  datasets: Record<ChangesViewMode, ChangesDataset>,
  options?: { includeTurn?: boolean },
): ChangesViewMode {
  const orderedModes = options?.includeTurn === false
    ? (["unstaged", "staged", "branch"] as const)
    : (["unstaged", "staged", "branch", "turn"] as const);
  return orderedModes.find((mode) => datasetHasVisibleChanges(datasets[mode])) ?? "unstaged";
}

function formatLineNumber(value: number | null): string {
  return value === null ? "" : String(value);
}

function formatDiffSummary(summary: ChangesDataset["summary"]): string {
  const fileLabel = `${summary.files} file${summary.files === 1 ? "" : "s"} changed`;
  const additions = `${summary.added} addition${summary.added === 1 ? "" : "s"}`;
  const removals = `${summary.removed} deletion${summary.removed === 1 ? "" : "s"}`;
  return `${fileLabel} · ${additions} · ${removals}`;
}

function DiffLineRow({ line, wrapLines }: { line: GitDiffLineViewModel; wrapLines: boolean }) {
  return (
    <div className={`rp-diff-row rp-diff-row--${line.kind}${wrapLines ? " is-wrapped" : ""}`}>
      <span className="rp-diff-row__line-number">{formatLineNumber(line.oldLineNumber)}</span>
      <span className="rp-diff-row__line-number">{formatLineNumber(line.newLineNumber)}</span>
      <span className="rp-diff-row__content">
        <span className="rp-diff-row__prefix" aria-hidden="true">
          {line.kind === "add" ? "+" : line.kind === "remove" ? "-" : " "}
        </span>
        <span>{line.text || " "}</span>
      </span>
    </div>
  );
}

function SplitDiffCell({
  line,
  wrapLines,
}: {
  line: GitDiffLineViewModel | null;
  wrapLines: boolean;
}) {
  if (!line) {
    return (
      <>
        <span className="rp-diff-row__line-number" />
        <div className="rp-split-row__empty" />
      </>
    );
  }

  return (
    <>
      <span className="rp-diff-row__line-number">{formatLineNumber(line.oldLineNumber ?? line.newLineNumber)}</span>
      <span className={`rp-split-row__content rp-split-row__content--${line.kind}${wrapLines ? " is-wrapped" : ""}`}>
        <span className="rp-diff-row__prefix" aria-hidden="true">
          {line.kind === "add" ? "+" : line.kind === "remove" ? "-" : " "}
        </span>
        <span>{line.text || " "}</span>
      </span>
    </>
  );
}

function SplitDiffRow({
  row,
  wrapLines,
}: {
  row: GitDiffSplitRow;
  wrapLines: boolean;
}) {
  if (row.kind === "message") {
    return <div className="rp-split-row rp-split-row--message">{row.message}</div>;
  }

  return (
    <div className="rp-split-row">
      <SplitDiffCell line={row.left} wrapLines={wrapLines} />
      <SplitDiffCell line={row.right} wrapLines={wrapLines} />
    </div>
  );
}

function HunkCard({
  hunk,
  collapsed,
  splitView,
  wrapLines,
  onToggle,
}: {
  hunk: GitDiffHunkViewModel;
  collapsed: boolean;
  splitView: boolean;
  wrapLines: boolean;
  onToggle: () => void;
}) {
  const splitRows = useMemo(() => buildGitDiffSplitRows(hunk), [hunk]);

  return (
    <section className="rp-change-hunk">
      <button type="button" className="rp-change-hunk__header" onClick={onToggle}>
        <span className="rp-change-hunk__title-group">
          <SessionIcon name={collapsed ? "chevron-right" : "chevron-down"} size={13} />
          <span className="rp-change-hunk__title">{hunk.binary ? "Binary diff" : hunk.header}</span>
        </span>
      </button>
      {!collapsed ? (
        <div className="rp-change-hunk__body">
          {splitView ? (
            <div className="rp-split-diff">
              {splitRows.map((splitRow) => (
                <SplitDiffRow key={splitRow.key} row={splitRow} wrapLines={wrapLines} />
              ))}
            </div>
          ) : (
            hunk.lines.map((line, index) => (
              <DiffLineRow key={`${hunk.key}-${index}`} line={line} wrapLines={wrapLines} />
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}

function ChangeTypeBadge({ type }: { type: GitDiffFileViewModel["changeType"] }) {
  return <span className={`rp-change-type rp-change-type--${type.toLowerCase()}`}>{type}</span>;
}

function FileCard({
  file,
  collapsed,
  collapsedHunks,
  splitView,
  wrapLines,
  showScopeBadge,
  onToggleFile,
  onToggleHunk,
}: {
  file: GitDiffFileViewModel;
  collapsed: boolean;
  collapsedHunks: Set<string>;
  splitView: boolean;
  wrapLines: boolean;
  showScopeBadge: boolean;
  onToggleFile: () => void;
  onToggleHunk: (hunkKey: string) => void;
}) {
  return (
    <section className="rp-change-file">
      <button type="button" className="rp-change-file__header" onClick={onToggleFile}>
        <span className="rp-change-file__title-group">
          <SessionIcon name={collapsed ? "chevron-right" : "chevron-down"} size={14} />
          <ChangeTypeBadge type={file.changeType} />
          <span className="rp-change-file__path">{file.displayPath}</span>
          {showScopeBadge ? <span className="rp-change-file__scope">{CHANGE_SCOPE_LABELS[file.scope]}</span> : null}
        </span>
        <span className="rp-doc-actions">
          <span className="rp-diff-stat rp-diff-stat--add">+{file.added}</span>
          <span className="rp-diff-stat rp-diff-stat--remove">-{file.removed}</span>
        </span>
      </button>
      {!collapsed ? (
        <div className="rp-change-file__body">
          {file.previousPath && file.previousPath !== file.path ? (
            <div className="rp-change-file__meta">Renamed from {file.previousPath}</div>
          ) : null}
          {file.hunks.length > 0 ? (
            file.hunks.map((hunk) => (
              <HunkCard
                key={hunk.key}
                hunk={hunk}
                collapsed={collapsedHunks.has(hunk.key)}
                splitView={splitView}
                wrapLines={wrapLines}
                onToggle={() => onToggleHunk(hunk.key)}
              />
            ))
          ) : (
            <div className="muted">No line-level diff for this file.</div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function uniquePathsForFiles(files: GitDiffFileViewModel[]): string[] {
  return [...new Set(files.map((file) => file.path))];
}

function FileTreeNodeRow({
  node,
  selectedFileKey,
  collapsedFolders,
  showScopeBadge,
  onSelectFile,
  onToggleFolder,
}: {
  node: GitChangesFileTreeNode;
  selectedFileKey: string | null;
  collapsedFolders: Set<string>;
  showScopeBadge: boolean;
  onSelectFile: (fileKey: string) => void;
  onToggleFolder: (folderKey: string) => void;
}) {
  const isFolder = node.file === null;
  const collapsed = isFolder ? collapsedFolders.has(node.key) : false;
  const isSelected = node.file?.key === selectedFileKey;

  return (
    <div className="rp-file-tree__node">
      {isFolder ? (
        <button type="button" className="rp-file-tree__row" onClick={() => onToggleFolder(node.key)}>
          <span className="rp-file-tree__row-main">
            <SessionIcon name={collapsed ? "chevron-right" : "chevron-down"} size={13} />
            <SessionIcon name="folder" size={13} />
            <span>{node.name}</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          className={`rp-file-tree__row${isSelected ? " is-selected" : ""}`}
          onClick={() => onSelectFile(node.file!.key)}
        >
          <span className="rp-file-tree__row-main">
            <ChangeTypeBadge type={node.file!.changeType} />
            <SessionIcon name="file" size={13} />
            <span>{node.name}</span>
          </span>
          {showScopeBadge ? <span className="rp-change-file__scope">{CHANGE_SCOPE_LABELS[node.file!.scope]}</span> : null}
        </button>
      )}
      {isFolder && !collapsed && node.children.length > 0 ? (
        <div className="rp-file-tree__children">
          {node.children.map((child) => (
            <FileTreeNodeRow
              key={child.key}
              node={child}
              selectedFileKey={selectedFileKey}
              collapsedFolders={collapsedFolders}
              showScopeBadge={showScopeBadge}
              onSelectFile={onSelectFile}
              onToggleFolder={onToggleFolder}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ChangesFileTree({
  files,
  selectedFileKey,
  collapsedFolders,
  showScopeBadge,
  onSelectFile,
  onToggleFolder,
}: {
  files: GitDiffFileViewModel[];
  selectedFileKey: string | null;
  collapsedFolders: Set<string>;
  showScopeBadge: boolean;
  onSelectFile: (fileKey: string) => void;
  onToggleFolder: (folderKey: string) => void;
}) {
  const tree = useMemo(() => buildGitChangesFileTree(files), [files]);

  return (
    <aside className="rp-file-tree" aria-label="Changes file tree">
      <div className="rp-file-tree__header">
        <SessionIcon name="folder-tree" size={14} />
        <span>Files</span>
      </div>
      <div className="rp-file-tree__body">
        {tree.map((node) => (
          <FileTreeNodeRow
            key={node.key}
            node={node}
            selectedFileKey={selectedFileKey}
            collapsedFolders={collapsedFolders}
            showScopeBadge={showScopeBadge}
            onSelectFile={onSelectFile}
            onToggleFolder={onToggleFolder}
          />
        ))}
      </div>
    </aside>
  );
}

function buildPatchForMode(changesPanel: SessionGitPanelData, turnDiff: string, mode: ChangesViewMode): string {
  switch (mode) {
    case "staged":
      return changesPanel.stagedDiff;
    case "branch":
      return changesPanel.branchDiff;
    case "turn":
      return turnDiff;
    case "unstaged":
    default:
      return [changesPanel.unstagedDiff, changesPanel.untrackedDiff]
        .filter((section) => section.trim().length > 0)
        .join("\n");
  }
}

function ChangesSourceSelector({
  activeMode,
  counts,
  menuOpen,
  onToggleMenu,
  onSelect,
}: {
  activeMode: ChangesViewMode;
  counts: Record<ChangesViewMode, number>;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onSelect: (mode: ChangesViewMode) => void;
}) {
  return (
    <div className="rp-changes-source">
      <button
        type="button"
        className="rp-changes-source__button"
        onClick={onToggleMenu}
        aria-label="Select changes source"
        aria-expanded={menuOpen}
      >
        <span className="rp-changes-source__button-label">{CHANGESET_LABELS[activeMode]}</span>
        <span className="rp-doc-tab__count">{counts[activeMode]}</span>
        <SessionIcon name="chevron-down" size={13} />
      </button>
      {menuOpen ? (
        <div className="rp-changes-source__menu" role="menu" aria-label="Changes source menu">
          {(["unstaged", "staged", "branch", "turn"] as ChangesViewMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className="rp-changes-source__item"
              onClick={() => onSelect(mode)}
            >
              <span className="rp-changes-source__item-main">
                <span>{CHANGESET_LABELS[mode]}</span>
                <span className="rp-doc-tab__count">{counts[mode]}</span>
              </span>
              {activeMode === mode ? <SessionIcon name="check" size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ChangesActionBar({
  mode,
  disabled,
  hasFiles,
  onRestore,
  onStage,
  onUnstage,
}: {
  mode: ChangesViewMode;
  disabled: boolean;
  hasFiles: boolean;
  onRestore: () => void;
  onStage: () => void;
  onUnstage: () => void;
}) {
  if (!hasFiles || (mode !== "unstaged" && mode !== "staged")) {
    return null;
  }

  return (
    <div className="rp-changes-action-bar">
      {mode === "unstaged" ? (
        <>
          <button type="button" className="rp-doc-btn rp-doc-btn--ghost" disabled={disabled} onClick={onRestore}>
            <SessionIcon name="undo" size={14} />
            <span>Restore all</span>
          </button>
          <button type="button" className="rp-doc-btn rp-doc-btn--primary" disabled={disabled} onClick={onStage}>
            <SessionIcon name="plus" size={14} />
            <span>Stage all</span>
          </button>
        </>
      ) : (
        <button type="button" className="rp-doc-btn rp-doc-btn--primary" disabled={disabled} onClick={onUnstage}>
          <SessionIcon name="undo" size={14} />
          <span>Unstage all</span>
        </button>
      )}
    </div>
  );
}

export function SessionGitPanel({
  open,
  turnDiff,
  changesPanel,
  onRefreshChanges,
  onStageChanges,
  onUnstageChanges,
  onRestoreChanges,
}: SessionGitPanelProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const sourceMenuRef = useRef<HTMLDivElement | null>(null);
  const workingTreeModel = useMemo(
    () =>
      parseGitChangesViewModel({
        stagedDiff: changesPanel.stagedDiff,
        unstagedDiff: changesPanel.unstagedDiff,
        untrackedDiff: changesPanel.untrackedDiff,
      }),
    [changesPanel.stagedDiff, changesPanel.unstagedDiff, changesPanel.untrackedDiff],
  );
  const branchModel = useMemo(
    () =>
      parseGitChangesViewModel({
        stagedDiff: "",
        unstagedDiff: changesPanel.branchDiff,
        untrackedDiff: "",
      }),
    [changesPanel.branchDiff],
  );
  const turnModel = useMemo(
    () =>
      parseGitChangesViewModel({
        stagedDiff: "",
        unstagedDiff: turnDiff,
        untrackedDiff: "",
      }),
    [turnDiff],
  );
  const unstagedFiles = useMemo(
    () => workingTreeModel.files.filter((file) => file.scope !== "staged"),
    [workingTreeModel.files],
  );
  const stagedFiles = useMemo(() => filterGitChangesFiles(workingTreeModel, "staged"), [workingTreeModel]);
  const [activeMode, setActiveMode] = useState<ChangesViewMode>("unstaged");
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set());
  const [collapsedHunks, setCollapsedHunks] = useState<Set<string>>(new Set());
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [showFileTree, setShowFileTree] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);
  const [selectedFileKey, setSelectedFileKey] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const modeSelectionRef = useRef<"auto" | "manual">("auto");
  const previousOpenRef = useRef(open);
  const previousCwdRef = useRef<string | null>(changesPanel.cwd);
  const datasets = useMemo<Record<ChangesViewMode, ChangesDataset>>(() => ({
    unstaged: {
      id: "unstaged",
      label: CHANGESET_LABELS.unstaged,
      count: summarizeGitDiffFiles(unstagedFiles).files,
      files: unstagedFiles,
      summary: summarizeGitDiffFiles(unstagedFiles),
      rawDiff: [changesPanel.unstagedDiff, changesPanel.untrackedDiff].filter(Boolean).join("\n"),
      emptyLabel: "No unstaged or untracked changes.",
      subtitle: "Review working tree changes before staging them.",
    },
    staged: {
      id: "staged",
      label: CHANGESET_LABELS.staged,
      count: summarizeGitDiffFiles(stagedFiles).files,
      files: stagedFiles,
      summary: summarizeGitDiffFiles(stagedFiles),
      rawDiff: changesPanel.stagedDiff,
      emptyLabel: "No staged changes.",
      subtitle: "Changes already added to the index.",
    },
    branch: {
      id: "branch",
      label: CHANGESET_LABELS.branch,
      count: branchModel.summary.files,
      files: branchModel.files,
      summary: branchModel.summary,
      rawDiff: changesPanel.branchDiff,
      emptyLabel: "No branch changes relative to the base branch.",
      subtitle: changesPanel.branchBaseLabel
        ? `Comparing ${changesPanel.branchHeadLabel ?? "HEAD"} to ${changesPanel.branchBaseLabel}.`
        : "No upstream or base branch is available for comparison.",
    },
    turn: {
      id: "turn",
      label: CHANGESET_LABELS.turn,
      count: turnModel.summary.files,
      files: turnModel.files,
      summary: turnModel.summary,
      rawDiff: turnDiff,
      emptyLabel: turnDiff.trim() ? "No structured file diff is available for the last turn." : "No previous turn changes.",
      subtitle: turnDiff.trim() ? "Showing the last assistant-applied patch." : "No previous turn changes are available.",
    },
  }), [
    branchModel.files,
    branchModel.summary,
    changesPanel.branchBaseLabel,
    changesPanel.branchDiff,
    changesPanel.branchHeadLabel,
    changesPanel.stagedDiff,
    changesPanel.unstagedDiff,
    changesPanel.untrackedDiff,
    stagedFiles,
    turnDiff,
    turnModel.files,
    turnModel.summary,
    unstagedFiles,
  ]);
  const hasAnyGitDiff = useMemo(
    () => datasets.unstaged.files.length > 0 || datasets.staged.files.length > 0 || datasets.branch.files.length > 0,
    [datasets.branch.files.length, datasets.staged.files.length, datasets.unstaged.files.length],
  );
  const preferredMode = useMemo(
    () => pickPreferredChangesMode(datasets, { includeTurn: !changesPanel.loading || hasAnyGitDiff }),
    [changesPanel.loading, datasets, hasAnyGitDiff],
  );
  const activeDataset = datasets[activeMode];
  const visibleFiles = activeDataset.files;
  const selectedFile = useMemo(
    () => visibleFiles.find((file) => file.key === selectedFileKey) ?? visibleFiles[0] ?? null,
    [selectedFileKey, visibleFiles],
  );
  const displayFiles = showFileTree ? (selectedFile ? [selectedFile] : []) : visibleFiles;
  const showLoadingState = changesPanel.loading && !hasAnyGitDiff;

  useEffect(() => {
    if (!open) {
      setMenuOpen(false);
      setSourceMenuOpen(false);
    }
  }, [open]);

  useEffect(() => {
    const justOpened = open && !previousOpenRef.current;
    const cwdChanged = changesPanel.cwd !== previousCwdRef.current;
    if (justOpened || cwdChanged) {
      modeSelectionRef.current = "auto";
    }
    if (open && modeSelectionRef.current === "auto" && preferredMode !== activeMode) {
      setActiveMode(preferredMode);
    }
    previousOpenRef.current = open;
    previousCwdRef.current = changesPanel.cwd;
  }, [activeMode, changesPanel.cwd, open, preferredMode]);

  useEffect(() => {
    const allFiles = [...workingTreeModel.files, ...branchModel.files, ...turnModel.files];
    const fileKeys = new Set(allFiles.map((file) => file.key));
    const hunkKeys = new Set(allFiles.flatMap((file) => file.hunks.map((hunk) => hunk.key)));
    setCollapsedFiles((previous) => new Set([...previous].filter((key) => fileKeys.has(key))));
    setCollapsedHunks((previous) => new Set([...previous].filter((key) => hunkKeys.has(key))));
  }, [branchModel.files, turnModel.files, workingTreeModel.files]);

  useEffect(() => {
    if (!selectedFileKey || visibleFiles.some((file) => file.key === selectedFileKey)) {
      return;
    }
    setSelectedFileKey(visibleFiles[0]?.key ?? null);
  }, [selectedFileKey, visibleFiles]);

  useEffect(() => {
    if (!menuOpen && !sourceMenuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target)) {
        setMenuOpen(false);
      }
      if (!sourceMenuRef.current?.contains(target)) {
        setSourceMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [menuOpen, sourceMenuOpen]);

  useEffect(() => {
    if (copyState === "idle") {
      return;
    }
    const timeout = window.setTimeout(() => setCopyState("idle"), 1500);
    return () => window.clearTimeout(timeout);
  }, [copyState]);

  if (!open) {
    return null;
  }

  const copyPatch = async () => {
    try {
      await navigator.clipboard.writeText(buildPatchForMode(changesPanel, turnDiff, activeMode));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  const collapseAll = () => {
    setCollapsedFiles(new Set(visibleFiles.map((file) => file.key)));
    setCollapsedHunks(new Set(visibleFiles.flatMap((file) => file.hunks.map((hunk) => hunk.key))));
  };

  const expandAll = () => {
    setCollapsedFiles(new Set());
    setCollapsedHunks(new Set());
  };

  return (
    <aside className="right-panel git-panel">
      <div className="right-panel__surface right-panel__surface--doc">
        <div className="rp-doc-header">
          {changesPanel.cwd && changesPanel.repositoryInitialized === true && !changesPanel.error ? (
            showLoadingState ? (
              <div className="muted">Loading changes...</div>
            ) : (
              <div ref={sourceMenuRef}>
                <ChangesSourceSelector
                  activeMode={activeMode}
                  counts={{
                    unstaged: datasets.unstaged.count,
                    staged: datasets.staged.count,
                    branch: datasets.branch.count,
                    turn: datasets.turn.count,
                  }}
                  menuOpen={sourceMenuOpen}
                  onToggleMenu={() => setSourceMenuOpen((previous) => !previous)}
                  onSelect={(mode) => {
                    modeSelectionRef.current = "manual";
                    setActiveMode(mode);
                    setSelectedFileKey(null);
                    setSourceMenuOpen(false);
                  }}
                />
              </div>
            )
          ) : (
            <div />
          )}
          <div className="rp-doc-actions">
            <button
              type="button"
              className="rp-doc-btn rp-doc-btn--icon"
              onClick={onRefreshChanges}
              disabled={changesPanel.loading || !changesPanel.cwd || changesPanel.repositoryInitialized !== true}
              aria-label="Refresh changes"
              title={changesPanel.loading ? "Refreshing changes" : "Refresh changes"}
            >
              <SessionIcon
                name="refresh-cw"
                size={14}
                className={changesPanel.loading ? "rp-doc-btn__icon-spinner" : undefined}
              />
            </button>
            <div className="rp-view-menu" ref={menuRef}>
              <button
                type="button"
                className="rp-doc-btn rp-doc-btn--icon"
                onClick={() => setMenuOpen((previous) => !previous)}
                aria-label="Open changes view options"
                aria-expanded={menuOpen}
                title="View options"
              >
                <SessionIcon name="ellipsis-vertical" size={14} />
              </button>
              {menuOpen ? (
                <div className="rp-view-menu__surface" role="menu" aria-label="Changes view options">
                  <button
                    type="button"
                    className="rp-view-menu__item"
                    onClick={() => setShowFileTree((previous) => !previous)}
                  >
                    <span className="rp-view-menu__item-main">
                      <SessionIcon name="folder-tree" size={14} />
                      <span>{showFileTree ? "Hide file tree" : "Show file tree"}</span>
                    </span>
                    {showFileTree ? <SessionIcon name="check" size={14} /> : null}
                  </button>
                  <button
                    type="button"
                    className="rp-view-menu__item"
                    onClick={() => setSplitView((previous) => !previous)}
                  >
                    <span className="rp-view-menu__item-main">
                      <SessionIcon name="panel-right" size={14} />
                      <span>{splitView ? "Use unified diff view" : "Switch to split diff view"}</span>
                    </span>
                    {splitView ? <SessionIcon name="check" size={14} /> : null}
                  </button>
                  <button
                    type="button"
                    className="rp-view-menu__item"
                    onClick={() => setWrapLines((previous) => !previous)}
                  >
                    <span className="rp-view-menu__item-main">
                      <SessionIcon name="type" size={14} />
                      <span>{wrapLines ? "Disable line wrapping" : "Enable line wrapping"}</span>
                    </span>
                    {wrapLines ? <SessionIcon name="check" size={14} /> : null}
                  </button>
                  <button
                    type="button"
                    className="rp-view-menu__item"
                    onClick={() => {
                      const hasVisibleExpanded = displayFiles.some((file) => !collapsedFiles.has(file.key));
                      if (hasVisibleExpanded) {
                        collapseAll();
                      } else {
                        expandAll();
                      }
                    }}
                  >
                    <span className="rp-view-menu__item-main">
                      <SessionIcon name="minus" size={14} />
                      <span>
                        {displayFiles.some((file) => !collapsedFiles.has(file.key)) ? "Collapse all diffs" : "Expand all diffs"}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="rp-view-menu__item" onClick={() => void copyPatch()}>
                    <span className="rp-view-menu__item-main">
                      <SessionIcon name="file-text" size={14} />
                      <span>{copyState === "copied" ? "Patch copied" : copyState === "failed" ? "Copy failed" : "Copy patch"}</span>
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="rp-doc-editor">
          <div className="rp-doc-editor__pad">
            {!changesPanel.cwd ? <div className="muted">No workspace selected.</div> : null}
            {changesPanel.cwd && changesPanel.repositoryInitialized === null && !changesPanel.error ? (
              <div className="muted">
                {changesPanel.loading ? "Checking whether this workspace is a Git repository..." : "Repository status unavailable."}
              </div>
            ) : null}
            {changesPanel.cwd && changesPanel.repositoryInitialized === false ? (
              <div className="muted">Initialize a Git repository from the toolbar to inspect local changes.</div>
            ) : null}
            {changesPanel.error ? <div className="error">{changesPanel.error}</div> : null}
            {changesPanel.actionError ? <div className="error">{changesPanel.actionError}</div> : null}
            {changesPanel.cwd && changesPanel.repositoryInitialized === true && !changesPanel.error ? (
              showLoadingState ? (
                <div className="muted">Loading local changes...</div>
              ) : (
                <div className="rp-changes">
                  {activeDataset.summary.files > 0 ? (
                    <div className="rp-changes-summary-inline">{formatDiffSummary(activeDataset.summary)}</div>
                  ) : null}
                  {visibleFiles.length > 0 ? (
                    <div className={`rp-changes-layout${showFileTree ? " has-file-tree" : ""}`}>
                      {showFileTree ? (
                        <ChangesFileTree
                          files={visibleFiles}
                          selectedFileKey={selectedFile?.key ?? null}
                          collapsedFolders={collapsedFolders}
                          showScopeBadge={activeMode === "unstaged"}
                          onSelectFile={setSelectedFileKey}
                          onToggleFolder={(folderKey) =>
                            setCollapsedFolders((previous) => {
                              const next = new Set(previous);
                              if (next.has(folderKey)) {
                                next.delete(folderKey);
                              } else {
                                next.add(folderKey);
                              }
                              return next;
                            })
                          }
                        />
                      ) : null}
                      <div className="rp-change-file-list">
                        {displayFiles.map((file) => (
                          <FileCard
                            key={file.key}
                            file={file}
                            collapsed={collapsedFiles.has(file.key)}
                            collapsedHunks={collapsedHunks}
                            splitView={splitView}
                            wrapLines={wrapLines}
                            showScopeBadge={activeMode === "unstaged"}
                            onToggleFile={() =>
                              setCollapsedFiles((previous) => {
                                const next = new Set(previous);
                                if (next.has(file.key)) {
                                  next.delete(file.key);
                                } else {
                                  next.add(file.key);
                                }
                                return next;
                              })
                            }
                            onToggleHunk={(hunkKey) =>
                              setCollapsedHunks((previous) => {
                                const next = new Set(previous);
                                if (next.has(hunkKey)) {
                                  next.delete(hunkKey);
                                } else {
                                  next.add(hunkKey);
                                }
                                return next;
                              })
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ) : activeDataset.rawDiff.trim() ? (
                    <div className="rp-diff">
                      {activeDataset.rawDiff.split("\n").map((line, index) => {
                        const className =
                          line.startsWith("+") && !line.startsWith("+++")
                            ? "rp-diff__line rp-diff__line--add"
                            : line.startsWith("-") && !line.startsWith("---")
                              ? "rp-diff__line rp-diff__line--remove"
                              : line.startsWith("@@")
                                ? "rp-diff__line rp-diff__line--meta"
                                : "rp-diff__line";
                        return (
                          <div key={`${activeMode}-raw-${index}`} className={className}>
                            {line || " "}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="muted">{activeDataset.emptyLabel}</div>
                  )}
                  <ChangesActionBar
                    mode={activeMode}
                    disabled={changesPanel.loading || changesPanel.actionBusy}
                    hasFiles={activeDataset.files.length > 0}
                    onRestore={() => onRestoreChanges(uniquePathsForFiles(activeDataset.files))}
                    onStage={() => onStageChanges(uniquePathsForFiles(activeDataset.files))}
                    onUnstage={() => onUnstageChanges(uniquePathsForFiles(activeDataset.files))}
                  />
                </div>
              )
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  );
}
