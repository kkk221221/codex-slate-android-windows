import os from "node:os";
import path from "node:path";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.resolve(THIS_DIR, "..", "..");
const DIST_MAIN_ENTRY = path.resolve(DESKTOP_ROOT, "dist", "main", "index.js");
const DIST_PRELOAD_JS = path.resolve(DESKTOP_ROOT, "dist", "preload", "index.js");

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createMockAppServerSource() {
  return `
const { createInterface } = require("node:readline");

const INIT_FAIL_FIRST = process.env.CODEX_MOCK_INIT_FAIL_FIRST === "1";
const INIT_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_INIT_DELAY_MS ?? "0", 10) || 0;
const SAVE_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_SAVE_DELAY_MS ?? "0", 10) || 0;
const INTERRUPT_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_INTERRUPT_DELAY_MS ?? "120", 10) || 120;
const FIXED_NOW_SECONDS = Number.parseInt(process.env.CODEX_MOCK_FIXED_UNIX_SECONDS ?? "", 10);

let initFailed = false;
let threadCounter = 1;
let turnCounter = 1;
let requestCounter = 1;

const threads = new Map();
const pendingServerRequests = new Map();
const requestToTurn = new Map();

let config = {
  model: "gpt-5",
  approval_policy: "on-request",
  sandbox_mode: "workspace-write",
  instructions: "",
  developer_instructions: "initial developer note",
};

function nowSeconds() {
  if (Number.isFinite(FIXED_NOW_SECONDS) && FIXED_NOW_SECONDS > 0) {
    return FIXED_NOW_SECONDS;
  }
  return Math.floor(Date.now() / 1000);
}

function nextId(prefix) {
  const value = requestCounter;
  requestCounter += 1;
  return \`\${prefix}-\${value}\`;
}

function createThread({ ephemeral = true, name = null } = {}) {
  const id = \`thread-\${threadCounter}\`;
  threadCounter += 1;
  const current = nowSeconds();
  const thread = {
    id,
    preview: "Mock desktop thread",
    ephemeral,
    modelProvider: "openai",
    createdAt: current,
    updatedAt: current,
    status: { type: "idle" },
    path: null,
    cwd: process.cwd(),
    cliVersion: "0.0.0-mock",
    source: "appServer",
    agentNickname: null,
    agentRole: null,
    gitInfo: null,
    name,
    turns: [],
  };
  threads.set(id, thread);
  return thread;
}

function cloneThread(thread, includeTurns = true) {
  return {
    ...thread,
    turns: includeTurns ? [...thread.turns] : [],
  };
}

function writeJson(payload) {
  process.stdout.write(JSON.stringify(payload) + "\\n");
}

function notify(method, params) {
  writeJson({ method, params });
}

function respondResult(id, result) {
  writeJson({ id, result });
}

function respondError(id, code, message, data) {
  writeJson({ id, error: { code, message, ...(typeof data === "undefined" ? {} : { data }) } });
}

function parseJsonSafe(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function ensureThread(threadId) {
  const thread = threads.get(threadId);
  if (!thread) {
    throw new Error(\`Unknown thread: \${threadId}\`);
  }
  return thread;
}

function applyConfigEdits(edits) {
  if (!Array.isArray(edits)) {
    return;
  }
  for (const edit of edits) {
    if (!edit || typeof edit !== "object") {
      continue;
    }
    const keyPath = typeof edit.keyPath === "string" ? edit.keyPath : "";
    if (!keyPath) {
      continue;
    }
    const value = Object.prototype.hasOwnProperty.call(edit, "value") ? edit.value : null;
    if (!keyPath.includes(".")) {
      config[keyPath] = value;
      continue;
    }
    const tokens = keyPath.split(".").filter(Boolean);
    let cursor = config;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const isLast = i === tokens.length - 1;
      if (isLast) {
        cursor[token] = value;
      } else {
        if (!cursor[token] || typeof cursor[token] !== "object") {
          cursor[token] = {};
        }
        cursor = cursor[token];
      }
    }
  }
}

function queueTurnFlow(threadId, turnId) {
  const approvalRequestId = nextId("approval");
  requestToTurn.set(approvalRequestId, { threadId, turnId });

  setTimeout(() => {
    notify("turn/started", {
      threadId,
      turn: {
        id: turnId,
        items: [],
        status: "inProgress",
        error: null,
      },
    });
  }, 20);

  setTimeout(() => {
    notify("item/reasoning/textDelta", {
      threadId,
      turnId,
      itemId: "reasoning-1",
      delta: "Analyzing runtime state...",
    });
  }, 45);

  setTimeout(() => {
    notify("item/agentMessage/delta", {
      threadId,
      turnId,
      itemId: "assistant-1",
      delta: "Running command in mock desktop flow.",
    });
  }, 80);

  setTimeout(() => {
    const requestPayload = {
      id: approvalRequestId,
      method: "item/commandExecution/requestApproval",
      params: {
        threadId,
        turnId,
        itemId: "command-1",
        command: "git status",
        cwd: process.cwd(),
        reason: "mock approval required",
        availableDecisions: ["accept", "acceptForSession", "decline", "cancel"],
      },
    };
    pendingServerRequests.set(approvalRequestId, requestPayload);
    writeJson(requestPayload);
  }, 110);
}

function completeTurn(threadId, turnId, status) {
  const thread = threads.get(threadId);
  if (!thread) {
    return;
  }
  thread.updatedAt = nowSeconds();
  const turn = {
    id: turnId,
    items: [],
    status,
    error: null,
  };
  thread.turns = [...thread.turns, turn];
  thread.status = { type: "idle" };

  notify("turn/completed", {
    threadId,
    turn,
  });
}

async function handleRequest(message) {
  const { id, method } = message;
  const params = message.params ?? {};

  if (method === "initialize") {
    if (INIT_DELAY_MS > 0) {
      await new Promise((resolve) => setTimeout(resolve, INIT_DELAY_MS));
    }
    if (INIT_FAIL_FIRST && !initFailed) {
      initFailed = true;
      respondError(id, -32001, "mock initialize failed once");
      return;
    }
    respondResult(id, { userAgent: "mock-desktop-e2e" });
    return;
  }

  if (method === "thread/start") {
    const thread = createThread({ ephemeral: params.ephemeral !== false });
    respondResult(id, {
      thread: cloneThread(thread, false),
      model: "gpt-5",
      modelProvider: "openai",
      cwd: process.cwd(),
      approvalPolicy: "on-request",
      sandbox: {
        type: "workspaceWrite",
        writableRoots: [process.cwd()],
        readOnlyAccess: { type: "none" },
        networkAccess: true,
        excludeTmpdirEnvVar: false,
        excludeSlashTmp: false,
      },
      reasoningEffort: null,
    });
    notify("thread/started", { thread: cloneThread(thread, false) });
    return;
  }

  if (method === "thread/list") {
    const archived = params.archived === true;
    const data = Array.from(threads.values())
      .filter((thread) => Boolean(thread.archived) === archived)
      .map((thread) => cloneThread(thread, false));
    respondResult(id, {
      data,
      hasMore: false,
      nextCursor: null,
      totalCount: data.length,
    });
    return;
  }

  if (method === "thread/read") {
    try {
      const thread = ensureThread(params.threadId);
      respondResult(id, {
        thread: cloneThread(thread, true),
      });
    } catch (error) {
      respondError(id, -32004, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/resume") {
    try {
      const thread = ensureThread(params.threadId);
      thread.status = { type: "idle" };
      respondResult(id, {
        thread: cloneThread(thread, true),
      });
    } catch (error) {
      respondError(id, -32005, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/fork") {
    try {
      const sourceThread = ensureThread(params.threadId);
      const forked = createThread({ ephemeral: sourceThread.ephemeral, name: sourceThread.name });
      forked.turns = [...sourceThread.turns];
      respondResult(id, {
        thread: cloneThread(forked, true),
      });
    } catch (error) {
      respondError(id, -32006, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/archive") {
    try {
      const thread = ensureThread(params.threadId);
      thread.archived = true;
      respondResult(id, { thread: cloneThread(thread, true) });
      notify("thread/archived", { threadId: thread.id });
    } catch (error) {
      respondError(id, -32007, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/unarchive") {
    try {
      const thread = ensureThread(params.threadId);
      thread.archived = false;
      respondResult(id, { thread: cloneThread(thread, true) });
      notify("thread/unarchived", { threadId: thread.id });
    } catch (error) {
      respondError(id, -32008, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/rollback") {
    try {
      const thread = ensureThread(params.threadId);
      const numTurns = Math.max(1, Number(params.numTurns) || 1);
      thread.turns = thread.turns.slice(0, Math.max(0, thread.turns.length - numTurns));
      respondResult(id, { thread: cloneThread(thread, true) });
    } catch (error) {
      respondError(id, -32009, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "turn/start") {
    try {
      const thread = ensureThread(params.threadId);
      const turnId = \`turn-\${turnCounter}\`;
      turnCounter += 1;
      thread.status = { type: "active", activeFlags: ["running"] };
      respondResult(id, {
        turn: {
          id: turnId,
          items: [],
          status: "inProgress",
          error: null,
        },
      });
      queueTurnFlow(thread.id, turnId);
    } catch (error) {
      respondError(id, -32010, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "turn/interrupt") {
    const threadId = params.threadId;
    const turnId = params.turnId;
    respondResult(id, {});
    setTimeout(() => completeTurn(threadId, turnId, "interrupted"), INTERRUPT_DELAY_MS);
    return;
  }

  if (method === "turn/steer") {
    respondResult(id, { turnId: params.expectedTurnId });
    return;
  }

  if (method === "config/read") {
    respondResult(id, {
      config,
      origins: {
        developer_instructions: {
          name: {
            type: "user",
            file: "mock-config.toml",
          },
          version: "mock-version-1",
        },
      },
      layers: null,
    });
    return;
  }

  if (method === "configRequirements/read") {
    respondResult(id, { requirements: null });
    return;
  }

  if (method === "config/batchWrite") {
    if (SAVE_DELAY_MS > 0) {
      await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS));
    }
    applyConfigEdits(params.edits);
    respondResult(id, {
      status: "updated",
      version: "mock-version-2",
      filePath: "C:/mock/config.toml",
      overriddenMetadata: null,
    });
    return;
  }

  if (method === "model/list") {
    respondResult(id, { data: [], hasMore: false, nextCursor: null, totalCount: 0 });
    return;
  }

  if (method === "mcpServerStatus/list") {
    respondResult(id, { data: [], nextCursor: null });
    return;
  }

  if (method === "mcpServer/oauth/login") {
    respondResult(id, { authorizationUrl: "https://example.test/oauth" });
    return;
  }

  if (method === "config/mcpServer/reload") {
    respondResult(id, {});
    return;
  }

  if (method === "account/read") {
    respondResult(id, { account: null });
    return;
  }

  if (method === "account/rateLimits/read") {
    respondResult(id, { rateLimits: null, rateLimitsByLimitId: {} });
    return;
  }

  if (method === "app/list") {
    respondResult(id, { data: [], nextCursor: null });
    return;
  }

  if (method === "command/exec") {
    respondResult(id, { exitCode: 0, stdout: "", stderr: "" });
    return;
  }

  if (method === "skills/list") {
    respondResult(id, { data: [] });
    return;
  }

  if (method === "skills/config/write") {
    respondResult(id, { effectiveEnabled: Boolean(params.enabled) });
    return;
  }

  if (method === "getAuthStatus") {
    respondResult(id, {
      authMethod: "chatgptAuthTokens",
      authToken: "mock-auth-token",
    });
    return;
  }

  respondError(id, -32601, \`Unsupported method: \${method}\`);
}

async function handleServerResponse(message) {
  const pending = pendingServerRequests.get(message.id);
  if (!pending) {
    return;
  }
  pendingServerRequests.delete(message.id);
  notify("serverRequest/resolved", { requestId: message.id });

  const turn = requestToTurn.get(message.id);
  if (turn) {
    requestToTurn.delete(message.id);
    setTimeout(() => completeTurn(turn.threadId, turn.turnId, "completed"), 80);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const message = parseJsonSafe(line);
  if (!message || typeof message !== "object") {
    return;
  }

  if (Object.prototype.hasOwnProperty.call(message, "id") && !Object.prototype.hasOwnProperty.call(message, "method")) {
    void handleServerResponse(message);
    return;
  }

  if (!Object.prototype.hasOwnProperty.call(message, "id") || typeof message.method !== "string") {
    return;
  }

  void handleRequest(message);
});
`;
}

async function ensureMockAppServer(workspaceRoot) {
  const scriptPath = path.join(workspaceRoot, "app-server");
  await writeFile(scriptPath, createMockAppServerSource(), "utf8");
  return scriptPath;
}

function createFallbackPreloadSource() {
  return `
const { contextBridge, ipcRenderer } = require("electron");
const disableUsage = process.env.CODEX_MOCK_DISABLE_USAGE === "1";
const disableSkills = process.env.CODEX_MOCK_DISABLE_SKILLS === "1";
const disableRemote = process.env.CODEX_MOCK_DISABLE_REMOTE === "1";

const api = {
  initialize: (clientInfo, options) => ipcRenderer.invoke("appserver:initialize", clientInfo, options),
  startThread: (params) => ipcRenderer.invoke("appserver:request", "thread/start", params),
  listThreads: (params) => ipcRenderer.invoke("appserver:request", "thread/list", params),
  readThread: (params) => ipcRenderer.invoke("appserver:request", "thread/read", params),
  resumeThread: (params) => ipcRenderer.invoke("appserver:request", "thread/resume", params),
  forkThread: (params) => ipcRenderer.invoke("appserver:request", "thread/fork", params),
  archiveThread: (params) => ipcRenderer.invoke("appserver:request", "thread/archive", params),
  unarchiveThread: (params) => ipcRenderer.invoke("appserver:request", "thread/unarchive", params),
  rollbackThread: (params) => ipcRenderer.invoke("appserver:request", "thread/rollback", params),
  steerTurn: (params) => ipcRenderer.invoke("appserver:request", "turn/steer", params),
  interruptTurn: (params) => ipcRenderer.invoke("appserver:request", "turn/interrupt", params),
  readConfig: (params) => ipcRenderer.invoke("appserver:config:read", params),
  readConfigRequirements: () => ipcRenderer.invoke("appserver:configRequirements:read"),
  writeConfigEdits: (params) => ipcRenderer.invoke("appserver:config:batchWrite", params),
  listModels: (params) => ipcRenderer.invoke("appserver:model:list", params),
  listMcpServerStatus: (params) => ipcRenderer.invoke("appserver:mcpServerStatus:list", params),
  loginMcpServerOauth: (params) => ipcRenderer.invoke("appserver:mcpServer:oauth:login", params),
  reloadMcpServerConfig: () => ipcRenderer.invoke("appserver:request", "config/mcpServer/reload", undefined),
  ...(disableUsage ? {} : {
    readAccount: (params) => ipcRenderer.invoke("appserver:request", "account/read", params),
    readAccountRateLimits: () => ipcRenderer.invoke("appserver:account:rateLimits:read"),
  }),
  listApps: (params) => ipcRenderer.invoke("appserver:request", "app/list", params),
  execCommand: (params) => ipcRenderer.invoke("appserver:request", "command/exec", params),
  ...(disableSkills ? {} : {
    listSkills: (params) => ipcRenderer.invoke("appserver:request", "skills/list", params),
    writeSkillsConfig: (params) => ipcRenderer.invoke("appserver:request", "skills/config/write", params),
  }),
  readAgentsMd: () => ipcRenderer.invoke("settings:agents:read"),
  writeAgentsMd: (content) => ipcRenderer.invoke("settings:agents:write", content),
  ...(disableRemote ? {} : {
    readRemoteSshConfig: () => ipcRenderer.invoke("settings:remoteSsh:read"),
    writeRemoteSshConfig: (content) => ipcRenderer.invoke("settings:remoteSsh:write", content),
  }),
  listLocalEnvironments: () => ipcRenderer.invoke("settings:localEnvironments:list"),
  readLocalEnvironment: (params) => ipcRenderer.invoke("settings:localEnvironments:read", params),
  writeLocalEnvironment: (params) => ipcRenderer.invoke("settings:localEnvironments:write", params),
  readWorktreeKeepCount: () => ipcRenderer.invoke("settings:worktreeKeepCount:read"),
  writeWorktreeKeepCount: (params) => ipcRenderer.invoke("settings:worktreeKeepCount:write", params),
  readWorkspacePaths: () => ipcRenderer.invoke("settings:paths:read"),
  openExternal: (url) => ipcRenderer.invoke("desktop:openExternal", url),
  request: (method, params) => ipcRenderer.invoke("appserver:request", method, params),
  onServerRequest: (fn) => {
    const handler = (_evt, payload) => fn(payload);
    ipcRenderer.on("appserver:serverRequest", handler);
    return () => ipcRenderer.removeListener("appserver:serverRequest", handler);
  },
  resolveServerRequest: (request, result) =>
    ipcRenderer.invoke("appserver:serverRequest:result", request.id, result),
  rejectServerRequest: (requestId, error) =>
    ipcRenderer.invoke("appserver:serverRequest:error", requestId, error),
  onNotification: (fn) => {
    const handler = (_evt, payload) => fn(payload);
    ipcRenderer.on("appserver:notification", handler);
    return () => ipcRenderer.removeListener("appserver:notification", handler);
  },
};

contextBridge.exposeInMainWorld("codex", api);
`;
}

async function ensurePreloadEntryCompat() {
  await writeFile(DIST_PRELOAD_JS, createFallbackPreloadSource(), "utf8");
}

function mapThemeToUiSelectValue(theme) {
  if (String(theme).toLowerCase() === "light") {
    return "daylight";
  }
  return "nebula";
}

const SUPPORTED_HOSTS = new Set(["electron", "browser", "extension"]);

const SETTINGS_PAGE_LABELS = {
  "settings-home": "General",
  "settings-general": "General",
  "settings-agent": "Agent",
  "settings-git": "Git",
  "settings-mcp": "MCP",
  "settings-personalization": "Personalization",
  "settings-remote": "Remote Connections",
  "settings-remote-connections": "Remote Connections",
  "settings-usage": "Usage",
  "settings-apps": "Apps",
  "settings-data-controls": "Data Controls",
  "settings-local-env": "Local Environments",
  "settings-worktrees": "Worktrees",
  "settings-skills": "Skills",
};

const SESSION_PAGE_SET = new Set([
  "shell-main",
  "session-main",
  "richtext-markdown",
  "richtext-code",
  "richtext-diff",
  "richtext-mermaid",
  "richtext-katex",
  "pdf-preview",
  "diff-view",
]);

const SUPPORTED_STATES = new Set([
  "default",
  "loading",
  "empty",
  "error",
  "saving",
  "success",
  "hover",
  "active",
  "focus",
  "disabled",
  "reduced-motion",
  "forced-colors",
]);

function resolveSnapshotPageRoute(pageId) {
  const normalizedPage = String(pageId ?? "session-main").toLowerCase();
  if (Object.prototype.hasOwnProperty.call(SETTINGS_PAGE_LABELS, normalizedPage)) {
    return {
      page: normalizedPage,
      tab: "settings",
      domainLabel: SETTINGS_PAGE_LABELS[normalizedPage],
    };
  }
  if (SESSION_PAGE_SET.has(normalizedPage)) {
    return {
      page: normalizedPage,
      tab: "session",
      domainLabel: null,
    };
  }
  throw new Error(
    `Unsupported snapshot matrix page "${normalizedPage}". Add an explicit mapping in realDesktopHarness.mjs.`,
  );
}

export function defaultSnapshotStateForRow(row) {
  const host = String(row.host ?? "electron").toLowerCase();
  if (!SUPPORTED_HOSTS.has(host)) {
    throw new Error(
      `Unsupported snapshot matrix host "${host}". Expected one of: ${[...SUPPORTED_HOSTS].join(", ")}.`,
    );
  }
  const state = String(row.state ?? "default").toLowerCase();
  if (!SUPPORTED_STATES.has(state)) {
    throw new Error(
      `Unsupported snapshot matrix state "${state}". Expected one of: ${[...SUPPORTED_STATES].join(", ")}.`,
    );
  }
  const route = resolveSnapshotPageRoute(row.page ?? "session-main");

  return {
    page: route.page,
    tab: route.tab,
    domainLabel: route.domainLabel,
    host,
    state,
    theme: mapThemeToUiSelectValue(row.theme ?? "dark"),
  };
}

async function applyHostWindowType(page, host) {
  await page.evaluate((value) => {
    const doc = globalThis.document;
    const appShell = doc.querySelector(".app-shell");
    if (!appShell) {
      throw new Error("Missing .app-shell host container.");
    }
    appShell.setAttribute("data-codex-window-type", value);
    doc.documentElement.setAttribute("data-codex-window-type", value);
    doc.body.setAttribute("data-codex-window-type", value);
  }, host);
}

async function applyDeterministicSnapshotRuntime(page, epochMs = 1735689600000) {
  await page.evaluate((fixedEpoch) => {
    const RealDate = globalThis.Date;
    class FixedDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedEpoch);
        } else {
          super(...args);
        }
      }
      static now() {
        return fixedEpoch;
      }
    }
    FixedDate.parse = RealDate.parse;
    FixedDate.UTC = RealDate.UTC;
    globalThis.Date = FixedDate;

    let seed = 123456789;
    const seededRandom = () => {
      seed = (1103515245 * seed + 12345) % 2147483648;
      return seed / 2147483648;
    };
    globalThis.Math.random = seededRandom;

    const doc = globalThis.document;
    doc.documentElement.classList.add("snapshot-deterministic");
    doc.body.classList.add("snapshot-deterministic");
  }, epochMs);
}

export async function prepareSnapshotState(page, row) {
  const normalized = defaultSnapshotStateForRow(row);

  await page.waitForSelector("text=State Flow Console", { timeout: 20_000 });
  await applyDeterministicSnapshotRuntime(page);
  await page.selectOption(".theme-select", normalized.theme).catch(() => {});
  await applyHostWindowType(page, normalized.host);

  if (normalized.tab === "settings") {
    await page.getByRole("button", { name: "Settings" }).click({ force: true });
    const domainLabel = normalized.domainLabel;
    if (!domainLabel) {
      throw new Error(`Missing settings domain label mapping for page "${normalized.page}".`);
    }
    await page.getByRole("button", { name: domainLabel, exact: true }).click({ force: true });
  } else if (normalized.tab === "session") {
    await page.getByRole("button", { name: "Session" }).click({ force: true });
  } else {
    throw new Error(`Unsupported snapshot tab "${normalized.tab}" for page "${normalized.page}".`);
  }

  if (normalized.state === "reduced-motion") {
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
  if (normalized.state === "forced-colors") {
    await page.emulateMedia({ forcedColors: "active" });
  }

  if (["default", "loading", "success", "saving", "error"].includes(normalized.state)) {
    const initialize = page.getByRole("button", { name: /Initialize/i });
    if (await initialize.isVisible().catch(() => false)) {
      await initialize.click();
    }
  }

  if (normalized.state === "loading") {
    await delay(120);
    return;
  }

  if (normalized.state === "error") {
    await page.waitForSelector("text=mock initialize failed once", { timeout: 5_000 }).catch(() => {});
    return;
  }

  if (normalized.state === "empty") {
    const prompt = page.locator("#prompt");
    if (await prompt.isVisible().catch(() => false)) {
      await prompt.fill("");
    }
    return;
  }

  if (normalized.state === "disabled") {
    const prompt = page.locator("#prompt");
    if (await prompt.isVisible().catch(() => false)) {
      await prompt.fill("");
    }
    return;
  }

  if (normalized.state === "focus") {
    const prompt = page.locator("#prompt");
    if (await prompt.isVisible().catch(() => false)) {
      await prompt.focus();
      return;
    }
    const saveButton = page.getByRole("button", { name: /Save/i }).first();
    if (await saveButton.isVisible().catch(() => false)) {
      await saveButton.focus();
    }
    return;
  }

  if (normalized.state === "hover") {
    const runTurn = page.getByRole("button", { name: /Run Turn/i });
    if (await runTurn.isVisible().catch(() => false)) {
      await runTurn.hover();
      return;
    }
    const saveButton = page.getByRole("button", { name: /Save/i }).first();
    if (await saveButton.isVisible().catch(() => false)) {
      await saveButton.hover();
    }
    return;
  }

  if (normalized.state === "active") {
    const sessionTab = page.getByRole("button", { name: "Session", exact: true });
    if (await sessionTab.isVisible().catch(() => false)) {
      await sessionTab.click();
    }
    return;
  }

  if (normalized.state === "saving" || normalized.state === "success") {
    const settingsTab = page.getByRole("button", { name: "Settings", exact: true });
    await settingsTab.click({ force: true });
    const saveGeneral = page.getByRole("button", { name: /Save General/i });
    if ((await saveGeneral.count()) > 0) {
      await saveGeneral.click({ force: true });
    }
    if (normalized.state === "saving") {
      await delay(80);
    } else {
      await page.waitForSelector("text=Saved to", { timeout: 8_000 }).catch(() => {});
    }
    return;
  }

  if (normalized.state === "default") {
    await page.waitForTimeout(80);
    return;
  }

  if (normalized.state === "reduced-motion" || normalized.state === "forced-colors") {
    await page.waitForTimeout(80);
    return;
  }

  throw new Error(
    `Unsupported snapshot matrix state "${normalized.state}" for ${normalized.host}/${normalized.theme}/${normalized.page}.`,
  );
}

export async function launchMockDesktop(options = {}) {
  if (!existsSync(DIST_MAIN_ENTRY)) {
    throw new Error(`Desktop dist entry not found: ${DIST_MAIN_ENTRY}. Run "pnpm build" in desktop first.`);
  }
  await ensurePreloadEntryCompat();

  const tempRoot = options.fixedTempRoot
    ? path.resolve(options.fixedTempRoot)
    : await mkdtemp(path.join(os.tmpdir(), "codex-real-desktop-"));
  if (options.fixedTempRoot) {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    await mkdir(tempRoot, { recursive: true });
  }
  const workspaceRoot = path.join(tempRoot, "workspace");
  const runtimeRoot = path.join(tempRoot, "runtime");
  await mkdir(workspaceRoot, { recursive: true });
  await mkdir(runtimeRoot, { recursive: true });
  await ensureMockAppServer(workspaceRoot);

  const disabledSettingsDomains = new Set(
    Array.isArray(options.disableSettingsDomains)
      ? options.disableSettingsDomains.map((value) => String(value).toLowerCase())
      : [],
  );
  const disableUsage = Boolean(options.disableUsage) || disabledSettingsDomains.has("usage");
  const disableSkills = Boolean(options.disableSkills) || disabledSettingsDomains.has("skills");
  const disableRemote =
    Boolean(options.disableRemote) ||
    disabledSettingsDomains.has("remote") ||
    disabledSettingsDomains.has("remote-connections");

  const uiMode =
    String(options.uiMode ?? "vendor").toLowerCase() === "replica" ? "replica" : "vendor";

  const env = {
    ...process.env,
    CODEX_DESKTOP_UI_MODE: uiMode,
    CODEX_CLI_PATH: process.execPath,
    CODEX_FULL_RUNTIME_DIR: runtimeRoot,
    CODEX_MOCK_INIT_FAIL_FIRST: options.initFailFirst ? "1" : "0",
    CODEX_MOCK_INIT_DELAY_MS: String(options.initDelayMs ?? 0),
    CODEX_MOCK_SAVE_DELAY_MS: String(options.saveDelayMs ?? 0),
    CODEX_MOCK_INTERRUPT_DELAY_MS: String(options.interruptDelayMs ?? 120),
    CODEX_MOCK_FIXED_UNIX_SECONDS: String(options.fixedUnixSeconds ?? 1735689600),
    CODEX_MOCK_DISABLE_USAGE: disableUsage ? "1" : "0",
    CODEX_MOCK_DISABLE_SKILLS: disableSkills ? "1" : "0",
    CODEX_MOCK_DISABLE_REMOTE: disableRemote ? "1" : "0",
    ...(options.env ?? {}),
  };
  delete env.NODE_OPTIONS;
  delete env.VITEST;
  delete env.VITEST_MODE;
  delete env.VITEST_POOL_ID;
  delete env.VITEST_WORKER_ID;

  let electronApp = null;
  let launchError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      electronApp = await electron.launch({
        args: [DIST_MAIN_ENTRY],
        cwd: workspaceRoot,
        env,
      });
      launchError = null;
      break;
    } catch (error) {
      launchError = error;
      if (attempt < 2) {
        await delay(500);
      }
    }
  }
  if (!electronApp) {
    throw launchError;
  }
  const electronProcess = electronApp.process();

  const page = await electronApp.firstWindow();
  if (options.viewport) {
    await page.setViewportSize({ width: options.viewport.width, height: options.viewport.height });
  }

  let closed = false;
  async function close() {
    if (closed) {
      return;
    }
    closed = true;
    let closeTimedOut = false;
    await Promise.race([
      electronApp.close().catch(() => {}),
      new Promise((resolve) =>
        setTimeout(() => {
          closeTimedOut = true;
          resolve();
        }, 8_000),
      ),
    ]);
    if (closeTimedOut && electronProcess && !electronProcess.killed) {
      try {
        electronProcess.kill("SIGKILL");
      } catch {
        // noop
      }
    }
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }

  return {
    electronApp,
    page,
    tempRoot,
    close,
  };
}
