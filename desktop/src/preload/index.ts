import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { BrowserHostCommand, BrowserHostState } from "../shared/browserHost";
import type { BrowserSessionCommand, BrowserSessionCommandResult } from "../shared/browserSession";
import type { BrowserSessionToolDefinition } from "../shared/browserSessionTools";
import type {
  AppServerRequest,
  AppServerMethod,
  CodexDesktopApi,
  InitializeClientInfo,
  InitializeOptions,
  RequestParams,
  RequestResult,
  ServerRequestError,
  ServerRequestMethod,
  ServerRequestPayload,
  ServerRequestResponseContext,
  ServerRequestResult,
} from "../shared/appserver";
import type { DesktopWindowState } from "../shared/windowControls";

const CHANNEL_SHOW_CONTEXT_MENU = "codex_desktop:show-context-menu";
const CHANNEL_GET_SENTRY_INIT_OPTIONS = "codex_desktop:get-sentry-init-options";
const CHANNEL_GET_BUILD_FLAVOR = "codex_desktop:get-build-flavor";
const CHANNEL_TRIGGER_SENTRY_TEST = "codex_desktop:trigger-sentry-test";
const CHANNEL_MESSAGE_FROM_VIEW = "codex_desktop:message-from-view";
const CHANNEL_MESSAGE_FOR_VIEW = "codex_desktop:message-for-view";
const CHANNEL_GIT_INVOKE = "codex_desktop:git:invoke";
const CHANNEL_BROWSER_HOST_INVOKE = "codex_desktop:browser-host:invoke";
const CHANNEL_BROWSER_HOST_STATE_FOR_VIEW = "codex_desktop:browser-host:state-for-view";
const CHANNEL_BROWSER_SESSION_INVOKE = "codex_desktop:browser-session:invoke";
const CHANNEL_BROWSER_SESSION_TOOL_INVOKE = "codex_desktop:browser-session:tool:invoke";
const CHANNEL_BROWSER_SESSION_TOOL_SPECS = "codex_desktop:browser-session:tool:specs";
const CHANNEL_WINDOW_MINIMIZE = "codex_desktop:window:minimize";
const CHANNEL_WINDOW_TOGGLE_MAXIMIZE = "codex_desktop:window:toggle-maximize";
const CHANNEL_WINDOW_CLOSE = "codex_desktop:window:close";
const CHANNEL_WINDOW_STATE_READ = "codex_desktop:window:state:read";
const CHANNEL_WINDOW_STATE_FOR_VIEW = "codex_desktop:window:state:for-view";
const WINDOW_TYPE = "electron";

function workerFromViewChannel(workerId: string) {
  return `codex_desktop:worker:${workerId}:from-view`;
}

function workerForViewChannel(workerId: string) {
  return `codex_desktop:worker:${workerId}:for-view`;
}

type WorkerListener = (payload: unknown) => void;
const workerSubscribers = new Map<string, Set<WorkerListener>>();
const workerBridges = new Map<string, ((event: unknown, payload: unknown) => void)>();
type WindowStateListener = (state: DesktopWindowState) => void;
const windowStateSubscribers = new Set<WindowStateListener>();
type BrowserHostStateListener = (state: BrowserHostState) => void;
const browserHostStateSubscribers = new Set<BrowserHostStateListener>();

const sentryInitOptions = ipcRenderer.sendSync(CHANNEL_GET_SENTRY_INIT_OPTIONS) ?? {};
const buildFlavor = ipcRenderer.sendSync(CHANNEL_GET_BUILD_FLAVOR) ?? "dev";

function extractServerRequestThreadId(request: AppServerRequest): string | null {
  switch (request.method) {
    case "item/commandExecution/requestApproval":
    case "item/fileChange/requestApproval":
    case "item/tool/requestUserInput":
    case "item/tool/call":
      return request.params.threadId;
    case "applyPatchApproval":
    case "execCommandApproval":
      return request.params.conversationId;
    case "account/chatgptAuthTokens/refresh":
      return null;
    default:
      return null;
  }
}

const electronBridge = {
  windowType: WINDOW_TYPE,
  sendMessageFromView: async (payload: unknown) => {
    await ipcRenderer.invoke(CHANNEL_MESSAGE_FROM_VIEW, payload);
  },
  invokeGitMethod: async (method: string, params?: unknown) => {
    return await ipcRenderer.invoke(CHANNEL_GIT_INVOKE, method, params);
  },
  invokeBrowserHost: async (command: BrowserHostCommand) => {
    return await ipcRenderer.invoke(CHANNEL_BROWSER_HOST_INVOKE, command) as BrowserHostState;
  },
  invokeBrowserSession: async (command: BrowserSessionCommand) => {
    return await ipcRenderer.invoke(CHANNEL_BROWSER_SESSION_INVOKE, command) as BrowserSessionCommandResult;
  },
  getBrowserSessionToolSpecs: async () => {
    return await ipcRenderer.invoke(CHANNEL_BROWSER_SESSION_TOOL_SPECS) as BrowserSessionToolDefinition[];
  },
  invokeBrowserSessionTool: async (tool: string, args?: unknown) => {
    return await ipcRenderer.invoke(CHANNEL_BROWSER_SESSION_TOOL_INVOKE, tool, args);
  },
  getPathForFile: (file: unknown) => {
    const path = webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0]);
    return path || null;
  },
  sendWorkerMessageFromView: async (workerId: string, payload: unknown) => {
    return await ipcRenderer.invoke(workerFromViewChannel(workerId), payload);
  },
  subscribeToWorkerMessages: (workerId: string, listener: WorkerListener) => {
    let subscribers = workerSubscribers.get(workerId);
    if (!subscribers) {
      subscribers = new Set();
      workerSubscribers.set(workerId, subscribers);
    }
    let bridge = workerBridges.get(workerId);
    if (!bridge) {
      bridge = (_event, payload) => {
        const current = workerSubscribers.get(workerId);
        if (!current) {
          return;
        }
        for (const handler of current) {
          handler(payload);
        }
      };
      workerBridges.set(workerId, bridge);
      ipcRenderer.on(workerForViewChannel(workerId), bridge);
    }
    subscribers.add(listener);
    return () => {
      const current = workerSubscribers.get(workerId);
      if (!current) {
        return;
      }
      current.delete(listener);
      if (current.size > 0) {
        return;
      }
      workerSubscribers.delete(workerId);
      const attachedBridge = workerBridges.get(workerId);
      if (attachedBridge) {
        ipcRenderer.removeListener(workerForViewChannel(workerId), attachedBridge);
      }
      workerBridges.delete(workerId);
    };
  },
  showContextMenu: async (payload: unknown) => ipcRenderer.invoke(CHANNEL_SHOW_CONTEXT_MENU, payload),
  triggerSentryTestError: async () => {
    await ipcRenderer.invoke(CHANNEL_TRIGGER_SENTRY_TEST);
  },
  getSentryInitOptions: () => sentryInitOptions,
  getAppSessionId: () => sentryInitOptions?.codexAppSessionId,
  getBuildFlavor: () => buildFlavor,
  minimizeWindow: async () => {
    await ipcRenderer.invoke(CHANNEL_WINDOW_MINIMIZE);
  },
  toggleMaximizeWindow: () => ipcRenderer.invoke(CHANNEL_WINDOW_TOGGLE_MAXIMIZE),
  closeWindow: async () => {
    await ipcRenderer.invoke(CHANNEL_WINDOW_CLOSE);
  },
  getWindowState: () => ipcRenderer.invoke(CHANNEL_WINDOW_STATE_READ),
  onWindowStateChange: (listener: WindowStateListener) => {
    windowStateSubscribers.add(listener);
    return () => {
      windowStateSubscribers.delete(listener);
    };
  },
  onBrowserHostStateChange: (listener: BrowserHostStateListener) => {
    browserHostStateSubscribers.add(listener);
    return () => {
      browserHostStateSubscribers.delete(listener);
    };
  },
};

ipcRenderer.on(CHANNEL_MESSAGE_FOR_VIEW, (_event, payload) => {
  window.dispatchEvent(new MessageEvent("message", { data: payload }));
});

ipcRenderer.on(CHANNEL_WINDOW_STATE_FOR_VIEW, (_event, payload) => {
  const state = payload as DesktopWindowState;
  for (const listener of windowStateSubscribers) {
    listener(state);
  }
});

ipcRenderer.on(CHANNEL_BROWSER_HOST_STATE_FOR_VIEW, (_event, payload) => {
  const state = payload as BrowserHostState;
  for (const listener of browserHostStateSubscribers) {
    listener(state);
  }
});

contextBridge.exposeInMainWorld("codexWindowType", WINDOW_TYPE);
contextBridge.exposeInMainWorld("electronBridge", electronBridge);

const api: CodexDesktopApi = {
  initialize: (clientInfo: InitializeClientInfo, options?: InitializeOptions) =>
    ipcRenderer.invoke("appserver:initialize", clientInfo, options),
  startThread: (params) => ipcRenderer.invoke("appserver:request", "thread/start", params),
  listThreads: (params) => ipcRenderer.invoke("appserver:request", "thread/list", params),
  readThread: (params) => ipcRenderer.invoke("appserver:request", "thread/read", params),
  resumeThread: (params) => ipcRenderer.invoke("appserver:request", "thread/resume", params),
  forkThread: (params) => ipcRenderer.invoke("appserver:request", "thread/fork", params),
  archiveThread: (params) => ipcRenderer.invoke("appserver:request", "thread/archive", params),
  unarchiveThread: (params) => ipcRenderer.invoke("appserver:request", "thread/unarchive", params),
  setThreadName: (params) => ipcRenderer.invoke("appserver:request", "thread/name/set", params),
  startThreadCompaction: (params) =>
    ipcRenderer.invoke("appserver:request", "thread/compact/start", params),
  rollbackThread: (params) => ipcRenderer.invoke("appserver:request", "thread/rollback", params),
  steerTurn: (params) => ipcRenderer.invoke("appserver:request", "turn/steer", params),
  interruptTurn: (params) => ipcRenderer.invoke("appserver:request", "turn/interrupt", params),
  readConfig: (params) => ipcRenderer.invoke("appserver:config:read", params),
  readConfigRequirements: () => ipcRenderer.invoke("appserver:configRequirements:read"),
  writeConfigEdits: (params) => ipcRenderer.invoke("appserver:config:batchWrite", params),
  listModels: (params) => ipcRenderer.invoke("appserver:model:list", params),
  listMcpServerStatus: (params) => ipcRenderer.invoke("appserver:mcpServerStatus:list", params),
  loginMcpServerOauth: (params) => ipcRenderer.invoke("appserver:mcpServer:oauth:login", params),
  reloadMcpServerConfig: () =>
    ipcRenderer.invoke("appserver:request", "config/mcpServer/reload", undefined),
  readAccount: (params) => ipcRenderer.invoke("appserver:request", "account/read", params),
  readAccountRateLimits: () =>
    ipcRenderer.invoke("appserver:request", "account/rateLimits/read", undefined),
  listApps: (params) => ipcRenderer.invoke("appserver:request", "app/list", params),
  execCommand: (params) => ipcRenderer.invoke("appserver:request", "command/exec", params),
  listSkills: (params) => ipcRenderer.invoke("appserver:request", "skills/list", params),
  writeSkillsConfig: (params) =>
    ipcRenderer.invoke("appserver:request", "skills/config/write", params),
  readAgentsMd: () => ipcRenderer.invoke("settings:agents:read"),
  writeAgentsMd: (content) => ipcRenderer.invoke("settings:agents:write", content),
  readRemoteSshConfig: () => ipcRenderer.invoke("settings:remoteSsh:read"),
  writeRemoteSshConfig: (content) => ipcRenderer.invoke("settings:remoteSsh:write", content),
  listLocalEnvironments: () => ipcRenderer.invoke("settings:localEnvironments:list"),
  readLocalEnvironment: (params) => ipcRenderer.invoke("settings:localEnvironments:read", params),
  writeLocalEnvironment: (params) => ipcRenderer.invoke("settings:localEnvironments:write", params),
  readActiveLocalEnvironment: () => ipcRenderer.invoke("settings:localEnvironments:active:read"),
  applyActiveLocalEnvironment: (params) => ipcRenderer.invoke("settings:localEnvironments:apply", params),
  listModelsByokSupportedProviders: () => ipcRenderer.invoke("settings:modelsByok:supportedProviders"),
  verifyModelsByokProvider: (params) => ipcRenderer.invoke("settings:modelsByok:verify", params),
  readWorktreeKeepCount: () => ipcRenderer.invoke("settings:worktreeKeepCount:read"),
  writeWorktreeKeepCount: (params) => ipcRenderer.invoke("settings:worktreeKeepCount:write", params),
  readAppearanceSettings: () => ipcRenderer.invoke("settings:appearance:read"),
  writeAppearanceSettings: (settings) => ipcRenderer.invoke("settings:appearance:write", settings),
  readWorkspacePaths: () => ipcRenderer.invoke("settings:paths:read"),
  listWorkspaceProjects: () => ipcRenderer.invoke("workspaceProjects:list"),
  createWorkspaceProject: (params) => ipcRenderer.invoke("workspaceProjects:create", params),
  selectWorkspaceProject: (params) => ipcRenderer.invoke("workspaceProjects:select", params),
  renameWorkspaceProject: (params) => ipcRenderer.invoke("workspaceProjects:rename", params),
  addWorkspaceProjectRoot: (params) => ipcRenderer.invoke("workspaceProjects:addRoot", params),
  removeWorkspaceProjectRoot: (params) => ipcRenderer.invoke("workspaceProjects:removeRoot", params),
  setWorkspaceProjectPrimaryRoot: (params) =>
    ipcRenderer.invoke("workspaceProjects:setPrimaryRoot", params),
  assignThreadWorkspaceProject: (params) =>
    ipcRenderer.invoke("workspaceProjects:assignThread", params),
  pickDirectory: () => ipcRenderer.invoke("desktop:pickDirectory"),
  openExternal: (url) => ipcRenderer.invoke("desktop:openExternal", url),
  openPath: (path) => ipcRenderer.invoke("desktop:openPath", path),
  request: <M extends AppServerMethod>(method: M, params: RequestParams<M>) =>
    ipcRenderer.invoke("appserver:request", method, params) as Promise<RequestResult<M>>,
  onServerRequest: (fn) => {
    const handler = (_evt: unknown, payload: unknown) => fn(payload as AppServerRequest);
    ipcRenderer.on("appserver:serverRequest", handler);
    return () => ipcRenderer.removeListener("appserver:serverRequest", handler);
  },
  resolveServerRequest: <M extends ServerRequestMethod>(
    request: ServerRequestPayload<M>,
    result: ServerRequestResult<M>,
  ) =>
    ipcRenderer.invoke(
      "appserver:serverRequest:result",
      request.id,
      result,
      {
        method: request.method,
        threadId: extractServerRequestThreadId(request),
      } satisfies ServerRequestResponseContext,
    ),
  rejectServerRequest: (
    requestId: AppServerRequest["id"],
    error: ServerRequestError,
    context?: ServerRequestResponseContext,
  ) => ipcRenderer.invoke("appserver:serverRequest:error", requestId, error, context ?? null),
  onNotification: (fn) => {
    const handler = (_evt: unknown, payload: unknown) => fn(payload as never);
    ipcRenderer.on("appserver:notification", handler);
    return () => ipcRenderer.removeListener("appserver:notification", handler);
  },
};

contextBridge.exposeInMainWorld("codex", api);

export {};
