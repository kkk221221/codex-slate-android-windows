import type {
  AppServerMethod,
  CodexDesktopApi,
  RequestParams,
  RequestResult,
} from "../shared/appserver";
import { createDefaultAppearanceSettings, normalizeAppearanceSettings } from "../shared/appearance";

type NotificationListener = Parameters<CodexDesktopApi["onNotification"]>[0];
type ServerRequestListener = Parameters<CodexDesktopApi["onServerRequest"]>[0];
type ApiParams<K extends keyof CodexDesktopApi> = Parameters<CodexDesktopApi[K]>[0];

interface StubThread {
  id: string;
  preview: string;
  name: string | null;
  modelProvider: string;
  cwd: string;
  createdAt: number;
  updatedAt: number;
  status: string;
  archived: boolean;
  ephemeral: boolean;
  turns: unknown[];
}

interface StubState {
  threads: StubThread[];
  projects: Array<{
    id: string;
    name: string;
    roots: string[];
    primaryRoot: string;
    createdAt: number;
    updatedAt: number;
  }>;
  selectedProjectId: string | null;
  threadProjectIdsByThreadId: Record<string, string>;
  config: Record<string, unknown>;
  appearance: ReturnType<typeof createDefaultAppearanceSettings>;
  localEnvironments: Record<string, string>;
  activeLocalEnvironment: string;
  notificationListeners: Set<NotificationListener>;
  serverRequestListeners: Set<ServerRequestListener>;
}

const STUB_STATE_KEY = "__CODEX_FULL_DEV_STUB__";
const WORKSPACE_CWD = "D:/github/codex/codex-full";

function nowMinus(minutes: number) {
  return Date.now() - minutes * 60_000;
}

function createThread(input: Partial<StubThread> & Pick<StubThread, "id" | "preview">): StubThread {
  return {
    id: input.id,
    preview: input.preview,
    name: input.name ?? null,
    modelProvider: input.modelProvider ?? "anthropic",
    cwd: input.cwd ?? WORKSPACE_CWD,
    createdAt: input.createdAt ?? Date.now(),
    updatedAt: input.updatedAt ?? Date.now(),
    status: input.status ?? "idle",
    archived: input.archived ?? false,
    ephemeral: input.ephemeral ?? true,
    turns: input.turns ?? [],
  };
}

function createInitialStubState(): StubState {
  const defaultProjectId = "stub-project-1";
  return {
    threads: [
      createThread({
        id: "stub-thread-1",
        preview: "Update design for Liquid Glass",
        name: "Update design for Liquid Glass",
        updatedAt: nowMinus(24),
      }),
      createThread({
        id: "stub-thread-2",
        preview: "Investigate build errors",
        name: "Investigate build errors",
        updatedAt: nowMinus(10 * 60),
      }),
      createThread({
        id: "stub-thread-3",
        preview: "Migrate Realtime speech-to-speech",
        name: "Migrate Realtime speech-to-speech",
        updatedAt: nowMinus(3),
      }),
      createThread({
        id: "stub-thread-4",
        preview: "Upgrade Next.js and Conversations",
        name: "Upgrade Next.js and Conversations",
        updatedAt: nowMinus(8),
      }),
      createThread({
        id: "stub-thread-5",
        preview: "Add Travel Log screen",
        name: "Add Travel Log screen",
        updatedAt: nowMinus(4 * 60),
      }),
      createThread({
        id: "stub-thread-6",
        preview: "Implement Figma home screen",
        name: "Implement Figma home screen",
        updatedAt: nowMinus(3 * 60),
      }),
      createThread({
        id: "stub-thread-7",
        preview: "Document MCP configuration flow",
        name: "Document MCP configuration flow",
        updatedAt: nowMinus(90),
      }),
    ],
    projects: [
      {
        id: defaultProjectId,
        name: "codex-full",
        roots: [WORKSPACE_CWD, "D:/github/codex/core"],
        primaryRoot: WORKSPACE_CWD,
        createdAt: nowMinus(7 * 24 * 60),
        updatedAt: nowMinus(5),
      },
    ],
    selectedProjectId: defaultProjectId,
    threadProjectIdsByThreadId: {
      "stub-thread-1": defaultProjectId,
      "stub-thread-2": defaultProjectId,
      "stub-thread-3": defaultProjectId,
      "stub-thread-4": defaultProjectId,
      "stub-thread-5": defaultProjectId,
      "stub-thread-6": defaultProjectId,
      "stub-thread-7": defaultProjectId,
    },
    config: {
      developer_instructions: "Keep the UI compact and faithful to the design source.",
      desktop: {
        embedded_browser: {
          enabled: false,
        },
      },
      mcp_servers: {
        github: { enabled: true },
        figma: { enabled: false },
      },
    },
    appearance: createDefaultAppearanceSettings(),
    localEnvironments: {
      "default.toml": [
        'ANTHROPIC_API_KEY = ""',
        'OPENAI_API_KEY = ""',
        'DEEPSEEK_API_KEY = ""',
        'QWEN_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/responses"',
      ].join("\n"),
    },
    activeLocalEnvironment: "default.toml",
    notificationListeners: new Set(),
    serverRequestListeners: new Set(),
  };
}

function getStubState(): StubState {
  const record = globalThis as unknown as Record<string, unknown>;
  const existing = record[STUB_STATE_KEY];
  if (existing) {
    return existing as StubState;
  }
  const created = createInitialStubState();
  record[STUB_STATE_KEY] = created;
  return created;
}

function cloneThread(thread: StubThread) {
  return {
    id: thread.id,
    preview: thread.preview,
    name: thread.name,
    modelProvider: thread.modelProvider,
    cwd: thread.cwd,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    status: thread.status,
    ephemeral: thread.ephemeral,
  };
}

function cloneThreadWithTurns(thread: StubThread) {
  return {
    ...cloneThread(thread),
    turns: [...thread.turns],
  };
}

function cloneProjects(state: StubState) {
  return {
    projects: state.projects.map((project) => ({
      ...project,
      roots: [...project.roots],
    })),
    selectedProjectId: state.selectedProjectId,
    threadProjectIdsByThreadId: { ...state.threadProjectIdsByThreadId },
  };
}

function listThreadsForArchiveState(state: StubState, archived: boolean) {
  return state.threads
    .filter((thread) => thread.archived === archived)
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

function findThread(state: StubState, threadId: string) {
  return state.threads.find((thread) => thread.id === threadId) ?? null;
}

function applyKeyPath(root: Record<string, unknown>, keyPath: string, value: unknown) {
  const parts = keyPath.split(".").filter(Boolean);
  let cursor: Record<string, unknown> = root;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    if (!part) {
      continue;
    }
    const next = cursor[part];
    if (!next || typeof next !== "object" || Array.isArray(next)) {
      cursor[part] = {};
    }
    cursor = cursor[part] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (leaf) {
    cursor[leaf] = value;
  }
}

function makeModels() {
  return [
    {
      model: "anthropic:claude-3.5-sonnet",
      displayName: "Claude 3.5 Sonnet",
      hidden: false,
      isDefault: true,
    },
    {
      model: "openai:gpt-5.2-codex",
      displayName: "GPT-5.2 Codex",
      hidden: false,
      isDefault: false,
    },
    {
      model: "deepseek:deepseek-chat",
      displayName: "DeepSeek Chat",
      hidden: false,
      isDefault: false,
    },
    {
      model: "qwen:qwen-max",
      displayName: "Qwen Max",
      hidden: false,
      isDefault: false,
    },
  ];
}

function makeMcpServers() {
  return [
    {
      name: "github",
      authStatus: "loggedIn",
      tools: {
        search_repos: {},
        create_issue: {},
      },
      resources: [{ name: "repo" }],
      resourceTemplates: [{ name: "repo-template" }],
    },
    {
      name: "figma",
      authStatus: "notLoggedIn",
      tools: {
        read_file: {},
      },
      resources: [],
      resourceTemplates: [],
    },
  ];
}

function makeRateLimits() {
  const hourReset = Date.now() + 45 * 60_000;
  const weekReset = Date.now() + 6 * 24 * 60 * 60_000;
  return {
    primary: {
      usedPercent: 85,
      windowDurationMins: 60,
      resetsAt: hourReset,
    },
    secondary: {
      usedPercent: 95,
      windowDurationMins: 7 * 24 * 60,
      resetsAt: weekReset,
    },
  };
}

function makeSkillsData() {
  return [
    {
      cwd: WORKSPACE_CWD,
      errors: [],
      skills: [
        {
          name: "doc",
          description: "Read and edit .docx documents with visual checks.",
          path: "C:/Users/kkk/.codex/skills/doc/SKILL.md",
          scope: "user",
          enabled: true,
        },
        {
          name: "skill-installer",
          description: "Install curated skills into $CODEX_HOME/skills.",
          path: "C:/Users/kkk/.codex/skills/.system/skill-installer/SKILL.md",
          scope: "system",
          enabled: true,
        },
      ],
    },
  ];
}

function makeSupportedProviders() {
  return [
    {
      vendor: "anthropic",
      displayName: "Anthropic",
      defaultModelSlug: "anthropic:claude-3.5-sonnet",
      wireApi: "anthropic_messages",
      apiKeyEnvKeys: ["ANTHROPIC_API_KEY"],
      baseUrlEnvKeys: ["ANTHROPIC_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: false,
    },
    {
      vendor: "openai",
      displayName: "OpenAI",
      defaultModelSlug: "openai:gpt-5.2-codex",
      wireApi: "responses",
      apiKeyEnvKeys: ["OPENAI_API_KEY"],
      baseUrlEnvKeys: ["OPENAI_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: false,
    },
    {
      vendor: "deepseek",
      displayName: "DeepSeek",
      defaultModelSlug: "deepseek:deepseek-chat",
      wireApi: "anthropic_messages",
      apiKeyEnvKeys: ["DEEPSEEK_API_KEY"],
      baseUrlEnvKeys: ["DEEPSEEK_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: false,
    },
    {
      vendor: "qwen",
      displayName: "Qwen",
      defaultModelSlug: "qwen:qwen-max",
      wireApi: "responses",
      apiKeyEnvKeys: ["QWEN_API_KEY"],
      baseUrlEnvKeys: ["QWEN_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: true,
    },
    {
      vendor: "google",
      displayName: "Google",
      defaultModelSlug: "google:gemini-2.5-pro",
      wireApi: "responses",
      apiKeyEnvKeys: ["GOOGLE_API_KEY"],
      baseUrlEnvKeys: ["GOOGLE_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: false,
    },
    {
      vendor: "xai",
      displayName: "xAI",
      defaultModelSlug: "xai:grok-3",
      wireApi: "responses",
      apiKeyEnvKeys: ["XAI_API_KEY"],
      baseUrlEnvKeys: ["XAI_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: false,
    },
    {
      vendor: "ollama",
      displayName: "Ollama",
      defaultModelSlug: "ollama:llama3.1",
      wireApi: "responses",
      apiKeyEnvKeys: [],
      baseUrlEnvKeys: ["OLLAMA_BASE_URL"],
      versionEnvKeys: [],
      requiresApiKey: false,
      requiresBaseUrl: true,
    },
  ];
}

function buildShellCommandOutput(command: string[]) {
  return {
    stdout: `stub executed: ${command.join(" ")}`,
    stderr: "",
    exitCode: 0,
  };
}

function createDevStub(): CodexDesktopApi {
  const state = getStubState();

  const api = {
    initialize: async () => ({} as unknown),
    startThread: async (params?: ApiParams<"startThread">) => {
      const requestedCwd = typeof params?.cwd === "string" && params.cwd.trim() ? params.cwd.trim() : WORKSPACE_CWD;
      const thread = createThread({
        id: `stub-thread-${state.threads.length + 1}`,
        preview: "New thread",
        name: "New thread",
        cwd: requestedCwd,
        updatedAt: Date.now(),
      });
      state.threads.unshift(thread);
      return { thread: cloneThread(thread) } as unknown;
    },
    listThreads: async (params: ApiParams<"listThreads">) => {
      const archived = params?.archived ?? false;
      return {
        data: listThreadsForArchiveState(state, archived).map(cloneThread),
        nextCursor: null,
      } as unknown;
    },
    readThread: async ({ threadId }: ApiParams<"readThread">) => {
      const thread = findThread(state, threadId) ?? state.threads[0];
      return {
        thread: thread ? cloneThreadWithTurns(thread) : null,
      } as unknown;
    },
    resumeThread: async ({ threadId }: ApiParams<"resumeThread">) => {
      const thread = findThread(state, threadId) ?? state.threads[0];
      if (!thread) {
        throw new Error(`Unknown thread: ${threadId}`);
      }
      thread.updatedAt = Date.now();
      return {
        thread: cloneThreadWithTurns(thread),
      } as unknown;
    },
    forkThread: async ({ threadId }: ApiParams<"forkThread">) => {
      const source = findThread(state, threadId) ?? state.threads[0];
      if (!source) {
        throw new Error(`Unknown thread: ${threadId}`);
      }
      const forked = createThread({
        id: `stub-thread-${state.threads.length + 1}`,
        preview: source.preview,
        name: source.name ? `${source.name} (fork)` : "Forked thread",
        modelProvider: source.modelProvider,
        cwd: source.cwd,
        updatedAt: Date.now(),
        turns: [...source.turns],
      });
      state.threads.unshift(forked);
      return { thread: cloneThreadWithTurns(forked) } as unknown;
    },
    archiveThread: async ({ threadId }: ApiParams<"archiveThread">) => {
      const thread = findThread(state, threadId);
      if (thread) {
        thread.archived = true;
        thread.updatedAt = Date.now();
      }
      return {} as unknown;
    },
    unarchiveThread: async ({ threadId }: ApiParams<"unarchiveThread">) => {
      const thread = findThread(state, threadId);
      if (!thread) {
        throw new Error(`Unknown thread: ${threadId}`);
      }
      thread.archived = false;
      thread.updatedAt = Date.now();
      return { thread: cloneThread(thread) } as unknown;
    },
    setThreadName: async ({ threadId, name }: ApiParams<"setThreadName">) => {
      const thread = findThread(state, threadId);
      if (!thread) {
        throw new Error(`Unknown thread: ${threadId}`);
      }
      thread.name = name;
      thread.preview = name;
      thread.updatedAt = Date.now();
      return {} as unknown;
    },
    startThreadCompaction: async () => ({} as unknown),
    rollbackThread: async ({ threadId }: ApiParams<"rollbackThread">) => {
      const thread = findThread(state, threadId);
      if (!thread) {
        throw new Error(`Unknown thread: ${threadId}`);
      }
      thread.updatedAt = Date.now();
      return { thread: cloneThreadWithTurns(thread) } as unknown;
    },
    steerTurn: async () => ({} as unknown),
    interruptTurn: async () => ({} as unknown),
    readConfig: async () =>
      ({
        config: state.config,
        version: "dev-stub",
        origin: "browser-dev-stub",
      }) as unknown,
    readConfigRequirements: async () => ({ requiredAuth: [] } as unknown),
    writeConfigEdits: async (params: ApiParams<"writeConfigEdits">) => {
      for (const edit of params.edits) {
        applyKeyPath(state.config, edit.keyPath, edit.value as unknown);
      }
      return { version: "dev-stub" } as unknown;
    },
    listModels: async () =>
      ({
        data: makeModels(),
        nextCursor: null,
      }) as unknown,
    listMcpServerStatus: async () =>
      ({
        data: makeMcpServers(),
        nextCursor: null,
      }) as unknown,
    loginMcpServerOauth: async ({ name }: ApiParams<"loginMcpServerOauth">) =>
      ({
        authorizationUrl: `https://example.com/oauth/${name}`,
      }) as unknown,
    reloadMcpServerConfig: async () => undefined,
    readAccount: async () =>
      ({
        account: {
          type: "chatgpt",
          email: "dev@stub.local",
          planType: "Plus",
        },
        requiresOpenaiAuth: true,
      }) as unknown,
    readAccountRateLimits: async () =>
      ({
        rateLimits: makeRateLimits(),
        rateLimitsByLimitId: {},
      }) as unknown,
    listApps: async () =>
      ({
        data: [],
        nextCursor: null,
      }) as unknown,
    execCommand: async (params: ApiParams<"execCommand">) => buildShellCommandOutput(params.command) as unknown,
    listSkills: async () =>
      ({
        data: makeSkillsData(),
      }) as unknown,
    writeSkillsConfig: async ({ path, enabled }: ApiParams<"writeSkillsConfig">) => {
      const entries = makeSkillsData();
      for (const entry of entries) {
        for (const skill of entry.skills) {
          if (skill.path === path) {
            skill.enabled = enabled;
          }
        }
      }
      return { effectiveEnabled: enabled } as unknown;
    },
    readAgentsMd: async () => "# Agents\n",
    writeAgentsMd: async () => undefined,
    readRemoteSshConfig: async () => "",
    writeRemoteSshConfig: async () => undefined,
    listLocalEnvironments: async () =>
      Object.keys(state.localEnvironments).map((fileName) => ({
        fileName,
        isDefault: fileName === "default.toml",
      })) as unknown,
    readLocalEnvironment: async ({ fileName }: ApiParams<"readLocalEnvironment">) => state.localEnvironments[fileName] ?? "",
    writeLocalEnvironment: async ({ fileName, content }: ApiParams<"writeLocalEnvironment">) => {
      state.localEnvironments[fileName] = content;
      return undefined;
    },
    readActiveLocalEnvironment: async () => state.activeLocalEnvironment,
    applyActiveLocalEnvironment: async ({ fileName }: ApiParams<"applyActiveLocalEnvironment">) => {
      state.activeLocalEnvironment = fileName;
      return fileName;
    },
    listModelsByokSupportedProviders: async () => makeSupportedProviders() as unknown,
    verifyModelsByokProvider: async ({ vendor, modelSlug }: ApiParams<"verifyModelsByokProvider">) =>
      ({
        ok: true,
        status: 200,
        message: `Stub verification passed for ${vendor}.`,
        modelSlug: modelSlug ?? `${vendor}:default`,
      }) as unknown,
    readWorktreeKeepCount: async () => 3,
    writeWorktreeKeepCount: async ({ value }: ApiParams<"writeWorktreeKeepCount">) => value ?? 3,
    readAppearanceSettings: async () => state.appearance,
    writeAppearanceSettings: async (settings) => {
      state.appearance = normalizeAppearanceSettings(settings);
      return state.appearance;
    },
    readWorkspacePaths: async () =>
      ({
        cwd: WORKSPACE_CWD,
        codexHome: "C:/Users/kkk/.codex",
      }) as unknown,
    listWorkspaceProjects: async () => cloneProjects(state) as unknown,
    createWorkspaceProject: async ({ rootPath, name }: ApiParams<"createWorkspaceProject">) => {
      const existing = state.projects.find((project) => project.roots.includes(rootPath));
      if (existing) {
        state.selectedProjectId = existing.id;
        return cloneProjects(state) as unknown;
      }
      const project = {
        id: `stub-project-${state.projects.length + 1}`,
        name: name?.trim() || rootPath.split(/[\\/]/).filter(Boolean).at(-1) || rootPath,
        roots: [rootPath],
        primaryRoot: rootPath,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      state.projects.unshift(project);
      state.selectedProjectId = project.id;
      return cloneProjects(state) as unknown;
    },
    selectWorkspaceProject: async ({ projectId }: ApiParams<"selectWorkspaceProject">) => {
      state.selectedProjectId = projectId;
      return cloneProjects(state) as unknown;
    },
    renameWorkspaceProject: async ({ projectId, name }: ApiParams<"renameWorkspaceProject">) => {
      const project = state.projects.find((entry) => entry.id === projectId);
      if (!project) {
        throw new Error(`Unknown project: ${projectId}`);
      }
      project.name = name;
      project.updatedAt = Date.now();
      return cloneProjects(state) as unknown;
    },
    addWorkspaceProjectRoot: async ({ projectId, rootPath }: ApiParams<"addWorkspaceProjectRoot">) => {
      const project = state.projects.find((entry) => entry.id === projectId);
      if (!project) {
        throw new Error(`Unknown project: ${projectId}`);
      }
      if (!project.roots.includes(rootPath)) {
        project.roots.push(rootPath);
        project.updatedAt = Date.now();
      }
      return cloneProjects(state) as unknown;
    },
      removeWorkspaceProjectRoot: async ({ projectId, rootPath }: ApiParams<"removeWorkspaceProjectRoot">) => {
        const project = state.projects.find((entry) => entry.id === projectId);
        if (!project) {
          throw new Error(`Unknown project: ${projectId}`);
        }
        if (project.roots.length === 1) {
          state.projects = state.projects.filter((entry) => entry.id !== projectId);
          if (state.selectedProjectId === projectId) {
            state.selectedProjectId = state.projects[0]?.id ?? null;
          }
          state.threadProjectIdsByThreadId = Object.fromEntries(
            Object.entries(state.threadProjectIdsByThreadId).filter(([, assignedProjectId]) => assignedProjectId !== projectId),
          );
          return cloneProjects(state) as unknown;
        }
        project.roots = project.roots.filter((root) => root !== rootPath);
        if (project.primaryRoot === rootPath) {
          project.primaryRoot = project.roots[0] ?? project.primaryRoot;
        }
      project.updatedAt = Date.now();
      return cloneProjects(state) as unknown;
    },
    setWorkspaceProjectPrimaryRoot: async ({ projectId, rootPath }: ApiParams<"setWorkspaceProjectPrimaryRoot">) => {
      const project = state.projects.find((entry) => entry.id === projectId);
      if (!project) {
        throw new Error(`Unknown project: ${projectId}`);
      }
      if (!project.roots.includes(rootPath)) {
        throw new Error(`Unknown project root: ${rootPath}`);
      }
      project.primaryRoot = rootPath;
      project.updatedAt = Date.now();
      return cloneProjects(state) as unknown;
    },
    assignThreadWorkspaceProject: async ({ threadId, projectId }: ApiParams<"assignThreadWorkspaceProject">) => {
      if (projectId) {
        state.threadProjectIdsByThreadId[threadId] = projectId;
      } else {
        delete state.threadProjectIdsByThreadId[threadId];
      }
      return cloneProjects(state) as unknown;
    },
    pickDirectory: async () => WORKSPACE_CWD,
    openExternal: async (url: string) => {
      console.info(`[dev-codex-stub] openExternal ${url}`);
    },
    openPath: async (path: string) => {
      console.info(`[dev-codex-stub] openPath ${path}`);
    },
    request: async <M extends AppServerMethod>(
      method: M,
      params: RequestParams<M>,
    ): Promise<RequestResult<M>> => {
      switch (method) {
        case "turn/start":
          return {
            turn: {
              id: `turn-${Date.now()}`,
            },
          } as RequestResult<M>;
        case "windowsSandbox/setupStart":
          return {
            started: true,
          } as RequestResult<M>;
        case "config/mcpServer/reload":
          return undefined as RequestResult<M>;
        case "account/login/start":
          return {
            type: "chatgpt",
            authUrl: "https://chatgpt.com/",
          } as RequestResult<M>;
        case "account/logout":
          return {} as RequestResult<M>;
        case "command/exec":
          return buildShellCommandOutput((params as { command: string[] }).command) as RequestResult<M>;
        case "app/list":
          return {
            data: [],
            nextCursor: null,
          } as RequestResult<M>;
        case "skills/list":
          return {
            data: makeSkillsData(),
          } as RequestResult<M>;
        case "account/read":
          return {
            account: {
              type: "chatgpt",
              email: "dev@stub.local",
              planType: "Plus",
            },
            requiresOpenaiAuth: true,
          } as RequestResult<M>;
        case "account/rateLimits/read":
          return {
            rateLimits: makeRateLimits(),
            rateLimitsByLimitId: {},
          } as RequestResult<M>;
        default:
          return {} as RequestResult<M>;
      }
    },
    onServerRequest: (fn: ServerRequestListener) => {
      state.serverRequestListeners.add(fn);
      return () => {
        state.serverRequestListeners.delete(fn);
      };
    },
    resolveServerRequest: async () => undefined,
    rejectServerRequest: async () => undefined,
    onNotification: (fn: NotificationListener) => {
      state.notificationListeners.add(fn);
      return () => {
        state.notificationListeners.delete(fn);
      };
    },
  } as unknown as CodexDesktopApi;

  return api;
}

export function ensureDevCodexStub() {
  if (!import.meta.env.DEV) {
    return;
  }

  const globalRecord = window as unknown as Record<string, unknown>;
  if (globalRecord.electronBridge) {
    return;
  }

  globalRecord.codex = createDevStub();
  globalRecord.codexWindowType = "browser";
}
