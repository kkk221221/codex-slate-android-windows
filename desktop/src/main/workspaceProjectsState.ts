import type { WorkspaceProject, WorkspaceProjectsSnapshot } from "../shared/appserver";

export interface WorkspaceThreadLike {
  id: string;
  cwd: string;
}

export interface WorkspaceProjectsStateRecord extends WorkspaceProjectsSnapshot {
  hiddenRootPathKeys: string[];
}

export interface LegacyWorkspaceRootsSnapshot {
  savedRoots: string[];
  activeRoots: string[];
  labels: Record<string, string>;
}

function stripWindowsExtendedPathPrefix(value: string): string {
  if (value.startsWith("\\\\?\\UNC\\")) {
    return `\\\\${value.slice("\\\\?\\UNC\\".length)}`;
  }
  if (value.startsWith("\\\\?\\")) {
    return value.slice("\\\\?\\".length);
  }
  return value;
}

export function normalizeWorkspaceProjectPath(value: string): string {
  return stripWindowsExtendedPathPrefix(value).replace(/\//g, "\\").replace(/[\\/]+$/, "").trim();
}

export function workspaceProjectPathKey(value: string): string {
  return normalizeWorkspaceProjectPath(value).replace(/\\/g, "/").toLowerCase();
}

export function workspaceProjectDefaultName(rootPath: string): string {
  const normalized = normalizeWorkspaceProjectPath(rootPath);
  const segments = normalized.split(/[/\\]+/).filter(Boolean);
  return segments.at(-1) ?? normalized;
}

function makeWorkspaceProjectId(): string {
  return `project-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function legacySplitWorkspaceProjectId(projectId: string, rootPath: string): string {
  const pathKey = workspaceProjectPathKey(rootPath);
  let hash = 2166136261;
  for (let index = 0; index < pathKey.length; index += 1) {
    hash ^= pathKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `project-legacy-${projectId}-${(hash >>> 0).toString(36)}`;
}

function migratedWorkspaceProjectId(rootPath: string): string {
  const pathKey = workspaceProjectPathKey(rootPath);
  let hash = 2166136261;
  for (let index = 0; index < pathKey.length; index += 1) {
    hash ^= pathKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `project-migrated-${(hash >>> 0).toString(36)}`;
}

function sortWorkspaceProjects(projects: WorkspaceProject[]): WorkspaceProject[] {
  return [...projects].sort((left, right) => {
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    return left.name.localeCompare(right.name);
  });
}

function parseWorkspaceProject(value: unknown): WorkspaceProject | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const createdAt = typeof record.createdAt === "number" ? record.createdAt : Date.now();
  const updatedAt = typeof record.updatedAt === "number" ? record.updatedAt : createdAt;
  const rootsValue = Array.isArray(record.roots) ? record.roots : [];
  const uniqueRoots = new Set<string>();
  const roots: string[] = [];
  for (const root of rootsValue) {
    if (typeof root !== "string" || !root.trim()) {
      continue;
    }
    const normalizedRoot = normalizeWorkspaceProjectPath(root);
    const rootKey = workspaceProjectPathKey(normalizedRoot);
    if (uniqueRoots.has(rootKey)) {
      continue;
    }
    uniqueRoots.add(rootKey);
    roots.push(normalizedRoot);
  }
  if (!id || roots.length === 0) {
    return null;
  }
  const primaryRootRaw = typeof record.primaryRoot === "string" ? record.primaryRoot.trim() : "";
  const normalizedPrimaryRoot = primaryRootRaw
    ? normalizeWorkspaceProjectPath(primaryRootRaw)
    : roots[0] ?? null;
  const primaryRoot =
    roots.find((root) => workspaceProjectPathKey(root) === workspaceProjectPathKey(normalizedPrimaryRoot ?? "")) ??
    roots[0] ??
    null;
  if (!primaryRoot) {
    return null;
  }
  return {
    id,
    name: name || workspaceProjectDefaultName(primaryRoot),
    roots,
    primaryRoot,
    createdAt,
    updatedAt: Math.max(updatedAt, createdAt),
  };
}

function splitLegacyProjects(projects: WorkspaceProject[]): WorkspaceProject[] {
  const seenRootKeys = new Set<string>();
  const nextProjects: WorkspaceProject[] = [];

  for (const project of projects) {
    const orderedRoots = [
      project.primaryRoot,
      ...project.roots.filter((root) => workspaceProjectPathKey(root) !== workspaceProjectPathKey(project.primaryRoot)),
    ];
    for (const [index, root] of orderedRoots.entries()) {
      const rootKey = workspaceProjectPathKey(root);
      if (seenRootKeys.has(rootKey)) {
        continue;
      }
      seenRootKeys.add(rootKey);
      nextProjects.push({
        id: index === 0 ? project.id : legacySplitWorkspaceProjectId(project.id, root),
        name: index === 0 ? project.name : workspaceProjectDefaultName(root),
        roots: [root],
        primaryRoot: root,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
      });
    }
  }

  return sortWorkspaceProjects(nextProjects);
}

export function createWorkspaceProjectRecord(rootPath: string, name?: string | null): WorkspaceProject {
  const normalizedRoot = normalizeWorkspaceProjectPath(rootPath);
  const timestamp = Date.now();
  return {
    id: makeWorkspaceProjectId(),
    name: name?.trim() || workspaceProjectDefaultName(normalizedRoot),
    roots: [normalizedRoot],
    primaryRoot: normalizedRoot,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function parseWorkspaceProjects(value: unknown): WorkspaceProject[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const uniqueIds = new Set<string>();
  const parsedProjects: WorkspaceProject[] = [];
  for (const item of value) {
    const project = parseWorkspaceProject(item);
    if (!project || uniqueIds.has(project.id)) {
      continue;
    }
    uniqueIds.add(project.id);
    parsedProjects.push(project);
  }
  return splitLegacyProjects(parsedProjects);
}

export function parseThreadWorkspaceProjectIds(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const parsed: Record<string, string> = {};
  for (const [threadId, projectId] of Object.entries(value as Record<string, unknown>)) {
    if (typeof threadId !== "string" || !threadId.trim()) {
      continue;
    }
    if (typeof projectId !== "string" || !projectId.trim()) {
      continue;
    }
    parsed[threadId] = projectId.trim();
  }
  return parsed;
}

export function parseWorkspaceProjectHiddenRoots(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const unique = new Set<string>();
  const hiddenRoots: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.trim()) {
      continue;
    }
    const rootKey = workspaceProjectPathKey(entry);
    if (unique.has(rootKey)) {
      continue;
    }
    unique.add(rootKey);
    hiddenRoots.push(rootKey);
  }
  return hiddenRoots;
}

function parseLegacyWorkspaceRootPaths(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const uniqueRootKeys = new Set<string>();
  const roots: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.trim()) {
      continue;
    }
    const normalizedRoot = normalizeWorkspaceProjectPath(entry);
    const rootKey = workspaceProjectPathKey(normalizedRoot);
    if (uniqueRootKeys.has(rootKey)) {
      continue;
    }
    uniqueRootKeys.add(rootKey);
    roots.push(normalizedRoot);
  }
  return roots;
}

function parseLegacyWorkspaceRootLabels(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const labelsByRootKey: Record<string, string> = {};
  for (const [rootPath, name] of Object.entries(value as Record<string, unknown>)) {
    if (typeof rootPath !== "string" || !rootPath.trim()) {
      continue;
    }
    if (typeof name !== "string" || !name.trim()) {
      continue;
    }
    labelsByRootKey[workspaceProjectPathKey(rootPath)] = name.trim();
  }
  return labelsByRootKey;
}

export function migrateLegacyWorkspaceRootsState(
  savedRootsValue: unknown,
  activeRootsValue: unknown,
  labelsValue: unknown,
): WorkspaceProjectsStateRecord | null {
  const savedRoots = parseLegacyWorkspaceRootPaths(savedRootsValue);
  const activeRoots = parseLegacyWorkspaceRootPaths(activeRootsValue);
  const labelsByRootKey = parseLegacyWorkspaceRootLabels(labelsValue);

  const orderedRoots = [...savedRoots];
  const existingRootKeys = new Set(orderedRoots.map((root) => workspaceProjectPathKey(root)));
  for (const activeRoot of activeRoots) {
    const rootKey = workspaceProjectPathKey(activeRoot);
    if (existingRootKeys.has(rootKey)) {
      continue;
    }
    existingRootKeys.add(rootKey);
    orderedRoots.push(activeRoot);
  }

  if (orderedRoots.length === 0) {
    return null;
  }

  const totalRoots = orderedRoots.length;
  const projects = orderedRoots.map((rootPath, index) => {
    const rootKey = workspaceProjectPathKey(rootPath);
    const timestamp = totalRoots - index;
    return {
      id: migratedWorkspaceProjectId(rootPath),
      name: labelsByRootKey[rootKey] ?? workspaceProjectDefaultName(rootPath),
      roots: [rootPath],
      primaryRoot: rootPath,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  });

  const selectedRootKey = activeRoots[0] ? workspaceProjectPathKey(activeRoots[0]) : null;
  const selectedProjectId =
    selectedRootKey === null
      ? null
      : projects.find((project) => workspaceProjectPathKey(project.primaryRoot) === selectedRootKey)?.id ?? null;

  return normalizeWorkspaceProjectsState({
    projects,
    selectedProjectId,
    threadProjectIdsByThreadId: {},
    hiddenRootPathKeys: [],
  });
}

export function toLegacyWorkspaceRootsState(
  state: WorkspaceProjectsStateRecord,
): LegacyWorkspaceRootsSnapshot {
  const normalized = normalizeWorkspaceProjectsState(state);
  const labels: Record<string, string> = {};
  for (const project of normalized.projects) {
    if (project.name === workspaceProjectDefaultName(project.primaryRoot)) {
      continue;
    }
    labels[project.primaryRoot] = project.name;
  }

  const selectedProject =
    normalized.selectedProjectId === null
      ? null
      : normalized.projects.find((project) => project.id === normalized.selectedProjectId) ?? null;

  return {
    savedRoots: normalized.projects.map((project) => project.primaryRoot),
    activeRoots: selectedProject ? [selectedProject.primaryRoot] : [],
    labels,
  };
}

export function ensureSelectedWorkspaceProjectId(
  projects: WorkspaceProject[],
  selectedProjectId: string | null,
): string | null {
  if (selectedProjectId && projects.some((project) => project.id === selectedProjectId)) {
    return selectedProjectId;
  }
  return projects[0]?.id ?? null;
}

export function sanitizeThreadWorkspaceProjectIds(
  idsByThreadId: Record<string, string>,
  projects: WorkspaceProject[],
): Record<string, string> {
  const validProjectIds = new Set(projects.map((project) => project.id));
  return Object.fromEntries(
    Object.entries(idsByThreadId).filter(([, projectId]) => validProjectIds.has(projectId)),
  );
}

export function sanitizeWorkspaceProjectHiddenRoots(
  hiddenRootPathKeys: string[],
  projects: WorkspaceProject[],
): string[] {
  const visibleRootKeys = new Set(projects.map((project) => workspaceProjectPathKey(project.primaryRoot)));
  return hiddenRootPathKeys.filter((rootKey) => !visibleRootKeys.has(rootKey));
}

export function normalizeWorkspaceProjectsState(state: WorkspaceProjectsStateRecord): WorkspaceProjectsStateRecord {
  const projects = parseWorkspaceProjects(state.projects);
  const selectedProjectId = ensureSelectedWorkspaceProjectId(projects, state.selectedProjectId);
  return {
    projects,
    selectedProjectId,
    threadProjectIdsByThreadId: sanitizeThreadWorkspaceProjectIds(state.threadProjectIdsByThreadId, projects),
    hiddenRootPathKeys: sanitizeWorkspaceProjectHiddenRoots(state.hiddenRootPathKeys, projects),
  };
}

function findProjectByRootPath(
  projects: WorkspaceProject[],
  rootPath: string,
): WorkspaceProject | null {
  const rootKey = workspaceProjectPathKey(rootPath);
  return projects.find((project) => workspaceProjectPathKey(project.primaryRoot) === rootKey) ?? null;
}

export function createWorkspaceProjectInState(
  state: WorkspaceProjectsStateRecord,
  rootPath: string,
  name?: string | null,
): WorkspaceProjectsStateRecord {
  const normalizedRoot = normalizeWorkspaceProjectPath(rootPath);
  const createdProject = createWorkspaceProjectRecord(normalizedRoot, name);
  const existing = findProjectByRootPath(state.projects, normalizedRoot);
  const rootKey = workspaceProjectPathKey(normalizedRoot);
  if (existing) {
    return normalizeWorkspaceProjectsState({
      ...state,
      selectedProjectId: existing.id,
      hiddenRootPathKeys: state.hiddenRootPathKeys.filter((entry) => entry !== rootKey),
    });
  }
  return normalizeWorkspaceProjectsState({
    projects: [createdProject, ...state.projects],
    selectedProjectId: createdProject.id,
    threadProjectIdsByThreadId: state.threadProjectIdsByThreadId,
    hiddenRootPathKeys: state.hiddenRootPathKeys.filter((entry) => entry !== rootKey),
  });
}

export function renameWorkspaceProjectInState(
  state: WorkspaceProjectsStateRecord,
  projectId: string,
  name: string,
): WorkspaceProjectsStateRecord {
  if (!state.projects.some((project) => project.id === projectId)) {
    throw new Error("Project not found.");
  }
  return normalizeWorkspaceProjectsState({
    ...state,
    projects: state.projects.map((project) =>
      project.id === projectId ? { ...project, name, updatedAt: Date.now() } : project,
    ),
  });
}

export function selectWorkspaceProjectInState(
  state: WorkspaceProjectsStateRecord,
  projectId: string | null,
): WorkspaceProjectsStateRecord {
  return normalizeWorkspaceProjectsState({
    ...state,
    selectedProjectId: projectId,
  });
}

export function removeWorkspaceProjectRootFromState(
  state: WorkspaceProjectsStateRecord,
  projectId: string,
  rootPath: string,
): WorkspaceProjectsStateRecord {
  const target = state.projects.find((project) => project.id === projectId) ?? null;
  if (!target) {
    throw new Error("Project not found.");
  }
  const normalizedRoot = normalizeWorkspaceProjectPath(rootPath);
  const rootKey = workspaceProjectPathKey(normalizedRoot);
  if (workspaceProjectPathKey(target.primaryRoot) !== rootKey) {
    return normalizeWorkspaceProjectsState(state);
  }
  return normalizeWorkspaceProjectsState({
    projects: state.projects.filter((project) => project.id !== projectId),
    selectedProjectId: state.selectedProjectId === projectId ? null : state.selectedProjectId,
    threadProjectIdsByThreadId: Object.fromEntries(
      Object.entries(state.threadProjectIdsByThreadId).filter(([, assignedProjectId]) => assignedProjectId !== projectId),
    ),
    hiddenRootPathKeys: [...state.hiddenRootPathKeys, rootKey],
  });
}

export function assignThreadWorkspaceProjectInState(
  state: WorkspaceProjectsStateRecord,
  threadId: string,
  projectId: string | null,
): WorkspaceProjectsStateRecord {
  if (projectId && !state.projects.some((project) => project.id === projectId)) {
    throw new Error("Project not found.");
  }
  const threadProjectIdsByThreadId = { ...state.threadProjectIdsByThreadId };
  if (projectId === null) {
    delete threadProjectIdsByThreadId[threadId];
  } else {
    threadProjectIdsByThreadId[threadId] = projectId;
  }
  return normalizeWorkspaceProjectsState({
    ...state,
    threadProjectIdsByThreadId,
  });
}

export function syncWorkspaceProjectsWithThreads(
  state: WorkspaceProjectsStateRecord,
  threads: WorkspaceThreadLike[],
): WorkspaceProjectsStateRecord {
  let nextState = normalizeWorkspaceProjectsState(state);
  const preferredSelectedProjectId = nextState.selectedProjectId;

  for (const thread of threads) {
    const cwd = thread.cwd.trim();
    if (!cwd) {
      continue;
    }
    const rootKey = workspaceProjectPathKey(cwd);
    if (nextState.hiddenRootPathKeys.includes(rootKey)) {
      continue;
    }
    let project = findProjectByRootPath(nextState.projects, cwd);
    if (!project) {
      nextState = createWorkspaceProjectInState(nextState, cwd, null);
      project = findProjectByRootPath(nextState.projects, cwd);
      if (!project) {
        continue;
      }
    }
    nextState = assignThreadWorkspaceProjectInState(nextState, thread.id, project.id);
  }

  return normalizeWorkspaceProjectsState({
    ...nextState,
    selectedProjectId: preferredSelectedProjectId,
  });
}
