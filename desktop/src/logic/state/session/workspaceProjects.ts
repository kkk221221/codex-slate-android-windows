import type { ThreadListEntry } from "../appTypes";
import type { WorkspaceProject } from "../../../shared/appserver";

export function normalizeWorkspacePath(value: string): string {
  let normalized = value.trim();
  if (normalized.startsWith("\\\\?\\UNC\\")) {
    normalized = `\\\\${normalized.slice("\\\\?\\UNC\\".length)}`;
  } else if (normalized.startsWith("\\\\?\\")) {
    normalized = normalized.slice("\\\\?\\".length);
  }
  return normalized.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function matchProjectRootLength(thread: ThreadListEntry, project: WorkspaceProject): number {
  const threadPath = normalizeWorkspacePath(thread.cwd);
  let bestLength = -1;
  for (const root of project.roots) {
    const rootPath = normalizeWorkspacePath(root);
    if (threadPath === rootPath || threadPath.startsWith(`${rootPath}/`)) {
      bestLength = Math.max(bestLength, rootPath.length);
    }
  }
  return bestLength;
}

export function threadBelongsToProject(
  thread: ThreadListEntry,
  project: WorkspaceProject,
  explicitProjectId: string | null,
): boolean {
  if (explicitProjectId !== null) {
    return explicitProjectId === project.id;
  }
  return matchProjectRootLength(thread, project) >= 0;
}

export function resolveThreadProjectId(
  thread: ThreadListEntry,
  projects: WorkspaceProject[],
  threadProjectIdsByThreadId: Record<string, string>,
): string | null {
  const explicitProjectId = threadProjectIdsByThreadId[thread.id] ?? null;
  if (explicitProjectId && projects.some((project) => project.id === explicitProjectId)) {
    return explicitProjectId;
  }
  let bestProjectId: string | null = null;
  let bestMatchLength = -1;
  for (const project of projects) {
    const matchLength = matchProjectRootLength(thread, project);
    if (matchLength > bestMatchLength) {
      bestMatchLength = matchLength;
      bestProjectId = project.id;
    }
  }
  return bestProjectId;
}

export function filterThreadsForProject(
  threads: ThreadListEntry[],
  projects: WorkspaceProject[],
  threadProjectIdsByThreadId: Record<string, string>,
  projectId: string | null,
): ThreadListEntry[] {
  if (!projectId) {
    return threads;
  }
  const project = projects.find((entry) => entry.id === projectId) ?? null;
  if (!project) {
    return threads;
  }
  return threads.filter((thread) => threadBelongsToProject(thread, project, threadProjectIdsByThreadId[thread.id] ?? null));
}

export function resolvePreferredProjectRoot(
  projects: WorkspaceProject[],
  projectId: string | null,
): string | null {
  return projects.find((project) => project.id === projectId)?.primaryRoot ?? null;
}
