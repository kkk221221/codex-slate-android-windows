import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from "electron";
import { spawn } from "node:child_process";
import { constants as fsConstants, createWriteStream, existsSync, mkdirSync, type WriteStream } from "node:fs";
import { access, lstat, mkdir, open, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import { dirname, isAbsolute, join, parse as parsePath, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  INITIALIZED_NOTIFICATION,
  type AppServerRequest,
  type AppServerMethod,
  type AppServerNotification,
  type InitializeClientInfo,
  type InitializeOptions,
  type LocalEnvironmentFile,
  type LocalEnvironmentReadParams,
  type LocalEnvironmentWriteParams,
  type RequestParams,
  type RequestResult,
  type ServerRequestError,
  type WorktreeKeepCountWriteParams,
  type WorkspacePaths,
} from "../shared/appserver";
import {
  isTrustedRendererNavigation,
  parseAppServerRequestInvokePayload,
  secureHandle,
} from "./ipcSecurity";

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
  initialize: 15_000,
  "thread/start": 20_000,
  "turn/start": 20_000,
};
const EXTERNAL_URL_PROTOCOL_ALLOWLIST = new Set(["http:", "https:", "mailto:"]);
const CODEX_HOME_DEFAULT_DIRNAME = ".codex";
const AGENTS_FILENAME = "agents.md";
const REMOTE_SSH_FILENAME = "remote-ssh-v0.toml";
const GLOBAL_STATE_FILENAME = ".codex-global-state.json";
const WORKTREE_KEEP_COUNT_KEY = "worktree-keep-count";
const LOCAL_ENVIRONMENTS_DIR = [".codex", "environments"] as const;
const DEFAULT_LOCAL_ENVIRONMENT_FILENAME = "default.toml";
const LOCAL_ENVIRONMENT_FILENAME_PATTERN = /^[A-Za-z0-9._-]+\.toml$/;
const CHANNEL_SHOW_CONTEXT_MENU = "codex_desktop:show-context-menu";
const CHANNEL_GET_SENTRY_INIT_OPTIONS = "codex_desktop:get-sentry-init-options";
const CHANNEL_GET_BUILD_FLAVOR = "codex_desktop:get-build-flavor";
const CHANNEL_TRIGGER_SENTRY_TEST = "codex_desktop:trigger-sentry-test";
const CHANNEL_MESSAGE_FROM_VIEW = "codex_desktop:message-from-view";
const CHANNEL_MESSAGE_FOR_VIEW = "codex_desktop:message-for-view";
const CHANNEL_GIT_WORKER_FROM_VIEW = "codex_desktop:worker:git:from-view";
const CHANNEL_GIT_WORKER_FOR_VIEW = "codex_desktop:worker:git:for-view";
const DEFAULT_BUILD_FLAVOR = app.isPackaged ? "prod" : "dev";
const APP_SESSION_ID = `${Date.now()}-${Math.random().toString(16).slice(2)}`;

let appServerStderrStream: WriteStream | null = null;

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

function resolveCodexHome(): string {
  const fromEnv = process.env.CODEX_HOME?.trim();
  if (fromEnv) {
    return resolve(fromEnv);
  }
  return resolve(homedir(), CODEX_HOME_DEFAULT_DIRNAME);
}

function assertPathWithinBase(baseDir: string, targetPath: string) {
  const relativePath = relative(baseDir, targetPath);
  if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new Error("Resolved path escapes the allowed base directory");
  }
}

function resolveCodexHomeChild(...segments: string[]): string {
  const codexHome = resolveCodexHome();
  const path = resolve(codexHome, ...segments);
  assertPathWithinBase(codexHome, path);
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

async function readGlobalState(): Promise<JsonObject> {
  const path = resolveCodexHomeChild(GLOBAL_STATE_FILENAME);
  await ensureFile(path, "{\n}\n");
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

async function writeGlobalState(state: JsonObject) {
  const path = resolveCodexHomeChild(GLOBAL_STATE_FILENAME);
  await writeTextFileEnsuringParent(path, `${JSON.stringify(state, null, 2)}\n`);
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

function resolveVendorWebviewIndexPath(): string {
  const candidates = [
    resolve(process.resourcesPath, "vendor", "original-webview", "index.html"),
    resolve(app.getAppPath(), "vendor", "original-webview", "index.html"),
    resolve(__dirname, "../../vendor/original-webview/index.html"),
    resolve(__dirname, "../vendor/original-webview/index.html"),
    resolve(process.cwd(), "desktop/vendor/original-webview/index.html"),
    resolve(process.cwd(), "vendor/original-webview/index.html"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Vendor webview index not found. Checked:\n${candidates.map((item) => `- ${item}`).join("\n")}`,
  );
}

function resolveTrustedRendererUrl(): string {
  const vendorIndexPath = resolveVendorWebviewIndexPath();
  return pathToFileURL(vendorIndexPath).toString();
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

  const url = typeof message.url === "string" ? message.url : "";
  if (!url.startsWith("vscode://codex/ipc-request")) {
    sendError(501, `Unsupported fetch target: ${url}`);
    return;
  }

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
    case "cancel-fetch":
      return;
    case "fetch-stream":
      sendMessageForView({
        type: "fetch-stream-error",
        requestId: String(payload.requestId ?? ""),
        error: "Streaming fetch is not implemented in the current Electron bridge.",
      });
      return;
    case "cancel-fetch-stream":
      return;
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

function configureElectronStoragePaths() {
  const runtimeRoot =
    process.env.CODEX_FULL_RUNTIME_DIR ??
    resolve(process.cwd(), ".codex-full-runtime");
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

  appServerStderrStream = createWriteStream(join(logsDir, "app-server-stderr.log"), {
    flags: "a",
  });
}

function resolveCodexBinary(): string {
  const env = process.env.CODEX_CLI_PATH || process.env.CUSTOM_CLI_PATH;
  if (env) return env;

  const exe = process.platform === "win32" ? "codex.exe" : "codex";
  const candidates = [
    join(process.resourcesPath, exe),
    join(process.resourcesPath, "bin", process.platform, process.arch, exe),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

class AppServerClient {
  private child: ReturnType<typeof spawn> | null = null;
  private pending = new Map<JsonRpcId, PendingRequest>();
  private pendingServerRequests = new Set<JsonRpcId>();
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
    if (this.started) return;
    const codex = resolveCodexBinary();
    this.child = spawn(codex, ["app-server"], {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    this.started = true;

    this.child.on("error", (error) => {
      this.rejectAllPending(new Error(`app-server process failed: ${error.message}`));
    });

    const rl = createInterface({ input: this.child.stdout! });
    rl.on("line", (line) => {
      if (!line.trim()) return;
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (typeof msg?.id !== "undefined" && typeof msg?.method === "string") {
        const requestId = msg.id;
        if (!isJsonRpcId(requestId)) {
          return;
        }
        this.pendingServerRequests.add(requestId);
        const request = msg as AppServerRequest;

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
      if (typeof msg?.id !== "undefined") {
        const responseId = msg.id;
        if (!isJsonRpcId(responseId)) {
          return;
        }
        const pending = this.pending.get(responseId);
        if (!pending) return;
        this.pending.delete(responseId);
        clearTimeout(pending.timeout);
        const r = msg as JsonRpcResponse;
        if (r.error) {
          pending.reject(
            new Error(`app-server error response for id=${responseId}: ${JSON.stringify(r.error)}`),
          );
        } else {
          pending.resolve(r.result);
        }
        return;
      }
      if (msg?.method) {
        const n = msg as AppServerNotification;
        for (const fn of this.listeners) {
          fn(n);
        }
      }
    });

    this.child.stderr?.on("data", (chunk: Buffer) => {
      appServerStderrStream?.write(chunk);
    });

    this.child.on("exit", () => {
      this.rejectAllPending(new Error("app-server exited"));
      this.pendingServerRequests.clear();
      this.started = false;
      this.child = null;
    });
  }

  private rejectAllPending(error: Error) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(`${error.message} (pending id=${id})`));
    }
    this.pending.clear();
  }

  request<M extends AppServerMethod>(method: M, params: RequestParams<M>) {
    if (!this.child?.stdin) throw new Error("app-server not started");
    const id = this.nextId++;
    const req: JsonRpcRequest = { id, method, params };
    const payload = JSON.stringify(req);
    this.child.stdin.write(payload + "\n");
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
    });
  }

  notify(method: JsonRpcNotification["method"], params?: unknown) {
    if (!this.child?.stdin) throw new Error("app-server not started");
    const payload = JSON.stringify({ method, params });
    this.child.stdin.write(payload + "\n");
  }

  markServerRequestResolved(requestId: JsonRpcId) {
    this.pendingServerRequests.delete(requestId);
  }

  async resolveServerRequest(requestId: JsonRpcId, result: unknown) {
    await this.respondToServerRequest(requestId, { result });
  }

  async rejectServerRequest(requestId: JsonRpcId, error: ServerRequestError) {
    await this.respondToServerRequest(requestId, { error });
  }

  private async respondToServerRequest(
    requestId: JsonRpcId,
    payload: { result?: unknown; error?: ServerRequestError },
  ) {
    if (!this.child?.stdin) throw new Error("app-server not started");
    if (!this.pendingServerRequests.delete(requestId)) {
      throw new Error(`No pending server request found for id=${requestId}`);
    }
    this.child.stdin.write(`${JSON.stringify({ id: requestId, ...payload })}\n`);
  }

  stop() {
    if (!this.child) return;
    this.child.kill();
  }
}

let mainWindow: BrowserWindow | null = null;
const client = new AppServerClient();
const IS_VITEST = process.env.VITEST === "true";
if (!IS_VITEST) {
  configureElectronStoragePaths();
}

async function createWindow() {
  const trustedRendererUrl = resolveTrustedRendererUrl();
  const vendorWebviewIndexPath = resolveVendorWebviewIndexPath();
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    backgroundColor: "#0b0b0f",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
    },
  });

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

  await mainWindow.loadFile(vendorWebviewIndexPath);
}

if (!IS_VITEST) {
  app.whenReady().then(async () => {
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
    if (!mainWindow || mainWindow.isDestroyed()) {
      void client.rejectServerRequest(request.id, {
        code: SERVER_REQUEST_UNAVAILABLE_ERROR_CODE,
        message: "Renderer is unavailable to handle app-server server requests",
      });
      return;
    }
    mainWindow.webContents.send("appserver:serverRequest", request);
    sendMessageForView({
      type: "appserver-server-request",
      request: request as unknown as Record<string, unknown>,
    });
  });

  await createWindow();

  const resolveTrustedWebContents = () =>
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;

  const registerSecureHandle = <Args extends unknown[], Result>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: Args) => Promise<Result> | Result,
  ) => {
    secureHandle(ipcMain, channel, resolveTrustedWebContents, handler);
  };

  const isTrustedSender = (senderId: number) => {
    const trustedWebContents = resolveTrustedWebContents();
    return Boolean(trustedWebContents && trustedWebContents.id === senderId);
  };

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

  registerSecureHandle(CHANNEL_SHOW_CONTEXT_MENU, async () => {
    return;
  });

  registerSecureHandle(CHANNEL_TRIGGER_SENTRY_TEST, async () => {
    throw new Error("Desktop Sentry test error (manual trigger)");
  });

  registerSecureHandle(CHANNEL_MESSAGE_FROM_VIEW, async (_event, payload: unknown) => {
    await handleMessageFromView(payload);
  });

  registerSecureHandle(CHANNEL_GIT_WORKER_FROM_VIEW, async () => {
    sendMessageForView({
      type: "worker-response",
      requestId: "",
      resultType: "error",
      error: "Git worker bridge is not implemented in this shell.",
    });
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    mainWindow.webContents.send(CHANNEL_GIT_WORKER_FOR_VIEW, {
      type: "worker-response",
      requestId: "",
      resultType: "error",
      error: "Git worker bridge is not implemented in this shell.",
    });
  });

  registerSecureHandle(
    "appserver:initialize",
    async (
      _evt,
      clientInfo: InitializeClientInfo,
      options?: InitializeOptions,
    ) => {
      const result = await client.request("initialize", {
        clientInfo,
        capabilities: options?.capabilities ?? { experimentalApi: false },
      });
      client.notify(INITIALIZED_NOTIFICATION.method);
      return result;
    },
  );

  registerSecureHandle("appserver:request", async (_evt, method: unknown, params: unknown) => {
    const validated = parseAppServerRequestInvokePayload(method, params);
    return await client.request(validated.method, validated.params);
  });

  registerSecureHandle(
    "appserver:serverRequest:result",
    async (_evt, requestId: unknown, result: unknown): Promise<void> => {
      await client.resolveServerRequest(parseJsonRpcId(requestId, "server request id"), result);
    },
  );

  registerSecureHandle(
    "appserver:serverRequest:error",
    async (_evt, requestId: unknown, error: unknown): Promise<void> => {
      await client.rejectServerRequest(
        parseJsonRpcId(requestId, "server request id"),
        parseServerRequestError(error),
      );
    },
  );

  registerSecureHandle(
    "appserver:config:read",
    async (_evt, params: RequestParams<"config/read">) => {
      return await client.request("config/read", params);
    },
  );

  registerSecureHandle("appserver:configRequirements:read", async () => {
    return await client.request("configRequirements/read", undefined);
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
      return await client.request("model/list", params);
    },
  );

  registerSecureHandle(
    "appserver:mcpServerStatus:list",
    async (_evt, params: RequestParams<"mcpServerStatus/list">) => {
      return await client.request("mcpServerStatus/list", params);
    },
  );

  registerSecureHandle(
    "appserver:mcpServer:oauth:login",
    async (_evt, params: RequestParams<"mcpServer/oauth/login">) => {
      return await client.request("mcpServer/oauth/login", params);
    },
  );

  registerSecureHandle("appserver:account:rateLimits:read", async () => {
    return await client.request("account/rateLimits/read", undefined);
  });

  registerSecureHandle("settings:paths:read", async (): Promise<WorkspacePaths> => {
    const codexHome = resolveCodexHome();
    await ensureDirectory(codexHome);
    return {
      cwd: resolveWorkspaceCwd(),
      codexHome,
    };
  });

  registerSecureHandle("settings:agents:read", async (): Promise<string> => {
    const path = resolveCodexHomeChild(AGENTS_FILENAME);
    return await readTextFileEnsuringExists(path, "");
  });

  registerSecureHandle("settings:agents:write", async (_evt, content: unknown): Promise<void> => {
    const path = resolveCodexHomeChild(AGENTS_FILENAME);
    await writeTextFileEnsuringParent(path, validateTextPayload(content, "agents.md content"));
  });

  registerSecureHandle("settings:remoteSsh:read", async (): Promise<string> => {
    const path = resolveCodexHomeChild(REMOTE_SSH_FILENAME);
    return await readTextFileEnsuringExists(path, "");
  });

  registerSecureHandle("settings:remoteSsh:write", async (_evt, content: unknown): Promise<void> => {
    const path = resolveCodexHomeChild(REMOTE_SSH_FILENAME);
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

      const entries = await readdir(environmentsDir, { withFileTypes: true });
      const fileNames = new Set<string>([DEFAULT_LOCAL_ENVIRONMENT_FILENAME]);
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
      const validated = parseLocalEnvironmentWriteParams(params);
      const path = resolveLocalEnvironmentFilePath(validated.fileName);
      await writeTextFileEnsuringParent(path, validated.content);
    },
  );

  registerSecureHandle("settings:worktreeKeepCount:read", async (): Promise<number | null> => {
    const state = await readGlobalState();
    return parseWorktreeKeepCount(state[WORKTREE_KEEP_COUNT_KEY]);
  });

  registerSecureHandle(
    "settings:worktreeKeepCount:write",
    async (_evt, params: unknown): Promise<number | null> => {
      const validated = parseWorktreeKeepCountWriteParams(params);
      const value = parseWorktreeKeepCount(validated.value);
      const state = await readGlobalState();
      if (value === null) {
        delete state[WORKTREE_KEEP_COUNT_KEY];
      } else {
        state[WORKTREE_KEEP_COUNT_KEY] = value;
      }
      await writeGlobalState(state);
      return value;
    },
  );

  registerSecureHandle("desktop:openExternal", async (_evt, url: string) => {
    const safeUrl = validateExternalUrl(url);
    await shell.openExternal(safeUrl.toString());
  });
  });

  app.on("before-quit", () => {
    client.stop();
    appServerStderrStream?.end();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
