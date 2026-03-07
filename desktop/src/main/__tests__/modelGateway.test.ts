// @vitest-environment node
import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createModelGatewayServer } from "../modelGateway";
import type { ModelGatewayServer } from "../modelGateway";

const SESSION_ID = "sess_model_gateway_test";
const TEMP_VENDOR_ENV_KEYS = [
  "OPENAI_BASE_URL",
  "OPENAI_API_KEY",
  "CODEX_CHATGPT_BASE_URL",
  "CODEX_VENDOR_DEEPSEEK_ANTHROPIC_BASE_URL",
  "CODEX_VENDOR_DEEPSEEK_ANTHROPIC_API_KEY",
  "CODEX_VENDOR_DEEPSEEK_ANTHROPIC_VERSION",
  "CODEX_VENDOR_DEEPSEEK_BASE_URL",
  "CODEX_VENDOR_DEEPSEEK_API_KEY",
  "CODEX_VENDOR_GLM_ANTHROPIC_BASE_URL",
  "CODEX_VENDOR_GLM_ANTHROPIC_API_KEY",
  "CODEX_VENDOR_GLM_ANTHROPIC_VERSION",
  "CODEX_VENDOR_GLM_BASE_URL",
  "CODEX_VENDOR_GLM_API_KEY",
  "CODEX_VENDOR_QWEN_BASE_URL",
  "CODEX_VENDOR_QWEN_API_KEY",
] as const;

let activeGateway: ModelGatewayServer | null = null;
let activeAnthropicMock: {
  url: string;
  requests: Array<{ headers: Record<string, string>; body: Record<string, unknown> }>;
  stop(): Promise<void>;
} | null = null;
let activeOpenAiMock: {
  url: string;
  requests: Array<{ path: string; headers: Record<string, string>; body: Record<string, unknown> }>;
  stop(): Promise<void>;
} | null = null;
let activeImageMock: {
  url: string;
  requests: string[];
  stop(): Promise<void>;
} | null = null;

afterEach(async () => {
  if (activeGateway) {
    await activeGateway.stop();
    activeGateway = null;
  }
  if (activeAnthropicMock) {
    await activeAnthropicMock.stop();
    activeAnthropicMock = null;
  }
  if (activeOpenAiMock) {
    await activeOpenAiMock.stop();
    activeOpenAiMock = null;
  }
  if (activeImageMock) {
    await activeImageMock.stop();
    activeImageMock = null;
  }
  for (const key of TEMP_VENDOR_ENV_KEYS) {
    delete process.env[key];
  }
});

async function startGateway(options?: {
  anthropicBaseUrl?: string;
  openaiBaseUrl?: string;
  chatgptOpenAiBaseUrl?: string;
  models?: Array<{
    id: string;
    supportsTools: boolean;
    displayName?: string;
    priority?: number;
  }>;
}): Promise<ModelGatewayServer> {
  const openaiUpstream = options?.openaiBaseUrl
    ? {
        url: options.openaiBaseUrl,
        requests: [] as Array<{ path: string; headers: Record<string, string>; body: Record<string, unknown> }>,
        stop: async () => {},
      }
    : await startOpenAiMock([]);
  const gateway = createModelGatewayServer({
    models: options?.models ?? [
      {
        id: "openai:gpt-5",
        supportsTools: true,
        displayName: "OpenAI GPT-5",
        priority: 1,
      },
      {
        id: "openai:gpt-4o-mini",
        supportsTools: false,
      },
      {
        id: "anthropic:claude-sonnet-4-5",
        supportsTools: true,
        displayName: "Claude Sonnet 4.5",
        priority: 2,
      },
    ],
    openai: {
      apiKey: "test-openai-key",
      baseUrl: openaiUpstream.url,
      chatgptBaseUrl: options?.chatgptOpenAiBaseUrl,
    },
    anthropic: {
      apiKey: "test-anthropic-key",
      baseUrl: options?.anthropicBaseUrl,
      version: "2023-06-01",
    },
  });
  await gateway.start();
  activeGateway = gateway;
  return gateway;
}

async function startAnthropicMock(
  responses: Array<{ status?: number; body: Record<string, unknown> }>,
) {
  const queue = [...responses];
  const requests: Array<{ headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/messages") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(raw) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers[name] = value;
      } else if (Array.isArray(value) && value[0]) {
        headers[name] = value[0];
      }
    }
    requests.push({ headers, body });

    const next = queue.shift() ?? {
      status: 200,
      body: { id: "msg_default", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 1, output_tokens: 1 } },
    };
    res.statusCode = next.status ?? 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify(next.body));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("Failed to start anthropic mock server");
  }

  const mock = {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
  activeAnthropicMock = mock;
  return mock;
}

async function startOpenAiMock(
  responses: Array<{ status?: number; body: Record<string, unknown> }>,
  options?: { path?: string },
) {
  const queue = [...responses];
  const requests: Array<{ path: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const expectedPath = options?.path ?? "/v1/responses";
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(raw) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers[name] = value;
      } else if (Array.isArray(value) && value[0]) {
        headers[name] = value[0];
      }
    }
    requests.push({ path: req.url ?? "", headers, body });

    if (req.url !== expectedPath) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }

    const next = queue.shift() ?? {
      status: 200,
      body: {
        id: "resp_openai_default",
        object: "response",
        model: body.model ?? "gpt-5",
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text: "openai ok" }],
          },
        ],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      },
    };
    res.statusCode = next.status ?? 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify(next.body));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("Failed to start openai mock server");
  }

  const mock = {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
  activeOpenAiMock = mock;
  return mock;
}

async function startOpenAiToolEchoMock(options?: { stream?: boolean }) {
  const requests: Array<{ path: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(raw) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers[name] = value;
      } else if (Array.isArray(value) && value[0]) {
        headers[name] = value[0];
      }
    }
    requests.push({ path: req.url ?? "", headers, body });

    if (req.url !== "/v1/responses") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }

    const tools = Array.isArray(body.tools) ? body.tools : [];
    const firstTool = (tools[0] ?? {}) as Record<string, unknown>;
    const toolName = typeof firstTool.name === "string" ? firstTool.name : "tool_missing";

    if (options?.stream) {
      res.statusCode = 200;
      res.setHeader("content-type", "text/event-stream; charset=utf-8");
      res.write(`event: response.created\n`);
      res.write(`data: ${JSON.stringify({ type: "response.created", response: { id: "resp_stream_tool" } })}\n\n`);
      res.write(`event: response.output_item.done\n`);
      res.write(
        `data: ${JSON.stringify({
          type: "response.output_item.done",
          item: {
            type: "function_call",
            call_id: "call_stream_tool",
            name: toolName,
            arguments: "{}",
          },
        })}\n\n`,
      );
      res.write(`event: response.done\n`);
      res.write(
        `data: ${JSON.stringify({
          type: "response.done",
          response: { id: "resp_stream_tool", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } },
        })}\n\n`,
      );
      res.end();
      return;
    }

    res.statusCode = 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        id: "resp_tool_echo",
        object: "response",
        model: body.model ?? "gpt-5",
        status: "completed",
        output: [
          {
            type: "function_call",
            call_id: "call_tool_echo",
            name: toolName,
            arguments: "{}",
          },
        ],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      }),
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("Failed to start openai tool echo mock server");
  }

  const mock = {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
  activeOpenAiMock = mock;
  return mock;
}

async function startImageMock(options?: { contentType?: string; bytes?: Buffer }) {
  const requests: string[] = [];
  const contentType = options?.contentType ?? "image/png";
  const bytes =
    options?.bytes ??
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2l0AAAAASUVORK5CYII=",
      "base64",
    );
  const server = createServer((req, res) => {
    requests.push(req.url ?? "/");
    if (req.method !== "GET" || req.url !== "/img.png") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    res.statusCode = 200;
    res.setHeader("content-type", contentType);
    res.setHeader("content-length", String(bytes.length));
    res.end(bytes);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("Failed to start image mock server");
  }

  const mock = {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
  activeImageMock = mock;
  return mock;
}

async function startAnthropicStreamMock(events: Array<{ event: string; data: Record<string, unknown> }>) {
  const sent: Array<{ headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/messages") {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(raw) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers[name] = value;
      } else if (Array.isArray(value) && value[0]) {
        headers[name] = value[0];
      }
    }
    sent.push({ headers, body });

    res.statusCode = 200;
    res.setHeader("content-type", "text/event-stream; charset=utf-8");
    for (const ev of events) {
      res.write(`event: ${ev.event}\n`);
      res.write(`data: ${JSON.stringify(ev.data)}\n\n`);
    }
    res.end();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("Failed to start anthropic stream mock server");
  }

  const mock = {
    url: `http://127.0.0.1:${address.port}`,
    requests: sent,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    },
  };
  activeAnthropicMock = mock;
  return mock;
}

type ResponseOutputItem =
  | {
      type: "function_call";
      call_id: string;
      name: string;
      arguments: string;
    }
  | {
      type: "message";
      role: string;
      content: Array<{ type: string; text: string }>;
    };

interface ResponsePayload {
  id: string;
  status: string;
  model: string;
  output: ResponseOutputItem[];
}

function userInput() {
  return [
    {
      type: "message",
      role: "user",
      content: [{ type: "input_text", text: "hello" }],
    },
  ];
}

async function postResponses(
  gateway: ModelGatewayServer,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return fetch(`${gateway.url}/v1/responses`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      stream: false,
      ...body,
    }),
  });
}

function parseSsePayloads(raw: string): Array<Record<string, unknown>> {
  const blocks = raw.split(/\n\n/).map((block) => block.trim()).filter(Boolean);
  const payloads: Array<Record<string, unknown>> = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const dataLines = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trimStart());
    if (dataLines.length === 0) {
      continue;
    }
    payloads.push(JSON.parse(dataLines.join("\n")) as Record<string, unknown>);
  }
  return payloads;
}

describe("model gateway integration", () => {
  it("/v1/models returns codex-compatible ModelsResponse and filters no-tools models", async () => {
    const gateway = await startGateway();

    const response = await fetch(`${gateway.url}/v1/models`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      models: Array<{ slug: string; shell_type: string; truncation_policy: { mode: string } }>;
    };
    const slugs = body.models.map((model) => model.slug);

    expect(slugs).toEqual(["openai:gpt-5", "anthropic:claude-sonnet-4-5"]);
    expect(body.models.every((model) => model.shell_type === "shell_command")).toBe(true);
    expect(body.models.every((model) => model.truncation_policy.mode === "bytes")).toBe(true);
  });

  it("/v1/responses normal path returns assistant message without fallback", async () => {
    const gateway = await startGateway();

    const response = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as ResponsePayload;

    expect(payload.status).toBe("completed");
    expect(payload.model).toBe("openai:gpt-5");
    expect(payload.output).toHaveLength(1);
    expect(payload.output[0]).toMatchObject({
      type: "message",
      role: "assistant",
    });
    expect(response.headers.get("openai-model")).toBeNull();
    expect(response.headers.get("x-openai-model")).toBeNull();
  });

  it("accepts legacy raw OpenAI model ids and routes them through the OpenAI adapter", async () => {
    const gateway = await startGateway();

    const response = await postResponses(
      gateway,
      {
        model: "gpt-5.3-codex",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as ResponsePayload;

    expect(payload.model).toBe("gpt-5.3-codex");
    expect(payload.output[0]).toMatchObject({
      type: "message",
      role: "assistant",
    });
    expect(activeOpenAiMock?.requests).toHaveLength(1);
    expect(activeOpenAiMock?.requests[0]?.body.model).toBe("gpt-5.3-codex");
  });

  it("reloadFromEnv rebinds openai adapter config without restarting gateway", async () => {
    const openaiUpstreamA = await startOpenAiMock([]);
    process.env.OPENAI_BASE_URL = openaiUpstreamA.url;
    process.env.OPENAI_API_KEY = "openai-key-a";

    const gateway = createModelGatewayServer({
      models: [{ id: "openai:gpt-5", supportsTools: true, priority: 1 }],
    });
    await gateway.start();
    activeGateway = gateway;

    const responseA = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    expect(responseA.status).toBe(200);
    expect(openaiUpstreamA.requests).toHaveLength(1);
    expect(openaiUpstreamA.requests[0]?.headers.authorization).toBe("Bearer openai-key-a");

    const stablePort = gateway.port;
    const stableUrl = gateway.url;

    const openaiUpstreamB = await startOpenAiMock([]);
    process.env.OPENAI_BASE_URL = openaiUpstreamB.url;
    process.env.OPENAI_API_KEY = "openai-key-b";
    gateway.reloadFromEnv();

    const responseB = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    expect(responseB.status).toBe(200);
    expect(gateway.port).toBe(stablePort);
    expect(gateway.url).toBe(stableUrl);
    expect(openaiUpstreamB.requests).toHaveLength(1);
    expect(openaiUpstreamB.requests[0]?.headers.authorization).toBe("Bearer openai-key-b");

    await openaiUpstreamA.stop();
    activeOpenAiMock = openaiUpstreamB;
  });

  it("forwards app-server OpenAI auth headers without requiring OPENAI_API_KEY", async () => {
    delete process.env.OPENAI_API_KEY;
    const openaiUpstream = await startOpenAiMock([], { path: "/backend-api/codex/responses" });

    const chatgptBaseRoot = openaiUpstream.url.replace(/\/v1$/, "");
    const gateway = await startGateway({
      chatgptOpenAiBaseUrl: `${chatgptBaseRoot}/backend-api/codex`,
      models: [{ id: "openai:gpt-5", supportsTools: true, priority: 1 }],
    });

    const response = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        store: false,
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
        authorization: "Bearer desktop-chatgpt-token",
        "chatgpt-account-id": "account_from_login",
        originator: "codex_desktop",
      },
    );

    expect(response.status).toBe(200);
    expect(openaiUpstream.requests).toHaveLength(1);
    expect(openaiUpstream.requests[0]?.path).toBe("/backend-api/codex/responses");
    expect(openaiUpstream.requests[0]?.headers.authorization).toBe("Bearer desktop-chatgpt-token");
    expect(openaiUpstream.requests[0]?.headers["chatgpt-account-id"]).toBe("account_from_login");
    expect(openaiUpstream.requests[0]?.headers.originator).toBe("codex_desktop");
    expect(openaiUpstream.requests[0]?.headers.session_id).toBe(SESSION_ID);
    expect(openaiUpstream.requests[0]?.body.store).toBe(false);
  });

  it("sanitizes invalid OpenAI tool names upstream and restores original name in unary responses", async () => {
    const openaiUpstream = await startOpenAiToolEchoMock();
    const gateway = await startGateway({
      openaiBaseUrl: openaiUpstream.url,
      models: [{ id: "openai:gpt-5", supportsTools: true, priority: 1 }],
    });

    const response = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        input: userInput(),
        tools: [
          {
            type: "function",
            name: "dash/search.docs",
            description: "Search docs",
            parameters: { type: "object", properties: {} },
          },
        ],
      },
      { session_id: SESSION_ID },
    );

    expect(response.status).toBe(200);
    expect(openaiUpstream.requests).toHaveLength(1);
    const upstreamTools = openaiUpstream.requests[0]?.body.tools as Array<Record<string, unknown>> | undefined;
    expect(upstreamTools?.[0]).toMatchObject({
      name: expect.stringMatching(/^tool_[a-z0-9_]+$/),
    });
    const payload = (await response.json()) as ResponsePayload;
    expect(payload.output[0]).toMatchObject({
      type: "function_call",
      name: "dash/search.docs",
    });
  });

  it("sanitizes invalid OpenAI tool names upstream and restores original name in streamed responses", async () => {
    const openaiUpstream = await startOpenAiToolEchoMock({ stream: true });
    const gateway = await startGateway({
      openaiBaseUrl: openaiUpstream.url,
      models: [{ id: "openai:gpt-5", supportsTools: true, priority: 1 }],
    });

    const response = await fetch(`${gateway.url}/v1/responses`, {
      method: "POST",
      headers: { "content-type": "application/json", session_id: SESSION_ID },
      body: JSON.stringify({
        model: "openai:gpt-5",
        stream: true,
        input: userInput(),
        tools: [
          {
            type: "function",
            name: "dash/search.docs",
            description: "Search docs",
            parameters: { type: "object", properties: {} },
          },
        ],
      }),
    });

    expect(response.status).toBe(200);
    expect(openaiUpstream.requests).toHaveLength(1);
    const upstreamTools = openaiUpstream.requests[0]?.body.tools as Array<Record<string, unknown>> | undefined;
    expect(upstreamTools?.[0]).toMatchObject({
      name: expect.stringMatching(/^tool_[a-z0-9_]+$/),
    });

    const raw = await response.text();
    const payloads = parseSsePayloads(raw);
    const toolCallEvent = payloads.find((payload) => payload.type === "response.output_item.done") as {
      item?: { name?: string; type?: string };
    };
    expect(toolCallEvent?.item?.type).toBe("function_call");
    expect(toolCallEvent?.item?.name).toBe("dash/search.docs");
  });

  it("fallback emits request_user_input function_call and marks done", async () => {
    const gateway = await startGateway();

    const response = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as ResponsePayload;

    expect(payload.status).toBe("completed");
    expect(payload.model).toBe("openai:gpt-4o-mini");
    expect(payload.output).toHaveLength(1);
    expect(payload.output[0]).toMatchObject({
      type: "function_call",
      name: "request_user_input",
    });
    expect(response.headers.get("x-codex-turn-state")).toBeTruthy();
  });

  it("approved function_call_output continues same turn with fallback model", async () => {
    const gateway = await startGateway();

    const first = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    const firstPayload = (await first.json()) as ResponsePayload;
    const firstOutput = firstPayload.output[0];
    expect(firstOutput.type).toBe("function_call");
    const callId = firstOutput.type === "function_call" ? firstOutput.call_id : "";
    const turnState = first.headers.get("x-codex-turn-state");
    expect(turnState).toBeTruthy();

    const second = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: [
          {
            type: "function_call_output",
            call_id: callId,
            output: { approved: true },
          },
        ],
      },
      {
        session_id: SESSION_ID,
        "x-codex-turn-state": String(turnState),
      },
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as ResponsePayload;

    expect(secondPayload.model).toBe("openai:gpt-5");
    expect(secondPayload.output[0]).toMatchObject({
      type: "message",
      role: "assistant",
    });
    const message = secondPayload.output[0];
    if (message.type === "message") {
      expect(message.content[0]?.text).toContain("openai ok");
    }
  });

  it("rejected function_call_output aborts current turn", async () => {
    const gateway = await startGateway();

    const first = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    const firstPayload = (await first.json()) as ResponsePayload;
    const firstOutput = firstPayload.output[0];
    const callId = firstOutput.type === "function_call" ? firstOutput.call_id : "";
    const turnState = first.headers.get("x-codex-turn-state");
    expect(turnState).toBeTruthy();

    const second = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: [
          {
            type: "function_call_output",
            call_id: callId,
            output: { approved: false },
          },
        ],
      },
      {
        session_id: SESSION_ID,
        "x-codex-turn-state": String(turnState),
      },
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as ResponsePayload;

    expect(secondPayload.model).toBe("openai:gpt-4o-mini");
    const message = secondPayload.output[0];
    expect(message).toMatchObject({
      type: "message",
      role: "assistant",
    });
    if (message.type === "message") {
      expect(message.content[0]?.text).toContain("Fallback rejected");
    }
  });

  it("enforces fail-closed when pending fallback is not answered", async () => {
    const gateway = await startGateway();

    const first = await postResponses(
      gateway,
      {
        model: "openai:gpt-4o-mini",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
      },
    );
    const turnState = first.headers.get("x-codex-turn-state");
    expect(turnState).toBeTruthy();

    const second = await postResponses(
      gateway,
      {
        model: "openai:gpt-5",
        input: userInput(),
      },
      {
        session_id: SESSION_ID,
        "x-codex-turn-state": String(turnState),
      },
    );
    expect(second.status).toBe(409);
    const error = (await second.json()) as { error: string };
    expect(error.error).toContain("Pending fallback confirmation required");
  });

  it("anthropic adapter sends real upstream request and maps text output", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_1",
          content: [{ type: "text", text: "hello from claude" }],
          usage: { input_tokens: 11, output_tokens: 7 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const response = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        instructions: "be concise",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as ResponsePayload;
    expect(payload.model).toBe("anthropic:claude-sonnet-4-5");
    expect(payload.output[0]).toMatchObject({
      type: "message",
      role: "assistant",
    });
    if (payload.output[0]?.type === "message") {
      expect(payload.output[0].content[0]?.text).toBe("hello from claude");
    }

    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0].headers["x-api-key"]).toBe("test-anthropic-key");
    expect(upstream.requests[0].headers["anthropic-version"]).toBe("2023-06-01");
    expect(upstream.requests[0].body.model).toBe("claude-sonnet-4-5");
    expect(upstream.requests[0].body.system).toBe("be concise");
  });

  it("anthropic adapter fetches http(s) input_image and forwards as base64 image content", async () => {
    const imageMock = await startImageMock();
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_with_image",
          content: [{ type: "text", text: "image received" }],
          usage: { input_tokens: 12, output_tokens: 4 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const response = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        input: [
          {
            type: "message",
            role: "user",
            content: [
              { type: "input_text", text: "describe this image" },
              { type: "input_image", image_url: `${imageMock.url}/img.png` },
            ],
          },
        ],
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(200);

    const upstreamBody = upstream.requests[0].body;
    const messages = upstreamBody.messages as Array<Record<string, unknown>>;
    const content = messages[0].content as Array<Record<string, unknown>>;
    expect(content[1].type).toBe("image");
    const source = content[1].source as Record<string, unknown>;
    expect(source.type).toBe("base64");
    expect(source.media_type).toBe("image/png");
    expect(typeof source.data).toBe("string");
    expect((source.data as string).length).toBeGreaterThan(10);
    expect(imageMock.requests).toContain("/img.png");
  });

  it("anthropic adapter accepts input_image.image_url as object with url", async () => {
    const imageMock = await startImageMock();
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_with_image_obj",
          content: [{ type: "text", text: "ok" }],
          usage: { input_tokens: 6, output_tokens: 2 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const response = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        input: [
          {
            type: "message",
            role: "user",
            content: [{ type: "input_image", image_url: { url: `${imageMock.url}/img.png` } }],
          },
        ],
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(200);
    const messages = upstream.requests[0].body.messages as Array<Record<string, unknown>>;
    const content = messages[0].content as Array<Record<string, unknown>>;
    const source = (content[0].source ?? {}) as Record<string, unknown>;
    expect(content[0].type).toBe("image");
    expect(source.media_type).toBe("image/png");
  });

  it("anthropic tool_use maps to function_call and function_call_output maps to tool_result", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_tool_1",
          content: [
            {
              type: "tool_use",
              id: "call_123",
              name: "shell_command",
              input: { command: "ls -la" },
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      },
      {
        body: {
          id: "msg_tool_2",
          content: [{ type: "text", text: "tool done" }],
          usage: { input_tokens: 6, output_tokens: 3 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const first = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        tools: [
          {
            type: "function",
            name: "shell_command",
            description: "run shell command",
            parameters: { type: "object", properties: { command: { type: "string" } } },
          },
        ],
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as ResponsePayload;
    expect(firstPayload.output[0]).toMatchObject({
      type: "function_call",
      call_id: "call_123",
      name: "shell_command",
    });

    const second = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        input: [
          {
            type: "function_call_output",
            call_id: "call_123",
            output: { ok: true, stdout: "done" },
          },
        ],
      },
      { session_id: SESSION_ID },
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as ResponsePayload;
    expect(secondPayload.output[0]).toMatchObject({
      type: "message",
      role: "assistant",
    });

    expect(upstream.requests).toHaveLength(2);
    const secondUpstream = upstream.requests[1].body;
    const secondMessages = secondUpstream.messages as Array<Record<string, unknown>>;
    expect(Array.isArray(secondMessages)).toBe(true);
    const firstMessage = secondMessages[0] as Record<string, unknown>;
    const content = firstMessage.content as Array<Record<string, unknown>>;
    expect(content[0].type).toBe("tool_result");
    expect(content[0].tool_use_id).toBe("call_123");
  });

  it("anthropic fallback approval calls target model upstream", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_fallback_1",
          content: [{ type: "text", text: "fallback executed" }],
          usage: { input_tokens: 4, output_tokens: 2 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const first = await postResponses(
      gateway,
      {
        model: "anthropic:claude-3-5-haiku",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    const firstPayload = (await first.json()) as ResponsePayload;
    const firstOutput = firstPayload.output[0];
    expect(firstOutput.type).toBe("function_call");
    const callId = firstOutput.type === "function_call" ? firstOutput.call_id : "";
    const turnState = first.headers.get("x-codex-turn-state");
    expect(turnState).toBeTruthy();

    const second = await postResponses(
      gateway,
      {
        model: "anthropic:claude-3-5-haiku",
        input: [{ type: "function_call_output", call_id: callId, output: { approved: true } }],
      },
      {
        session_id: SESSION_ID,
        "x-codex-turn-state": String(turnState),
      },
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as ResponsePayload;
    expect(secondPayload.model).toBe("anthropic:claude-sonnet-4-5");
    if (secondPayload.output[0]?.type === "message") {
      expect(secondPayload.output[0].content[0]?.text).toBe("fallback executed");
    }

    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0].body.model).toBe("claude-sonnet-4-5");
  });

  it("deepseek vendor routes through anthropic-compatible /v1/messages adapter", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_deepseek_1",
          content: [{ type: "text", text: "deepseek anthropic ok" }],
          usage: { input_tokens: 5, output_tokens: 4 },
        },
      },
    ]);
    process.env.CODEX_VENDOR_DEEPSEEK_ANTHROPIC_BASE_URL = upstream.url;
    process.env.CODEX_VENDOR_DEEPSEEK_ANTHROPIC_API_KEY = "deepseek-key";

    const gateway = await startGateway({
      models: [
        { id: "deepseek:deepseek-chat", supportsTools: true, displayName: "DeepSeek Chat", priority: 1 },
      ],
    });

    const response = await postResponses(
      gateway,
      {
        model: "deepseek:deepseek-chat",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(200);
    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0].body.model).toBe("deepseek-chat");
    expect(upstream.requests[0].headers["x-api-key"]).toBe("deepseek-key");
  });

  it("glm vendor routes through anthropic-compatible /v1/messages adapter", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_glm_1",
          content: [{ type: "text", text: "glm anthropic ok" }],
          usage: { input_tokens: 4, output_tokens: 3 },
        },
      },
    ]);
    process.env.CODEX_VENDOR_GLM_ANTHROPIC_BASE_URL = upstream.url;
    process.env.CODEX_VENDOR_GLM_ANTHROPIC_API_KEY = "glm-key";

    const gateway = await startGateway({
      models: [{ id: "glm:glm-5", supportsTools: true, displayName: "GLM-5", priority: 1 }],
    });

    const response = await postResponses(
      gateway,
      {
        model: "glm:glm-5",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(200);
    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0].body.model).toBe("glm-5");
    expect(upstream.requests[0].headers["x-api-key"]).toBe("glm-key");
  });

  it("qwen vendor keeps OpenAI-compatible /v1/responses passthrough", async () => {
    const qwenUpstream = await startOpenAiMock([
      {
        body: {
          id: "resp_qwen_1",
          model: "qwen-max",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text: "qwen responses ok" }],
            },
          ],
          usage: { input_tokens: 2, output_tokens: 2, total_tokens: 4 },
        },
      },
    ]);
    process.env.CODEX_VENDOR_QWEN_BASE_URL = qwenUpstream.url;
    process.env.CODEX_VENDOR_QWEN_API_KEY = "qwen-key";

    const gateway = await startGateway({
      models: [{ id: "qwen:qwen-max", supportsTools: true, displayName: "Qwen Max", priority: 1 }],
    });

    const response = await postResponses(
      gateway,
      {
        model: "qwen:qwen-max",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(200);
    expect(qwenUpstream.requests).toHaveLength(1);
    expect(qwenUpstream.requests[0].body.model).toBe("qwen-max");
    expect(qwenUpstream.requests[0].headers.authorization).toBe("Bearer qwen-key");
  });

  it("anthropic upstream 401 maps to gateway 401", async () => {
    const upstream = await startAnthropicMock([
      {
        status: 401,
        body: { error: { type: "authentication_error", message: "bad key" } },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const response = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        input: userInput(),
      },
      { session_id: SESSION_ID },
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain("Anthropic upstream error 401");
  });

  it("anthropic streaming bridges to Responses SSE with output_item.added + output_text.delta + output_item.done", async () => {
    const upstream = await startAnthropicStreamMock([
      { event: "message_start", data: { type: "message_start", message: { usage: { input_tokens: 2 } } } },
      { event: "content_block_start", data: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } },
      { event: "content_block_delta", data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } } },
      { event: "content_block_delta", data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } } },
      { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
      { event: "message_delta", data: { type: "message_delta", usage: { output_tokens: 3 } } },
      { event: "message_stop", data: { type: "message_stop" } },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const response = await fetch(`${gateway.url}/v1/responses`, {
      method: "POST",
      headers: { "content-type": "application/json", session_id: SESSION_ID },
      body: JSON.stringify({
        model: "anthropic:claude-sonnet-4-5",
        stream: true,
        input: userInput(),
      }),
    });
    expect(response.status).toBe(200);
    const raw = await response.text();
    const payloads = parseSsePayloads(raw);
    expect(payloads[0]?.type).toBe("response.created");
    expect(payloads.some((p) => p.type === "response.output_item.added")).toBe(true);
    expect(payloads.filter((p) => p.type === "response.output_text.delta").map((p) => p.delta)).toEqual(["Hel", "lo"]);
    const doneMessage = payloads.find((p) => p.type === "response.output_item.done" && (p as any).item?.type === "message") as any;
    expect(doneMessage?.item?.content?.[0]?.text).toBe("Hello");
    const done = payloads.find((p) => p.type === "response.done") as any;
    expect(done?.response?.usage?.total_tokens).toBe(5);
  });

  it("explicit model switch requires confirmation (fail-closed) before executing new model", async () => {
    const upstream = await startAnthropicMock([
      {
        body: {
          id: "msg_switch_1",
          content: [{ type: "text", text: "switched" }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      },
    ]);
    const gateway = await startGateway({ anthropicBaseUrl: upstream.url });

    const first = await postResponses(
      gateway,
      { model: "openai:gpt-5", input: userInput() },
      { session_id: SESSION_ID },
    );
    expect(first.status).toBe(200);

    const second = await postResponses(
      gateway,
      { model: "anthropic:claude-sonnet-4-5", input: userInput() },
      { session_id: SESSION_ID },
    );
    const secondPayload = (await second.json()) as ResponsePayload;
    expect(secondPayload.model).toBe("openai:gpt-5");
    expect(secondPayload.output[0]?.type).toBe("function_call");
    expect(upstream.requests).toHaveLength(0);

    const callId = secondPayload.output[0]?.type === "function_call" ? secondPayload.output[0].call_id : "";
    const turnState = second.headers.get("x-codex-turn-state");
    expect(turnState).toBeTruthy();

    const third = await postResponses(
      gateway,
      {
        model: "anthropic:claude-sonnet-4-5",
        input: [{ type: "function_call_output", call_id: callId, output: { ok: true } }],
      },
      { session_id: SESSION_ID, "x-codex-turn-state": String(turnState) },
    );
    expect(third.status).toBe(200);
    const thirdPayload = (await third.json()) as ResponsePayload;
    expect(thirdPayload.model).toBe("anthropic:claude-sonnet-4-5");
    expect(upstream.requests).toHaveLength(1);
  });
});
