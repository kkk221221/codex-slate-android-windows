import { useCallback, useEffect, useRef } from "react";
import type {
  AppServerRequest,
  ServerRequestError,
} from "../../../../shared/appserver";
import { parseErrorMessage } from "../eventFlow";
import type {
  AppAction,
  AppState,
  ApprovalDecisionInput,
  PendingApprovalRequest,
} from "../appTypes";

export interface UseApprovalLifecycleParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface ApprovalLifecycleApi {
  submitApproval: (approvalId: string, decision: ApprovalDecisionInput) => Promise<void>;
}

function makeUnsupportedMethodError(method: string): ServerRequestError {
  return {
    code: -32000,
    message: "Unsupported server request method",
    data: { method },
  };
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
      return "approved";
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

async function resolveUnknownToolCall(request: AppServerRequest): Promise<void> {
  if (request.method !== "item/tool/call") {
    return;
  }
  await (window.codex.resolveServerRequest as (...args: unknown[]) => Promise<void>)(request, {
    contentItems: [],
    success: false,
  });
}

async function resolveChatGptAuthRefresh(request: AppServerRequest): Promise<void> {
  if (request.method !== "account/chatgptAuthTokens/refresh") {
    return;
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

  await (window.codex.resolveServerRequest as (...args: unknown[]) => Promise<void>)(request, {
    accessToken,
    chatgptAccountId,
    chatgptPlanType: planType,
  });
}

export function useApprovalLifecycle({
  state,
  dispatch,
  ready,
}: UseApprovalLifecycleParams): ApprovalLifecycleApi {
  const requestMapRef = useRef<Map<string, AppServerRequest>>(new Map());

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

        if (request.method === "item/tool/call") {
          await resolveUnknownToolCall(request);
          return;
        }

        if (request.method === "account/chatgptAuthTokens/refresh") {
          await resolveChatGptAuthRefresh(request);
          return;
        }

        await window.codex.rejectServerRequest(
          request.id,
          makeUnsupportedMethodError((request as { method: string }).method),
        );
      } catch (error) {
        await window.codex.rejectServerRequest(
          request.id,
          {
            code: -32000,
            message: parseErrorMessage(error),
          },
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
            result = { decision: buildCommandDecision(decision) };
            break;
          case "toolInput":
            if (!decision.startsWith("toolInput:")) {
              throw new Error("tool input decision must start with toolInput:");
            }
            result = buildToolInputResponse(decision);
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
