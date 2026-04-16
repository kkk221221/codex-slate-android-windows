import parseGitDiff, {
  type AnyChunk,
  type AnyFileChange,
  type AnyLineChange,
  type Chunk,
  type CombinedChunk,
  type GitDiff,
} from "parse-git-diff";

export type GitChangeScope = "staged" | "unstaged" | "untracked";
export type GitChangeFilter = "all" | GitChangeScope;
export type GitChangeType = "A" | "M" | "D" | "R" | "B";
export type GitDiffLineKind = "add" | "remove" | "context" | "message";

export interface GitDiffLineViewModel {
  kind: GitDiffLineKind;
  text: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
}

export interface GitDiffSplitRow {
  key: string;
  kind: "context" | "add" | "remove" | "modify" | "message";
  left: GitDiffLineViewModel | null;
  right: GitDiffLineViewModel | null;
  message: string | null;
}

export interface GitDiffHunkViewModel {
  key: string;
  header: string;
  lines: GitDiffLineViewModel[];
  added: number;
  removed: number;
  binary: boolean;
}

export interface GitDiffFileViewModel {
  key: string;
  scope: GitChangeScope;
  path: string;
  previousPath: string | null;
  displayPath: string;
  changeType: GitChangeType;
  added: number;
  removed: number;
  binary: boolean;
  hunks: GitDiffHunkViewModel[];
}

export interface GitDiffScopeSummary {
  files: number;
  added: number;
  removed: number;
}

export interface GitDiffSummary {
  files: number;
  added: number;
  removed: number;
}

export interface GitChangesViewModel {
  files: GitDiffFileViewModel[];
  summary: GitDiffSummary;
  summaryByScope: Record<GitChangeScope, GitDiffScopeSummary>;
}

export interface GitChangesFileTreeNode {
  key: string;
  name: string;
  path: string;
  file: GitDiffFileViewModel | null;
  children: GitChangesFileTreeNode[];
}

export interface ParseGitChangesInput {
  stagedDiff: string;
  unstagedDiff: string;
  untrackedDiff: string;
}

function parseDiffSafe(diff: string): GitDiff {
  if (!diff.trim()) {
    return { type: "GitDiff", files: [] };
  }
  try {
    return parseGitDiff(diff);
  } catch {
    return { type: "GitDiff", files: [] };
  }
}

function getFileIdentity(file: AnyFileChange): { path: string; previousPath: string | null; changeType: GitChangeType } {
  switch (file.type) {
    case "AddedFile":
      return {
        path: file.path,
        previousPath: null,
        changeType: "A",
      };
    case "DeletedFile":
      return {
        path: file.path,
        previousPath: null,
        changeType: "D",
      };
    case "RenamedFile":
      return {
        path: file.pathAfter,
        previousPath: file.pathBefore,
        changeType: "R",
      };
    case "ChangedFile":
    default:
      return {
        path: file.path,
        previousPath: null,
        changeType: "M",
      };
  }
}

function buildHunkHeader(chunk: Chunk | CombinedChunk): string {
  const fromStart = chunk.type === "CombinedChunk" ? chunk.fromFileRangeA.start : chunk.fromFileRange.start;
  const fromLines = chunk.type === "CombinedChunk" ? chunk.fromFileRangeA.lines : chunk.fromFileRange.lines;
  const toStart = chunk.toFileRange.start;
  const toLines = chunk.toFileRange.lines;
  if (chunk.context) {
    return `@@ -${fromStart},${fromLines} +${toStart},${toLines} @@ ${chunk.context}`;
  }
  return `@@ -${fromStart},${fromLines} +${toStart},${toLines} @@`;
}

function mapLine(line: AnyLineChange): GitDiffLineViewModel {
  switch (line.type) {
    case "AddedLine":
      return {
        kind: "add",
        text: line.content,
        oldLineNumber: null,
        newLineNumber: line.lineAfter,
      };
    case "DeletedLine":
      return {
        kind: "remove",
        text: line.content,
        oldLineNumber: line.lineBefore,
        newLineNumber: null,
      };
    case "UnchangedLine":
      return {
        kind: "context",
        text: line.content,
        oldLineNumber: line.lineBefore,
        newLineNumber: line.lineAfter,
      };
    case "MessageLine":
    default:
      return {
        kind: "message",
        text: line.content,
        oldLineNumber: null,
        newLineNumber: null,
      };
  }
}

function mapChunk(fileKey: string, chunk: AnyChunk, index: number): GitDiffHunkViewModel {
  if (chunk.type === "BinaryFilesChunk") {
    const binaryChunk = chunk as AnyChunk & { pathBefore: string; pathAfter: string };
    return {
      key: `${fileKey}-binary-${index}`,
      header: `${binaryChunk.pathBefore} -> ${binaryChunk.pathAfter}`,
      lines: [
        {
          kind: "message",
          text: "Binary file changed",
          oldLineNumber: null,
          newLineNumber: null,
        },
      ],
      added: 0,
      removed: 0,
      binary: true,
    };
  }

  const lines = chunk.changes.map(mapLine);
  return {
    key: `${fileKey}-hunk-${index}`,
    header: buildHunkHeader(chunk),
    lines,
    added: lines.filter((line) => line.kind === "add").length,
    removed: lines.filter((line) => line.kind === "remove").length,
    binary: false,
  };
}

function buildDisplayPath(path: string, previousPath: string | null): string {
  if (!previousPath || previousPath === path) {
    return path;
  }
  return `${previousPath} -> ${path}`;
}

function buildFileViewModel(file: AnyFileChange, scope: GitChangeScope, index: number): GitDiffFileViewModel {
  const identity = getFileIdentity(file);
  const key = `${scope}:${identity.previousPath ?? identity.path}:${identity.path}:${index}`;
  const hunks = file.chunks.map((chunk, chunkIndex) => mapChunk(key, chunk, chunkIndex));
  const added = hunks.reduce((sum, hunk) => sum + hunk.added, 0);
  const removed = hunks.reduce((sum, hunk) => sum + hunk.removed, 0);
  const binary = hunks.some((hunk) => hunk.binary);
  const changeType = binary && identity.changeType === "M" ? "B" : identity.changeType;

  return {
    key,
    scope,
    path: identity.path,
    previousPath: identity.previousPath,
    displayPath: buildDisplayPath(identity.path, identity.previousPath),
    changeType,
    added,
    removed,
    binary,
    hunks,
  };
}

function summarizeScope(files: GitDiffFileViewModel[]): GitDiffScopeSummary {
  const summary = summarizeGitDiffFiles(files);
  return {
    files: summary.files,
    added: summary.added,
    removed: summary.removed,
  };
}

export function summarizeGitDiffFiles(files: GitDiffFileViewModel[]): GitDiffSummary {
  const uniqueFiles = new Set(files.map((file) => file.path));
  return {
    files: uniqueFiles.size,
    added: files.reduce((sum, file) => sum + file.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0),
  };
}

export function parseGitChangesViewModel(input: ParseGitChangesInput): GitChangesViewModel {
  const stagedFiles = parseDiffSafe(input.stagedDiff).files.map((file, index) => buildFileViewModel(file, "staged", index));
  const unstagedFiles = parseDiffSafe(input.unstagedDiff).files.map((file, index) => buildFileViewModel(file, "unstaged", index));
  const untrackedFiles = parseDiffSafe(input.untrackedDiff).files.map((file, index) => buildFileViewModel(file, "untracked", index));
  const files = [...stagedFiles, ...unstagedFiles, ...untrackedFiles];

  return {
    files,
    summary: summarizeGitDiffFiles(files),
    summaryByScope: {
      staged: summarizeScope(stagedFiles),
      unstaged: summarizeScope(unstagedFiles),
      untracked: summarizeScope(untrackedFiles),
    },
  };
}

export function filterGitChangesFiles(
  model: GitChangesViewModel,
  filter: GitChangeFilter,
): GitDiffFileViewModel[] {
  if (filter === "all") {
    return model.files;
  }
  return model.files.filter((file) => file.scope === filter);
}

export function buildGitDiffSplitRows(hunk: GitDiffHunkViewModel): GitDiffSplitRow[] {
  const rows: GitDiffSplitRow[] = [];
  const lines = hunk.lines;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line) {
      index += 1;
      continue;
    }

    if (line.kind === "context") {
      rows.push({
        key: `${hunk.key}-ctx-${index}`,
        kind: "context",
        left: line,
        right: line,
        message: null,
      });
      index += 1;
      continue;
    }

    if (line.kind === "message") {
      rows.push({
        key: `${hunk.key}-msg-${index}`,
        kind: "message",
        left: null,
        right: null,
        message: line.text,
      });
      index += 1;
      continue;
    }

    const removed: GitDiffLineViewModel[] = [];
    const added: GitDiffLineViewModel[] = [];

    while (index < lines.length && lines[index]?.kind === "remove") {
      removed.push(lines[index]!);
      index += 1;
    }

    while (index < lines.length && lines[index]?.kind === "add") {
      added.push(lines[index]!);
      index += 1;
    }

    const rowCount = Math.max(removed.length, added.length);
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const left = removed[rowIndex] ?? null;
      const right = added[rowIndex] ?? null;
      rows.push({
        key: `${hunk.key}-split-${index}-${rowIndex}`,
        kind: left && right ? "modify" : left ? "remove" : "add",
        left,
        right,
        message: null,
      });
    }
  }

  return rows;
}

function sortTreeNodes(nodes: GitChangesFileTreeNode[]): GitChangesFileTreeNode[] {
  return [...nodes].sort((left, right) => {
    const leftFolder = left.file === null;
    const rightFolder = right.file === null;
    if (leftFolder !== rightFolder) {
      return leftFolder ? -1 : 1;
    }
    return left.name.localeCompare(right.name);
  });
}

export function buildGitChangesFileTree(files: GitDiffFileViewModel[]): GitChangesFileTreeNode[] {
  type MutableTreeNode = GitChangesFileTreeNode & { childMap: Map<string, MutableTreeNode> };
  const root = new Map<string, MutableTreeNode>();

  const ensureDirectoryNode = (
    level: Map<string, MutableTreeNode>,
    currentPath: string,
    name: string,
  ): MutableTreeNode => {
    const key = `dir:${currentPath}`;
    let existing = level.get(key);
    if (!existing) {
      existing = {
        key,
        name,
        path: currentPath,
        file: null,
        children: [],
        childMap: new Map(),
      };
      level.set(key, existing);
    }
    return existing;
  };

  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let currentPath = "";
    let level = root;

    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]!;
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLeaf = index === parts.length - 1;
      if (isLeaf) {
        level.set(`file:${file.key}:${currentPath}`, {
          key: `file:${file.key}:${currentPath}`,
          name: part,
          path: currentPath,
          file,
          children: [],
          childMap: new Map(),
        });
        continue;
      }
      const directoryNode = ensureDirectoryNode(level, currentPath, part);
      level = directoryNode.childMap;
    }
  }

  const finalize = (level: Map<string, MutableTreeNode>): GitChangesFileTreeNode[] =>
    sortTreeNodes(
      [...level.values()].map((node) => ({
        key: node.key,
        name: node.name,
        path: node.path,
        file: node.file,
        children: finalize(node.childMap),
      })),
    );

  return finalize(root);
}
