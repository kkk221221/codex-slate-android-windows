import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppServerRequest } from "../../../../shared/appserver";
import type { AppAction } from "../appTypes";
import { createInitialState } from "../appReducer";
import { useApprovalLifecycle } from "../../ui/session/useApprovalLifecycle";

let serverRequestHandler: ((request: AppServerRequest) => void) | null = null;

const onServerRequestMock = vi.fn((fn: (request: AppServerRequest) => void) => {
  serverRequestHandler = fn;
  return () => {
    serverRequestHandler = null;
  };
});

const resolveServerRequestMock = vi.fn(async () => {});
const rejectServerRequestMock = vi.fn(async () => {});
const requestMock = vi.fn(async () => ({
  authMethod: "chatgptAuthTokens",
  authToken: "token-123",
  requiresOpenaiAuth: true,
}));
const readAccountMock = vi.fn(async () => ({
  account: {
    type: "chatgpt",
    email: "dev@example.com",
    planType: "plus",
  },
}));
const readConfigMock = vi.fn(async () => ({
  config: {
    forced_chatgpt_workspace_id: "workspace-from-config",
  },
}));

function renderLifecycle(state = createInitialState()) {
  const dispatch = vi.fn<(action: AppAction) => void>();
  const hook = renderHook(() =>
    useApprovalLifecycle({
      state,
      dispatch,
      ready: true,
    }),
  );
  return { dispatch, hook };
}

describe("useApprovalLifecycle", () => {
  beforeEach(() => {
    serverRequestHandler = null;
    onServerRequestMock.mockClear();
    resolveServerRequestMock.mockClear();
    rejectServerRequestMock.mockClear();
    requestMock.mockClear();
    readAccountMock.mockClear();
    readConfigMock.mockClear();
    window.codex = {
      onServerRequest: onServerRequestMock,
      resolveServerRequest: resolveServerRequestMock,
      rejectServerRequest: rejectServerRequestMock,
      request: requestMock,
      readAccount: readAccountMock,
      readConfig: readConfigMock,
    } as unknown as Window["codex"];
  });

  it("handles all 7 known server request methods explicitly", async () => {
    const { dispatch } = renderLifecycle();
    expect(onServerRequestMock).toHaveBeenCalledTimes(1);
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/commandExecution/requestApproval",
        id: "req-command",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          command: "dir",
        },
      });
      serverRequestHandler?.({
        method: "item/fileChange/requestApproval",
        id: "req-file",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-2",
          reason: "needs write access",
        },
      });
      serverRequestHandler?.({
        method: "item/tool/requestUserInput",
        id: "req-tool-input",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-3",
          questions: [
            {
              id: "q1",
              header: "Mode",
              question: "Pick one mode",
              isOther: false,
              isSecret: false,
              options: [
                {
                  label: "safe",
                  description: "safe mode",
                },
              ],
            },
          ],
        },
      });
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-tool-call",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-1",
          tool: "unknown_tool",
          arguments: {},
        },
      });
      serverRequestHandler?.({
        method: "account/chatgptAuthTokens/refresh",
        id: "req-refresh",
        params: {
          reason: "unauthorized",
          previousAccountId: "acct-1",
        },
      });
      serverRequestHandler?.({
        method: "applyPatchApproval",
        id: "req-apply",
        params: {
          conversationId: "thread-2",
          callId: "patch-1",
          fileChanges: {
            "README.md": {
              type: "update",
              unified_diff: "@@ -1 +1 @@\n-hi\n+hello",
              move_path: null,
            },
          },
          reason: "apply patch",
          grantRoot: null,
        },
      });
      serverRequestHandler?.({
        method: "execCommandApproval",
        id: "req-exec",
        params: {
          conversationId: "thread-2",
          callId: "exec-1",
          approvalId: null,
          command: ["git", "status"],
          cwd: "D:/github/codex",
          reason: "run command",
          parsedCmd: [{ type: "unknown", cmd: "git status" }],
        },
      });
    });

    const actions = dispatch.mock.calls.map(([action]) => action);
    const enqueueKinds = actions
      .filter(
        (action): action is Extract<AppAction, { type: "session/approval/enqueue" }> =>
          action.type === "session/approval/enqueue",
      )
      .map((action) => action.approval.kind);

    expect(enqueueKinds).toEqual(
      expect.arrayContaining(["command", "file", "toolInput", "applyPatch", "execCommand"]),
    );
    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "item/tool/call",
          id: "req-tool-call",
        }),
        expect.objectContaining({
          success: false,
        }),
      );
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "account/chatgptAuthTokens/refresh",
          id: "req-refresh",
        }),
        {
          accessToken: "token-123",
          chatgptAccountId: "acct-1",
          chatgptPlanType: "plus",
        },
      );
    });
    expect(rejectServerRequestMock).not.toHaveBeenCalled();
  });

  it("submits tool input answers with structured payload", async () => {
    const state = createInitialState();
    state.session.approvals = [
      {
        kind: "toolInput",
        id: "approval-tool-input",
        requestId: "req-tool-input",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-3",
        createdAt: Date.now(),
        submitting: false,
        submitted: false,
        error: null,
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-3",
          questions: [
            {
              id: "q1",
              header: "Mode",
              question: "Pick one mode",
              isOther: false,
              isSecret: false,
              options: null,
            },
          ],
        },
        selectedDecision: null,
      },
    ];

    const { hook } = renderLifecycle(state);
    await act(async () => {
      await hook.result.current.submitApproval(
        "approval-tool-input",
        'toolInput:{"q1":"safe"}',
      );
    });

    expect(resolveServerRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "item/tool/requestUserInput",
        id: "req-tool-input",
      }),
      {
        answers: {
          q1: { answers: ["safe"] },
        },
      },
    );
  });

  it("submits applyPatchApproval and execCommandApproval decisions", async () => {
    const state = createInitialState();
    state.session.approvals = [
      {
        kind: "applyPatch",
        id: "approval-apply",
        requestId: "req-apply",
        threadId: "thread-2",
        turnId: "patch-1",
        itemId: "patch-1",
        createdAt: Date.now(),
        submitting: false,
        submitted: false,
        error: null,
        params: {
          conversationId: "thread-2",
          callId: "patch-1",
          fileChanges: {
            "README.md": {
              type: "add",
              content: "hello",
            },
          },
          reason: null,
          grantRoot: null,
        },
        selectedDecision: null,
      },
      {
        kind: "execCommand",
        id: "approval-exec",
        requestId: "req-exec",
        threadId: "thread-2",
        turnId: "exec-1",
        itemId: "exec-1",
        createdAt: Date.now(),
        submitting: false,
        submitted: false,
        error: null,
        params: {
          conversationId: "thread-2",
          callId: "exec-1",
          approvalId: null,
          command: ["git", "status"],
          cwd: "D:/github/codex",
          reason: null,
          parsedCmd: [{ type: "unknown", cmd: "git status" }],
        },
        selectedDecision: null,
      },
    ];

    const { hook } = renderLifecycle(state);
    await act(async () => {
      await hook.result.current.submitApproval("approval-apply", "approved");
      await hook.result.current.submitApproval("approval-exec", "approved_for_session");
    });

    expect(resolveServerRequestMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        method: "applyPatchApproval",
        id: "req-apply",
      }),
      { decision: "approved" },
    );
    expect(resolveServerRequestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        method: "execCommandApproval",
        id: "req-exec",
      }),
      { decision: "approved_for_session" },
    );
  });

  it("rejects unknown server request methods by default", async () => {
    renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "unknown/server/request",
        id: "req-unknown",
        params: {},
      } as unknown as AppServerRequest);
    });

    await waitFor(() => {
      expect(rejectServerRequestMock).toHaveBeenCalledWith(
        "req-unknown",
        expect.objectContaining({
          code: -32000,
          message: "Unsupported server request method",
          data: {
            method: "unknown/server/request",
          },
        }),
      );
    });
  });
});
