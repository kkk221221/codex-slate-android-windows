import { app, BrowserWindow, ipcMain } from "electron";
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import {
  INITIALIZED_NOTIFICATION,
  type AppServerMethod,
  type AppServerNotification,
  type InitializeClientInfo,
  type InitializeOptions,
  type RequestParams,
  type RequestResult,
} from "../shared/appserver";

type JsonRpcRequest = { id: string | number; method: string; params?: unknown };
type JsonRpcResponse = { id: string | number; result?: unknown; error?: unknown };
type JsonRpcNotification = { method: string; params?: unknown };
type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const REQUEST_TIMEOUT_MS: Partial<Record<AppServerMethod, number>> = {
  initialize: 15_000,
  "thread/start": 20_000,
  "turn/start": 20_000,
};

let appServerStderrStream: WriteStream | null = null;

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
  // Fallback for future packaging: resources/codex(.exe)
  const exe = process.platform === "win32" ? "codex.exe" : "codex";
  return join(process.resourcesPath, exe);
}

class AppServerClient {
  private child: ReturnType<typeof spawn> | null = null;
  private pending = new Map<string | number, PendingRequest>();
  private listeners = new Set<(n: AppServerNotification) => void>();
  private nextId = 1;
  private started = false;

  onNotification(fn: (n: AppServerNotification) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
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
      if (typeof msg?.id !== "undefined") {
        const pending = this.pending.get(msg.id);
        if (!pending) return;
        this.pending.delete(msg.id);
        clearTimeout(pending.timeout);
        const r = msg as JsonRpcResponse;
        if (r.error) {
          pending.reject(
            new Error(`app-server error response for id=${msg.id}: ${JSON.stringify(r.error)}`),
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

  stop() {
    if (!this.child) return;
    this.child.kill();
  }
}

let mainWindow: BrowserWindow | null = null;
const client = new AppServerClient();
configureElectronStoragePaths();

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    backgroundColor: "#0b0b0f",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(async () => {
  await client.start();

  client.onNotification((n) => {
    mainWindow?.webContents.send("appserver:notification", n);
  });

  await createWindow();

  ipcMain.handle(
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

  ipcMain.handle("appserver:request", async (_evt, method: AppServerMethod, params: unknown) => {
    return await client.request(method, params as RequestParams<typeof method>);
  });
});

app.on("before-quit", () => {
  client.stop();
  appServerStderrStream?.end();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
