import { useCallback, useEffect, useRef } from "react";
import type {
  AppServerRequest,
  ServerRequestResponseContext,
  ServerRequestPayload,
  ServerRequestResult,
  ServerRequestError,
} from "../../../shared/appserver";
import { parseErrorMessage } from "../eventFlow";
import type {
  AppAction,
  AppState,
  ApprovalDecisionInput,
  PendingApprovalRequest,
} from "../appTypes";
import type { CommandExecutionApprovalDecision } from "../../../protocol/v2/CommandExecutionApprovalDecision";
import type { FileChangeApprovalDecision } from "../../../protocol/v2/FileChangeApprovalDecision";
import type { BrowserHostState } from "../../../shared/browserHost";
import type {
  BrowserSessionCommandResult,
  BrowserSessionSnapshot,
} from "../../../shared/browserSession";
import {
  EMBEDDED_BROWSER_TOOL_NAME,
  embeddedBrowserRuntimeCommandFromArgs,
  readEmbeddedBrowserAction,
} from "../../../shared/embeddedBrowserTool";

export interface UseApprovalLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface ApprovalLifecycleApi {
  submitApproval: (approvalId: string, decision: ApprovalDecisionInput) => Promise<void>;
}

const TOOL_OUTPUT_LIMIT = 32_000;
const DYNAMIC_TOOL_APPROVAL_DECISIONS = ["accept", "decline", "cancel"] as const;

function makeUnsupportedMethodError(method: string): ServerRequestError {
  return {
    code: -32000,
    message: "Unsupported server request method",
    data: { method },
  };
}

function toServerRequestResponseContext(
  request: AppServerRequest | { method: string },
): ServerRequestResponseContext {
  if (!("params" in request)) {
    return {
      method: request.method,
      threadId: null,
    };
  }

  switch (request.method) {
    case "item/commandExecution/requestApproval":
    case "item/fileChange/requestApproval":
    case "item/tool/requestUserInput":
    case "item/tool/call":
      return {
        method: request.method,
        threadId: request.params.threadId,
      };
    case "applyPatchApproval":
    case "execCommandApproval":
      return {
        method: request.method,
        threadId: request.params.conversationId,
      };
    case "account/chatgptAuthTokens/refresh":
      return {
        method: request.method,
        threadId: null,
      };
    default:
      {
        const method = (request as AppServerRequest).method;
        return {
          method,
          threadId: null,
        };
      }
  }
}

function toApprovalRequest(request: AppServerRequest): PendingApprovalRequest | null {
  const createdAt = Date.now();
  switch (request.method) {
    case "item/commandExecution/requestApproval":
      return {
        kind: "command",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.threadId,
        turnId: request.params.turnId,
        itemId: request.params.itemId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        selectedDecision: null,
      };
    case "item/fileChange/requestApproval":
      return {
        kind: "file",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.threadId,
        turnId: request.params.turnId,
        itemId: request.params.itemId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        selectedDecision: null,
      };
    case "item/tool/requestUserInput":
      return {
        kind: "toolInput",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.threadId,
        turnId: request.params.turnId,
        itemId: request.params.itemId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        selectedDecision: null,
      };
    case "item/tool/call":
      return {
        kind: "dynamicTool",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.threadId,
        turnId: request.params.turnId,
        itemId: request.params.callId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        availableDecisions: [...DYNAMIC_TOOL_APPROVAL_DECISIONS],
        selectedDecision: null,
      };
    case "applyPatchApproval":
      return {
        kind: "applyPatch",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.conversationId,
        turnId: request.params.callId,
        itemId: request.params.callId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        selectedDecision: null,
      };
    case "execCommandApproval":
      return {
        kind: "execCommand",
        id: `approval-${request.id}`,
        requestId: request.id,
        threadId: request.params.conversationId,
        turnId: request.params.callId,
        itemId: request.params.callId,
        createdAt,
        submitting: false,
        submitted: false,
        error: null,
        params: request.params,
        selectedDecision: null,
      };
    default:
      return null;
  }
}

function buildToolInputResponse(decision: ApprovalDecisionInput) {
  const json = decision.slice("toolInput:".length).trim();
  const parsed = json ? (JSON.parse(json) as Record<string, unknown>) : {};
  const answers = Object.entries(parsed).reduce<Record<string, { answers: string[] }>>(
    (acc, [key, value]) => {
      if (Array.isArray(value)) {
        acc[key] = { answers: value.map((item) => String(item)) };
      } else {
        acc[key] = { answers: [String(value)] };
      }
      return acc;
    },
    {},
  );
  return { answers };
}

function buildCommandDecision(decision: ApprovalDecisionInput) {
  if (decision.startsWith("cmdDecision:")) {
    const json = decision.slice("cmdDecision:".length).trim();
    if (!json) {
      return "cancel" satisfies CommandExecutionApprovalDecision;
    }
    return JSON.parse(json) as CommandExecutionApprovalDecision;
  }
  switch (decision) {
    case "accept":
    case "acceptForSession":
    case "decline":
    case "cancel":
      return decision;
    case "approved_for_session":
      return "acceptForSession";
    case "approved":
      return "accept";
    case "denied":
      return "decline";
    default:
      return "cancel";
  }
}

function buildFileDecision(decision: ApprovalDecisionInput): FileChangeApprovalDecision {
  switch (decision) {
    case "accept":
    case "acceptForSession":
    case "decline":
    case "cancel":
      return decision;
    case "approved_for_session":
      return "acceptForSession";
    case "approved":
      return "accept";
    case "denied":
      return "decline";
    default:
      return "cancel";
  }
}

function buildReviewDecision(decision: ApprovalDecisionInput) {
  switch (decision) {
    case "approved":
    case "approved_for_session":
    case "denied":
    case "abort":
      return decision;
    default:
      return "abort";
  }
}

function buildDynamicToolDecision(decision: ApprovalDecisionInput): "accept" | "decline" | "cancel" {
  switch (decision) {
    case "accept":
      return "accept";
    case "decline":
      return "decline";
    case "cancel":
      return "cancel";
    default:
      return "cancel";
  }
}

function makeRequestFromApproval(approval: PendingApprovalRequest): AppServerRequest {
  switch (approval.kind) {
    case "command":
      return {
        method: "item/commandExecution/requestApproval",
        id: approval.requestId,
        params: approval.params,
      };
    case "file":
      return {
        method: "item/fileChange/requestApproval",
        id: approval.requestId,
        params: approval.params,
      };
    case "toolInput":
      return {
        method: "item/tool/requestUserInput",
        id: approval.requestId,
        params: approval.params,
      };
    case "dynamicTool":
      return {
        method: "item/tool/call",
        id: approval.requestId,
        params: approval.params,
      };
    case "applyPatch":
      return {
        method: "applyPatchApproval",
        id: approval.requestId,
        params: approval.params,
      };
    case "execCommand":
      return {
        method: "execCommandApproval",
        id: approval.requestId,
        params: approval.params,
      };
  }
}

function asToolArgs(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function asOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asOptionalTimeout(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.floor(value);
}

function truncateToolOutput(value: string): string {
  if (value.length <= TOOL_OUTPUT_LIMIT) {
    return value;
  }
  return `${value.slice(0, TOOL_OUTPUT_LIMIT)}\n...[truncated ${value.length - TOOL_OUTPUT_LIMIT} chars]`;
}

function makeToolTextResult(text: string, success: boolean): ServerRequestResult<"item/tool/call"> {
  return {
    contentItems: [
      {
        type: "inputText",
        text: truncateToolOutput(text),
      },
    ],
    success,
  };
}

function makeToolResult(
  contentItems: ServerRequestResult<"item/tool/call">["contentItems"],
  success: boolean,
): ServerRequestResult<"item/tool/call"> {
  return {
    contentItems,
    success,
  };
}

function isBrowserSnapshotResult(value: unknown): value is BrowserSessionSnapshot {
  return Boolean(
    value &&
      typeof value === "object" &&
      "readyState" in value &&
      "textExcerpt" in value &&
      "screenshotDataUrl" in value,
  );
}

function isBrowserHostState(value: unknown): value is BrowserHostState {
  return Boolean(
    value &&
      typeof value === "object" &&
      "visible" in value &&
      "controlMode" in value &&
      "tabs" in value,
  );
}

function activeUrlFromBrowserHostState(state: BrowserHostState): string | null {
  const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
  return activeTab?.url ?? null;
}

function extractOpenedExternalUrl(
  request: ServerRequestPayload<"item/tool/call">,
  result: ServerRequestResult<"item/tool/call"> | undefined,
): string | null {
  const args = asToolArgs(request.params.arguments);
  if (request.params.tool === "desktop.openExternal") {
    return asOptionalString(args.url);
  }
  if (request.params.tool !== EMBEDDED_BROWSER_TOOL_NAME) {
    return null;
  }
  if (readEmbeddedBrowserAction(args.action ?? null) !== "open_external") {
    return null;
  }
  const textItems =
    result?.contentItems?.filter(
      (item): item is Extract<NonNullable<typeof result.contentItems>[number], { type: "inputText" }> =>
        item.type === "inputText",
    ) ?? [];
  for (const item of textItems) {
    const match = item.text.match(/Opened external URL:\s*(\S+)/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

function browserToolResult(
  result: BrowserSessionCommandResult | BrowserHostState,
): ServerRequestResult<"item/tool/call"> {
  if (isBrowserSnapshotResult(result) && typeof result.screenshotDataUrl === "string") {
    const { screenshotDataUrl, ...rest } = result;
    return makeToolResult(
      [
        {
          type: "inputText",
          text: truncateToolOutput(
            JSON.stringify(
              {
                ...rest,
                screenshotIncluded: true,
              },
              null,
              2,
            ),
          ),
        },
        {
          type: "inputImage",
          imageUrl: screenshotDataUrl,
        },
      ],
      true,
    );
  }

  if (isBrowserHostState(result)) {
    return makeToolTextResult(JSON.stringify(result, null, 2), true);
  }

  return makeToolTextResult(JSON.stringify(result, null, 2), true);
}

function makeDynamicToolActivity(
  request: ServerRequestPayload<"item/tool/call">,
  status: "inProgress" | "completed",
  result?: ServerRequestResult<"item/tool/call">,
): AppState["session"]["activityCards"][number] {
  const args = asToolArgs(request.params.arguments);
  const outputItems = status === "completed" ? result?.contentItems ?? [] : [];
  const outputText =
    status === "completed"
      ? outputItems
          .filter((item): item is Extract<(typeof outputItems)[number], { type: "inputText" }> => item.type === "inputText")
          .map((item) => item.text)
          .join("\n\n") ?? null
      : null;
  const outputImages =
    status === "completed"
      ? outputItems
          .filter((item): item is Extract<(typeof outputItems)[number], { type: "inputImage" }> => item.type === "inputImage")
          .map((item) => item.imageUrl)
      : [];
  return {
    kind: "dynamicTool",
    id: `activity-${String(request.id)}`,
    requestId: request.id,
    timestamp: Date.now(),
    threadId: request.params.threadId,
    turnId: request.params.turnId,
    tool: request.params.tool,
    action:
      request.params.tool === EMBEDDED_BROWSER_TOOL_NAME
        ? readEmbeddedBrowserAction(args.action ?? null)
        : null,
    callId: request.params.callId,
    status,
    argumentsText: JSON.stringify(request.params.arguments ?? {}, null, 2),
    outputText,
    outputImages,
    success: status === "completed" ? (result?.success ?? null) : null,
    url: extractOpenedExternalUrl(request, result),
  };
}

function makeChatGptAuthRefreshActivity(
  request: Extract<AppServerRequest, { method: "account/chatgptAuthTokens/refresh" }>,
  status: "completed" | "failed",
  payload?: { chatgptAccountId: string; chatgptPlanType: string | null },
  detail?: string | null,
): AppState["session"]["activityCards"][number] {
  return {
    kind: "chatgptAuthRefresh",
    id: `activity-${String(request.id)}`,
    requestId: request.id,
    timestamp: Date.now(),
    threadId: null,
    turnId: null,
    status,
    chatgptAccountId: payload?.chatgptAccountId ?? request.params.previousAccountId ?? null,
    planType: payload?.chatgptPlanType ?? null,
    detail: detail ?? null,
  };
}

function buildShellCommand(command: string): string[] {
  const isWindows =
    typeof navigator !== "undefined" &&
    (navigator.platform.toLowerCase().startsWith("win") || navigator.userAgent.includes("Windows"));
  if (isWindows) {
    return ["cmd.exe", "/d", "/s", "/c", command];
  }
  return ["/bin/sh", "-lc", command];
}

async function executeDynamicToolCall(
  request: ServerRequestPayload<"item/tool/call">,
): Promise<ServerRequestResult<"item/tool/call">> {
  const args = asToolArgs(request.params.arguments);

  if (request.params.tool === "desktop.echo") {
    const text = asOptionalString(args.text);
    if (!text) {
      return makeToolTextResult(
        "desktop.echo requires a non-empty string argument: text",
        false,
      );
    }
    return makeToolTextResult(text, true);
  }

  if (request.params.tool === "desktop.openExternal") {
    const url = asOptionalString(args.url);
    if (!url) {
      return makeToolTextResult(
        "desktop.openExternal requires a non-empty string argument: url",
        false,
      );
    }
    await window.codex.openExternal(url);
    return makeToolTextResult(`Opened external URL: ${url}`, true);
  }

  if (request.params.tool === "desktop.execCommand") {
    const commandText = asOptionalString(args.command);
    if (!commandText) {
      return makeToolTextResult(
        "desktop.execCommand requires a non-empty string argument: command",
        false,
      );
    }
    const cwd = asOptionalString(args.cwd);
    const timeoutMs = asOptionalTimeout(args.timeoutMs);
    const response = await window.codex.execCommand({
      command: buildShellCommand(commandText),
      ...(cwd ? { cwd } : {}),
      ...(timeoutMs ? { timeoutMs } : {}),
    });
    const stdout = response.stdout.trim();
    const stderr = response.stderr.trim();
    const sections = [`exitCode: ${response.exitCode}`];
    if (stdout.length > 0) {
      sections.push(`stdout:\n${stdout}`);
    }
    if (stderr.length > 0) {
      sections.push(`stderr:\n${stderr}`);
    }
    if (stdout.length === 0 && stderr.length === 0) {
      sections.push("No output.");
    }
    return makeToolTextResult(sections.join("\n\n"), response.exitCode === 0);
  }

  if (request.params.tool === EMBEDDED_BROWSER_TOOL_NAME) {
    try {
      const runtimeCommand = embeddedBrowserRuntimeCommandFromArgs(request.params.arguments ?? {});
      if (runtimeCommand.target === "host") {
        const response = await window.electronBridge.invokeBrowserHost(runtimeCommand.command);
        if (runtimeCommand.command.type === "openExternal") {
          const url = activeUrlFromBrowserHostState(response);
          return makeToolTextResult(url ? `Opened external URL: ${url}` : "Opened current page externally.", true);
        }
        return browserToolResult(response);
      }
      const response = await window.electronBridge.invokeBrowserSession(runtimeCommand.command);
      return browserToolResult(response);
    } catch (error) {
      return makeToolTextResult(parseErrorMessage(error), false);
    }
  }

  return makeToolTextResult(
    `Unsupported dynamic tool: ${request.params.tool}`,
    false,
  );
}

async function resolveDynamicToolCallApproval(
  request: ServerRequestPayload<"item/tool/call">,
  decision: ApprovalDecisionInput,
): Promise<ServerRequestResult<"item/tool/call">> {
  const mapped = buildDynamicToolDecision(decision);
  if (mapped === "accept") {
    return executeDynamicToolCall(request);
  }
  const label = mapped === "decline" ? "declined" : "cancelled";
  return makeToolTextResult(`Dynamic tool call ${label} by user.`, false);
}

async function executeChatGptAuthRefresh(
  request: Extract<AppServerRequest, { method: "account/chatgptAuthTokens/refresh" }>,
): Promise<{ accessToken: string; chatgptAccountId: string; chatgptPlanType: string | null }> {
  if (request.method !== "account/chatgptAuthTokens/refresh") {
    throw new Error("Unsupported request method for ChatGPT auth refresh");
  }
  const authStatus = (await (window.codex.request as (...args: unknown[]) => Promise<unknown>)(
    "getAuthStatus",
    {},
  )) as { authToken?: string | null } | null;
  const account = await window.codex.readAccount({ refreshToken: true });
  const config = await window.codex.readConfig({ includeLayers: false });

  const planType =
    account.account && account.account.type === "chatgpt" ? account.account.planType : null;
  const chatgptAccountId =
    request.params.previousAccountId ??
    (config.config?.forced_chatgpt_workspace_id ?? "default-workspace");
  const accessToken = authStatus?.authToken ?? "";

  return {
    accessToken,
    chatgptAccountId,
    chatgptPlanType: planType,
  };
}

export function useApprovalLifecycle({
  state,
  dispatch,
  ready,
}: UseApprovalLifecycleParams): ApprovalLifecycleApi {
  const requestMapRef = useRef<Map<AppServerRequest["id"], AppServerRequest>>(new Map());

  useEffect(() => {
    if (!ready) {
      return;
    }

    return window.codex.onServerRequest(async (request) => {
      try {
        if (
          request.method === "item/commandExecution/requestApproval" ||
          request.method === "item/fileChange/requestApproval" ||
          request.method === "item/tool/requestUserInput" ||
          request.method === "applyPatchApproval" ||
          request.method === "execCommandApproval"
        ) {
          requestMapRef.current.set(request.id, request);
          const approval = toApprovalRequest(request);
          if (approval) {
            dispatch({
              type: "session/approval/enqueue",
              approval,
            });
            return;
          }
        }

        if (request.method === "item/tool/call" && request.params.tool === "desktop.execCommand") {
          requestMapRef.current.set(request.id, request);
          const approval = toApprovalRequest(request);
          if (approval) {
            dispatch({
              type: "session/approval/enqueue",
              approval,
            });
            return;
          }
        }

        if (request.method === "item/tool/call") {
          dispatch({
            type: "session/activity/upsert",
            activity: makeDynamicToolActivity(request, "inProgress"),
          });
          try {
            const result = await executeDynamicToolCall(request);
            dispatch({
              type: "session/activity/upsert",
              activity: makeDynamicToolActivity(request, "completed", result),
            });
            await window.codex.resolveServerRequest(request, result);
          } catch (error) {
            const failure = makeToolTextResult(
              `Dynamic tool call failed: ${parseErrorMessage(error)}`,
              false,
            );
            dispatch({
              type: "session/activity/upsert",
              activity: makeDynamicToolActivity(request, "completed", failure),
            });
            await window.codex.resolveServerRequest(request, failure);
          }
          return;
        }

        if (request.method === "account/chatgptAuthTokens/refresh") {
          try {
            const payload = await executeChatGptAuthRefresh(request);
            dispatch({
              type: "session/activity/upsert",
              activity: makeChatGptAuthRefreshActivity(request, "completed", payload),
            });
            await (window.codex.resolveServerRequest as (...args: unknown[]) => Promise<void>)(
              request,
              payload,
            );
          } catch (error) {
            dispatch({
              type: "session/activity/upsert",
              activity: makeChatGptAuthRefreshActivity(
                request,
                "failed",
                undefined,
                parseErrorMessage(error),
              ),
            });
            throw error;
          }
          return;
        }

        await window.codex.rejectServerRequest(
          request.id,
          makeUnsupportedMethodError((request as { method: string }).method),
          toServerRequestResponseContext(request),
        );
      } catch (error) {
        await window.codex.rejectServerRequest(
          request.id,
          {
            code: -32000,
            message: parseErrorMessage(error),
          },
          toServerRequestResponseContext(request),
        );
      }
    });
  }, [dispatch, ready]);

  const submitApproval = useCallback(
    async (approvalId: string, decision: ApprovalDecisionInput) => {
      const approval = state.session.approvals.find((item) => item.id === approvalId);
      if (!approval) {
        return;
      }

      dispatch({
        type: "session/approval/submitting",
        approvalId,
        decision,
      });

      try {
        const request = requestMapRef.current.get(approval.requestId) ?? makeRequestFromApproval(approval);
        let result: unknown;

        switch (approval.kind) {
          case "command":
            result = { decision: buildCommandDecision(decision) };
            break;
          case "file":
            {
              const mapped = buildFileDecision(decision);
              const grantRoot = approval.params.grantRoot ?? null;
              if (mapped === "acceptForSession" && typeof grantRoot === "string" && grantRoot.trim().length > 0) {
                dispatch({ type: "session/allowWritesUnder/add", root: grantRoot });
              }
              result = { decision: mapped };
            }
            break;
          case "toolInput":
            if (!decision.startsWith("toolInput:")) {
              throw new Error("tool input decision must start with toolInput:");
            }
            result = buildToolInputResponse(decision);
            break;
          case "dynamicTool":
            {
              const dynamicToolRequest = request as ServerRequestPayload<"item/tool/call">;
              dispatch({
                type: "session/activity/upsert",
                activity: makeDynamicToolActivity(dynamicToolRequest, "inProgress"),
              });
              const dynamicToolResult = await resolveDynamicToolCallApproval(
                dynamicToolRequest,
                decision,
              );
              result = dynamicToolResult;
              dispatch({
                type: "session/activity/upsert",
                activity: makeDynamicToolActivity(dynamicToolRequest, "completed", dynamicToolResult),
              });
            }
            break;
          case "applyPatch":
            result = { decision: buildReviewDecision(decision) };
            break;
          case "execCommand":
            result = { decision: buildReviewDecision(decision) };
            break;
        }

        await (window.codex.resolveServerRequest as (...args: unknown[]) => Promise<void>)(
          request,
          result,
        );

        dispatch({
          type: "session/approval/submitted",
          approvalId,
        });
      } catch (error) {
        const request = approval.kind === "dynamicTool"
          ? (requestMapRef.current.get(approval.requestId) ?? makeRequestFromApproval(approval)) as ServerRequestPayload<"item/tool/call">
          : null;
        if (request) {
          dispatch({
            type: "session/activity/upsert",
            activity: makeDynamicToolActivity(
              request,
              "completed",
              makeToolTextResult(`Dynamic tool call failed: ${parseErrorMessage(error)}`, false),
            ),
          });
        }
        dispatch({
          type: "session/approval/error",
          approvalId,
          error: parseErrorMessage(error),
        });
      }
    },
    [dispatch, state.session.approvals],
  );

  return {
    submitApproval,
  };
}

