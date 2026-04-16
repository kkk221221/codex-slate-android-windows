import {
  app,
  BrowserWindow,
  Menu,
  WebContentsView,
  dialog,
  ipcMain,
  shell,
  type BrowserWindowConstructorOptions,
  type IpcMainInvokeEvent,
} from "electron";
import { spawn } from "node:child_process";
import { constants as fsConstants, existsSync, mkdirSync, statSync } from "node:fs";
import { access, lstat, mkdir, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, parse as parsePath, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  INITIALIZED_NOTIFICATION,
  type AppServerRequest,
  type AppServerMethod,
  type AppServerNotification,
  type InitializeClientInfo,
  type InitializeOptions,
  type LocalEnvironmentActiveWriteParams,
  type LocalEnvironmentFile,
  type LocalEnvironmentReadParams,
  type LocalEnvironmentWriteParams,
  type ModelByokProviderContract,
  type ModelByokProviderVerifyParams,
  type ModelByokProviderVerifyResult,
  type RequestParams,
  type RequestResult,
  type ServerRequestError,
  type WorktreeKeepCountWriteParams,
  type WorkspaceProject,
  type WorkspaceProjectCreateParams,
  type WorkspaceProjectRootParams,
  type WorkspaceProjectRenameParams,
  type WorkspaceProjectSelectParams,
  type WorkspaceProjectSetPrimaryRootParams,
  type WorkspaceProjectsSnapshot,
  type WorkspaceThreadProjectAssignParams,
  type WorkspacePaths,
} from "../shared/appserver";
import {
  APPEARANCE_GLOBAL_STATE_KEY,
  normalizeAppearanceSettings,
  type AppearanceSettings,
} from "../shared/appearance";
import type { BrowserHostCommand, BrowserHostState } from "../shared/browserHost";
import type { BrowserSessionCommand } from "../shared/browserSession";
import {
  getBrowserSessionDynamicToolSpecs,
  invokeBrowserSessionTool,
  type BrowserSessionToolName,
} from "../shared/browserSessionTools";
import type { Thread } from "../protocol/v2/Thread";
import {
  isTrustedRendererNavigation,
  parseAppServerRequestInvokePayload,
  secureHandle,
} from "./ipcSecurity";
import { BrowserHostManager, type BrowserHostPersistedState, type BrowserHostView } from "./browserHost";
import { DesktopBrowserSessionService } from "./browserSessionService";
import { buildGatewayModels, DEFAULT_MODEL_CATALOG, startModelGateway, stopModelGateway } from "./modelGateway";
import type { GatewayModel, ModelGatewayServer } from "./modelGateway/types";
import {
  parseServerRequestResponseContext,
  PendingServerRequestRegistry,
  type ServerRequestResponseContext,
} from "./serverRequestBinding";
import { resolveCodexBinaryPath } from "./codexBinary";
import { createInitializeHandler } from "./appServerInitialize";
import { retryOnServerOverloaded } from "./appServerRequestRetry";
import {
  connectWebSocketWithRetry,
  parseWebSocketMessageData,
  reserveLoopbackWebSocketUrl,
  sendWebSocketJson,
} from "./appServerWebSocket";
import { resolveOpenPathTarget } from "./openPathTarget";
import {
  forgetObservedThread,
  mergeObservedThreadsIntoList,
  rememberObservedThread,
  type ObservedThreadMap,
} from "./threadListOverlay";
import {
  assignThreadWorkspaceProjectInState,
  createWorkspaceProjectInState,
  migrateLegacyWorkspaceRootsState,
  normalizeWorkspaceProjectsState,
  parseThreadWorkspaceProjectIds,
  parseWorkspaceProjectHiddenRoots,
  parseWorkspaceProjects,
  removeWorkspaceProjectRootFromState,
  renameWorkspaceProjectInState,
  selectWorkspaceProjectInState,
  syncWorkspaceProjectsWithThreads,
  toLegacyWorkspaceRootsState,
  workspaceProjectPathKey,
  type WorkspaceProjectsStateRecord,
  type WorkspaceThreadLike,
} from "./workspaceProjectsState";
import { extractDesktopGlobalState } from "./desktopStateMigration";
import { resolveAppServerCodexHome, resolveDesktopStateHome } from "./desktopStatePaths";
import type { DesktopWindowState } from "../shared/windowControls";

type JsonRpcId = string | number;
type JsonRpcRequest = { id: JsonRpcId; method: string; params?: unknown };
type JsonRpcResponse = { id: JsonRpcId; result?: unknown; error?: unknown };
type JsonRpcNotification = { method: string; params?: unknown };
type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const SERVER_REQUEST_UNAVAILABLE_ERROR_CODE = -32_000;
const REQUEST_TIMEOUT_MS: Partial<Record<AppServerMethod, number>> = {
  initialize: 60_000,
  "thread/start": 20_000,
  "turn/start": 20_000,
};
const THREAD_LIST_CACHE_TTL_MS = 1_000;
const WORKSPACE_PROJECTS_LIST_CACHE_TTL_MS = 1_000;
const EXTERNAL_URL_PROTOCOL_ALLOWLIST = new Set(["http:", "https:", "mailto:"]);
const AGENTS_FILENAME = "agents.md";
const REMOTE_SSH_FILENAME = "remote-ssh-v0.toml";
const GLOBAL_STATE_FILENAME = ".codex-global-state.json";
const WORKTREE_KEEP_COUNT_KEY = "worktree-keep-count";
const THREAD_WORKTREE_OWNERS_KEY = "thread-worktree-owners";
const BROWSER_HOST_SESSION_KEY = "browser-host-session";
const ACTIVE_LOCAL_ENVIRONMENT_FILE_KEY = "local-environment-active-file";
const WORKSPACE_PROJECTS_KEY = "workspace-projects";
const SELECTED_WORKSPACE_PROJECT_ID_KEY = "selected-workspace-project-id";
const THREAD_WORKSPACE_PROJECT_IDS_KEY = "thread-workspace-project-ids";
const HIDDEN_WORKSPACE_PROJECT_ROOTS_KEY = "hidden-workspace-project-roots";
const LEGACY_SAVED_WORKSPACE_ROOTS_KEY = "electron-saved-workspace-roots";
const LEGACY_ACTIVE_WORKSPACE_ROOTS_KEY = "active-workspace-roots";
const LEGACY_WORKSPACE_ROOT_LABELS_KEY = "electron-workspace-root-labels";
const LOCAL_ENVIRONMENTS_DIR = [".codex", "environments"] as const;
const DEFAULT_LOCAL_ENVIRONMENT_FILENAME = "default.toml";
const LOCAL_ENVIRONMENT_FILENAME_PATTERN = /^[A-Za-z0-9._-]+\.toml$/;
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
const CHANNEL_GIT_WORKER_FROM_VIEW = "codex_desktop:worker:git:from-view";
const CHANNEL_GIT_WORKER_FOR_VIEW = "codex_desktop:worker:git:for-view";
const CHANNEL_WINDOW_MINIMIZE = "codex_desktop:window:minimize";
const CHANNEL_WINDOW_TOGGLE_MAXIMIZE = "codex_desktop:window:toggle-maximize";
const CHANNEL_WINDOW_CLOSE = "codex_desktop:window:close";
const CHANNEL_WINDOW_STATE_READ = "codex_desktop:window:state:read";
const CHANNEL_WINDOW_STATE_FOR_VIEW = "codex_desktop:window:state:for-view";
const CHANNEL_OPEN_PATH = "desktop:openPath";
const CHANNEL_PICK_DIRECTORY = "desktop:pickDirectory";
const DEFAULT_BUILD_FLAVOR = app.isPackaged ? "prod" : "dev";
const APP_SESSION_ID = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const MAIN_PID_RECORD_FILENAME = "desktop-main.json";
const DEV_HEARTBEAT_FILENAME = "dev-heartbeat";
const DEFAULT_FETCH_TIMEOUT_MS = 60_000;
const DEFAULT_FETCH_STREAM_TIMEOUT_MS = 120_000;
const DEFAULT_GIT_TIMEOUT_MS = 15_000;
const ALLOWED_BYOK_ENV_KEY_PATTERNS = [
  /^OPENAI_[A-Z0-9_]+$/,
  /^ANTHROPIC_[A-Z0-9_]+$/,
  /^CODEX_VENDOR_[A-Z0-9_]+$/,
];
const ANTHROPIC_COMPATIBLE_VENDORS = new Set(["anthropic", "deepseek", "glm"]);

let modelGateway: ModelGatewayServer | null = null;
const activeFetchRequests = new Map<string, AbortController>();
const activeFetchStreams = new Map<string, AbortController>();
const pendingGitWorkerRequests = new Map<string, AbortController>();
const pendingModelListRequests = new Map<string, Promise<RequestResult<"model/list">>>();
const pendingThreadListRequests = new Map<string, Promise<RequestResult<"thread/list">>>();
const pendingRetryableAppServerRequests = new Map<string, Promise<unknown>>();
const managedByokEnv = new Map<string, string>();
let localEnvironmentWriteChain: Promise<void> = Promise.resolve();
let globalStateIoChain: Promise<void> = Promise.resolve();
let workspaceProjectsMutationChain: Promise<void> = Promise.resolve();
let pendingWorkspaceProjectsListRequest: Promise<WorkspaceProjectsSnapshot> | null = null;
let observedThreadsById: ObservedThreadMap = {};
const cachedThreadListResponses = new Map<string, { expiresAt: number; response: RequestResult<"thread/list"> }>();
let cachedWorkspaceProjectsListSnapshot:
  | { expiresAt: number; snapshot: WorkspaceProjectsSnapshot }
  | null = null;
let threadListCacheVersion = 0;
let workspaceProjectsCacheVersion = 0;
const OVERLOAD_RETRYABLE_APP_SERVER_METHODS = new Set<AppServerMethod>([
  "thread/list",
  "thread/read",
  "model/list",
  "mcpServerStatus/list",
  "account/read",
  "account/rateLimits/read",
  "app/list",
  "skills/list",
  "config/read",
  "configRequirements/read",
]);
const THREAD_LIST_CACHE_INVALIDATION_METHODS = new Set<AppServerMethod>([
  "thread/start",
  "thread/fork",
  "thread/archive",
  "thread/unarchive",
  "thread/name/set",
  "thread/rollback",
  "turn/start",
]);

function resolveRuntimeRoot(): string {
  return process.env.CODEX_FULL_RUNTIME_DIR ?? resolve(process.cwd(), ".codex-full-runtime");
}

function pidRecordPath(): string {
  return join(resolveRuntimeRoot(), MAIN_PID_RECORD_FILENAME);
}

async function writePidRecord() {
  const path = pidRecordPath();
  try {
    await writeFile(
      path,
      JSON.stringify({ pid: process.pid, sessionId: APP_SESSION_ID, startedAt: Date.now() }),
      "utf8",
    );
  } catch {
    // Best-effort (dev tooling uses it).
  }
}

async function removePidRecord() {
  const path = pidRecordPath();
  try {
    await rm(path, { force: true });
  } catch {
    // ignore
  }
}

function enforceSingleInstanceOrExit() {
  // Default: always single-instance. Can be disabled explicitly for debugging.
  if (process.env.CODEX_DESKTOP_SINGLE_INSTANCE === "0") return;

  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    process.exit(0);
  }

  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed()) ?? null;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
}

function startDevHeartbeatWatchdog() {
  if (app.isPackaged) return;
  if (process.env.CODEX_DESKTOP_DEV_HEARTBEAT_WATCHDOG === "0") return;

  const heartbeatPath = join(resolveRuntimeRoot(), DEV_HEARTBEAT_FILENAME);
  let misses = 0;

  const timer = setInterval(() => {
    try {
      const st = statSync(heartbeatPath);
      const ageMs = Date.now() - st.mtimeMs;
      misses = ageMs > 5_000 ? misses + 1 : 0;
    } catch {
      misses += 1;
    }

    if (misses >= 2) {
      console.warn(`[codex-full] dev heartbeat missing/stale; quitting to avoid orphan Electron.`);
      clearInterval(timer);
      app.quit();
      setTimeout(() => process.exit(0), 2_000);
    }
  }, 2_000);

  app.on("before-quit", () => clearInterval(timer));
}

function isJsonRpcId(value: unknown): value is JsonRpcId {
  return typeof value === "string" || typeof value === "number";
}

function parseJsonRpcId(value: unknown, fieldName: string): JsonRpcId {
  if (!isJsonRpcId(value)) {
    throw new Error(`${fieldName} must be a string or number`);
  }
  return value;
}

function parseServerRequestError(error: unknown): ServerRequestError {
  if (!error || typeof error !== "object") {
    return {
      code: SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
      message: typeof error === "string" ? error : "Unknown server request error",
    };
  }

  const code = (error as { code?: unknown }).code;
  const message = (error as { message?: unknown }).message;
  const data = (error as { data?: unknown }).data;
  return {
    code: typeof code === "number" ? code : SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
    message: typeof message === "string" ? message : "Unknown server request error",
    ...(typeof data === "undefined" ? {} : { data }),
  };
}

function resolveWorkspaceCwd(): string {
  return resolve(process.cwd());
}

function resolveAppServerCodexHomePath(): string {
  return resolveAppServerCodexHome({
    env: process.env,
    homedirPath: homedir(),
  });
}

function resolveDesktopStateHomePath(): string {
  return resolveDesktopStateHome({
    env: process.env,
    homedirPath: homedir(),
  });
}

function assertPathWithinBase(baseDir: string, targetPath: string) {
  const relativePath = relative(baseDir, targetPath);
  if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new Error("Resolved path escapes the allowed base directory");
  }
}

function resolveAppServerCodexHomeChild(...segments: string[]): string {
  const codexHome = resolveAppServerCodexHomePath();
  const path = resolve(codexHome, ...segments);
  assertPathWithinBase(codexHome, path);
  return path;
}

function resolveDesktopStateHomeChild(...segments: string[]): string {
  const desktopHome = resolveDesktopStateHomePath();
  const path = resolve(desktopHome, ...segments);
  assertPathWithinBase(desktopHome, path);
  return path;
}

function resolveLocalEnvironmentsDir(): string {
  return resolve(resolveWorkspaceCwd(), ...LOCAL_ENVIRONMENTS_DIR);
}

function resolveLocalEnvironmentFilePath(fileName: string): string {
  if (typeof fileName !== "string") {
    throw new Error("Environment fileName must be a string");
  }
  const trimmed = fileName.trim();
  if (!LOCAL_ENVIRONMENT_FILENAME_PATTERN.test(trimmed)) {
    throw new Error("Environment fileName must match /^[A-Za-z0-9._-]+\\.toml$/");
  }
  const environmentsDir = resolveLocalEnvironmentsDir();
  const filePath = resolve(environmentsDir, trimmed);
  assertPathWithinBase(environmentsDir, filePath);
  return filePath;
}

function validateTextPayload(value: unknown, fieldName: string): string {
  if (typeof value !== "string") {
    throw new Error(`${fieldName} must be a string`);
  }
  return value;
}

function validateDesktopOpenPath(value: unknown): string {
  const input = validateTextPayload(value, "desktop path").trim();
  if (!input) {
    throw new Error("desktop path cannot be empty");
  }
  return resolve(input);
}

function parseLocalEnvironmentReadParams(params: unknown): LocalEnvironmentReadParams {
  if (!params || typeof params !== "object") {
    throw new Error("Environment read params must be an object");
  }
  return {
    fileName: validateTextPayload(
      (params as { fileName?: unknown }).fileName,
      "environment fileName",
    ),
  };
}

function parseLocalEnvironmentWriteParams(params: unknown): LocalEnvironmentWriteParams {
  const readParams = parseLocalEnvironmentReadParams(params);
  if (!params || typeof params !== "object") {
    throw new Error("Environment write params must be an object");
  }
  return {
    fileName: readParams.fileName,
    content: validateTextPayload(
      (params as { content?: unknown }).content,
      "environment content",
    ),
  };
}

function parseLocalEnvironmentActiveWriteParams(params: unknown): LocalEnvironmentActiveWriteParams {
  const parsed = parseLocalEnvironmentReadParams(params);
  return { fileName: parsed.fileName };
}

function parseModelByokProviderVerifyParams(params: unknown): ModelByokProviderVerifyParams {
  if (!params || typeof params !== "object") {
    throw new Error("Models BYOK verify params must be an object");
  }
  const vendor = validateTextPayload((params as { vendor?: unknown }).vendor, "models byok provider vendor").trim();
  if (!vendor) {
    throw new Error("models byok provider vendor must be a non-empty string");
  }
  const modelSlugValue = (params as { modelSlug?: unknown }).modelSlug;
  if (typeof modelSlugValue === "undefined" || modelSlugValue === null) {
    return { vendor };
  }
  const modelSlug = validateTextPayload(modelSlugValue, "models byok provider modelSlug").trim();
  if (!modelSlug) {
    return { vendor };
  }
  return { vendor, modelSlug };
}

function parseWorktreeKeepCountWriteParams(params: unknown): WorktreeKeepCountWriteParams {
  if (!params || typeof params !== "object") {
    throw new Error("Worktree keep count write params must be an object");
  }
  const value = (params as { value?: unknown }).value;
  if (value !== null && typeof value !== "number") {
    throw new Error("worktree keep count value must be a number or null");
  }
  return { value: value ?? null };
}

function parseWorktreeKeepCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  return null;
}

function normalizeVendorEnvToken(vendor: string): string {
  return vendor
    .trim()
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

function isAllowedByokEnvKey(key: string): boolean {
  return ALLOWED_BYOK_ENV_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

function stripInlineComment(value: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (char === "\"" && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (char === "#" && !inSingle && !inDouble) {
      return value.slice(0, index).trim();
    }
  }
  return value.trim();
}

function unquoteTomlString(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < 2) {
    return trimmed;
  }
  const startsWithDouble = trimmed.startsWith("\"") && trimmed.endsWith("\"");
  const startsWithSingle = trimmed.startsWith("'") && trimmed.endsWith("'");
  if (!startsWithDouble && !startsWithSingle) {
    return trimmed;
  }
  const body = trimmed.slice(1, -1);
  if (startsWithSingle) {
    return body;
  }
  return body
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, "\"")
    .replace(/\\\\/g, "\\");
}

function parseByokEnvFromLocalEnvironment(content: string): Map<string, string> {
  const parsed = new Map<string, string>();
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(line);
    if (!match) {
      continue;
    }
    const key = match[1];
    if (!key || !isAllowedByokEnvKey(key)) {
      continue;
    }
    const rawValue = stripInlineComment(match[2] ?? "");
    const value = unquoteTomlString(rawValue);
    parsed.set(key, value);
  }
  return parsed;
}

function snapshotManagedByokEnv(): Map<string, string | null> {
  const snapshot = new Map<string, string | null>();
  for (const key of managedByokEnv.keys()) {
    snapshot.set(key, process.env[key] ?? null);
  }
  return snapshot;
}

function applyManagedByokEnv(nextEnv: Map<string, string>) {
  const previousKeys = new Set(managedByokEnv.keys());
  for (const key of previousKeys) {
    if (!nextEnv.has(key)) {
      delete process.env[key];
      managedByokEnv.delete(key);
    }
  }

  for (const [key, value] of nextEnv.entries()) {
    process.env[key] = value;
    managedByokEnv.set(key, value);
  }
}

function restoreManagedByokEnv(snapshot: Map<string, string | null>) {
  const snapshotKeys = new Set(snapshot.keys());
  for (const key of [...managedByokEnv.keys()]) {
    if (!snapshotKeys.has(key)) {
      delete process.env[key];
      managedByokEnv.delete(key);
    }
  }
  for (const [key, value] of snapshot.entries()) {
    if (value === null) {
      delete process.env[key];
      managedByokEnv.delete(key);
      continue;
    }
    process.env[key] = value;
    managedByokEnv.set(key, value);
  }
}

function reloadModelGatewayFromEnv() {
  modelGateway?.reloadFromEnv();
}

function parseActiveLocalEnvironmentFileName(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_LOCAL_ENVIRONMENT_FILENAME;
  }
  const trimmed = value.trim();
  if (!LOCAL_ENVIRONMENT_FILENAME_PATTERN.test(trimmed)) {
    return DEFAULT_LOCAL_ENVIRONMENT_FILENAME;
  }
  return trimmed;
}

async function readActiveLocalEnvironmentFileName(): Promise<string> {
  const state = await readGlobalState();
  return parseActiveLocalEnvironmentFileName(state[ACTIVE_LOCAL_ENVIRONMENT_FILE_KEY]);
}

async function writeActiveLocalEnvironmentFileName(fileName: string): Promise<void> {
  await mutateGlobalState((state) => {
    state[ACTIVE_LOCAL_ENVIRONMENT_FILE_KEY] = fileName;
  });
}

async function hydrateByokEnvOnStartup() {
  const activeFileName = await readActiveLocalEnvironmentFileName();
  const filePath = resolveLocalEnvironmentFilePath(activeFileName);
  const content = await readTextFileEnsuringExists(filePath, "");
  const parsed = parseByokEnvFromLocalEnvironment(content);
  applyManagedByokEnv(parsed);
}

function buildModelsByokSupportedProviders(sourceModels?: readonly GatewayModel[]): ModelByokProviderContract[] {
  const models = sourceModels ? [...sourceModels] : buildGatewayModels(DEFAULT_MODEL_CATALOG);
  const byVendor = new Map<string, ModelByokProviderContract>();

  for (const model of models) {
    if (byVendor.has(model.vendor)) {
      continue;
    }
    const token = normalizeVendorEnvToken(model.vendor);
    const isAnthropicCompatible = ANTHROPIC_COMPATIBLE_VENDORS.has(model.vendor);
    const isOpenAiBuiltin = model.vendor === "openai";

    const baseContract: ModelByokProviderContract = {
      vendor: model.vendor,
      displayName: model.info.display_name,
      defaultModelSlug: model.slug,
      wireApi: isAnthropicCompatible ? "anthropic_messages" : "responses",
      apiKeyEnvKeys: [],
      baseUrlEnvKeys: [],
      versionEnvKeys: [],
      requiresApiKey: true,
      requiresBaseUrl: true,
    };

    if (isOpenAiBuiltin) {
      byVendor.set(model.vendor, {
        ...baseContract,
        wireApi: "responses",
        apiKeyEnvKeys: ["OPENAI_API_KEY"],
        baseUrlEnvKeys: ["OPENAI_BASE_URL", "CODEX_OPENAI_BASE_URL"],
        requiresBaseUrl: false,
      });
      continue;
    }

    if (model.vendor === "anthropic") {
      byVendor.set(model.vendor, {
        ...baseContract,
        wireApi: "anthropic_messages",
        apiKeyEnvKeys: ["ANTHROPIC_API_KEY"],
        baseUrlEnvKeys: ["ANTHROPIC_BASE_URL", "CODEX_ANTHROPIC_BASE_URL"],
        versionEnvKeys: ["ANTHROPIC_VERSION"],
        requiresBaseUrl: false,
      });
      continue;
    }

    if (isAnthropicCompatible) {
      byVendor.set(model.vendor, {
        ...baseContract,
        wireApi: "anthropic_messages",
        apiKeyEnvKeys: [`CODEX_VENDOR_${token}_ANTHROPIC_API_KEY`, `CODEX_VENDOR_${token}_API_KEY`],
        baseUrlEnvKeys: [`CODEX_VENDOR_${token}_ANTHROPIC_BASE_URL`, `CODEX_VENDOR_${token}_BASE_URL`],
        versionEnvKeys: [`CODEX_VENDOR_${token}_ANTHROPIC_VERSION`],
      });
      continue;
    }

    byVendor.set(model.vendor, {
      ...baseContract,
      wireApi: "responses",
      apiKeyEnvKeys: [`CODEX_VENDOR_${token}_API_KEY`],
      baseUrlEnvKeys: [`CODEX_VENDOR_${token}_BASE_URL`],
    });
  }

  return [...byVendor.values()].sort((left, right) => left.defaultModelSlug.localeCompare(right.defaultModelSlug));
}

function resolveProviderModelSlug(
  providers: readonly ModelByokProviderContract[],
  verify: ModelByokProviderVerifyParams,
): string {
  const found = providers.find((provider) => provider.vendor === verify.vendor);
  if (!found) {
    throw new Error(`Unsupported models BYOK provider: ${verify.vendor}`);
  }
  if (!verify.modelSlug) {
    return found.defaultModelSlug;
  }
  if (!verify.modelSlug.startsWith(`${verify.vendor}:`)) {
    throw new Error(`modelSlug must use vendor:model and match vendor=${verify.vendor}`);
  }
  return verify.modelSlug;
}

async function verifyModelByokProviderUpstream(
  params: ModelByokProviderVerifyParams,
): Promise<ModelByokProviderVerifyResult> {
  if (!modelGateway) {
    return {
      vendor: params.vendor,
      modelSlug: params.modelSlug ?? `${params.vendor}:unknown`,
      ok: false,
      status: null,
      message: "Model gateway is not running",
    };
  }

  const providers = buildModelsByokSupportedProviders(modelGateway?.models);
  const modelSlug = resolveProviderModelSlug(providers, params);
  const body = {
    model: modelSlug,
    input: [{ role: "user", content: [{ type: "input_text", text: "ping" }] }],
    max_output_tokens: 16,
    parallel_tool_calls: false,
  };

  try {
    const response = await fetch(`${modelGateway.url}/v1/responses`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    const normalizedText = text.trim();
    if (response.ok) {
      return {
        vendor: params.vendor,
        modelSlug,
        ok: true,
        status: response.status,
        message: "Provider verify succeeded",
      };
    }
    return {
      vendor: params.vendor,
      modelSlug,
      ok: false,
      status: response.status,
      message: normalizedText ? normalizedText.slice(0, 500) : `Provider verify failed with status ${response.status}`,
    };
  } catch (error) {
    return {
      vendor: params.vendor,
      modelSlug,
      ok: false,
      status: null,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function enqueueLocalEnvironmentWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = localEnvironmentWriteChain.then(task, task);
  localEnvironmentWriteChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function ensureDirectory(path: string) {
  await assertNoSymlinkInPath(path);
  await mkdir(path, { recursive: true });
  await assertNoSymlinkInPath(path);
}

function openNoFollowFlag(): number {
  return typeof fsConstants.O_NOFOLLOW === "number" ? fsConstants.O_NOFOLLOW : 0;
}

async function assertNoSymlinkInPath(path: string) {
  const normalized = resolve(path);
  const parsed = parsePath(normalized);
  const tail = normalized.slice(parsed.root.length);
  const segments = tail.split(sep).filter(Boolean);

  let current = parsed.root;
  for (const segment of segments) {
    current = join(current, segment);
    try {
      const stats = await lstat(current);
      if (stats.isSymbolicLink()) {
        throw new Error(`Refusing to write through symbolic link path component: ${current}`);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        continue;
      }
      throw error;
    }
  }
}

async function writeTextFileNoFollow(path: string, content: string, exclusive: boolean) {
  const flags =
    fsConstants.O_WRONLY |
    fsConstants.O_CREAT |
    (exclusive ? fsConstants.O_EXCL : fsConstants.O_TRUNC) |
    openNoFollowFlag();
  await assertNoSymlinkInPath(path);
  const handle = await open(path, flags, 0o600);
  try {
    await handle.writeFile(content, { encoding: "utf8" });
  } finally {
    await handle.close();
  }
}

async function ensureFile(path: string, defaultContents: string) {
  await ensureDirectory(dirname(path));
  try {
    await access(path, fsConstants.F_OK);
    await assertNoSymlinkInPath(path);
  } catch {
    try {
      await writeTextFileNoFollow(path, defaultContents, true);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      await assertNoSymlinkInPath(path);
    }
  }
}

async function readTextFileEnsuringExists(path: string, defaultContents = ""): Promise<string> {
  await ensureFile(path, defaultContents);
  return await readFile(path, "utf8");
}

export async function writeTextFileEnsuringParent(path: string, content: string) {
  await ensureDirectory(dirname(path));
  await writeTextFileNoFollow(path, content, false);
}

type JsonObject = Record<string, unknown>;

async function withGlobalStateIo<T>(operation: () => Promise<T>): Promise<T> {
  const previous = globalStateIoChain;
  let release!: () => void;
  globalStateIoChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

async function readGlobalState(): Promise<JsonObject> {
  return await withGlobalStateIo(readGlobalStateUnlocked);
}

async function writeGlobalState(state: JsonObject) {
  await withGlobalStateIo(async () => {
    await writeGlobalStateUnlocked(state);
  });
}

async function readGlobalStateUnlocked(): Promise<JsonObject> {
  const path = resolveDesktopStateHomeChild(GLOBAL_STATE_FILENAME);
  const current = await readJsonObjectFile(path);
  if (Object.keys(current).length > 0) {
    return current;
  }

  const sharedPath = resolveAppServerCodexHomeChild(GLOBAL_STATE_FILENAME);
  if (sharedPath === path) {
    await ensureFile(path, "{\n}\n");
    return current;
  }

  const migrated = extractDesktopGlobalState(await readJsonObjectFile(sharedPath));
  if (Object.keys(migrated).length === 0) {
    await ensureFile(path, "{\n}\n");
    return current;
  }

  await writeTextFileEnsuringParent(path, `${JSON.stringify(migrated, null, 2)}\n`);
  return migrated;
}

async function writeGlobalStateUnlocked(state: JsonObject) {
  const path = resolveDesktopStateHomeChild(GLOBAL_STATE_FILENAME);
  await writeTextFileEnsuringParent(path, `${JSON.stringify(state, null, 2)}\n`);
}

async function readJsonObjectFile(path: string): Promise<JsonObject> {
  if (!existsSync(path)) {
    return {};
  }
  const content = await readFile(path, "utf8");
  if (!content.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as JsonObject;
    }
  } catch {
    return {};
  }
  return {};
}

async function readDesktopStateTextFileWithSharedFallback(fileName: string): Promise<string> {
  const path = resolveDesktopStateHomeChild(fileName);
  if (existsSync(path)) {
    return await readTextFileEnsuringExists(path, "");
  }

  const sharedPath = resolveAppServerCodexHomeChild(fileName);
  if (sharedPath !== path && existsSync(sharedPath)) {
    const content = await readTextFileEnsuringExists(sharedPath, "");
    await writeTextFileEnsuringParent(path, content);
    return content;
  }

  return await readTextFileEnsuringExists(path, "");
}

async function mutateGlobalState<T>(mutator: (state: JsonObject) => T | Promise<T>): Promise<T> {
  return await withGlobalStateIo(async () => {
    const state = await readGlobalStateUnlocked();
    const before = JSON.stringify(state);
    const result = await mutator(state);
    const after = JSON.stringify(state);
    if (after !== before) {
      await writeGlobalStateUnlocked(state);
    }
    return result;
  });
}

function hasPersistedWorkspaceProjectsState(state: JsonObject): boolean {
  return (
    Object.prototype.hasOwnProperty.call(state, WORKSPACE_PROJECTS_KEY) ||
    Object.prototype.hasOwnProperty.call(state, SELECTED_WORKSPACE_PROJECT_ID_KEY) ||
    Object.prototype.hasOwnProperty.call(state, THREAD_WORKSPACE_PROJECT_IDS_KEY) ||
    Object.prototype.hasOwnProperty.call(state, HIDDEN_WORKSPACE_PROJECT_ROOTS_KEY)
  );
}

async function withWorkspaceProjectsMutation<T>(operation: () => Promise<T>): Promise<T> {
  const previous = workspaceProjectsMutationChain;
  let release!: () => void;
  workspaceProjectsMutationChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

async function readWorkspaceProjectsStateRecord(): Promise<WorkspaceProjectsStateRecord> {
  return await mutateGlobalState((state) => {
    const normalized = normalizeWorkspaceProjectsState({
      projects: parseWorkspaceProjects(state[WORKSPACE_PROJECTS_KEY]),
      selectedProjectId:
        typeof state[SELECTED_WORKSPACE_PROJECT_ID_KEY] === "string"
          ? state[SELECTED_WORKSPACE_PROJECT_ID_KEY]
          : null,
      threadProjectIdsByThreadId: parseThreadWorkspaceProjectIds(state[THREAD_WORKSPACE_PROJECT_IDS_KEY]),
      hiddenRootPathKeys: parseWorkspaceProjectHiddenRoots(state[HIDDEN_WORKSPACE_PROJECT_ROOTS_KEY]),
    });
    if (hasPersistedWorkspaceProjectsState(state)) {
      return normalized;
    }

    const migrated =
      migrateLegacyWorkspaceRootsState(
        state[LEGACY_SAVED_WORKSPACE_ROOTS_KEY],
        state[LEGACY_ACTIVE_WORKSPACE_ROOTS_KEY],
        state[LEGACY_WORKSPACE_ROOT_LABELS_KEY],
      ) ?? normalized;
    if (migrated.projects.length === 0) {
      return migrated;
    }

    const legacy = toLegacyWorkspaceRootsState(migrated);
    state[WORKSPACE_PROJECTS_KEY] = migrated.projects;
    state[SELECTED_WORKSPACE_PROJECT_ID_KEY] = migrated.selectedProjectId;
    state[THREAD_WORKSPACE_PROJECT_IDS_KEY] = migrated.threadProjectIdsByThreadId;
    state[HIDDEN_WORKSPACE_PROJECT_ROOTS_KEY] = migrated.hiddenRootPathKeys;
    state[LEGACY_SAVED_WORKSPACE_ROOTS_KEY] = legacy.savedRoots;
    state[LEGACY_ACTIVE_WORKSPACE_ROOTS_KEY] = legacy.activeRoots;
    state[LEGACY_WORKSPACE_ROOT_LABELS_KEY] = legacy.labels;
    return migrated;
  });
}

async function writeWorkspaceProjectsStateRecord(
  snapshot: WorkspaceProjectsStateRecord,
): Promise<WorkspaceProjectsStateRecord> {
  const normalized = normalizeWorkspaceProjectsState(snapshot);
  await mutateGlobalState((state) => {
    const legacy = toLegacyWorkspaceRootsState(normalized);
    state[WORKSPACE_PROJECTS_KEY] = normalized.projects;
    state[SELECTED_WORKSPACE_PROJECT_ID_KEY] = normalized.selectedProjectId;
    state[THREAD_WORKSPACE_PROJECT_IDS_KEY] = normalized.threadProjectIdsByThreadId;
    state[HIDDEN_WORKSPACE_PROJECT_ROOTS_KEY] = normalized.hiddenRootPathKeys;
    state[LEGACY_SAVED_WORKSPACE_ROOTS_KEY] = legacy.savedRoots;
    state[LEGACY_ACTIVE_WORKSPACE_ROOTS_KEY] = legacy.activeRoots;
    state[LEGACY_WORKSPACE_ROOT_LABELS_KEY] = legacy.labels;
  });
  return normalized;
}

async function readWorkspaceProjectsState(): Promise<WorkspaceProjectsSnapshot> {
  const snapshot = await readWorkspaceProjectsStateRecord();
  return {
    projects: snapshot.projects,
    selectedProjectId: snapshot.selectedProjectId,
    threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
  };
}

function toWorkspaceProjectsSnapshot(snapshot: WorkspaceProjectsStateRecord): WorkspaceProjectsSnapshot {
  return {
    projects: snapshot.projects,
    selectedProjectId: snapshot.selectedProjectId,
    threadProjectIdsByThreadId: snapshot.threadProjectIdsByThreadId,
  };
}

function workspaceProjectsStateFingerprint(snapshot: WorkspaceProjectsStateRecord): string {
  return JSON.stringify({
    projects: snapshot.projects.map((project) => ({
      id: project.id,
      name: project.name,
      roots: project.roots,
      primaryRoot: project.primaryRoot,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    })),
    selectedProjectId: snapshot.selectedProjectId,
    threadProjectIdsByThreadId: Object.entries(snapshot.threadProjectIdsByThreadId).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
    hiddenRootPathKeys: [...snapshot.hiddenRootPathKeys].sort(),
  });
}

function workspaceProjectsStateEquals(
  left: WorkspaceProjectsStateRecord,
  right: WorkspaceProjectsStateRecord,
): boolean {
  return workspaceProjectsStateFingerprint(left) === workspaceProjectsStateFingerprint(right);
}

function invalidateThreadListCache() {
  threadListCacheVersion += 1;
  cachedThreadListResponses.clear();
}

function invalidateWorkspaceProjectsListCache() {
  workspaceProjectsCacheVersion += 1;
  pendingWorkspaceProjectsListRequest = null;
  cachedWorkspaceProjectsListSnapshot = null;
}

function cacheWorkspaceProjectsListSnapshot(
  snapshot: WorkspaceProjectsSnapshot,
): WorkspaceProjectsSnapshot {
  cachedWorkspaceProjectsListSnapshot = {
    expiresAt: Date.now() + WORKSPACE_PROJECTS_LIST_CACHE_TTL_MS,
    snapshot,
  };
  return snapshot;
}

async function mutateWorkspaceProjectsState(
  mutator: (
    current: WorkspaceProjectsStateRecord,
  ) => WorkspaceProjectsStateRecord | Promise<WorkspaceProjectsStateRecord>,
): Promise<WorkspaceProjectsStateRecord> {
  return await withWorkspaceProjectsMutation(async () => {
    const current = await readWorkspaceProjectsStateRecord();
    const nextState = normalizeWorkspaceProjectsState(await mutator(current));
    if (workspaceProjectsStateEquals(current, nextState)) {
      return current;
    }
    invalidateWorkspaceProjectsListCache();
    return await writeWorkspaceProjectsStateRecord(nextState);
  });
}

async function writeWorkspaceProjectsState(snapshot: WorkspaceProjectsSnapshot): Promise<WorkspaceProjectsSnapshot> {
  const current = await readWorkspaceProjectsStateRecord();
  const normalized = await writeWorkspaceProjectsStateRecord({
    ...snapshot,
    hiddenRootPathKeys: current.hiddenRootPathKeys,
  });
  return {
    projects: normalized.projects,
    selectedProjectId: normalized.selectedProjectId,
    threadProjectIdsByThreadId: normalized.threadProjectIdsByThreadId,
  };
}

function toWorkspaceThreadLike(thread: unknown): WorkspaceThreadLike | null {
  if (!thread || typeof thread !== "object" || Array.isArray(thread)) {
    return null;
  }
  const record = thread as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const cwd = typeof record.cwd === "string" ? record.cwd.trim() : "";
  if (!id || !cwd) {
    return null;
  }
  return { id, cwd };
}

function parseWorkspaceProjectCreateParams(params: unknown): WorkspaceProjectCreateParams {
  if (!params || typeof params !== "object") {
    throw new Error("Workspace project create params must be an object");
  }
  const rootPath = validateDesktopOpenPath((params as { rootPath?: unknown }).rootPath);
  const rawName = (params as { name?: unknown }).name;
  if (typeof rawName === "undefined" || rawName === null) {
    return { rootPath };
  }
  return {
    rootPath,
    name: validateTextPayload(rawName, "workspace project name"),
  };
}

function parseWorkspaceProjectSelectParams(params: unknown): WorkspaceProjectSelectParams {
  if (!params || typeof params !== "object") {
    throw new Error("Workspace project select params must be an object");
  }
  const rawProjectId = (params as { projectId?: unknown }).projectId;
  if (rawProjectId === null || typeof rawProjectId === "undefined") {
    return { projectId: null };
  }
  return {
    projectId: validateTextPayload(rawProjectId, "workspace project id").trim() || null,
  };
}

function parseWorkspaceProjectRenameParams(params: unknown): WorkspaceProjectRenameParams {
  if (!params || typeof params !== "object") {
    throw new Error("Workspace project rename params must be an object");
  }
  const projectId = validateTextPayload(
    (params as { projectId?: unknown }).projectId,
    "workspace project id",
  ).trim();
  const name = validateTextPayload((params as { name?: unknown }).name, "workspace project name").trim();
  if (!projectId) {
    throw new Error("workspace project id cannot be empty");
  }
  if (!name) {
    throw new Error("workspace project name cannot be empty");
  }
  return { projectId, name };
}

function parseWorkspaceProjectRootParams(params: unknown): WorkspaceProjectRootParams {
  if (!params || typeof params !== "object") {
    throw new Error("Workspace project root params must be an object");
  }
  const projectId = validateTextPayload(
    (params as { projectId?: unknown }).projectId,
    "workspace project id",
  ).trim();
  if (!projectId) {
    throw new Error("workspace project id cannot be empty");
  }
  return {
    projectId,
    rootPath: validateDesktopOpenPath((params as { rootPath?: unknown }).rootPath),
  };
}

function parseWorkspaceThreadProjectAssignParams(params: unknown): WorkspaceThreadProjectAssignParams {
  if (!params || typeof params !== "object") {
    throw new Error("Thread project assignment params must be an object");
  }
  const threadId = validateTextPayload((params as { threadId?: unknown }).threadId, "thread id").trim();
  if (!threadId) {
    throw new Error("thread id cannot be empty");
  }
  const rawProjectId = (params as { projectId?: unknown }).projectId;
  if (rawProjectId === null || typeof rawProjectId === "undefined") {
    return { threadId, projectId: null };
  }
  return {
    threadId,
    projectId: validateTextPayload(rawProjectId, "workspace project id").trim() || null,
  };
}

function validateExternalUrl(url: string): URL {
  if (typeof url !== "string") {
    throw new Error("External URL must be a string");
  }

  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error("External URL must not be empty");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("External URL is invalid");
  }

  if (!EXTERNAL_URL_PROTOCOL_ALLOWLIST.has(parsed.protocol)) {
    throw new Error(`External URL protocol is not allowed: ${parsed.protocol}`);
  }

  if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.hostname) {
    throw new Error("External URL hostname is required for HTTP(S) URLs");
  }

  if (parsed.username || parsed.password) {
    throw new Error("External URL credentials are not allowed");
  }

  return parsed;
}

function resolveReplicaRendererIndexPath(): string {
  const candidates = [
    resolve(process.resourcesPath, "app.asar", "dist", "renderer", "index.html"),
    resolve(app.getAppPath(), "dist", "renderer", "index.html"),
    resolve(__dirname, "../renderer/index.html"),
    resolve(process.cwd(), "desktop/dist/renderer/index.html"),
    resolve(process.cwd(), "dist/renderer/index.html"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Replica renderer index not found. Checked:\n${candidates.map((item) => `- ${item}`).join("\n")}`,
  );
}

function resolvePreloadScriptPath(): string {
  const candidates = [
    resolve(__dirname, "../preload/index.cjs"),
    resolve(__dirname, "../preload/index.js"),
    resolve(__dirname, "../preload/index.mjs"),
    resolve(process.cwd(), "desktop/dist/preload/index.cjs"),
    resolve(process.cwd(), "desktop/dist/preload/index.js"),
    resolve(process.cwd(), "desktop/dist/preload/index.mjs"),
    resolve(process.cwd(), "dist/preload/index.cjs"),
    resolve(process.cwd(), "dist/preload/index.js"),
    resolve(process.cwd(), "dist/preload/index.mjs"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sendMessageForView(payload: Record<string, unknown>) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send(CHANNEL_MESSAGE_FOR_VIEW, payload);
}

function makeAbortError(message: string): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (typeof error === "object" &&
      error !== null &&
      "name" in error &&
      (error as { name?: unknown }).name === "AbortError")
  );
}

function asOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseHeadersFromPayload(value: unknown): Record<string, string> {
  if (!isObjectRecord(value)) {
    return {};
  }
  const headers: Record<string, string> = {};
  for (const [key, headerValue] of Object.entries(value)) {
    if (typeof headerValue === "string") {
      headers[key] = headerValue;
    }
  }
  return headers;
}

function hasHeader(headers: Record<string, string>, key: string): boolean {
  return Object.keys(headers).some((headerKey) => headerKey.toLowerCase() === key.toLowerCase());
}

function resolveApiBaseUrl(): string {
  const fromEnv = process.env.CODEX_API_BASE_URL?.trim() ?? process.env.CODEX_API_BASE?.trim();
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "";
}

function resolveFetchTarget(url: string): string {
  if (url.startsWith("vscode://codex/ipc-request")) {
    return url;
  }
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) {
    return url;
  }
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    throw new Error(`Relative fetch URL requires CODEX_API_BASE_URL. url=${url}`);
  }
  return `${baseUrl}/${url.replace(/^\/+/, "")}`;
}

function parseBodyFromPayload(
  payloadBody: unknown,
  headers: Record<string, string>,
): BodyInit | undefined {
  if (typeof payloadBody === "undefined" || payloadBody === null) {
    return undefined;
  }
  if (typeof payloadBody === "string") {
    return payloadBody;
  }
  if (payloadBody instanceof Uint8Array || Buffer.isBuffer(payloadBody)) {
    return Buffer.from(payloadBody);
  }
  if (isObjectRecord(payloadBody) || Array.isArray(payloadBody)) {
    if (!hasHeader(headers, "content-type")) {
      headers["content-type"] = "application/json";
    }
    return JSON.stringify(payloadBody);
  }
  return String(payloadBody);
}

function toJsonBodyString(rawText: string): string {
  try {
    JSON.parse(rawText);
    return rawText;
  } catch {
    return JSON.stringify(rawText);
  }
}

async function handleVendorIpcRequest(method: unknown, params: unknown): Promise<Record<string, unknown>> {
  try {
    const validated = parseAppServerRequestInvokePayload(method, params);
    const result = await client.request(validated.method, validated.params);
    return {
      requestId: "",
      type: "response",
      resultType: "success",
      result,
    };
  } catch (error) {
    return {
      requestId: "",
      type: "response",
      resultType: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function handleVendorFetchMessage(message: Record<string, unknown>) {
  const requestId = String(message.requestId ?? "");
  const sendError = (status: number, errorMessage: string) => {
    sendMessageForView({
      type: "fetch-response",
      responseType: "error",
      requestId,
      status,
      error: errorMessage,
    });
  };

  if (!requestId) {
    return;
  }

  const controller = new AbortController();
  activeFetchRequests.set(requestId, controller);
  const timeout = setTimeout(() => {
    controller.abort(makeAbortError(`fetch timeout after ${DEFAULT_FETCH_TIMEOUT_MS}ms`));
  }, DEFAULT_FETCH_TIMEOUT_MS);

  try {
    const rawUrl = asOptionalString(message.url) ?? "";
    const url = resolveFetchTarget(rawUrl);
    if (url.startsWith("vscode://codex/ipc-request")) {
      let body: unknown = {};
      try {
        body = typeof message.body === "string" && message.body.trim().length > 0
          ? JSON.parse(message.body)
          : {};
      } catch (error) {
        sendError(400, `Invalid ipc-request body: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      if (!isObjectRecord(body)) {
        sendError(400, "Invalid ipc-request body.");
        return;
      }
      const response = await handleVendorIpcRequest(body.method, body.params);
      sendMessageForView({
        type: "fetch-response",
        responseType: "success",
        requestId,
        status: 200,
        headers: { "content-type": "application/json" },
        bodyJsonString: JSON.stringify(response),
      });
      return;
    }

    const headers = parseHeadersFromPayload(message.headers);
    const method = (asOptionalString(message.method) ?? "GET").toUpperCase();
    const body = parseBodyFromPayload(message.body, headers);
    const response = await fetch(url, {
      method,
      headers,
      ...(typeof body !== "undefined" ? { body } : {}),
      signal: controller.signal,
    });
    const responseText = await response.text();
    if (!response.ok) {
      sendError(response.status, responseText || `Request failed with status ${response.status}`);
      return;
    }
    sendMessageForView({
      type: "fetch-response",
      responseType: "success",
      requestId,
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      bodyJsonString: toJsonBodyString(responseText),
    });
  } catch (error) {
    const status = isAbortError(error) ? 499 : 500;
    sendError(status, error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timeout);
    activeFetchRequests.delete(requestId);
  }
}

function parseSseEventBlock(block: string): { eventType?: string; dataRaw?: string } | null {
  const lines = block.replace(/\r/g, "").split("\n");
  let eventType: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith("event:")) {
      eventType = line.slice("event:".length).trim();
      continue;
    }
    if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  return {
    ...(eventType ? { eventType } : {}),
    dataRaw: dataLines.join("\n"),
  };
}

function parseJsonOrString(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function emitFetchStreamEvent(
  requestId: string,
  dataRaw: string,
  eventType?: string,
) {
  sendMessageForView({
    type: "fetch-stream-event",
    requestId,
    ...(eventType ? { eventType } : {}),
    data: parseJsonOrString(dataRaw),
    rawData: dataRaw,
  });
}

function consumeSseBuffer(requestId: string, buffer: string): string {
  let remaining = buffer;
  while (true) {
    const boundaryIndex = remaining.indexOf("\n\n");
    if (boundaryIndex < 0) {
      return remaining;
    }
    const block = remaining.slice(0, boundaryIndex);
    remaining = remaining.slice(boundaryIndex + 2);
    const parsed = parseSseEventBlock(block);
    if (!parsed?.dataRaw) {
      continue;
    }
    emitFetchStreamEvent(requestId, parsed.dataRaw, parsed.eventType);
  }
}

function consumeLineDelimitedBuffer(requestId: string, buffer: string): string {
  let remaining = buffer;
  while (true) {
    const lineIndex = remaining.indexOf("\n");
    if (lineIndex < 0) {
      return remaining;
    }
    const line = remaining.slice(0, lineIndex).replace(/\r/g, "").trim();
    remaining = remaining.slice(lineIndex + 1);
    if (line.length === 0) {
      continue;
    }
    emitFetchStreamEvent(requestId, line);
  }
}

async function handleVendorFetchStreamMessage(message: Record<string, unknown>) {
  const requestId = String(message.requestId ?? "");
  if (!requestId) {
    return;
  }

  const controller = new AbortController();
  activeFetchStreams.set(requestId, controller);
  const timeout = setTimeout(() => {
    controller.abort(makeAbortError(`fetch-stream timeout after ${DEFAULT_FETCH_STREAM_TIMEOUT_MS}ms`));
  }, DEFAULT_FETCH_STREAM_TIMEOUT_MS);

  const sendStreamError = (errorMessage: string) => {
    sendMessageForView({
      type: "fetch-stream-error",
      requestId,
      error: errorMessage,
    });
  };

  try {
    const rawUrl = asOptionalString(message.url) ?? "";
    const url = resolveFetchTarget(rawUrl);
    if (url.startsWith("vscode://codex/ipc-request")) {
      let body: unknown = {};
      try {
        body = typeof message.body === "string" && message.body.trim().length > 0
          ? JSON.parse(message.body)
          : {};
      } catch (error) {
        sendStreamError(`Invalid ipc-request body: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      if (!isObjectRecord(body)) {
        sendStreamError("Invalid ipc-request body.");
        return;
      }
      const response = await handleVendorIpcRequest(body.method, body.params);
      sendMessageForView({
        type: "fetch-stream-event",
        requestId,
        data: response,
        rawData: JSON.stringify(response),
      });
      sendMessageForView({
        type: "fetch-stream-complete",
        requestId,
      });
      return;
    }

    const headers = parseHeadersFromPayload(message.headers);
    const method = (asOptionalString(message.method) ?? "GET").toUpperCase();
    const body = parseBodyFromPayload(message.body, headers);
    const response = await fetch(url, {
      method,
      headers,
      ...(typeof body !== "undefined" ? { body } : {}),
      signal: controller.signal,
    });
    if (!response.ok) {
      const errorText = await response.text();
      sendStreamError(errorText || `Request failed with status ${response.status}`);
      return;
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    const useSseParser = contentType.includes("text/event-stream");
    if (!response.body) {
      sendMessageForView({
        type: "fetch-stream-complete",
        requestId,
      });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffered += decoder.decode(value, { stream: true });
      buffered = useSseParser
        ? consumeSseBuffer(requestId, buffered)
        : consumeLineDelimitedBuffer(requestId, buffered);
    }
    buffered += decoder.decode();
    const rest = buffered.trim();
    if (rest.length > 0) {
      if (useSseParser) {
        const parsed = parseSseEventBlock(rest);
        if (parsed?.dataRaw) {
          emitFetchStreamEvent(requestId, parsed.dataRaw, parsed.eventType);
        }
      } else {
        emitFetchStreamEvent(requestId, rest);
      }
    }
    sendMessageForView({
      type: "fetch-stream-complete",
      requestId,
    });
  } catch (error) {
    sendStreamError(error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timeout);
    activeFetchStreams.delete(requestId);
  }
}

async function handleMessageFromView(payload: unknown) {
  if (!isObjectRecord(payload) || typeof payload.type !== "string") {
    return;
  }
  switch (payload.type) {
    case "log-message":
      return;
    case "fetch":
      await handleVendorFetchMessage(payload);
      return;
    case "cancel-fetch": {
      const requestId = String(payload.requestId ?? "");
      const controller = activeFetchRequests.get(requestId);
      if (controller) {
        controller.abort(makeAbortError("Fetch request cancelled by renderer"));
        activeFetchRequests.delete(requestId);
      }
      return;
    }
    case "fetch-stream":
      await handleVendorFetchStreamMessage(payload);
      return;
    case "cancel-fetch-stream": {
      const requestId = String(payload.requestId ?? "");
      const controller = activeFetchStreams.get(requestId);
      if (controller) {
        controller.abort(makeAbortError("Fetch stream cancelled by renderer"));
        activeFetchStreams.delete(requestId);
      }
      return;
    }
    default:
      return;
  }
}

function openExternalUrlSafely(url: string) {
  try {
    const safeUrl = validateExternalUrl(url);
    void shell.openExternal(safeUrl.toString());
  } catch {
    // Intentionally ignore invalid URLs from untrusted renderer navigation attempts.
  }
}

interface GitWorkerRequestMessage {
  type: "worker-request";
  workerId: string;
  request: {
    id: string;
    method: string;
    params?: unknown;
  };
}

interface GitWorkerCancelMessage {
  type: "worker-request-cancel";
  workerId: string;
  id: string;
}

interface GitWorktreeEntry {
  root: string;
  dir: string;
  path: string;
  headRef: {
    type: "branch" | "detached";
    string: string | null;
  };
  headCommitSha: string | null;
}

interface GitDiffStats {
  filesChanged: number;
  linesAdded: number;
  linesRemoved: number;
}

interface WorktreeOwnerEntry {
  worktreeGitRoot: string;
  worktreeWorkspaceRoot: string;
}

interface GitMethodStatus {
  status: "success" | "error" | "partial-success" | "command-error";
  message?: string | null;
  error?: string;
  execOutput?: string;
  warnings?: string[];
  rollbackErrors?: string[];
}

interface GitStatusEntry {
  path: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

interface GitStatusCounts {
  filesChanged: number;
  stagedFiles: number;
  unstagedFiles: number;
  untrackedFiles: number;
  paths: string[];
  stagedPaths: string[];
}

function isGitWorkerRequestMessage(value: unknown): value is GitWorkerRequestMessage {
  if (!isObjectRecord(value)) {
    return false;
  }
  if (value.type !== "worker-request" || typeof value.workerId !== "string") {
    return false;
  }
  if (!isObjectRecord(value.request)) {
    return false;
  }
  return (
    typeof value.request.id === "string" &&
    value.request.id.length > 0 &&
    typeof value.request.method === "string" &&
    value.request.method.length > 0
  );
}

function isGitWorkerCancelMessage(value: unknown): value is GitWorkerCancelMessage {
  return (
    isObjectRecord(value) &&
    value.type === "worker-request-cancel" &&
    typeof value.workerId === "string" &&
    typeof value.id === "string" &&
    value.id.length > 0
  );
}

function sendGitWorkerResponse(
  _sender: IpcMainInvokeEvent["sender"],
  id: string,
  method: string,
  result: { type: "ok"; value: unknown } | { type: "error"; error: { message: string } },
) {
  return {
    type: "worker-response" as const,
    workerId: "git",
    response: {
      id,
      method,
      result,
    },
  };
}

async function ensureGitCwd(cwd: string): Promise<string> {
  let normalized = cwd.trim();
  if (normalized.startsWith("\\\\?\\UNC\\")) {
    normalized = `\\\\${normalized.slice("\\\\?\\UNC\\".length)}`;
  } else if (normalized.startsWith("\\\\?\\")) {
    normalized = normalized.slice("\\\\?\\".length);
  }
  const absolute = resolve(normalized);
  await access(absolute, fsConstants.F_OK);
  return absolute;
}

function normalizeGitPaths(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function asOptionalBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asOptionalStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function extractCommandOutput(result: { stdout: string; stderr: string }): string {
  const stdout = result.stdout.trim();
  const stderr = result.stderr.trim();
  if (stderr && stdout) {
    return `${stderr}\n${stdout}`.trim();
  }
  return stderr || stdout;
}

function parseGitDiffStats(numstatOutput: string): GitDiffStats {
  const lines = numstatOutput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let linesAdded = 0;
  let linesRemoved = 0;
  for (const line of lines) {
    const [addedRaw, removedRaw] = line.split("\t");
    const added = Number.parseInt(addedRaw, 10);
    const removed = Number.parseInt(removedRaw, 10);
    linesAdded += Number.isFinite(added) ? added : 0;
    linesRemoved += Number.isFinite(removed) ? removed : 0;
  }
  return {
    filesChanged: lines.length,
    linesAdded,
    linesRemoved,
  };
}

function normalizeStatusPath(raw: string): string {
  const arrowIndex = raw.lastIndexOf(" -> ");
  if (arrowIndex >= 0) {
    return raw.slice(arrowIndex + 4).trim();
  }
  return raw.trim();
}

function parseGitStatusEntries(statusOutput: string): GitStatusEntry[] {
  const entries: GitStatusEntry[] = [];
  for (const rawLine of statusOutput.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (line.length < 3) {
      continue;
    }
    const statusX = line[0];
    const statusY = line[1];
    const rawPath = normalizeStatusPath(line.slice(3));
    if (!rawPath) {
      continue;
    }
    const untracked = statusX === "?" && statusY === "?";
    entries.push({
      path: rawPath,
      staged: !untracked && statusX !== " ",
      unstaged: !untracked && statusY !== " ",
      untracked,
    });
  }
  return entries;
}

function summarizeGitStatusEntries(entries: GitStatusEntry[]): GitStatusCounts {
  const paths = new Set<string>();
  const stagedPaths = new Set<string>();
  let stagedFiles = 0;
  let unstagedFiles = 0;
  let untrackedFiles = 0;

  for (const entry of entries) {
    paths.add(entry.path);
    if (entry.staged) {
      stagedFiles += 1;
      stagedPaths.add(entry.path);
    }
    if (entry.unstaged) {
      unstagedFiles += 1;
    }
    if (entry.untracked) {
      untrackedFiles += 1;
    }
  }

  return {
    filesChanged: paths.size,
    stagedFiles,
    unstagedFiles,
    untrackedFiles,
    paths: [...paths],
    stagedPaths: [...stagedPaths],
  };
}

async function runGitCommand(
  cwd: string,
  args: string[],
  options?: {
    timeoutMs?: number;
    signal?: AbortSignal;
    allowNonZeroExit?: boolean;
  },
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
  const allowNonZeroExit = options?.allowNonZeroExit ?? false;
  const signal = options?.signal;
  if (signal?.aborted) {
    throw makeAbortError("Git request aborted before start");
  }

  return await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("git", args, {
      cwd,
      env: process.env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const finalizeReject = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      rejectPromise(error);
    };

    const finalizeResolve = (exitCode: number) => {
      if (settled) {
        return;
      }
      if (exitCode !== 0 && !allowNonZeroExit) {
        const detail = stderr.trim() || stdout.trim() || `exitCode=${exitCode}`;
        finalizeReject(new Error(`git ${args.join(" ")} failed: ${detail}`));
        return;
      }
      settled = true;
      cleanup();
      resolvePromise({
        stdout,
        stderr,
        exitCode,
      });
    };

    const onAbort = () => {
      child.kill();
      finalizeReject(makeAbortError("Git request aborted"));
    };

    const timeout = setTimeout(() => {
      child.kill();
      finalizeReject(new Error(`git ${args.join(" ")} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      finalizeReject(new Error(`Unable to execute git: ${error.message}`));
    });
    child.on("close", (code) => {
      finalizeResolve(code ?? 1);
    });
  });
}

async function runGitText(
  cwd: string,
  args: string[],
  options?: {
    signal?: AbortSignal;
    allowNonZeroExit?: boolean;
  },
): Promise<string> {
  const result = await runGitCommand(cwd, args, {
    signal: options?.signal,
    allowNonZeroExit: options?.allowNonZeroExit,
  });
  return result.stdout.trim();
}

async function runGitTextOrNull(
  cwd: string,
  args: string[],
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    return await runGitText(cwd, args, { signal });
  } catch {
    return null;
  }
}

async function runBinaryCommand(
  command: string,
  args: string[],
  options: {
    cwd: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    allowNonZeroExit?: boolean;
  },
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
  const allowNonZeroExit = options.allowNonZeroExit ?? false;
  const signal = options.signal;
  if (signal?.aborted) {
    throw makeAbortError(`${command} request aborted before start`);
  }

  return await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: process.env,
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timeout: NodeJS.Timeout | null = setTimeout(() => {
      timeout = null;
      child.kill();
      if (!settled) {
        settled = true;
        rejectPromise(new Error(`${command} command timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    const finalize = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      signal?.removeEventListener("abort", onAbort);
      callback();
    };

    const onAbort = () => {
      child.kill();
      finalize(() => rejectPromise(makeAbortError(`${command} request aborted`)));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      finalize(() => rejectPromise(error));
    });
    child.on("close", (code) => {
      finalize(() => {
        const exitCode = typeof code === "number" ? code : 1;
        if (exitCode !== 0 && !allowNonZeroExit) {
          rejectPromise(new Error(extractCommandOutput({ stdout, stderr }) || `${command} command failed`));
          return;
        }
        resolvePromise({ stdout, stderr, exitCode });
      });
    });
  });
}

function parseWorktreesFromPorcelain(output: string): GitWorktreeEntry[] {
  const entries: GitWorktreeEntry[] = [];
  let current: GitWorktreeEntry | null = null;
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    if (line.startsWith("worktree ")) {
      if (current) {
        entries.push(current);
      }
      const path = line.slice("worktree ".length).trim();
      current = {
        root: path,
        dir: path,
        path,
        headRef: { type: "detached", string: null },
        headCommitSha: null,
      };
      continue;
    }
    if (!current) {
      continue;
    }
    if (line.startsWith("HEAD ")) {
      current.headCommitSha = line.slice("HEAD ".length).trim() || null;
      continue;
    }
    if (line.startsWith("branch ")) {
      const rawBranch = line.slice("branch ".length).trim();
      const normalized = rawBranch.replace(/^refs\/heads\//, "");
      current.headRef = { type: "branch", string: normalized || null };
      continue;
    }
    if (line.trim() === "detached") {
      current.headRef = { type: "detached", string: current.headCommitSha };
    }
  }
  if (current) {
    entries.push(current);
  }
  return entries;
}

function resolveGitMethodCwd(params: unknown): string {
  if (isObjectRecord(params)) {
    const fromCwd = asOptionalString(params.cwd);
    if (fromCwd) {
      return fromCwd;
    }
    const fromRoot = asOptionalString(params.root);
    if (fromRoot) {
      return fromRoot;
    }
  }
  return resolveWorkspaceCwd();
}

function parseWorktreeOwnerState(value: unknown): Record<string, WorktreeOwnerEntry> {
  if (!isObjectRecord(value)) {
    return {};
  }
  const entries: Record<string, WorktreeOwnerEntry> = {};
  for (const [conversationId, entry] of Object.entries(value)) {
    if (!isObjectRecord(entry)) {
      continue;
    }
    const worktreeGitRoot = asOptionalString(entry.worktreeGitRoot);
    const worktreeWorkspaceRoot = asOptionalString(entry.worktreeWorkspaceRoot);
    if (!worktreeGitRoot || !worktreeWorkspaceRoot) {
      continue;
    }
    entries[conversationId] = {
      worktreeGitRoot: resolve(worktreeGitRoot),
      worktreeWorkspaceRoot: resolve(worktreeWorkspaceRoot),
    };
  }
  return entries;
}

async function readWorktreeOwnerState(): Promise<Record<string, WorktreeOwnerEntry>> {
  const globalState = await readGlobalState();
  return parseWorktreeOwnerState(globalState[THREAD_WORKTREE_OWNERS_KEY]);
}

async function writeWorktreeOwnerState(value: Record<string, WorktreeOwnerEntry>): Promise<void> {
  await mutateGlobalState((state) => {
    state[THREAD_WORKTREE_OWNERS_KEY] = value;
  });
}

function parseBrowserHostPersistedState(value: unknown): BrowserHostPersistedState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const controlMode = record.controlMode === "user" ? "user" : "assistant";
  const activeTabId = typeof record.activeTabId === "string" && record.activeTabId.length > 0 ? record.activeTabId : null;
  const tabs = Array.isArray(record.tabs)
    ? record.tabs
        .map((entry) => {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
            return null;
          }
          const tabRecord = entry as Record<string, unknown>;
          const id = typeof tabRecord.id === "string" && tabRecord.id.length > 0 ? tabRecord.id : null;
          const url = typeof tabRecord.url === "string" && tabRecord.url.length > 0 ? tabRecord.url : null;
          if (!id || !url) {
            return null;
          }
          return { id, url };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    : [];

  if (tabs.length === 0) {
    return null;
  }

  return {
    controlMode,
    activeTabId,
    tabs,
  };
}

async function readBrowserHostPersistedState(): Promise<BrowserHostPersistedState | null> {
  const state = await readGlobalState();
  return parseBrowserHostPersistedState(state[BROWSER_HOST_SESSION_KEY]);
}

async function writeBrowserHostPersistedState(value: BrowserHostPersistedState | null): Promise<void> {
  await mutateGlobalState((state) => {
    if (!value || value.tabs.length === 0) {
      delete state[BROWSER_HOST_SESSION_KEY];
      return;
    }
    state[BROWSER_HOST_SESSION_KEY] = value;
  });
}

function parseWorktreeEntryFromUnknown(value: unknown): WorktreeOwnerEntry | null {
  if (typeof value === "string") {
    const normalized = resolve(value);
    return {
      worktreeGitRoot: normalized,
      worktreeWorkspaceRoot: normalized,
    };
  }
  if (!isObjectRecord(value)) {
    return null;
  }
  const worktreeGitRoot =
    asOptionalString(value.worktreeGitRoot) ??
    asOptionalString(value.gitRoot) ??
    asOptionalString(value.root);
  const worktreeWorkspaceRoot =
    asOptionalString(value.worktreeWorkspaceRoot) ??
    asOptionalString(value.workspaceRoot) ??
    asOptionalString(value.path) ??
    worktreeGitRoot;
  if (!worktreeGitRoot && !worktreeWorkspaceRoot) {
    return null;
  }
  return {
    worktreeGitRoot: resolve(worktreeGitRoot ?? worktreeWorkspaceRoot!),
    worktreeWorkspaceRoot: resolve(worktreeWorkspaceRoot ?? worktreeGitRoot!),
  };
}

function sanitizeBranchToken(value: string): string {
  return value.replace(/[^A-Za-z0-9._/-]/g, "-").replace(/\/{2,}/g, "/").replace(/^-+|-+$/g, "");
}

async function gitRefExists(cwd: string, ref: string, signal?: AbortSignal): Promise<boolean> {
  const result = await runGitCommand(cwd, ["rev-parse", "--verify", "--quiet", ref], {
    signal,
    allowNonZeroExit: true,
  });
  return result.exitCode === 0;
}

async function resolveExistingGitRef(
  cwd: string,
  refs: Array<string | null | undefined>,
  signal?: AbortSignal,
): Promise<string | null> {
  for (const ref of refs) {
    if (!ref) {
      continue;
    }
    const candidate = ref.trim();
    if (!candidate) {
      continue;
    }
    if (await gitRefExists(cwd, candidate, signal)) {
      return candidate;
    }
  }
  return null;
}

async function resolveGitRoot(cwd: string, signal?: AbortSignal): Promise<string> {
  const root = await runGitTextOrNull(cwd, ["rev-parse", "--show-toplevel"], signal);
  return root ? resolve(root) : resolve(cwd);
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readWorktreeDirtyState(cwd: string, signal?: AbortSignal): Promise<boolean> {
  const output = await runGitText(cwd, ["status", "--porcelain"], { signal, allowNonZeroExit: true });
  return output.trim().length > 0;
}

async function checkoutOrCreateBranch(
  cwd: string,
  branchName: string,
  fromRef: string,
  signal?: AbortSignal,
): Promise<void> {
  const normalized = branchName.trim();
  if (!normalized) {
    throw new Error("branchName is required");
  }
  if (await gitRefExists(cwd, `refs/heads/${normalized}`, signal)) {
    await runGitCommand(cwd, ["checkout", normalized], { signal });
    return;
  }
  await runGitCommand(cwd, ["checkout", "-B", normalized, fromRef], { signal });
}

async function gitStableMetadata(
  cwd: string,
  signal?: AbortSignal,
) {
  const insideWorkTree = await runGitTextOrNull(cwd, ["rev-parse", "--is-inside-work-tree"], signal);
  const isGitRepository = insideWorkTree === "true";
  const rootRaw = await runGitTextOrNull(cwd, ["rev-parse", "--show-toplevel"], signal);
  const root = isGitRepository ? resolve(rootRaw ?? cwd) : resolve(cwd);
  const commonDirRaw =
    (await runGitTextOrNull(cwd, ["rev-parse", "--git-common-dir"], signal)) ?? ".git";
  const commonDir = isAbsolute(commonDirRaw) ? commonDirRaw : resolve(root, commonDirRaw);
  const currentBranch = await runGitTextOrNull(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"], signal);
  const headCommitSha = await runGitTextOrNull(cwd, ["rev-parse", "HEAD"], signal);
  const originUrl = await runGitTextOrNull(cwd, ["config", "--get", "remote.origin.url"], signal);
  return {
    isGitRepository,
    root,
    commonDir,
    branch: currentBranch,
    headCommitSha,
    originUrl,
  };
}

async function gitListWorktrees(cwd: string, signal?: AbortSignal) {
  const output = await runGitText(cwd, ["worktree", "list", "--porcelain"], { signal });
  const worktrees = parseWorktreesFromPorcelain(output);
  if (worktrees.length > 0) {
    return { worktrees };
  }
  const metadata = await gitStableMetadata(cwd, signal);
  return {
    worktrees: [
      {
        root: metadata.root,
        dir: metadata.root,
        path: metadata.root,
        headRef: { type: "branch", string: metadata.branch ?? null },
        headCommitSha: metadata.headCommitSha ?? null,
      },
    ],
  };
}

async function gitStagedAndUnstagedChanges(
  cwd: string,
  params: unknown,
  signal?: AbortSignal,
) {
  const paths = isObjectRecord(params) ? normalizeGitPaths(params.paths) : [];
  const stagedArgs = ["diff", "--staged", "--", ...paths];
  const unstagedArgs = ["diff", "--", ...paths];
  const [stagedDiff, unstagedDiff] = await Promise.all([
    runGitText(cwd, stagedArgs, { signal, allowNonZeroExit: true }),
    runGitText(cwd, unstagedArgs, { signal, allowNonZeroExit: true }),
  ]);
  return {
    stagedChanges: { type: "success", unifiedDiff: stagedDiff },
    unstagedChanges: { type: "success", unifiedDiff: unstagedDiff },
  };
}

async function gitUntrackedChanges(
  cwd: string,
  params: unknown,
  signal?: AbortSignal,
) {
  const paths = isObjectRecord(params) ? normalizeGitPaths(params.paths) : [];
  const listArgs = ["ls-files", "--others", "--exclude-standard", "--", ...paths];
  const filesOutput = await runGitText(cwd, listArgs, { signal, allowNonZeroExit: true });
  const files = filesOutput
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const chunks: string[] = [];
  for (const filePath of files) {
    const result = await runGitCommand(cwd, ["diff", "--no-index", "--", "/dev/null", filePath], {
      signal,
      allowNonZeroExit: true,
    });
    if (result.stdout.trim().length > 0) {
      chunks.push(result.stdout);
    }
  }
  return {
    untrackedChanges: {
      type: "success",
      unifiedDiff: chunks.join("\n"),
    },
  };
}

async function gitCurrentBranch(cwd: string, signal?: AbortSignal) {
  const branch = await runGitTextOrNull(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"], signal);
  return { branch };
}

async function gitUpstreamBranch(cwd: string, signal?: AbortSignal) {
  const branch = await runGitTextOrNull(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"], signal);
  const upstream = await runGitTextOrNull(
    cwd,
    ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"],
    signal,
  );
  return {
    branch,
    upstream: upstream ? { branch: upstream } : null,
  };
}

async function gitAheadCount(cwd: string, signal?: AbortSignal) {
  const upstream = await runGitTextOrNull(
    cwd,
    ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"],
    signal,
  );
  if (!upstream) {
    return { commitsAhead: 0 };
  }
  const countRaw = await runGitTextOrNull(cwd, ["rev-list", "--count", `${upstream}..HEAD`], signal);
  const commitsAhead = countRaw ? Number.parseInt(countRaw, 10) : 0;
  return {
    commitsAhead: Number.isFinite(commitsAhead) ? commitsAhead : 0,
  };
}

async function gitDefaultBranch(cwd: string, signal?: AbortSignal) {
  const raw = await runGitTextOrNull(cwd, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], signal);
  const branch = raw ? raw.replace(/^refs\/remotes\/origin\//, "") : null;
  return { branch };
}

async function gitRecentBranches(cwd: string, signal?: AbortSignal) {
  const raw = await runGitTextOrNull(
    cwd,
    ["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", "refs/heads"],
    signal,
  );
  return {
    branches: raw
      ? raw.split(/\r?\n/).map((item) => item.trim()).filter((item) => item.length > 0)
      : [],
  };
}

async function gitStatusSummary(cwd: string, signal?: AbortSignal) {
  const raw = await runGitText(cwd, ["status", "--porcelain"], { signal, allowNonZeroExit: true });
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return {
    isClean: lines.length === 0,
    filesChanged: lines.length,
  };
}

function classifyCommitMessagePrefix(paths: string[]): string {
  const normalized = paths.map((entry) => entry.replace(/\\/g, "/").toLowerCase());
  if (normalized.length === 0) {
    return "chore";
  }
  if (normalized.every((entry) => entry.endsWith(".md") || entry.startsWith("docs/"))) {
    return "docs";
  }
  if (
    normalized.every(
      (entry) =>
        entry.includes("__tests__/") ||
        entry.endsWith(".test.ts") ||
        entry.endsWith(".test.tsx") ||
        entry.endsWith(".spec.ts") ||
        entry.endsWith(".spec.tsx"),
    )
  ) {
    return "test";
  }
  if (
    normalized.some(
      (entry) =>
        entry.endsWith("package.json") ||
        entry.endsWith("pnpm-lock.yaml") ||
        entry.endsWith("package-lock.json") ||
        entry.endsWith("yarn.lock"),
    )
  ) {
    return "chore";
  }
  return "chore";
}

function buildAutoCommitScope(paths: string[]): string {
  if (paths.length === 0) {
    return "workspace";
  }
  const normalized = paths.map((entry) => entry.replace(/\\/g, "/"));
  if (normalized.length === 1) {
    const [single] = normalized;
    const segments = single.split("/").filter(Boolean);
    return segments.at(-1)?.replace(/\.[^.]+$/, "") || "workspace";
  }
  const firstSegments = [...new Set(normalized.map((entry) => entry.split("/").filter(Boolean)[0] ?? "workspace"))];
  if (firstSegments.length === 1) {
    return firstSegments[0];
  }
  return "workspace";
}

function buildAutoCommitMessage(paths: string[]): string {
  const prefix = classifyCommitMessagePrefix(paths);
  const scope = buildAutoCommitScope(paths);
  if (scope === "workspace") {
    return `${prefix}: update workspace changes`;
  }
  return `${prefix}: update ${scope}`;
}

async function readCommitDialogState(cwd: string, signal?: AbortSignal) {
  const [metadata, upstream, allStatusRaw, stagedNumstat, unstagedNumstat] = await Promise.all([
    gitStableMetadata(cwd, signal),
    gitUpstreamBranch(cwd, signal),
    runGitText(cwd, ["status", "--porcelain"], { signal, allowNonZeroExit: true }),
    runGitText(cwd, ["diff", "--cached", "--numstat"], { signal, allowNonZeroExit: true }),
    runGitText(cwd, ["diff", "--numstat"], { signal, allowNonZeroExit: true }),
  ]);

  const statusEntries = parseGitStatusEntries(allStatusRaw);
  const statusCounts = summarizeGitStatusEntries(statusEntries);
  const stagedStats = parseGitDiffStats(stagedNumstat);
  const unstagedStats = parseGitDiffStats(unstagedNumstat);
  const allStats: GitDiffStats = {
    filesChanged: statusCounts.filesChanged,
    linesAdded: stagedStats.linesAdded + unstagedStats.linesAdded,
    linesRemoved: stagedStats.linesRemoved + unstagedStats.linesRemoved,
  };

  const hasBranch = typeof metadata.branch === "string" && metadata.branch.length > 0;
  const hasRemote = typeof metadata.originUrl === "string" && metadata.originUrl.length > 0;
  const canPush = metadata.isGitRepository && hasBranch && (hasRemote || upstream.upstream !== null);
  const pushReason = !metadata.isGitRepository
    ? "Initialize a Git repository first."
    : !hasBranch
    ? "Detached HEAD cannot be pushed."
    : !hasRemote && upstream.upstream === null
      ? "No remote configured."
      : null;

  let canCreatePr = false;
  let createPrReason: string | null = null;
  let repositoryLabel: string | null = null;
  if (!canPush) {
    createPrReason = pushReason;
  } else {
    try {
      const repoView = await runBinaryCommand(
        "gh",
        ["repo", "view", "--json", "nameWithOwner,url"],
        { cwd, signal, allowNonZeroExit: true, timeoutMs: 30_000 },
      );
      if (repoView.exitCode !== 0) {
        createPrReason = extractCommandOutput(repoView) || "GitHub CLI is unavailable for this repository.";
      } else {
        const parsed = JSON.parse(repoView.stdout) as { nameWithOwner?: unknown };
        repositoryLabel =
          typeof parsed.nameWithOwner === "string" && parsed.nameWithOwner.length > 0
            ? parsed.nameWithOwner
            : null;
        canCreatePr = true;
      }
    } catch (error) {
      createPrReason = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    repositoryInitialized: metadata.isGitRepository,
    repositoryRoot: metadata.root,
    branchName: metadata.branch,
    allChanges: allStats,
    stagedChanges: stagedStats,
    stagedFiles: statusCounts.stagedFiles,
    unstagedFiles: statusCounts.unstagedFiles,
    untrackedFiles: statusCounts.untrackedFiles,
    hasChanges: statusCounts.filesChanged > 0,
    hasStagedChanges: statusCounts.stagedFiles > 0 || stagedStats.filesChanged > 0,
    push: {
      available: canPush,
      reason: pushReason,
      upstreamBranch: upstream.upstream?.branch ?? null,
    },
    createPullRequest: {
      available: canCreatePr,
      reason: createPrReason,
      repositoryLabel,
    },
  };
}

async function gitTrackedChanges(cwd: string, signal?: AbortSignal) {
  const unifiedDiff = await runGitText(cwd, ["diff", "--"], { signal, allowNonZeroExit: true });
  return {
    trackedChanges: {
      type: "success",
      unifiedDiff,
    },
  };
}

async function gitIndexInfo(cwd: string, signal?: AbortSignal) {
  const staged = await runGitText(cwd, ["diff", "--cached", "--name-only"], {
    signal,
    allowNonZeroExit: true,
  });
  const files = staged
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return {
    hasStagedChanges: files.length > 0,
    stagedFileCount: files.length,
  };
}

async function gitSubmodulePaths(cwd: string, signal?: AbortSignal) {
  const configText = await runGitTextOrNull(
    cwd,
    ["config", "--file", ".gitmodules", "--get-regexp", "path"],
    signal,
  );
  if (!configText) {
    return { paths: [] };
  }
  const paths = configText
    .split(/\r?\n/)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      return parts.length >= 2 ? parts.slice(1).join(" ") : null;
    })
    .filter((value): value is string => Boolean(value && value.length > 0));
  return { paths };
}

async function gitSyncedBranchState(cwd: string, signal?: AbortSignal) {
  const metadata = await gitStableMetadata(cwd, signal);
  const headCommitSha = metadata.headCommitSha ?? "";
  const stashCommit =
    (await runGitTextOrNull(cwd, ["stash", "create", "codex-full-worker-snapshot"], signal)) ??
    headCommitSha;
  const numstatUnstaged = await runGitText(cwd, ["diff", "--numstat"], {
    signal,
    allowNonZeroExit: true,
  });
  const numstatStaged = await runGitText(cwd, ["diff", "--cached", "--numstat"], {
    signal,
    allowNonZeroExit: true,
  });
  const unstagedStats = parseGitDiffStats(numstatUnstaged);
  const stagedStats = parseGitDiffStats(numstatStaged);
  const combinedStats: GitDiffStats = {
    filesChanged: unstagedStats.filesChanged + stagedStats.filesChanged,
    linesAdded: unstagedStats.linesAdded + stagedStats.linesAdded,
    linesRemoved: unstagedStats.linesRemoved + stagedStats.linesRemoved,
  };
  const ahead = await gitAheadCount(cwd, signal);
  return {
    cwd: resolve(cwd),
    repositoryInitialized: metadata.isGitRepository,
    worktreeSnapshot: {
      root: metadata.root,
      headCommitSha,
      workingTreeRef: stashCommit || null,
    },
    branchSnapshot: {
      checkedOut: true,
      branchName: metadata.branch ?? null,
      headCommitSha,
      snapshot: {
        root: metadata.root,
        headCommitSha,
        workingTreeRef: stashCommit || null,
      },
    },
    localUncommittedDiffStats: combinedStats,
    worktreeUncommittedDiffStats: combinedStats,
    localCommitsAhead: ahead.commitsAhead,
    worktreeCommitsAhead: ahead.commitsAhead,
  };
}

async function gitCatFile(params: unknown, cwd: string, signal?: AbortSignal) {
  if (!isObjectRecord(params)) {
    throw new Error("cat-file params must be an object");
  }
  const targetPath = asOptionalString(params.path);
  if (!targetPath) {
    throw new Error("cat-file params.path is required");
  }
  const oid = asOptionalString(params.oid);
  const fallbackToDisk = params.fallbackToDisk === true;

  if (oid) {
    const fromObject = await runGitTextOrNull(cwd, ["show", `${oid}:${targetPath}`], signal);
    if (fromObject !== null) {
      return {
        type: "success",
        lines: fromObject.replace(/\r/g, "").split("\n"),
      };
    }
  }

  if (fallbackToDisk || !oid) {
    try {
      const absolutePath = isAbsolute(targetPath) ? targetPath : resolve(cwd, targetPath);
      const fileContent = await readFile(absolutePath, "utf8");
      return {
        type: "success",
        lines: fileContent.replace(/\r/g, "").split("\n"),
      };
    } catch (error) {
      return {
        type: "error",
        error: { message: error instanceof Error ? error.message : String(error) },
      };
    }
  }

  return {
    type: "error",
    error: { message: `Unable to read git object for ${targetPath}` },
  };
}

async function gitBranchChanges(cwd: string, signal?: AbortSignal) {
  const currentBranch = await gitCurrentBranch(cwd, signal);
  const upstreamBranch = await gitUpstreamBranch(cwd, signal);
  const defaultBranch = await gitDefaultBranch(cwd, signal);
  const baseRef =
    (await resolveExistingGitRef(cwd, [upstreamBranch.upstream?.branch], signal)) ??
    (await resolveExistingGitRef(
      cwd,
      [
        defaultBranch.branch ? `origin/${defaultBranch.branch}` : null,
        defaultBranch.branch,
      ],
      signal,
    ));

  if (!baseRef) {
    return {
      branchChanges: {
        type: "success",
        unifiedDiff: "",
      },
      baseBranch: null,
      branch: currentBranch.branch,
    };
  }

  try {
    const diff = await runGitText(cwd, ["diff", "--binary", "--find-renames=40%", `${baseRef}...HEAD`], {
      signal,
      allowNonZeroExit: true,
    });
    return {
      branchChanges: {
        type: "success",
        unifiedDiff: diff,
      },
      baseBranch: baseRef,
      branch: currentBranch.branch,
    };
  } catch (error) {
    return {
      branchChanges: {
        type: "error",
        error: {
          message: error instanceof Error ? error.message : String(error),
        },
      },
      baseBranch: baseRef,
      branch: currentBranch.branch,
    };
  }
}

async function gitWorktreeSnapshotRef(params: unknown, cwd: string, signal?: AbortSignal) {
  if (!isObjectRecord(params)) {
    return { exists: false, repoRoot: null };
  }
  const worktreePath = asOptionalString(params.worktreePath);
  const candidateRoots = asOptionalStringArray(params.candidateRoots).map((item) => resolve(item));
  const probes = [worktreePath ? resolve(worktreePath) : null, ...candidateRoots].filter(
    (value): value is string => Boolean(value),
  );

  for (const probePath of probes) {
    if (!(await pathExists(probePath))) {
      continue;
    }
    const repoRoot = await resolveGitRoot(probePath, signal);
    return { exists: true, repoRoot };
  }

  return { exists: false, repoRoot: null };
}

async function gitApplyChanges(params: unknown, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "command-error", execOutput: "apply-changes params must be an object" };
  }
  const destinationRoot = asOptionalString(params.destinationRoot);
  const sourceHeadRef = asOptionalString(params.sourceHeadRef);
  const sourceTreeRef = asOptionalString(params.sourceTreeRef);
  const destinationHeadRef = asOptionalString(params.destinationHeadRef) ?? "HEAD";
  const sourceRef = sourceTreeRef ?? sourceHeadRef;
  if (!destinationRoot || !sourceRef) {
    return {
      status: "command-error",
      execOutput: "destinationRoot and (sourceTreeRef or sourceHeadRef) are required",
    };
  }

  const cwd = await ensureGitCwd(destinationRoot);
  const sourceExists = await gitRefExists(cwd, sourceRef, signal);
  if (!sourceExists) {
    return {
      status: "command-error",
      execOutput: `Unable to resolve source ref "${sourceRef}" in destination repository`,
    };
  }
  const destinationExists = await gitRefExists(cwd, destinationHeadRef, signal);
  const baselineRef = destinationExists ? destinationHeadRef : "HEAD";

  try {
    const changedPathsRaw = await runGitText(cwd, ["diff", "--name-only", `${baselineRef}..${sourceRef}`], {
      signal,
      allowNonZeroExit: true,
    });
    const changedPaths = changedPathsRaw
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (changedPaths.length === 0) {
      return {
        status: "success",
        message: null,
      };
    }

    const checkoutResult = await runGitCommand(cwd, ["checkout", sourceRef, "--", "."], {
      signal,
      allowNonZeroExit: true,
    });
    if (checkoutResult.exitCode !== 0) {
      return {
        status: "command-error",
        execOutput: extractCommandOutput(checkoutResult),
      };
    }

    return {
      status: "success",
      message: null,
    };
  } catch (error) {
    return {
      status: "command-error",
      execOutput: error instanceof Error ? error.message : String(error),
    };
  }
}

async function gitOverwriteRepo(params: unknown, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "command-error", execOutput: "overwrite-repo params must be an object" };
  }
  const gitRoot = asOptionalString(params.gitRoot);
  const targetRoot = asOptionalString(params.targetRoot);
  const branchName = asOptionalString(params.branchName);
  const headCommitSha = asOptionalString(params.headCommitSha);
  const treeSha = asOptionalString(params.treeSha);
  const sourceRef = headCommitSha ?? treeSha ?? branchName;
  if (!gitRoot || !targetRoot || !sourceRef) {
    return {
      status: "command-error",
      execOutput: "overwrite-repo requires gitRoot, targetRoot, and one of headCommitSha/treeSha/branchName",
    };
  }

  const sourceCwd = await ensureGitCwd(gitRoot);
  const destinationCwd = resolve(targetRoot);
  await ensureDirectory(destinationCwd);
  const isTargetRepo = await gitRefExists(destinationCwd, "HEAD", signal);
  if (!isTargetRepo) {
    await runGitCommand(destinationCwd, ["init"], { signal });
  }

  try {
    const fetchResult = await runGitCommand(
      destinationCwd,
      ["fetch", "--no-tags", sourceCwd, sourceRef],
      { signal, allowNonZeroExit: true },
    );
    if (fetchResult.exitCode !== 0) {
      return {
        status: "command-error",
        execOutput: extractCommandOutput(fetchResult),
      };
    }

    const checkoutArgs = branchName
      ? ["checkout", "-B", branchName, "FETCH_HEAD"]
      : ["checkout", "--detach", "FETCH_HEAD"];
    const checkoutResult = await runGitCommand(destinationCwd, checkoutArgs, {
      signal,
      allowNonZeroExit: true,
    });
    if (checkoutResult.exitCode !== 0) {
      return {
        status: "command-error",
        execOutput: extractCommandOutput(checkoutResult),
      };
    }
    return {
      status: "success",
      message: null,
    };
  } catch (error) {
    return {
      status: "command-error",
      execOutput: error instanceof Error ? error.message : String(error),
    };
  }
}

async function gitCreateWorktree(params: unknown, cwd: string, signal?: AbortSignal) {
  if (!isObjectRecord(params)) {
    throw new Error("create-worktree params must be an object");
  }
  const repoRoot = await resolveGitRoot(cwd, signal);
  const startingState = isObjectRecord(params.startingState) ? params.startingState : {};
  const requestedBranch =
    asOptionalString(startingState.branchName) ??
    asOptionalString(startingState.branch) ??
    asOptionalString(params.branchName);
  const sourceRef =
    asOptionalString(startingState.ref) ??
    asOptionalString(startingState.sourceRef) ??
    requestedBranch ??
    "HEAD";
  const branchToken = sanitizeBranchToken(requestedBranch ?? `codex-${Date.now()}`) || `codex-${Date.now()}`;
  const worktreeBaseDir = resolve(repoRoot, "..", `${basename(repoRoot)}-worktrees`);
  await ensureDirectory(worktreeBaseDir);
  let worktreeWorkspaceRoot = asOptionalString(params.worktreePath)
    ? resolve(asOptionalString(params.worktreePath)!)
    : resolve(worktreeBaseDir, branchToken);

  if (await pathExists(worktreeWorkspaceRoot)) {
    worktreeWorkspaceRoot = resolve(worktreeBaseDir, `${branchToken}-${Date.now().toString(36)}`);
  }

  const branchExists = requestedBranch
    ? await gitRefExists(cwd, `refs/heads/${requestedBranch}`, signal)
    : false;
  const addArgs =
    requestedBranch && !branchExists
      ? ["worktree", "add", "-b", requestedBranch, worktreeWorkspaceRoot, sourceRef]
      : requestedBranch
        ? ["worktree", "add", worktreeWorkspaceRoot, requestedBranch]
        : ["worktree", "add", "--detach", worktreeWorkspaceRoot, sourceRef];
  await runGitCommand(cwd, addArgs, { signal });
  const worktreeGitRoot = await resolveGitRoot(worktreeWorkspaceRoot, signal);
  const hasUncommittedChanges = await readWorktreeDirtyState(worktreeWorkspaceRoot, signal);
  return {
    worktreeGitRoot,
    worktreeWorkspaceRoot,
    hasUncommittedChanges,
  };
}

async function gitDeleteWorktree(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "delete-worktree params must be an object" };
  }
  const worktreeEntry = parseWorktreeEntryFromUnknown(params.worktree);
  const worktreePath = worktreeEntry?.worktreeWorkspaceRoot ?? asOptionalString(params.worktreePath);
  if (!worktreePath) {
    return { status: "error", error: "delete-worktree requires worktree/worktreePath" };
  }
  const force = asOptionalBoolean(params.force) ?? false;
  try {
    await runGitCommand(
      cwd,
      ["worktree", "remove", ...(force ? ["--force"] : []), resolve(worktreePath)],
      { signal },
    );
    await runGitCommand(cwd, ["worktree", "prune"], { signal, allowNonZeroExit: true });
    return { status: "success" };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function gitSetWorktreeOwnerThread(params: unknown): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "set-worktree-owner-thread params must be an object" };
  }
  const conversationId = asOptionalString(params.conversationId);
  const worktree = parseWorktreeEntryFromUnknown(params.worktree);
  if (!conversationId || !worktree) {
    return {
      status: "error",
      error: "set-worktree-owner-thread requires conversationId and worktree",
    };
  }
  const state = await readWorktreeOwnerState();
  state[conversationId] = worktree;
  await writeWorktreeOwnerState(state);
  return { status: "success" };
}

async function gitResolveWorktreeForThread(params: unknown, signal?: AbortSignal) {
  if (!isObjectRecord(params)) {
    return null;
  }
  const conversationId = asOptionalString(params.conversationId);
  if (!conversationId) {
    return null;
  }
  const state = await readWorktreeOwnerState();
  const entry = state[conversationId];
  if (!entry) {
    return null;
  }
  if (!(await pathExists(entry.worktreeWorkspaceRoot))) {
    delete state[conversationId];
    await writeWorktreeOwnerState(state);
    return null;
  }
  const hasUncommittedChanges = await readWorktreeDirtyState(entry.worktreeWorkspaceRoot, signal);
  return {
    worktreeGitRoot: entry.worktreeGitRoot,
    worktreeWorkspaceRoot: entry.worktreeWorkspaceRoot,
    hasUncommittedChanges,
  };
}

async function gitMoveThreadToWorktree(params: unknown, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "move-thread-to-worktree params must be an object" };
  }
  const localCwd = asOptionalString(params.localCwd);
  const sourceBranch = asOptionalString(params.sourceBranch) ?? "HEAD";
  const defaultBranch = asOptionalString(params.defaultBranch) ?? sourceBranch;
  const localCheckoutBranch = asOptionalString(params.localCheckoutBranch);
  const worktreeCheckoutBranch = asOptionalString(params.worktreeCheckoutBranch) ?? sourceBranch;
  const worktreeWorkspaceRoot =
    asOptionalString(params.worktreeWorkspaceRoot) ??
    asOptionalString(params.worktreeGitRoot);
  const stashTargetWorktree = asOptionalBoolean(params.stashTargetWorktree) ?? false;

  if (!localCwd || !worktreeWorkspaceRoot) {
    return {
      status: "error",
      error: "move-thread-to-worktree requires localCwd and worktreeWorkspaceRoot",
      warnings: [],
      rollbackErrors: [],
      message: null,
    };
  }

  const warnings: string[] = [];
  const rollbackErrors: string[] = [];
  try {
    const localRepo = await ensureGitCwd(localCwd);
    const worktreeRepo = await ensureGitCwd(worktreeWorkspaceRoot);
    if (localCheckoutBranch) {
      await checkoutOrCreateBranch(localRepo, localCheckoutBranch, defaultBranch, signal);
    }
    await checkoutOrCreateBranch(worktreeRepo, worktreeCheckoutBranch, sourceBranch, signal);
    if (stashTargetWorktree && (await readWorktreeDirtyState(worktreeRepo, signal))) {
      const stashResult = await runGitCommand(
        worktreeRepo,
        ["stash", "push", "--include-untracked", "-m", "codex-full: move-thread-to-worktree"],
        { signal, allowNonZeroExit: true },
      );
      if (stashResult.exitCode === 0) {
        warnings.push("stashed-target-worktree-changes");
      }
    }
    return {
      status: "success",
      warnings,
      rollbackErrors,
      message: null,
    };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : String(error),
      warnings,
      rollbackErrors,
    };
  }
}

async function gitMoveThreadToLocal(params: unknown, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "move-thread-to-local params must be an object" };
  }
  const localGitRoot = asOptionalString(params.localGitRoot);
  const sourceBranch = asOptionalString(params.sourceBranch);
  const sourceHeadSha = asOptionalString(params.sourceHeadSha);
  if (!localGitRoot) {
    return {
      status: "error",
      error: "move-thread-to-local requires localGitRoot",
      warnings: [],
      rollbackErrors: [],
      message: null,
    };
  }

  const warnings: string[] = [];
  const rollbackErrors: string[] = [];
  try {
    const localRepo = await ensureGitCwd(localGitRoot);
    const fromRef = sourceHeadSha ?? sourceBranch ?? "HEAD";
    if (sourceBranch) {
      await checkoutOrCreateBranch(localRepo, sourceBranch, fromRef, signal);
    } else {
      await runGitCommand(localRepo, ["checkout", fromRef], { signal });
    }
    return {
      status: "success",
      warnings,
      rollbackErrors,
      message: null,
    };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : String(error),
      warnings,
      rollbackErrors,
    };
  }
}

async function gitInitRepo(cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  try {
    await ensureDirectory(cwd);
    const initWithBranch = await runGitCommand(cwd, ["init", "--initial-branch=main"], {
      signal,
      allowNonZeroExit: true,
    });
    if (initWithBranch.exitCode !== 0) {
      const fallback = await runGitCommand(cwd, ["init"], { signal, allowNonZeroExit: true });
      if (fallback.exitCode !== 0) {
        return {
          status: "error",
          error: extractCommandOutput(fallback),
          execOutput: extractCommandOutput(fallback),
        };
      }
    }
    return { status: "success" };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function gitCommit(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "commit params must be an object" };
  }
  const includeUnstaged = asOptionalBoolean(params.includeUnstaged) ?? false;
  let message = asOptionalString(params.message);
  if (!message) {
    const nameOnlyArgs = includeUnstaged ? ["status", "--porcelain"] : ["diff", "--cached", "--name-only"];
    const rawPaths = await runGitText(cwd, nameOnlyArgs, { signal, allowNonZeroExit: true });
    const paths = includeUnstaged
      ? summarizeGitStatusEntries(parseGitStatusEntries(rawPaths)).paths
      : rawPaths.split(/\r?\n/).map((entry) => entry.trim()).filter((entry) => entry.length > 0);
    message = buildAutoCommitMessage(paths);
  }
  if (!message) {
    return { status: "error", error: "commit message is required" };
  }

  if (includeUnstaged) {
    const addResult = await runGitCommand(cwd, ["add", "-A"], { signal, allowNonZeroExit: true });
    if (addResult.exitCode !== 0) {
      return {
        status: "error",
        error: extractCommandOutput(addResult) || "git add -A failed",
        execOutput: extractCommandOutput(addResult),
      };
    }
  }

  const commitAttribution = isObjectRecord(params.commitAttribution) ? params.commitAttribution : null;
  const authorName = commitAttribution ? asOptionalString(commitAttribution.name) : null;
  const authorEmail = commitAttribution ? asOptionalString(commitAttribution.email) : null;
  const commitArgs = [
    ...(authorName && authorEmail ? ["-c", `user.name=${authorName}`, "-c", `user.email=${authorEmail}`] : []),
    "commit",
    "-m",
    message,
  ];
  const commitResult = await runGitCommand(cwd, commitArgs, { signal, allowNonZeroExit: true });
  if (commitResult.exitCode !== 0) {
    const detail = extractCommandOutput(commitResult);
    return {
      status: "error",
      error: detail || "git commit failed",
      execOutput: detail,
    };
  }
  const commitSha = await runGitTextOrNull(cwd, ["rev-parse", "--short", "HEAD"], signal);
  return { status: "success", message: commitSha ? `${commitSha} ${message}` : message };
}

function uniqueGitPaths(paths: string[]): string[] {
  return [...new Set(paths)];
}

async function gitStageChanges(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "stage-changes params must be an object" };
  }
  const paths = uniqueGitPaths(normalizeGitPaths(params.paths));
  const args = paths.length > 0 ? ["add", "-A", "--", ...paths] : ["add", "-A"];
  const result = await runGitCommand(cwd, args, { signal, allowNonZeroExit: true });
  if (result.exitCode !== 0) {
    const detail = extractCommandOutput(result);
    return {
      status: "error",
      error: detail || "git add failed",
      execOutput: detail,
    };
  }
  return {
    status: "success",
    message: paths.length > 0 ? `Staged ${paths.length} paths` : "Staged all changes",
  };
}

async function gitUnstageChanges(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "unstage-changes params must be an object" };
  }
  const paths = uniqueGitPaths(normalizeGitPaths(params.paths));
  const targetArgs = ["--", ...(paths.length > 0 ? paths : ["."])];
  let result = await runGitCommand(cwd, ["restore", "--staged", ...targetArgs], {
    signal,
    allowNonZeroExit: true,
  });
  if (result.exitCode !== 0) {
    result = await runGitCommand(cwd, ["reset", "HEAD", ...targetArgs], {
      signal,
      allowNonZeroExit: true,
    });
  }
  if (result.exitCode !== 0) {
    const detail = extractCommandOutput(result);
    return {
      status: "error",
      error: detail || "Unable to unstage changes",
      execOutput: detail,
    };
  }
  return {
    status: "success",
    message: paths.length > 0 ? `Unstaged ${paths.length} paths` : "Unstaged all changes",
  };
}

async function gitRestoreChanges(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "restore-changes params must be an object" };
  }
  const requestedPaths = uniqueGitPaths(normalizeGitPaths(params.paths));
  const statusArgs = ["status", "--porcelain", "--", ...(requestedPaths.length > 0 ? requestedPaths : ["."])];
  const statusOutput = await runGitText(cwd, statusArgs, { signal, allowNonZeroExit: true });
  const entries = parseGitStatusEntries(statusOutput);
  const trackedPaths = uniqueGitPaths(entries.filter((entry) => entry.unstaged && !entry.untracked).map((entry) => entry.path));
  const untrackedPaths = uniqueGitPaths(entries.filter((entry) => entry.untracked).map((entry) => entry.path));

  if (trackedPaths.length === 0 && untrackedPaths.length === 0) {
    return { status: "success", message: "No unstaged changes to restore" };
  }

  if (trackedPaths.length > 0) {
    let restoreResult = await runGitCommand(cwd, ["restore", "--worktree", "--", ...trackedPaths], {
      signal,
      allowNonZeroExit: true,
    });
    if (restoreResult.exitCode !== 0) {
      restoreResult = await runGitCommand(cwd, ["checkout", "--", ...trackedPaths], {
        signal,
        allowNonZeroExit: true,
      });
    }
    if (restoreResult.exitCode !== 0) {
      const detail = extractCommandOutput(restoreResult);
      return {
        status: "error",
        error: detail || "Unable to restore tracked changes",
        execOutput: detail,
      };
    }
  }

  if (untrackedPaths.length > 0) {
    const cleanResult = await runGitCommand(cwd, ["clean", "-fd", "--", ...untrackedPaths], {
      signal,
      allowNonZeroExit: true,
    });
    if (cleanResult.exitCode !== 0) {
      const detail = extractCommandOutput(cleanResult);
      return {
        status: "error",
        error: detail || "Unable to remove untracked files",
        execOutput: detail,
      };
    }
  }

  return {
    status: "success",
    message: "Restored all unstaged changes",
  };
}

async function gitPush(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  const metadata = await gitStableMetadata(cwd, signal);
  const branchName = metadata.branch;
  if (!branchName) {
    return { status: "error", error: "Cannot push from detached HEAD." };
  }
  const upstream = await gitUpstreamBranch(cwd, signal);
  const requestedRemote =
    isObjectRecord(params) && asOptionalString(params.remoteName)
      ? asOptionalString(params.remoteName)
      : "origin";
  const pushArgs = upstream.upstream
    ? ["push"]
    : ["push", "--set-upstream", requestedRemote ?? "origin", branchName];
  const pushResult = await runGitCommand(cwd, pushArgs, {
    signal,
    allowNonZeroExit: true,
    timeoutMs: 120_000,
  });
  if (pushResult.exitCode !== 0) {
    const detail = extractCommandOutput(pushResult);
    return {
      status: "error",
      error: detail || "git push failed",
      execOutput: detail,
    };
  }
  return {
    status: "success",
    message: upstream.upstream ? `Pushed ${branchName}` : `Pushed ${branchName} to ${requestedRemote ?? "origin"}`,
  };
}

async function gitCreatePullRequest(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "create-pull-request params must be an object" };
  }
  const title = asOptionalString(params.title);
  if (!title) {
    return { status: "error", error: "pull request title is required" };
  }
  const body = asOptionalString(params.body) ?? "";
  const baseBranch = asOptionalString(params.baseBranch);
  const metadata = await gitStableMetadata(cwd, signal);
  if (!metadata.branch) {
    return { status: "error", error: "Cannot create a pull request from detached HEAD." };
  }

  const createArgs = ["pr", "create", "--head", metadata.branch, "--title", title, "--body", body];
  if (baseBranch) {
    createArgs.push("--base", baseBranch);
  }

  const createResult = await runBinaryCommand("gh", createArgs, {
    cwd,
    signal,
    allowNonZeroExit: true,
    timeoutMs: 120_000,
  });
  if (createResult.exitCode !== 0) {
    const detail = extractCommandOutput(createResult);
    return {
      status: "error",
      error: detail || "gh pr create failed",
      execOutput: detail,
    };
  }

  const urlMatch = createResult.stdout.match(/https?:\/\/\S+/);
  return {
    status: "success",
    message: urlMatch?.[0] ?? "Pull request created",
  };
}

async function gitRestoreWorktree(params: unknown, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "restore-worktree params must be an object" };
  }
  const repoRoot = asOptionalString(params.repoRoot);
  const worktreePath = asOptionalString(params.worktreePath);
  if (!repoRoot || !worktreePath) {
    return { status: "error", error: "restore-worktree requires repoRoot and worktreePath" };
  }
  const normalizedPath = resolve(worktreePath);
  if (await pathExists(normalizedPath)) {
    return { status: "success" };
  }

  try {
    await runGitCommand(resolve(repoRoot), ["worktree", "add", "--detach", normalizedPath, "HEAD"], { signal });
    return { status: "success" };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function gitSetConfigValue(params: unknown, cwd: string, signal?: AbortSignal): Promise<GitMethodStatus> {
  if (!isObjectRecord(params)) {
    return { status: "error", error: "set-config-value params must be an object" };
  }
  const key = asOptionalString(params.key);
  if (!key) {
    return { status: "error", error: "set-config-value key is required" };
  }
  const root = asOptionalString(params.root);
  const configCwd = root ? await ensureGitCwd(root) : cwd;
  const scope = asOptionalString(params.scope) ?? "worktree";
  const flag = scope === "global" ? "--global" : scope === "local" ? "--local" : "--worktree";
  const value = params.value;
  try {
    if (value === null || typeof value === "undefined") {
      const unsetResult = await runGitCommand(configCwd, ["config", flag, "--unset", key], {
        signal,
        allowNonZeroExit: true,
      });
      if (unsetResult.exitCode !== 0) {
        return {
          status: "error",
          error: extractCommandOutput(unsetResult) || "git config unset failed",
          execOutput: extractCommandOutput(unsetResult),
        };
      }
      return { status: "success" };
    }

    const setResult = await runGitCommand(configCwd, ["config", flag, key, String(value)], {
      signal,
      allowNonZeroExit: true,
    });
    if (setResult.exitCode !== 0) {
      return {
        status: "error",
        error: extractCommandOutput(setResult) || "git config set failed",
        execOutput: extractCommandOutput(setResult),
      };
    }
    return { status: "success" };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function dispatchGitWorkerMethod(
  method: string,
  params: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const cwd = await ensureGitCwd(resolveGitMethodCwd(params));
  switch (method) {
    case "stable-metadata":
      return await gitStableMetadata(cwd, signal);
    case "staged-and-unstaged-changes":
      return await gitStagedAndUnstagedChanges(cwd, params, signal);
    case "untracked-changes":
      return await gitUntrackedChanges(cwd, params, signal);
    case "synced-branch-state":
      return await gitSyncedBranchState(cwd, signal);
    case "cat-file":
      return await gitCatFile(params, cwd, signal);
    case "codex-worktrees":
    case "list-worktrees":
      return await gitListWorktrees(cwd, signal);
    case "current-branch":
      return await gitCurrentBranch(cwd, signal);
    case "upstream-branch":
      return await gitUpstreamBranch(cwd, signal);
    case "branch-ahead-count":
      return await gitAheadCount(cwd, signal);
    case "default-branch":
    case "base-branch":
      return await gitDefaultBranch(cwd, signal);
    case "recent-branches":
      return await gitRecentBranches(cwd, signal);
    case "status-summary":
      return await gitStatusSummary(cwd, signal);
    case "commit-dialog-state":
      return await readCommitDialogState(cwd, signal);
    case "tracked-uncommitted-changes":
      return await gitTrackedChanges(cwd, signal);
    case "index-info":
      return await gitIndexInfo(cwd, signal);
    case "submodule-paths":
      return await gitSubmodulePaths(cwd, signal);
    case "synced-branch": {
      const branch = await gitCurrentBranch(cwd, signal);
      return branch;
    }
    case "branch-changes":
      return await gitBranchChanges(cwd, signal);
    case "worktree-snapshot-ref":
      return await gitWorktreeSnapshotRef(params, cwd, signal);
    case "apply-changes":
      return await gitApplyChanges(params, signal);
    case "overwrite-repo":
      return await gitOverwriteRepo(params, signal);
    case "create-worktree":
      return await gitCreateWorktree(params, cwd, signal);
    case "delete-worktree":
      return await gitDeleteWorktree(params, cwd, signal);
    case "set-worktree-owner-thread":
      return await gitSetWorktreeOwnerThread(params);
    case "resolve-worktree-for-thread":
      return await gitResolveWorktreeForThread(params, signal);
    case "move-thread-to-worktree":
      return await gitMoveThreadToWorktree(params, signal);
    case "move-thread-to-local":
      return await gitMoveThreadToLocal(params, signal);
    case "git-init-repo":
      return await gitInitRepo(cwd, signal);
    case "commit":
      return await gitCommit(params, cwd, signal);
    case "stage-changes":
      return await gitStageChanges(params, cwd, signal);
    case "unstage-changes":
      return await gitUnstageChanges(params, cwd, signal);
    case "restore-changes":
      return await gitRestoreChanges(params, cwd, signal);
    case "push":
      return await gitPush(params, cwd, signal);
    case "create-pull-request":
      return await gitCreatePullRequest(params, cwd, signal);
    case "restore-worktree":
      return await gitRestoreWorktree(params, signal);
    case "set-config-value":
      return await gitSetConfigValue(params, cwd, signal);
    default:
      throw new Error(`Unsupported git worker method: ${method}`);
  }
}

async function handleGitWorkerMessage(event: IpcMainInvokeEvent, payload: unknown) {
  if (isGitWorkerCancelMessage(payload)) {
    if (payload.workerId !== "git") {
      return null;
    }
    const controller = pendingGitWorkerRequests.get(payload.id);
    if (controller) {
      controller.abort(makeAbortError("Git worker request cancelled by renderer"));
      pendingGitWorkerRequests.delete(payload.id);
    }
    return null;
  }

  if (!isGitWorkerRequestMessage(payload)) {
    return null;
  }
  if (payload.workerId !== "git") {
    return sendGitWorkerResponse(event.sender, payload.request.id, payload.request.method, {
      type: "error",
      error: { message: `Unsupported workerId: ${payload.workerId}` },
    });
  }

  const abortController = new AbortController();
  pendingGitWorkerRequests.set(payload.request.id, abortController);
  try {
    const value = await dispatchGitWorkerMethod(
      payload.request.method,
      payload.request.params,
      abortController.signal,
    );
    return sendGitWorkerResponse(event.sender, payload.request.id, payload.request.method, {
      type: "ok",
      value,
    });
  } catch (error) {
    return sendGitWorkerResponse(event.sender, payload.request.id, payload.request.method, {
      type: "error",
      error: {
        message: error instanceof Error ? error.message : String(error),
      },
    });
  } finally {
    pendingGitWorkerRequests.delete(payload.request.id);
  }
}

function configureElectronStoragePaths() {
  const runtimeRoot = resolveRuntimeRoot();
  const userDataDir = join(runtimeRoot, "user-data");
  const sessionDataDir = join(runtimeRoot, "session-data");
  const cacheDir = join(runtimeRoot, "cache");
  const logsDir = join(runtimeRoot, "logs");

  for (const dir of [runtimeRoot, userDataDir, sessionDataDir, cacheDir, logsDir]) {
    mkdirSync(dir, { recursive: true });
  }

  app.setPath("userData", userDataDir);
  app.setPath("sessionData", sessionDataDir);
  app.setPath("cache", cacheDir);
  app.setAppLogsPath(logsDir);
  app.commandLine.appendSwitch("disk-cache-dir", cacheDir);

  // Best-effort pid record for dev tooling to prevent orphan Electron instances.
  void writePidRecord();
}

function resolveCodexBinary(): string {
  return resolveCodexBinaryPath({
    cwd: process.cwd(),
    resourcesPath: process.resourcesPath,
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    overridePath: process.env.CODEX_CLI_PATH || process.env.CUSTOM_CLI_PATH,
    exists: existsSync,
  });
}

class AppServerClient {
  private child: ReturnType<typeof spawn> | null = null;
  private socket: WebSocket | null = null;
  private pending = new Map<JsonRpcId, PendingRequest>();
  private readonly pendingServerRequests = new PendingServerRequestRegistry();
  private listeners = new Set<(n: AppServerNotification) => void>();
  private serverRequestListeners = new Set<(request: AppServerRequest) => void>();
  private nextId = 1;
  private started = false;

  onNotification(fn: (n: AppServerNotification) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onServerRequest(fn: (request: AppServerRequest) => void) {
    this.serverRequestListeners.add(fn);
    return () => this.serverRequestListeners.delete(fn);
  }

  async start() {
    if (this.started && this.child && this.socket) return;
    const codex = resolveCodexBinary();
    if (!modelGateway) {
      modelGateway = await startModelGateway();
    }
    const gatewayBaseUrl = `${modelGateway.url}/v1`;
    const listenUrl = await reserveLoopbackWebSocketUrl();
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      CODEX_OSS_BASE_URL: gatewayBaseUrl,
    };

    // Force the OSS provider (Responses-over-HTTP) so the core routes `/v1/models` + `/v1/responses`
    // through our local gateway without requiring OpenAI auth.
    this.child = spawn(codex, ["app-server", "--listen", listenUrl, "-c", "model_provider=ollama"], {
      stdio: ["ignore", "ignore", "ignore"],
      env: childEnv,
    });

    this.child.on("error", (error) => {
      this.failTransport(new Error(`app-server process failed: ${error.message}`), {
        closeSocket: false,
        killChild: false,
      });
    });

    this.child.on("exit", (code, signal) => {
      this.failTransport(
        new Error(
          `app-server exited${typeof code === "number" ? ` (code=${code})` : ""}${
            signal ? ` (signal=${signal})` : ""
          }`,
        ),
        { closeSocket: false, killChild: false },
      );
    });

    try {
      const socket = await connectWebSocketWithRetry(listenUrl, {
        shouldAbort: () => {
          if (!this.child) {
            return "app-server process became unavailable before websocket connected";
          }
          if (this.child.exitCode !== null) {
            return `app-server exited before websocket connected (code=${this.child.exitCode})`;
          }
          if (this.child.killed) {
            return "app-server exited before websocket connected";
          }
          return null;
        },
      });
      this.socket = socket as WebSocket;
      this.started = true;
      this.attachSocket(this.socket);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      this.failTransport(failure);
      throw failure;
    }
  }

  private rejectAllPending(error: Error) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(`${error.message} (pending id=${id})`));
    }
    this.pending.clear();
  }

  private attachSocket(socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const raw = parseWebSocketMessageData(event.data);
      if (!raw || !raw.trim()) {
        return;
      }
      this.handleIncomingMessage(raw);
    });
    socket.addEventListener("error", () => {
      this.failTransport(new Error("app-server websocket errored"), {
        closeSocket: false,
      });
    });
    socket.addEventListener("close", () => {
      this.failTransport(new Error("app-server websocket closed"), {
        closeSocket: false,
      });
    });
  }

  private handleIncomingMessage(raw: string) {
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (typeof (msg as { id?: unknown })?.id !== "undefined" && typeof (msg as { method?: unknown })?.method === "string") {
      const requestId = (msg as { id: unknown }).id;
      if (!isJsonRpcId(requestId)) {
        return;
      }
      const request = msg as AppServerRequest;
      try {
        this.pendingServerRequests.register(request);
      } catch (error) {
        void this.rejectServerRequest(request.id, {
          code: SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
          message: error instanceof Error ? error.message : String(error),
        }).catch(() => {});
        return;
      }

      let delivered = false;
      let lastDeliveryError: string | null = null;
      for (const fn of this.serverRequestListeners) {
        try {
          fn(request);
          delivered = true;
        } catch (error) {
          lastDeliveryError = error instanceof Error ? error.message : String(error);
        }
      }

      if (!delivered) {
        const message = lastDeliveryError
          ? `renderer failed to process server request: ${lastDeliveryError}`
          : "No server request handler is registered";
        void this.rejectServerRequest(request.id, {
          code: SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
          message,
        }).catch(() => {});
      }
      return;
    }

    if (typeof (msg as { id?: unknown })?.id !== "undefined") {
      const responseId = (msg as { id: unknown }).id;
      if (!isJsonRpcId(responseId)) {
        return;
      }
      const pending = this.pending.get(responseId);
      if (!pending) return;
      this.pending.delete(responseId);
      clearTimeout(pending.timeout);
      const response = msg as JsonRpcResponse;
      if (response.error) {
        pending.reject(
          new Error(`app-server error response for id=${responseId}: ${JSON.stringify(response.error)}`),
        );
      } else {
        pending.resolve(response.result);
      }
      return;
    }

    if (typeof (msg as { method?: unknown })?.method === "string") {
      const notification = msg as AppServerNotification;
      for (const fn of this.listeners) {
        fn(notification);
      }
    }
  }

  private failTransport(
    error: Error,
    options?: {
      closeSocket?: boolean;
      killChild?: boolean;
    },
  ) {
    const socket = this.socket;
    const child = this.child;
    this.started = false;
    this.socket = null;
    this.child = null;
    if (options?.closeSocket !== false) {
      try {
        socket?.close();
      } catch {
        // ignore cleanup errors
      }
    }
    if (options?.killChild !== false) {
      try {
        child?.kill();
      } catch {
        // ignore cleanup errors
      }
    }
    this.rejectAllPending(error);
    this.pendingServerRequests.clear();
  }

  request<M extends AppServerMethod>(method: M, params: RequestParams<M>) {
    if (!this.socket) throw new Error("app-server websocket is not connected");
    const id = this.nextId++;
    const req: JsonRpcRequest = { id, method, params };
    return new Promise<RequestResult<M>>((resolve, reject) => {
      const timeoutMs = REQUEST_TIMEOUT_MS[method] ?? DEFAULT_REQUEST_TIMEOUT_MS;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`app-server request timeout for ${method} after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolve(value as RequestResult<M>),
        reject,
        timeout,
      });
      try {
        sendWebSocketJson(this.socket as WebSocket, req);
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timeout);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  notify(method: JsonRpcNotification["method"], params?: unknown) {
    if (!this.socket) throw new Error("app-server websocket is not connected");
    sendWebSocketJson(this.socket, { method, params });
  }

  markServerRequestResolved(requestId: JsonRpcId) {
    this.pendingServerRequests.delete(requestId);
  }

  async resolveServerRequest(
    requestId: JsonRpcId,
    result: unknown,
    context?: ServerRequestResponseContext | null,
  ) {
    await this.respondToServerRequest(requestId, { result }, context);
  }

  async rejectServerRequest(
    requestId: JsonRpcId,
    error: ServerRequestError,
    context?: ServerRequestResponseContext | null,
  ) {
    await this.respondToServerRequest(requestId, { error }, context);
  }

  private async respondToServerRequest(
    requestId: JsonRpcId,
    payload: { result?: unknown; error?: ServerRequestError },
    context?: ServerRequestResponseContext | null,
  ) {
    if (!this.socket) throw new Error("app-server websocket is not connected");
    this.pendingServerRequests.consume(requestId, context);
    sendWebSocketJson(this.socket, { id: requestId, ...payload });
  }

  stop() {
    const socket = this.socket;
    const child = this.child;
    this.started = false;
    this.socket = null;
    this.child = null;
    try {
      socket?.close();
    } catch {
      // ignore cleanup errors
    }
    try {
      child?.kill();
    } catch {
      // ignore cleanup errors
    }
    this.pendingServerRequests.clear();
  }
}

let mainWindow: BrowserWindow | null = null;
let browserHostManager: BrowserHostManager | null = null;
let browserSessionService: DesktopBrowserSessionService | null = null;
let pendingBrowserHostPersistTimeout: ReturnType<typeof setTimeout> | null = null;
const UI_ENABLED = true;
const client = new AppServerClient();
const IS_VITEST = process.env.VITEST === "true";

function readWindowState(): DesktopWindowState {
  return {
    isMaximized: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
  };
}

function sendWindowStateForView() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send(CHANNEL_WINDOW_STATE_FOR_VIEW, readWindowState());
}

function sendBrowserHostStateForView(state: BrowserHostState) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send(CHANNEL_BROWSER_HOST_STATE_FOR_VIEW, state);
}

function scheduleBrowserHostSessionPersist() {
  if (!browserHostManager) {
    return;
  }
  if (pendingBrowserHostPersistTimeout) {
    clearTimeout(pendingBrowserHostPersistTimeout);
  }
  pendingBrowserHostPersistTimeout = setTimeout(() => {
    pendingBrowserHostPersistTimeout = null;
    void writeBrowserHostPersistedState(browserHostManager?.getPersistedState() ?? null);
  }, 200);
}

if (!IS_VITEST) {
  enforceSingleInstanceOrExit();
  configureElectronStoragePaths();
  startDevHeartbeatWatchdog();
  app.on("before-quit", () => {
    void removePidRecord();
  });
}

async function createWindow() {
  const trustedRendererUrl =
    process.env.ELECTRON_RENDERER_URL?.trim() || pathToFileURL(resolveReplicaRendererIndexPath()).toString();
  const persistedBrowserHostState = await readBrowserHostPersistedState();
  Menu.setApplicationMenu(null);
  const windowOptions: BrowserWindowConstructorOptions = {
    width: 1180,
    height: 760,
    frame: false,
    backgroundColor: "#f7f7f8",
    webPreferences: {
      preload: resolvePreloadScriptPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
    },
  };
  if (process.platform === "win32") {
    windowOptions.backgroundMaterial = "acrylic";
  }
  mainWindow = new BrowserWindow(windowOptions);
  browserHostManager = new BrowserHostManager(
    {
      createView: () =>
        new WebContentsView({
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
          },
        }) as unknown as BrowserHostView,
      attachView: (view) => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          return;
        }
        mainWindow.contentView.addChildView(view as unknown as Parameters<typeof mainWindow.contentView.addChildView>[0]);
      },
      detachView: (view) => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          return;
        }
        mainWindow.contentView.removeChildView(view as unknown as Parameters<typeof mainWindow.contentView.removeChildView>[0]);
      },
      openExternal: (url) => {
        openExternalUrlSafely(url);
      },
    },
    (state) => {
      sendBrowserHostStateForView(state);
      scheduleBrowserHostSessionPersist();
    },
  );
  browserSessionService = new DesktopBrowserSessionService(browserHostManager);
  browserHostManager.restoreSession(persistedBrowserHostState);
  mainWindow.removeMenu();
  mainWindow.on("closed", () => {
    if (pendingBrowserHostPersistTimeout) {
      clearTimeout(pendingBrowserHostPersistTimeout);
      pendingBrowserHostPersistTimeout = null;
    }
    browserHostManager?.dispose();
    browserHostManager = null;
    browserSessionService = null;
    mainWindow = null;
  });
  mainWindow.on("maximize", sendWindowStateForView);
  mainWindow.on("unmaximize", sendWindowStateForView);
  mainWindow.on("enter-full-screen", sendWindowStateForView);
  mainWindow.on("leave-full-screen", sendWindowStateForView);
  mainWindow.webContents.on("did-finish-load", sendWindowStateForView);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalUrlSafely(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isTrustedRendererNavigation(url, trustedRendererUrl)) {
      return;
    }
    event.preventDefault();
    openExternalUrlSafely(url);
  });

  await mainWindow.loadURL(trustedRendererUrl);
}

if (!IS_VITEST) {
  app.whenReady().then(async () => {
  try {
    await hydrateByokEnvOnStartup();
  } catch (error) {
    console.warn(
      `[codex-full] failed to hydrate BYOK env from active environment: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  await client.start();

  client.onNotification((n) => {
    if (n.method === "serverRequest/resolved") {
      const requestId = (n.params as { requestId?: unknown }).requestId;
      if (isJsonRpcId(requestId)) {
        client.markServerRequestResolved(requestId);
      }
    }
    mainWindow?.webContents.send("appserver:notification", n);
    sendMessageForView({
      type: "appserver-notification",
      notification: n as unknown as Record<string, unknown>,
    });
  });

  client.onServerRequest((request) => {
    if (!UI_ENABLED || !mainWindow || mainWindow.isDestroyed()) {
      void client.rejectServerRequest(request.id, {
        code: SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
        message: UI_ENABLED
          ? "Renderer is unavailable to handle app-server server requests"
          : "UI is disabled; cannot handle app-server server requests",
      });
      return;
    }
    mainWindow.webContents.send("appserver:serverRequest", request);
    sendMessageForView({
      type: "appserver-server-request",
      request: request as unknown as Record<string, unknown>,
    });
  });

  // Register sync IPC handlers before the BrowserWindow is created, because the preload
  // script calls `ipcRenderer.sendSync()` during initialization.
  const isTrustedSender = (senderId: number) =>
    Boolean(
      mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.webContents.id === senderId,
    );

  ipcMain.on(CHANNEL_GET_SENTRY_INIT_OPTIONS, (event) => {
    if (!isTrustedSender(event.sender.id)) {
      event.returnValue = {};
      return;
    }
    event.returnValue = {
      codexAppSessionId: APP_SESSION_ID,
      buildFlavor: DEFAULT_BUILD_FLAVOR,
      appVersion: app.getVersion(),
      environment: app.isPackaged ? "production" : "development",
    };
  });

  ipcMain.on(CHANNEL_GET_BUILD_FLAVOR, (event) => {
    if (!isTrustedSender(event.sender.id)) {
      event.returnValue = DEFAULT_BUILD_FLAVOR;
      return;
    }
    event.returnValue = DEFAULT_BUILD_FLAVOR;
  });

  const resolveTrustedWebContents = () =>
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;

  const registerSecureHandle = <Args extends unknown[], Result>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: Args) => Promise<Result> | Result,
  ) => {
    secureHandle(ipcMain, channel, resolveTrustedWebContents, handler);
  };

  registerSecureHandle(CHANNEL_SHOW_CONTEXT_MENU, async () => {
    return;
  });

  registerSecureHandle(CHANNEL_TRIGGER_SENTRY_TEST, async () => {
    throw new Error("Desktop Sentry test error (manual trigger)");
  });

  registerSecureHandle(CHANNEL_MESSAGE_FROM_VIEW, async (_event, payload: unknown) => {
    await handleMessageFromView(payload);
  });

  registerSecureHandle(CHANNEL_GIT_INVOKE, async (_event, method: unknown, params: unknown) => {
    if (typeof method !== "string" || method.trim().length === 0) {
      throw new Error("Git method is required");
    }
    return await dispatchGitWorkerMethod(method, params);
  });

  registerSecureHandle(CHANNEL_BROWSER_HOST_INVOKE, async (_event, command: unknown) => {
    if (!browserHostManager) {
      throw new Error("Browser host is unavailable");
    }
    const typedCommand = command as BrowserHostCommand;
    if (!typedCommand || typeof typedCommand !== "object" || !("type" in typedCommand)) {
      throw new Error("Browser host command is required");
    }
    switch (typedCommand.type) {
      case "getState":
        return browserHostManager.getState();
      case "setViewport":
        browserHostManager.setViewport(typedCommand.bounds, typedCommand.visible);
        return browserHostManager.getState();
      case "createTab":
        browserHostManager.createTab(typedCommand.url, typedCommand.activate !== false);
        return browserHostManager.getState();
      case "activateTab":
        browserHostManager.activateTab(typedCommand.tabId);
        return browserHostManager.getState();
      case "closeTab":
        browserHostManager.closeTab(typedCommand.tabId);
        return browserHostManager.getState();
      case "navigate":
        browserHostManager.navigate(typedCommand.url);
        return browserHostManager.getState();
      case "goBack":
        browserHostManager.goBack();
        return browserHostManager.getState();
      case "goForward":
        browserHostManager.goForward();
        return browserHostManager.getState();
      case "reload":
        browserHostManager.reload();
        return browserHostManager.getState();
      case "openExternal":
        browserHostManager.openExternal();
        return browserHostManager.getState();
      case "setControlMode":
        browserHostManager.setControlMode(typedCommand.mode);
        return browserHostManager.getState();
      default:
        throw new Error(`Unknown browser host command: ${String((typedCommand as { type?: unknown }).type)}`);
    }
  });

  registerSecureHandle(CHANNEL_BROWSER_SESSION_INVOKE, async (_event, command: unknown) => {
    if (!browserSessionService) {
      throw new Error("Browser session is unavailable");
    }
    const typedCommand = command as BrowserSessionCommand;
    if (!typedCommand || typeof typedCommand !== "object" || !("type" in typedCommand)) {
      throw new Error("Browser session command is required");
    }
    return await browserSessionService.run(typedCommand);
  });

  registerSecureHandle(CHANNEL_BROWSER_SESSION_TOOL_SPECS, async () => {
    return getBrowserSessionDynamicToolSpecs();
  });

  registerSecureHandle(CHANNEL_BROWSER_SESSION_TOOL_INVOKE, async (_event, tool: unknown, args: unknown) => {
    if (!browserSessionService) {
      throw new Error("Browser session is unavailable");
    }
    if (typeof tool !== "string" || tool.trim().length === 0) {
      throw new Error("Browser session tool name is required");
    }
    return await invokeBrowserSessionTool(
      {
        tool: tool as BrowserSessionToolName,
        arguments: (args ?? {}) as Record<string, unknown>,
      },
      async (typedCommand) => await browserSessionService.run(typedCommand),
    );
  });

  registerSecureHandle(CHANNEL_GIT_WORKER_FROM_VIEW, async (event, payload: unknown) => {
    return await handleGitWorkerMessage(event, payload);
  });

  const handleAppServerInitialize = createInitializeHandler(
    (params) => client.request("initialize", params),
    (method) => client.notify(method),
  );

  async function requestAppServerWithOverloadProtection<M extends AppServerMethod>(
    method: M,
    params: RequestParams<M>,
  ): Promise<RequestResult<M>> {
    if (!OVERLOAD_RETRYABLE_APP_SERVER_METHODS.has(method)) {
      return await client.request(method, params);
    }
    const key = JSON.stringify([method, params ?? null]);
    const existing = pendingRetryableAppServerRequests.get(key);
    if (existing) {
      return (await existing) as RequestResult<M>;
    }
    const requestPromise = retryOnServerOverloaded(
      () => client.request(method, params),
      { attempts: 4, initialDelayMs: 250, maxDelayMs: 1_500 },
    );
    pendingRetryableAppServerRequests.set(key, requestPromise);
    try {
      return await requestPromise;
    } finally {
      pendingRetryableAppServerRequests.delete(key);
    }
  }

  async function requestThreadListCached(
    params: RequestParams<"thread/list">,
  ): Promise<RequestResult<"thread/list">> {
    const key = JSON.stringify(params ?? null);
    const cached = cachedThreadListResponses.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.response;
    }
    const existing = pendingThreadListRequests.get(key);
    if (existing) {
      return await existing;
    }
    const requestVersion = threadListCacheVersion;
    const requestPromise = requestAppServerWithOverloadProtection("thread/list", params);
    pendingThreadListRequests.set(key, requestPromise);
    try {
      let response = await requestPromise;
      let merged = mergeObservedThreadsIntoList(observedThreadsById, response, {
        archived: params.archived === true,
      });
      observedThreadsById = merged.observedThreadsById;
      response = merged.response;
      if (requestVersion !== threadListCacheVersion) {
        response = await requestAppServerWithOverloadProtection("thread/list", params);
        merged = mergeObservedThreadsIntoList(observedThreadsById, response, {
          archived: params.archived === true,
        });
        observedThreadsById = merged.observedThreadsById;
        response = merged.response;
      }
      cachedThreadListResponses.set(key, {
        expiresAt: Date.now() + THREAD_LIST_CACHE_TTL_MS,
        response,
      });
      return response;
    } finally {
      pendingThreadListRequests.delete(key);
    }
  }

  registerSecureHandle(
    "appserver:initialize",
    async (
      _evt,
      clientInfo: InitializeClientInfo,
      options?: InitializeOptions,
    ) => {
      return await handleAppServerInitialize(clientInfo, options);
    },
  );

  function extractObservedThreadsFromAppServerResult(
    method: AppServerMethod,
    result: unknown,
  ): WorkspaceThreadLike[] {
    switch (method) {
      case "thread/start":
      case "thread/fork":
      case "thread/unarchive": {
        const observed = toWorkspaceThreadLike((result as { thread?: unknown })?.thread);
        return observed ? [observed] : [];
      }
      default:
        return [];
    }
  }

  function rememberObservedThreadsFromAppServerResult(
    method: AppServerMethod,
    result: unknown,
    params: unknown,
  ) {
    switch (method) {
      case "thread/start":
      case "thread/fork":
      case "thread/unarchive":
      case "thread/resume":
      case "thread/rollback": {
        const thread = (result as { thread?: unknown })?.thread;
        if (thread && typeof thread === "object" && !Array.isArray(thread)) {
          observedThreadsById = rememberObservedThread(
            observedThreadsById,
            thread as Thread,
            false,
          );
        }
        return;
      }
      case "thread/archive": {
        const threadId = (params as { threadId?: unknown })?.threadId;
        if (typeof threadId === "string" && threadId.trim()) {
          observedThreadsById = forgetObservedThread(observedThreadsById, threadId);
        }
        return;
      }
      default:
        return;
    }
  }

  registerSecureHandle("appserver:request", async (_evt, method: unknown, params: unknown) => {
    const validated = parseAppServerRequestInvokePayload(method, params);
    const result =
      validated.method === "thread/list"
        ? await requestThreadListCached(validated.params as RequestParams<"thread/list">)
        : await requestAppServerWithOverloadProtection(validated.method, validated.params);
    if (THREAD_LIST_CACHE_INVALIDATION_METHODS.has(validated.method)) {
      invalidateThreadListCache();
    }
    rememberObservedThreadsFromAppServerResult(validated.method, result, validated.params);
    const observedThreads = extractObservedThreadsFromAppServerResult(validated.method, result);
    if (observedThreads.length > 0) {
      await syncWorkspaceProjectsForThreads(observedThreads);
    }
    return result;
  });

  registerSecureHandle(
    "appserver:serverRequest:result",
    async (_evt, requestId: unknown, result: unknown, context: unknown): Promise<void> => {
      await client.resolveServerRequest(
        parseJsonRpcId(requestId, "server request id"),
        result,
        parseServerRequestResponseContext(context),
      );
    },
  );

  registerSecureHandle(
    "appserver:serverRequest:error",
    async (_evt, requestId: unknown, error: unknown, context: unknown): Promise<void> => {
      await client.rejectServerRequest(
        parseJsonRpcId(requestId, "server request id"),
        parseServerRequestError(error),
        parseServerRequestResponseContext(context),
      );
    },
  );

  registerSecureHandle(
    "appserver:config:read",
    async (_evt, params: RequestParams<"config/read">) => {
      return await requestAppServerWithOverloadProtection("config/read", params);
    },
  );

  registerSecureHandle("appserver:configRequirements:read", async () => {
    return await requestAppServerWithOverloadProtection("configRequirements/read", undefined);
  });

  registerSecureHandle(
    "appserver:config:batchWrite",
    async (_evt, params: RequestParams<"config/batchWrite">) => {
      return await client.request("config/batchWrite", params);
    },
  );

  registerSecureHandle(
    "appserver:model:list",
    async (_evt, params: RequestParams<"model/list">) => {
      const key = JSON.stringify(params ?? null);
      const existing = pendingModelListRequests.get(key);
      if (existing) {
        return await existing;
      }
      const requestPromise = requestAppServerWithOverloadProtection("model/list", params);
      pendingModelListRequests.set(key, requestPromise);
      try {
        return await requestPromise;
      } finally {
        pendingModelListRequests.delete(key);
      }
    },
  );

  registerSecureHandle(
    "appserver:mcpServerStatus:list",
    async (_evt, params: RequestParams<"mcpServerStatus/list">) => {
      return await requestAppServerWithOverloadProtection("mcpServerStatus/list", params);
    },
  );

  registerSecureHandle(
    "appserver:mcpServer:oauth:login",
    async (_evt, params: RequestParams<"mcpServer/oauth/login">) => {
      return await client.request("mcpServer/oauth/login", params);
    },
  );

  registerSecureHandle("appserver:account:rateLimits:read", async () => {
    return await requestAppServerWithOverloadProtection("account/rateLimits/read", undefined);
  });

  registerSecureHandle("settings:paths:read", async (): Promise<WorkspacePaths> => {
    const codexHome = resolveAppServerCodexHomePath();
    await ensureDirectory(codexHome);
    return {
      cwd: resolveWorkspaceCwd(),
      codexHome,
    };
  });

  async function syncWorkspaceProjectsForThreads(
    threads: WorkspaceThreadLike[],
  ): Promise<WorkspaceProjectsSnapshot> {
    const persisted = await mutateWorkspaceProjectsState((snapshot) =>
      syncWorkspaceProjectsWithThreads(snapshot, threads),
    );
    return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
  }

  async function listThreadsForWorkspaceSync(archived: boolean): Promise<WorkspaceThreadLike[]> {
    const observedThreads: WorkspaceThreadLike[] = [];
    let cursor: string | null = null;
    do {
      const response = await requestThreadListCached({
        archived,
        cursor,
        sortKey: "updated_at",
        limit: 100,
      });
      for (const thread of response.data) {
        const observed = toWorkspaceThreadLike(thread);
        if (observed) {
          observedThreads.push(observed);
        }
      }
      cursor = response.nextCursor;
    } while (cursor);
    return observedThreads;
  }

  async function syncWorkspaceProjectsFromAppServerThreads(): Promise<WorkspaceProjectsSnapshot> {
    const activeThreads = await listThreadsForWorkspaceSync(false);
    const archivedThreads = await listThreadsForWorkspaceSync(true);
    return await syncWorkspaceProjectsForThreads([...activeThreads, ...archivedThreads]);
  }

  registerSecureHandle("workspaceProjects:list", async (): Promise<WorkspaceProjectsSnapshot> => {
    const cached = cachedWorkspaceProjectsListSnapshot;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.snapshot;
    }
    if (pendingWorkspaceProjectsListRequest) {
      return await pendingWorkspaceProjectsListRequest;
    }
    const requestVersion = workspaceProjectsCacheVersion;
    const requestPromise = (async () => {
      const snapshot = await syncWorkspaceProjectsFromAppServerThreads();
      if (requestVersion !== workspaceProjectsCacheVersion) {
        return cacheWorkspaceProjectsListSnapshot(await readWorkspaceProjectsState());
      }
      return cacheWorkspaceProjectsListSnapshot(snapshot);
    })();
    pendingWorkspaceProjectsListRequest = requestPromise;
    try {
      return await requestPromise;
    } finally {
      pendingWorkspaceProjectsListRequest = null;
    }
  });

  registerSecureHandle(
    "workspaceProjects:create",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectCreateParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        createWorkspaceProjectInState(snapshot, validated.rootPath, validated.name ?? null),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle(
    "workspaceProjects:select",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectSelectParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        selectWorkspaceProjectInState(snapshot, validated.projectId),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle(
    "workspaceProjects:rename",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectRenameParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        renameWorkspaceProjectInState(snapshot, validated.projectId, validated.name),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle(
    "workspaceProjects:addRoot",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectRootParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        createWorkspaceProjectInState(snapshot, validated.rootPath, null),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle(
    "workspaceProjects:removeRoot",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectRootParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        removeWorkspaceProjectRootFromState(snapshot, validated.projectId, validated.rootPath),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle(
    "workspaceProjects:setPrimaryRoot",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceProjectRootParams(params);
      const snapshot = await readWorkspaceProjectsStateRecord();
      const target = snapshot.projects.find((project) => project.id === validated.projectId) ?? null;
      if (!target) {
        throw new Error("Project not found.");
      }
      if (workspaceProjectPathKey(target.primaryRoot) !== workspaceProjectPathKey(validated.rootPath)) {
        throw new Error("Project root not found.");
      }
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(snapshot));
    },
  );

  registerSecureHandle(
    "workspaceProjects:assignThread",
    async (_evt, params: unknown): Promise<WorkspaceProjectsSnapshot> => {
      const validated = parseWorkspaceThreadProjectAssignParams(params);
      const persisted = await mutateWorkspaceProjectsState((snapshot) =>
        assignThreadWorkspaceProjectInState(snapshot, validated.threadId, validated.projectId),
      );
      return cacheWorkspaceProjectsListSnapshot(toWorkspaceProjectsSnapshot(persisted));
    },
  );

  registerSecureHandle("settings:agents:read", async (): Promise<string> => {
    return await readDesktopStateTextFileWithSharedFallback(AGENTS_FILENAME);
  });

  registerSecureHandle("settings:agents:write", async (_evt, content: unknown): Promise<void> => {
    const path = resolveDesktopStateHomeChild(AGENTS_FILENAME);
    await writeTextFileEnsuringParent(path, validateTextPayload(content, "agents.md content"));
  });

  registerSecureHandle("settings:remoteSsh:read", async (): Promise<string> => {
    return await readDesktopStateTextFileWithSharedFallback(REMOTE_SSH_FILENAME);
  });

  registerSecureHandle("settings:remoteSsh:write", async (_evt, content: unknown): Promise<void> => {
    const path = resolveDesktopStateHomeChild(REMOTE_SSH_FILENAME);
    await writeTextFileEnsuringParent(
      path,
      validateTextPayload(content, "remote-ssh-v0.toml content"),
    );
  });

  registerSecureHandle(
    "settings:localEnvironments:list",
    async (): Promise<Array<LocalEnvironmentFile>> => {
      const environmentsDir = resolveLocalEnvironmentsDir();
      await ensureDirectory(environmentsDir);
      await ensureFile(resolveLocalEnvironmentFilePath(DEFAULT_LOCAL_ENVIRONMENT_FILENAME), "");
      const activeFileName = await readActiveLocalEnvironmentFileName();
      await ensureFile(resolveLocalEnvironmentFilePath(activeFileName), "");

      const entries = await readdir(environmentsDir, { withFileTypes: true });
      const fileNames = new Set<string>([DEFAULT_LOCAL_ENVIRONMENT_FILENAME, activeFileName]);
      for (const entry of entries) {
        if (entry.isFile() && LOCAL_ENVIRONMENT_FILENAME_PATTERN.test(entry.name)) {
          fileNames.add(entry.name);
        }
      }

      return Array.from(fileNames)
        .sort((a, b) => a.localeCompare(b))
        .map((fileName) => ({
          fileName,
          isDefault: fileName === DEFAULT_LOCAL_ENVIRONMENT_FILENAME,
        }));
    },
  );

  registerSecureHandle(
    "settings:localEnvironments:read",
    async (_evt, params: unknown): Promise<string> => {
      const validated = parseLocalEnvironmentReadParams(params);
      const path = resolveLocalEnvironmentFilePath(validated.fileName);
      return await readTextFileEnsuringExists(path, "");
    },
  );

  registerSecureHandle(
    "settings:localEnvironments:write",
    async (_evt, params: unknown): Promise<void> => {
      await enqueueLocalEnvironmentWrite(async () => {
        const validated = parseLocalEnvironmentWriteParams(params);
        const path = resolveLocalEnvironmentFilePath(validated.fileName);
        const activeFileName = await readActiveLocalEnvironmentFileName();
        const shouldApplyRuntime = validated.fileName === activeFileName;
        const previousContent = await readTextFileEnsuringExists(path, "");
        const previousManagedEnv = snapshotManagedByokEnv();
        let wroteFile = false;

        try {
          await writeTextFileEnsuringParent(path, validated.content);
          wroteFile = true;

          if (shouldApplyRuntime) {
            const parsed = parseByokEnvFromLocalEnvironment(validated.content);
            applyManagedByokEnv(parsed);
            reloadModelGatewayFromEnv();
          }
        } catch (error) {
          if (shouldApplyRuntime) {
            restoreManagedByokEnv(previousManagedEnv);
            try {
              reloadModelGatewayFromEnv();
            } catch {
              // ignored: preserving original error from env/write flow.
            }
          }
          if (wroteFile) {
            try {
              await writeTextFileEnsuringParent(path, previousContent);
            } catch {
              // ignored: preserving original error from env/write flow.
            }
          }
          throw error;
        }
      });
    },
  );

  registerSecureHandle("settings:localEnvironments:active:read", async (): Promise<string> => {
    const activeFileName = await readActiveLocalEnvironmentFileName();
    await ensureFile(resolveLocalEnvironmentFilePath(activeFileName), "");
    return activeFileName;
  });

  registerSecureHandle("settings:localEnvironments:apply", async (_evt, params: unknown): Promise<string> => {
    return await enqueueLocalEnvironmentWrite(async () => {
      const validated = parseLocalEnvironmentActiveWriteParams(params);
      const filePath = resolveLocalEnvironmentFilePath(validated.fileName);
      const previousManagedEnv = snapshotManagedByokEnv();
      const content = await readTextFileEnsuringExists(filePath, "");
      const parsed = parseByokEnvFromLocalEnvironment(content);
      try {
        applyManagedByokEnv(parsed);
        reloadModelGatewayFromEnv();
        await writeActiveLocalEnvironmentFileName(validated.fileName);
      } catch (error) {
        restoreManagedByokEnv(previousManagedEnv);
        try {
          reloadModelGatewayFromEnv();
        } catch {
          // ignored: preserving original error from env/apply flow.
        }
        throw error;
      }
      return validated.fileName;
    });
  });

  registerSecureHandle("settings:modelsByok:supportedProviders", async (): Promise<ModelByokProviderContract[]> => {
    return buildModelsByokSupportedProviders(modelGateway?.models);
  });

  registerSecureHandle("settings:modelsByok:verify", async (_evt, params: unknown): Promise<ModelByokProviderVerifyResult> => {
    const validated = parseModelByokProviderVerifyParams(params);
    return await verifyModelByokProviderUpstream(validated);
  });

  registerSecureHandle("settings:worktreeKeepCount:read", async (): Promise<number | null> => {
    const state = await readGlobalState();
    return parseWorktreeKeepCount(state[WORKTREE_KEEP_COUNT_KEY]);
  });

  registerSecureHandle(
    "settings:worktreeKeepCount:write",
    async (_evt, params: unknown): Promise<number | null> => {
      const validated = parseWorktreeKeepCountWriteParams(params);
      const value = parseWorktreeKeepCount(validated.value);
      await mutateGlobalState((state) => {
        if (value === null) {
          delete state[WORKTREE_KEEP_COUNT_KEY];
          return;
        }
        state[WORKTREE_KEEP_COUNT_KEY] = value;
      });
      return value;
    },
  );

  registerSecureHandle("settings:appearance:read", async (): Promise<AppearanceSettings> => {
    const state = await readGlobalState();
    return normalizeAppearanceSettings(state[APPEARANCE_GLOBAL_STATE_KEY]);
  });

  registerSecureHandle(
    "settings:appearance:write",
    async (_evt, settings: unknown): Promise<AppearanceSettings> => {
      const appearance = normalizeAppearanceSettings(settings);
      await mutateGlobalState((state) => {
        state[APPEARANCE_GLOBAL_STATE_KEY] = appearance;
      });
      return appearance;
    },
  );

  registerSecureHandle("desktop:openExternal", async (_evt, url: string) => {
    const safeUrl = validateExternalUrl(url);
    await shell.openExternal(safeUrl.toString());
  });

  registerSecureHandle(CHANNEL_WINDOW_MINIMIZE, async (): Promise<void> => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    mainWindow.minimize();
  });

  registerSecureHandle(CHANNEL_WINDOW_TOGGLE_MAXIMIZE, async (): Promise<DesktopWindowState> => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { isMaximized: false };
    }
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    const nextState = readWindowState();
    sendWindowStateForView();
    return nextState;
  });

  registerSecureHandle(CHANNEL_WINDOW_CLOSE, async (): Promise<void> => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    mainWindow.close();
  });

  registerSecureHandle(CHANNEL_WINDOW_STATE_READ, async (): Promise<DesktopWindowState> => {
    return readWindowState();
  });

  registerSecureHandle(CHANNEL_PICK_DIRECTORY, async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      title: "Add working directory",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled) {
      return null;
    }
    const selectedPath = result.filePaths[0];
    return selectedPath ? resolve(selectedPath) : null;
  });

  registerSecureHandle(CHANNEL_OPEN_PATH, async (_evt, targetPath: unknown) => {
    const safePath = validateDesktopOpenPath(targetPath);
    const openTarget = await resolveOpenPathTarget(safePath);
    const errorMessage = await shell.openPath(openTarget);
    if (errorMessage) {
      throw new Error(errorMessage);
    }
  });

  await createWindow();
  });

  app.on("before-quit", () => {
    client.stop();
    if (modelGateway) {
      void stopModelGateway(modelGateway).catch(() => {});
      modelGateway = null;
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

