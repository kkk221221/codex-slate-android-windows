import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { _electron as electron } from "playwright";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.resolve(THIS_DIR, "..", "..");
const DIST_MAIN_ENTRY = path.resolve(DESKTOP_ROOT, "dist", "main", "index.js");
const DIST_RENDERER_ENTRY = path.resolve(DESKTOP_ROOT, "dist", "renderer", "index.html");
const DIST_RENDERER_URL = pathToFileURL(DIST_RENDERER_ENTRY).toString();
const CODEX_BINARY_PATH = path.resolve(
  DESKTOP_ROOT,
  "..",
  "artifacts",
  "bin",
  process.platform === "win32" ? "codex.exe" : "codex",
);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scrubLaunchEnv(env) {
  const nextEnv = { ...env };
  delete nextEnv.NODE_OPTIONS;
  delete nextEnv.VITEST;
  delete nextEnv.VITEST_MODE;
  delete nextEnv.VITEST_POOL_ID;
  delete nextEnv.VITEST_WORKER_ID;
  return nextEnv;
}

async function createTempDesktopRuntime() {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "codex-real-desktop-"));
  const workspaceRoot = path.join(tempRoot, "workspace");
  const runtimeRoot = path.join(tempRoot, "runtime");
  const codexHomeRoot = path.join(tempRoot, "codex-home");
  await mkdir(workspaceRoot, { recursive: true });
  await mkdir(runtimeRoot, { recursive: true });
  await mkdir(codexHomeRoot, { recursive: true });
  return {
    tempRoot,
    workspaceRoot,
    runtimeRoot,
    codexHomeRoot,
  };
}

async function launchElectronDesktop({
  workspaceRoot,
  runtimeRoot,
  env,
  viewport,
}) {
  const electronApp = await electron.launch({
    args: [DIST_MAIN_ENTRY],
    cwd: workspaceRoot,
    env: scrubLaunchEnv(env),
  });

  const page = await waitForDesktopRendererPage(electronApp);
  if (viewport) {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
  }

  return { electronApp, page };
}

async function waitForDesktopRendererPage(electronApp, timeoutMs = 20_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    for (const page of electronApp.windows()) {
      try {
        if (page.url() === DIST_RENDERER_URL) {
          await page.waitForLoadState("domcontentloaded").catch(() => {});
          return page;
        }
      } catch {
        // Ignore pages that are still initializing or already closed.
      }
    }
    await delay(50);
  }

  const discoveredPages = [];
  for (const page of electronApp.windows()) {
    try {
      discoveredPages.push(page.url());
    } catch {
      discoveredPages.push("<unavailable>");
    }
  }
  throw new Error(
    `Timed out waiting for desktop renderer page ${DIST_RENDERER_URL}. Saw: ${discoveredPages.join(", ") || "<none>"}`,
  );
}

function makeSseEvent(type, payload) {
  return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
}

function defaultUsage() {
  return {
    input_tokens: 8,
    input_tokens_details: null,
    output_tokens: 6,
    output_tokens_details: null,
    total_tokens: 14,
  };
}

function createAssistantMessageEvent(responseId, text) {
  return {
    type: "response.output_item.done",
    item: {
      type: "message",
      role: "assistant",
      id: `${responseId}-msg`,
      content: [{ type: "output_text", text }],
    },
  };
}

function createCompletedAssistantSequence(responseId, text, options = {}) {
  const usage = options.usage ?? defaultUsage();
  const events = [];
  if (options.emitMessageAdded === true) {
    events.push({
      type: "response.output_item.added",
      item: {
        type: "message",
        role: "assistant",
        id: `${responseId}-msg`,
        content: [{ type: "output_text", text: "" }],
      },
    });
  }
  events.push(
    {
      type: "response.created",
      response: { id: responseId },
    },
    createAssistantMessageEvent(responseId, text),
    {
      type: "response.completed",
      response: {
        id: responseId,
        usage,
      },
    },
  );
  return events;
}

function createFunctionCallSequence(responseId, { callId, name, argumentsText, usage }) {
  return [
    {
      type: "response.created",
      response: { id: responseId },
    },
    {
      type: "response.output_item.done",
      item: {
        type: "function_call",
        call_id: callId,
        name,
        arguments: argumentsText,
      },
    },
    {
      type: "response.completed",
      response: {
        id: responseId,
        usage: usage ?? defaultUsage(),
      },
    },
  ];
}

function writeJsonResponse(response, plan) {
  const body =
    typeof plan.body === "string"
      ? plan.body
      : JSON.stringify(plan.body ?? {});
  response.writeHead(plan.statusCode ?? 200, {
    "content-type": plan.contentType ?? "application/json; charset=utf-8",
    ...(plan.headers ?? {}),
  });
  response.end(body);
}

function writeSseResponse(response, plan) {
  response.writeHead(plan.statusCode ?? 200, {
    "content-type": plan.contentType ?? "text/event-stream; charset=utf-8",
    ...(plan.headers ?? {}),
  });
  for (const event of plan.events ?? []) {
    response.write(makeSseEvent(event.type, event));
  }
  response.end();
}

async function startFakeOpenAiResponsesServer(options = {}) {
  const recordedRequests = [];
  let activeResponseCount = 0;
  let abortedResponseCount = 0;
  let nextResponseNumber = 1;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    let body = {};
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      body = { raw: rawBody };
    }
    recordedRequests.push({
      method: request.method ?? "GET",
      path: url.pathname,
      headers: request.headers,
      body,
    });

    if (request.method === "GET" && url.pathname === "/v1/models") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ models: [] }));
      return;
    }

    if (request.method === "POST" && url.pathname === "/v1/responses") {
      const responseId = `resp-${nextResponseNumber}`;
      nextResponseNumber += 1;
      const requestInfo = recordedRequests[recordedRequests.length - 1] ?? null;
      const customPlan = typeof options.onResponsesRequest === "function"
        ? await options.onResponsesRequest({
            requestNumber: nextResponseNumber - 1,
            responseId,
            request: requestInfo,
            requests: recordedRequests.slice(),
          })
        : null;
      const plan =
        customPlan ??
        {
          kind: "sse",
          delayMs: options.responseDelayMs ?? 180,
          events: createCompletedAssistantSequence(
            responseId,
            options.assistantText ?? "Completed real backend desktop flow.",
            { emitMessageAdded: options.emitMessageAdded === true },
          ),
        };

      if (plan.kind === "json") {
        writeJsonResponse(response, plan);
        return;
      }

      response.writeHead(plan.statusCode ?? 200, {
        "content-type": plan.contentType ?? "text/event-stream; charset=utf-8",
        ...(plan.headers ?? {}),
      });
      activeResponseCount += 1;

      let settled = false;
      const finalize = () => {
        if (settled) {
          return;
        }
        settled = true;
        activeResponseCount = Math.max(0, activeResponseCount - 1);
      };
      const timeout = setTimeout(() => {
        if (settled || response.writableEnded) {
          finalize();
          return;
        }
        for (const event of plan.events ?? []) {
          response.write(makeSseEvent(event.type, event));
        }
        response.end();
        finalize();
      }, plan.delayMs ?? 0);

      response.on("close", () => {
        clearTimeout(timeout);
        if (!response.writableEnded) {
          abortedResponseCount += 1;
        }
        finalize();
      });
      return;
    }

    response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "not found" }));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    server,
    get url() {
      const address = server.address();
      if (typeof address !== "object" || address === null) {
        throw new Error("Fake upstream server is not listening");
      }
      return `http://127.0.0.1:${address.port}`;
    },
    getRequests() {
      return recordedRequests.map((request) => ({ ...request }));
    },
    getResponsesRequests() {
      return recordedRequests.filter((request) => request.method === "POST" && request.path === "/v1/responses");
    },
    getAbortedResponseCount() {
      return abortedResponseCount;
    },
    getActiveResponseCount() {
      return activeResponseCount;
    },
    async waitForResponsesRequestCount(count, timeoutMs = 20_000) {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        if (this.getResponsesRequests().length >= count) {
          return this.getResponsesRequests();
        }
        await delay(50);
      }
      throw new Error(`Timed out waiting for ${count} upstream /v1/responses requests`);
    },
    async waitForAbortedResponseCount(count, timeoutMs = 20_000) {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        if (abortedResponseCount >= count) {
          return abortedResponseCount;
        }
        await delay(50);
      }
      throw new Error(`Timed out waiting for ${count} aborted upstream responses`);
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function createMockAppServerSource() {
  return `
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const { URL } = require("node:url");

const INIT_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_INIT_DELAY_MS ?? "0", 10) || 0;
const APPROVAL_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_APPROVAL_DELAY_MS ?? "140", 10) || 140;
const COMPLETION_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_COMPLETION_DELAY_MS ?? "120", 10) || 120;
const INTERRUPT_DELAY_MS = Number.parseInt(process.env.CODEX_MOCK_INTERRUPT_DELAY_MS ?? "120", 10) || 120;
const REQUIRE_APPROVAL = process.env.CODEX_MOCK_REQUIRE_APPROVAL !== "0";

let threadCounter = 1;
let turnCounter = 1;
let requestCounter = 1;
let clientSocket = null;
let receiveBuffer = Buffer.alloc(0);
let fragmentedOpcode = null;
let fragmentedPayloads = [];

const threads = new Map();
const pendingServerRequests = new Map();
const pendingTurns = new Map();

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function nextId(prefix) {
  const id = requestCounter;
  requestCounter += 1;
  return \`\${prefix}-\${id}\`;
}

function createThread({ ephemeral = true } = {}) {
  const id = \`thread-\${threadCounter}\`;
  threadCounter += 1;
  const current = nowSeconds();
  const thread = {
    id,
    preview: "Mock desktop thread",
    name: "Mock desktop thread",
    modelProvider: "openai",
    cwd: process.cwd(),
    createdAt: current,
    updatedAt: current,
    status: { type: "idle" },
    ephemeral,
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

function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const length = payload.length;
  let headerLength = 2;
  if (length >= 126 && length < 65536) {
    headerLength += 2;
  } else if (length >= 65536) {
    headerLength += 8;
  }

  const frame = Buffer.alloc(headerLength + length);
  frame[0] = 0x80 | opcode;

  let offset = 2;
  if (length < 126) {
    frame[1] = length;
  } else if (length < 65536) {
    frame[1] = 126;
    frame.writeUInt16BE(length, offset);
    offset += 2;
  } else {
    frame[1] = 127;
    frame.writeBigUInt64BE(BigInt(length), offset);
    offset += 8;
  }

  payload.copy(frame, offset);
  return frame;
}

function sendFrame(opcode, payload) {
  if (!clientSocket || clientSocket.destroyed || !clientSocket.writable) {
    return;
  }
  clientSocket.write(encodeFrame(opcode, payload));
}

function writeJson(payload) {
  sendFrame(0x1, Buffer.from(JSON.stringify(payload), "utf8"));
}

function notify(method, params) {
  writeJson({ method, params });
}

function respondResult(id, result) {
  writeJson({ id, result });
}

function respondError(id, code, message) {
  writeJson({ id, error: { code, message } });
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

function rememberTimeout(turnId, timeout) {
  const state = pendingTurns.get(turnId);
  if (!state) {
    return;
  }
  state.timeouts.push(timeout);
}

function clearPendingTurn(turnId) {
  const state = pendingTurns.get(turnId);
  if (!state) {
    return;
  }
  for (const timeout of state.timeouts) {
    clearTimeout(timeout);
  }
  pendingTurns.delete(turnId);
}

function emitTurnItems(threadId, turnId, finalAssistantText) {
  notify("item/completed", {
    threadId,
    turnId,
    item: {
      id: "reasoning-1",
      type: "reasoning",
      summary: [],
      content: ["Analyzing runtime state..."],
    },
  });
  notify("item/completed", {
    threadId,
    turnId,
    item: {
      id: "command-1",
      type: "commandExecution",
      command: "git status",
      aggregatedOutput: "On branch mock-main\\nYour branch is up to date with 'origin/mock-main'.",
    },
  });
  notify("item/completed", {
    threadId,
    turnId,
    item: {
      id: "assistant-1",
      type: "agentMessage",
      text: finalAssistantText,
    },
  });
}

function completeTurn(threadId, turnId, status, assistantText) {
  const thread = threads.get(threadId);
  if (!thread) {
    return;
  }
  clearPendingTurn(turnId);
  thread.updatedAt = nowSeconds();
  thread.status = { type: "idle" };
  const turn = {
    id: turnId,
    status,
    error: null,
    items: [],
  };
  thread.turns = [...thread.turns, turn];
  emitTurnItems(threadId, turnId, assistantText);
  notify("turn/completed", {
    threadId,
    turn,
  });
}

function queueTurnFlow(threadId, turnId) {
  pendingTurns.set(turnId, { threadId, timeouts: [] });

  rememberTimeout(
    turnId,
    setTimeout(() => {
      notify("turn/started", {
        threadId,
        turn: {
          id: turnId,
          status: "inProgress",
          error: null,
          items: [],
        },
      });
    }, 20),
  );

  rememberTimeout(
    turnId,
    setTimeout(() => {
      notify("item/reasoning/textDelta", {
        threadId,
        turnId,
        itemId: "reasoning-1",
        delta: "Analyzing runtime state...",
      });
    }, 60),
  );

  rememberTimeout(
    turnId,
    setTimeout(() => {
      notify("item/agentMessage/delta", {
        threadId,
        turnId,
        itemId: "assistant-1",
        delta: "Running command in mock desktop flow.",
      });
    }, 90),
  );

  rememberTimeout(
    turnId,
    setTimeout(() => {
      notify("item/started", {
        threadId,
        turnId,
        item: {
          id: "command-1",
          type: "commandExecution",
          command: "git status",
          aggregatedOutput: "",
        },
      });
    }, 110),
  );

  if (REQUIRE_APPROVAL) {
    const approvalRequestId = nextId("approval");
    rememberTimeout(
      turnId,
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
            availableDecisions: ["cancel", "decline", "acceptForSession", "accept"],
          },
        };
        pendingServerRequests.set(approvalRequestId, { threadId, turnId, request: requestPayload });
        writeJson(requestPayload);
      }, APPROVAL_DELAY_MS),
    );
    return;
  }

  rememberTimeout(
    turnId,
    setTimeout(() => {
      completeTurn(threadId, turnId, "completed", "Completed mock desktop flow without approval.");
    }, 1_000 + COMPLETION_DELAY_MS),
  );
}

async function handleRequest(message) {
  const { id, method } = message;
  const params = message.params ?? {};

  if (method === "initialize") {
    if (INIT_DELAY_MS > 0) {
      await new Promise((resolve) => setTimeout(resolve, INIT_DELAY_MS));
    }
    respondResult(id, { userAgent: "mock-desktop-session-e2e" });
    return;
  }

  if (method === "thread/start") {
    const thread = createThread({ ephemeral: params.ephemeral !== false });
    respondResult(id, { thread: cloneThread(thread, false) });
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
      nextCursor: null,
      totalCount: data.length,
      hasMore: false,
    });
    return;
  }

  if (method === "thread/read") {
    try {
      const thread = ensureThread(params.threadId);
      respondResult(id, { thread: cloneThread(thread, true) });
    } catch (error) {
      respondError(id, -32004, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/resume") {
    try {
      const thread = ensureThread(params.threadId);
      respondResult(id, { thread: cloneThread(thread, true) });
    } catch (error) {
      respondError(id, -32005, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/fork") {
    try {
      const source = ensureThread(params.threadId);
      const forked = createThread({ ephemeral: source.ephemeral });
      forked.turns = [...source.turns];
      respondResult(id, { thread: cloneThread(forked, true) });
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

  if (method === "thread/name/set") {
    try {
      const thread = ensureThread(params.threadId);
      thread.name = params.name;
      thread.preview = params.name;
      respondResult(id, {});
      notify("thread/name/updated", {
        threadId: thread.id,
        threadName: thread.name,
      });
    } catch (error) {
      respondError(id, -32009, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "thread/compact/start") {
    respondResult(id, {});
    return;
  }

  if (method === "thread/rollback") {
    try {
      const thread = ensureThread(params.threadId);
      const count = Math.max(1, Number(params.numTurns) || 1);
      thread.turns = thread.turns.slice(0, Math.max(0, thread.turns.length - count));
      respondResult(id, { thread: cloneThread(thread, true) });
    } catch (error) {
      respondError(id, -32010, error instanceof Error ? error.message : String(error));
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
          status: "inProgress",
          error: null,
          items: [],
        },
      });
      queueTurnFlow(thread.id, turnId);
    } catch (error) {
      respondError(id, -32011, error instanceof Error ? error.message : String(error));
    }
    return;
  }

  if (method === "turn/interrupt") {
    respondResult(id, {});
    setTimeout(() => {
      completeTurn(params.threadId, params.turnId, "interrupted", "Interrupted mock desktop flow.");
    }, INTERRUPT_DELAY_MS);
    return;
  }

  if (method === "turn/steer") {
    respondResult(id, { turnId: params.expectedTurnId });
    return;
  }

  if (method === "model/list") {
    respondResult(id, {
      data: [
        {
          model: "openai:gpt-5-codex",
          displayName: "GPT-5 Codex",
          hidden: false,
          isDefault: true,
        },
        {
          model: "openai:gpt-4.1-mini",
          displayName: "GPT-4.1 mini",
          hidden: false,
          isDefault: false,
        },
      ],
      nextCursor: null,
      totalCount: 2,
      hasMore: false,
    });
    return;
  }

  if (method === "config/read") {
    respondResult(id, {
      config: {
        developer_instructions: "mock desktop settings",
      },
      origins: {},
      layers: null,
    });
    return;
  }

  if (method === "configRequirements/read") {
    respondResult(id, { requirements: null });
    return;
  }

  if (method === "config/batchWrite") {
    respondResult(id, {
      status: "updated",
      version: "mock-version-1",
      filePath: "C:/mock/config.toml",
      overriddenMetadata: null,
    });
    return;
  }

  if (method === "mcpServerStatus/list") {
    respondResult(id, { data: [], nextCursor: null });
    return;
  }

  if (method === "app/list") {
    respondResult(id, { data: [], nextCursor: null });
    return;
  }

  if (method === "skills/list") {
    respondResult(id, { data: [] });
    return;
  }

  if (method === "account/read") {
    respondResult(id, { account: null, requiresOpenaiAuth: false });
    return;
  }

  if (method === "account/rateLimits/read") {
    respondResult(id, { rateLimits: null, rateLimitsByLimitId: {} });
    return;
  }

  if (method === "getAuthStatus") {
    respondResult(id, {
      authMethod: "chatgptAuthTokens",
      authToken: "mock-auth-token",
    });
    return;
  }

  if (method === "command/exec") {
    respondResult(id, { exitCode: 0, stdout: "", stderr: "" });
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

  if (!pendingTurns.has(pending.turnId)) {
    return;
  }

  setTimeout(() => {
    completeTurn(
      pending.threadId,
      pending.turnId,
      "completed",
      "Completed mock desktop flow after approval.",
    );
  }, COMPLETION_DELAY_MS);
}

function handleClientMessage(message) {
  if (!message || typeof message !== "object") {
    return;
  }

  if (Object.prototype.hasOwnProperty.call(message, "id") && !Object.prototype.hasOwnProperty.call(message, "method")) {
    void handleServerResponse(message);
    return;
  }

  if (Object.prototype.hasOwnProperty.call(message, "method") && !Object.prototype.hasOwnProperty.call(message, "id")) {
    return;
  }

  if (!Object.prototype.hasOwnProperty.call(message, "id") || typeof message.method !== "string") {
    return;
  }

  void handleRequest(message);
}

function dispatchTextMessage(buffer) {
  const message = parseJsonSafe(buffer.toString("utf8"));
  handleClientMessage(message);
}

function handleMessageFrame(opcode, payload) {
  if (opcode === 0x8) {
    sendFrame(0x8, payload);
    clientSocket?.end();
    return;
  }

  if (opcode === 0x9) {
    sendFrame(0xA, payload);
    return;
  }

  if (opcode === 0xA) {
    return;
  }

  if (opcode === 0x1) {
    dispatchTextMessage(payload);
  }
}

function consumeFrames(chunk) {
  receiveBuffer = Buffer.concat([receiveBuffer, chunk]);

  while (receiveBuffer.length >= 2) {
    const source = receiveBuffer;
    const firstByte = source[0];
    const secondByte = source[1];
    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0F;
    const masked = (secondByte & 0x80) !== 0;

    let offset = 2;
    let payloadLength = secondByte & 0x7F;
    if (payloadLength === 126) {
      if (source.length < offset + 2) {
        return;
      }
      payloadLength = source.readUInt16BE(offset);
      offset += 2;
    } else if (payloadLength === 127) {
      if (source.length < offset + 8) {
        return;
      }
      const length64 = source.readBigUInt64BE(offset);
      if (length64 > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error("Mock app-server received websocket payload that is too large");
      }
      payloadLength = Number(length64);
      offset += 8;
    }

    let maskingKey = null;
    if (masked) {
      if (source.length < offset + 4) {
        return;
      }
      maskingKey = source.subarray(offset, offset + 4);
      offset += 4;
    }

    if (source.length < offset + payloadLength) {
      return;
    }

    const payload = Buffer.from(source.subarray(offset, offset + payloadLength));
    receiveBuffer = source.subarray(offset + payloadLength);

    if (maskingKey) {
      for (let index = 0; index < payload.length; index += 1) {
        payload[index] ^= maskingKey[index % 4];
      }
    }

    if (!fin) {
      if (opcode !== 0x0) {
        fragmentedOpcode = opcode;
      }
      fragmentedPayloads.push(payload);
      continue;
    }

    if (opcode === 0x0) {
      if (fragmentedOpcode === null) {
        continue;
      }
      fragmentedPayloads.push(payload);
      const combined = Buffer.concat(fragmentedPayloads);
      const completeOpcode = fragmentedOpcode;
      fragmentedOpcode = null;
      fragmentedPayloads = [];
      handleMessageFrame(completeOpcode, combined);
      continue;
    }

    if (fragmentedOpcode !== null) {
      fragmentedPayloads.push(payload);
      const combined = Buffer.concat(fragmentedPayloads);
      const completeOpcode = fragmentedOpcode;
      fragmentedOpcode = null;
      fragmentedPayloads = [];
      handleMessageFrame(completeOpcode, combined);
      continue;
    }

    handleMessageFrame(opcode, payload);
  }
}

function startWebSocketServer() {
  const listenIndex = process.argv.indexOf("--listen");
  if (listenIndex < 0 || listenIndex + 1 >= process.argv.length) {
    throw new Error("Mock app-server requires --listen ws://127.0.0.1:PORT");
  }

  const listenUrl = new URL(process.argv[listenIndex + 1]);
  if (listenUrl.protocol !== "ws:") {
    throw new Error(\`Unsupported mock app-server listen URL: \${listenUrl.toString()}\`);
  }

  const server = createServer();
  server.on("upgrade", (request, socket) => {
    const key = request.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.destroy();
      return;
    }

    const accept = createHash("sha1")
      .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11", "utf8")
      .digest("base64");

    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        \`Sec-WebSocket-Accept: \${accept}\`,
        "",
        "",
      ].join("\\r\\n"),
    );

    if (clientSocket && clientSocket !== socket) {
      clientSocket.destroy();
    }

    clientSocket = socket;
    receiveBuffer = Buffer.alloc(0);
    fragmentedOpcode = null;
    fragmentedPayloads = [];

    socket.on("data", (chunk) => {
      try {
        consumeFrames(chunk);
      } catch (error) {
        console.error(error instanceof Error ? error.stack ?? error.message : String(error));
        socket.destroy();
      }
    });

    socket.on("close", () => {
      if (clientSocket === socket) {
        clientSocket = null;
      }
      receiveBuffer = Buffer.alloc(0);
      fragmentedOpcode = null;
      fragmentedPayloads = [];
    });

    socket.on("error", () => {
      if (clientSocket === socket) {
        clientSocket = null;
      }
    });
  });

  server.listen(Number.parseInt(listenUrl.port, 10), listenUrl.hostname);
}

startWebSocketServer();
`;
}

async function ensureMockAppServer(workspaceRoot) {
  const scriptPath = path.join(workspaceRoot, "app-server");
  await writeFile(scriptPath, createMockAppServerSource(), "utf8");
  return scriptPath;
}

export async function launchMockDesktop(options = {}) {
  if (!existsSync(DIST_MAIN_ENTRY)) {
    throw new Error(`Desktop dist entry not found: ${DIST_MAIN_ENTRY}. Run "pnpm build" in desktop first.`);
  }

  const { tempRoot, workspaceRoot, runtimeRoot, codexHomeRoot } = await createTempDesktopRuntime();
  await ensureMockAppServer(workspaceRoot);
  const appServerCodexHome = options.env?.CODEX_HOME ?? codexHomeRoot;
  const desktopStateHome = options.env?.CODEX_DESKTOP_HOME ?? appServerCodexHome;

  const env = {
    ...process.env,
    CODEX_DESKTOP_DEV_HEARTBEAT_WATCHDOG: "0",
    CODEX_DESKTOP_SINGLE_INSTANCE: "0",
    CODEX_CLI_PATH: process.execPath,
    CODEX_FULL_RUNTIME_DIR: runtimeRoot,
    CODEX_HOME: appServerCodexHome,
    CODEX_DESKTOP_HOME: desktopStateHome,
    CODEX_MOCK_INIT_DELAY_MS: String(options.initDelayMs ?? 0),
    CODEX_MOCK_APPROVAL_DELAY_MS: String(options.approvalDelayMs ?? 140),
    CODEX_MOCK_COMPLETION_DELAY_MS: String(options.completionDelayMs ?? 120),
    CODEX_MOCK_INTERRUPT_DELAY_MS: String(options.interruptDelayMs ?? 120),
    CODEX_MOCK_REQUIRE_APPROVAL: options.requireApproval === false ? "0" : "1",
    ...(options.env ?? {}),
  };
  const { electronApp, page } = await launchElectronDesktop({
    workspaceRoot,
    runtimeRoot,
    env,
    viewport: options.viewport,
  });

  async function close() {
    await Promise.race([
      electronApp.close().catch(() => {}),
      delay(8_000),
    ]);
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }

  return {
    electronApp,
    page,
    tempRoot,
    runtimeRoot,
    codexHomeRoot,
    workspaceRoot,
    close,
  };
}

export async function launchRealBackendDesktop(options = {}) {
  if (!existsSync(DIST_MAIN_ENTRY)) {
    throw new Error(`Desktop dist entry not found: ${DIST_MAIN_ENTRY}. Run "pnpm build" in desktop first.`);
  }
  if (!existsSync(CODEX_BINARY_PATH)) {
    throw new Error(`Real codex binary not found: ${CODEX_BINARY_PATH}`);
  }

  const { tempRoot, workspaceRoot, runtimeRoot, codexHomeRoot } = await createTempDesktopRuntime();
  const upstream = await startFakeOpenAiResponsesServer(options.upstream ?? {});
  const appServerCodexHome = options.env?.CODEX_HOME ?? codexHomeRoot;
  const desktopStateHome = options.env?.CODEX_DESKTOP_HOME ?? appServerCodexHome;

  const env = {
    ...process.env,
    CODEX_DESKTOP_DEV_HEARTBEAT_WATCHDOG: "0",
    CODEX_DESKTOP_SINGLE_INSTANCE: "0",
    CODEX_CLI_PATH: CODEX_BINARY_PATH,
    CODEX_FULL_RUNTIME_DIR: runtimeRoot,
    CODEX_HOME: appServerCodexHome,
    CODEX_DESKTOP_HOME: desktopStateHome,
    OPENAI_API_KEY: "test-openai-key",
    OPENAI_BASE_URL: `${upstream.url}/v1`,
    ...(options.env ?? {}),
  };

  const { electronApp, page } = await launchElectronDesktop({
    workspaceRoot,
    runtimeRoot,
    env,
    viewport: options.viewport,
  });

  async function close() {
    await Promise.race([
      electronApp.close().catch(() => {}),
      delay(12_000),
    ]);
    await upstream.close().catch(() => {});
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }

  return {
    electronApp,
    page,
    tempRoot,
    runtimeRoot,
    workspaceRoot,
    getUpstreamRequests() {
      return upstream.getRequests();
    },
    getResponsesRequests() {
      return upstream.getResponsesRequests();
    },
    getAbortedUpstreamResponseCount() {
      return upstream.getAbortedResponseCount();
    },
    waitForResponsesRequestCount(count, timeoutMs) {
      return upstream.waitForResponsesRequestCount(count, timeoutMs);
    },
    waitForAbortedUpstreamResponseCount(count, timeoutMs) {
      return upstream.waitForAbortedResponseCount(count, timeoutMs);
    },
    close,
  };
}

export {
  createAssistantMessageEvent,
  createCompletedAssistantSequence,
  createFunctionCallSequence,
};
