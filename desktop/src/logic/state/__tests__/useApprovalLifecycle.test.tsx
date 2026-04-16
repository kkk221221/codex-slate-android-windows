import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppServerRequest } from "../../../shared/appserver";
import type { AppAction } from "../appTypes";
import { createInitialState } from "../appReducer";
import { useApprovalLifecycle } from "../session/useApprovalLifecycle";

let serverRequestHandler: ((request: AppServerRequest) => void) | null = null;

const onServerRequestMock = vi.fn((fn: (request: AppServerRequest) => void) => {
  serverRequestHandler = fn;
  return () => {
    serverRequestHandler = null;
  };
});

const resolveServerRequestMock = vi.fn(async () => {});
const rejectServerRequestMock = vi.fn(async () => {});
const openExternalMock = vi.fn(async () => {});
const execCommandMock = vi.fn(async () => ({
  exitCode: 0,
  stdout: "",
  stderr: "",
}));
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
const invokeBrowserSessionMock = vi.fn(async () => ({
  ok: true,
  url: "https://example.com",
  title: "Example",
}));
const invokeBrowserHostMock = vi.fn(async () => ({
  visible: true,
  controlMode: "assistant",
  activeTabId: "tab-1",
  tabs: [],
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

function dispatchedActions(dispatch: ReturnType<typeof renderLifecycle>["dispatch"]) {
  return dispatch.mock.calls.map(([action]) => action);
}

describe("useApprovalLifecycle", () => {
  beforeEach(() => {
    serverRequestHandler = null;
    onServerRequestMock.mockClear();
    resolveServerRequestMock.mockClear();
    rejectServerRequestMock.mockClear();
    openExternalMock.mockClear();
    execCommandMock.mockClear();
    requestMock.mockClear();
    readAccountMock.mockClear();
    readConfigMock.mockClear();
    invokeBrowserSessionMock.mockClear();
    invokeBrowserHostMock.mockClear();
    window.codex = {
      onServerRequest: onServerRequestMock,
      resolveServerRequest: resolveServerRequestMock,
      rejectServerRequest: rejectServerRequestMock,
      openExternal: openExternalMock,
      execCommand: execCommandMock,
      request: requestMock,
      readAccount: readAccountMock,
      readConfig: readConfigMock,
    } as unknown as Window["codex"];
    window.electronBridge = {
      invokeBrowserSession: invokeBrowserSessionMock,
      invokeBrowserHost: invokeBrowserHostMock,
    } as unknown as Window["electronBridge"];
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

  it("auto-resolves non-approval dynamic tools", async () => {
    const { dispatch } = renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-echo",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-echo",
          tool: "desktop.echo",
          arguments: { text: "hello from tool" },
        },
      });
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-open-external",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-open",
          tool: "desktop.openExternal",
          arguments: { url: "https://example.com" },
        },
      });
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-echo", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
          contentItems: [expect.objectContaining({ text: "hello from tool" })],
        }),
      );
    });
    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-open-external", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
        }),
      );
    });

    expect(openExternalMock).toHaveBeenCalledWith("https://example.com");
    expect(execCommandMock).not.toHaveBeenCalled();

    const activities = dispatchedActions(dispatch).filter(
      (action): action is Extract<AppAction, { type: "session/activity/upsert" }> =>
        action.type === "session/activity/upsert",
    );
    expect(activities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "desktop.echo",
            status: "inProgress",
          }),
        }),
        expect.objectContaining({
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "desktop.echo",
            status: "completed",
            success: true,
          }),
        }),
        expect.objectContaining({
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "desktop.openExternal",
            status: "completed",
            success: true,
            url: "https://example.com",
          }),
        }),
      ]),
    );
  });

  it("auto-resolves embedded_browser dynamic tools through the browser session bridge", async () => {
    invokeBrowserSessionMock.mockResolvedValueOnce({
      ok: true,
      url: "https://example.com",
      title: "Example Domain",
    });

    const { dispatch } = renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-browser",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-browser",
          tool: "embedded_browser",
          arguments: {
            action: "navigate",
            url: "https://example.com",
          },
        },
      });
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-browser", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
          contentItems: [expect.objectContaining({ text: expect.stringContaining("Example Domain") })],
        }),
      );
    });

    expect(invokeBrowserSessionMock).toHaveBeenCalledWith({
      type: "navigate",
      url: "https://example.com",
    });
    expect(dispatchedActions(dispatch)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "embedded_browser",
            status: "completed",
            success: true,
          }),
        }),
      ]),
    );
  });

  it("routes embedded_browser open_external calls through the browser host bridge", async () => {
    invokeBrowserHostMock.mockResolvedValueOnce({
      visible: true,
      controlMode: "assistant",
      activeTabId: "tab-1",
      tabs: [{ id: "tab-1", title: "Example", url: "https://example.com", loading: false, canGoBack: false, canGoForward: false, faviconUrl: null }],
    });

    const { dispatch } = renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-browser-host",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-browser-host",
          tool: "embedded_browser",
          arguments: {
            action: "open_external",
          },
        },
      });
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-browser-host", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
          contentItems: [expect.objectContaining({ text: "Opened external URL: https://example.com" })],
        }),
      );
    });

    expect(invokeBrowserHostMock).toHaveBeenCalledWith({ type: "openExternal" });
    expect(dispatchedActions(dispatch)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            tool: "embedded_browser",
            action: "open_external",
            url: "https://example.com",
          }),
        }),
      ]),
    );
  });

  it("returns snapshot screenshots as inputImage content items", async () => {
    invokeBrowserSessionMock.mockResolvedValueOnce({
      url: "https://example.com",
      title: "Example",
      readyState: "complete",
      textExcerpt: "Hello world",
      htmlExcerpt: null,
      screenshotDataUrl: "data:image/png;base64,ZmFrZQ==",
    });

    const { dispatch } = renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-browser-snapshot",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-browser-snapshot",
          tool: "embedded_browser",
          arguments: {
            action: "snapshot",
            includeScreenshot: true,
          },
        },
      });
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-browser-snapshot", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
          contentItems: [
            expect.objectContaining({ type: "inputText", text: expect.stringContaining('"screenshotIncluded": true') }),
            expect.objectContaining({ type: "inputImage", imageUrl: "data:image/png;base64,ZmFrZQ==" }),
          ],
        }),
      );
    });
    expect(dispatchedActions(dispatch)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            tool: "embedded_browser",
            action: "snapshot",
            outputText: expect.stringContaining('"screenshotIncluded": true'),
            outputImages: ["data:image/png;base64,ZmFrZQ=="],
          }),
        }),
      ]),
    );
  });

  it("returns argument validation failures from embedded_browser without touching the bridge", async () => {
    renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-browser-invalid",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-browser-invalid",
          tool: "embedded_browser",
          arguments: {
            action: "navigate",
          },
        },
      });
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-browser-invalid", method: "item/tool/call" }),
        expect.objectContaining({
          success: false,
          contentItems: [expect.objectContaining({ text: expect.stringContaining("non-empty string argument: url") })],
        }),
      );
    });
    expect(invokeBrowserSessionMock).not.toHaveBeenCalledWith({ type: "navigate" });
  });

  it("requires approval before running desktop.execCommand dynamic tool", async () => {
    execCommandMock.mockResolvedValueOnce({
      exitCode: 0,
      stdout: "ok",
      stderr: "",
    });

    const state = createInitialState();
    state.session.approvals = [
      {
        kind: "dynamicTool",
        id: "approval-req-exec",
        requestId: "req-exec",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "call-exec",
        createdAt: Date.now(),
        submitting: false,
        submitted: false,
        error: null,
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-exec",
          tool: "desktop.execCommand",
          arguments: { command: "echo hi", cwd: "D:/github/codex", timeoutMs: 2000 },
        },
        availableDecisions: ["accept", "decline", "cancel"],
        selectedDecision: null,
      },
    ];
    const { dispatch, hook } = renderLifecycle(state);
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "item/tool/call",
        id: "req-exec",
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-exec",
          tool: "desktop.execCommand",
          arguments: { command: "echo hi", cwd: "D:/github/codex", timeoutMs: 2000 },
        },
      });
    });

    await waitFor(() => {
      expect(
        dispatch.mock.calls.some(
          ([action]) =>
            action.type === "session/approval/enqueue" && action.approval.kind === "dynamicTool",
        ),
      ).toBe(true);
    });
    const enqueueAction = dispatch.mock.calls
      .map(([action]) => action)
      .find(
        (
          action,
        ): action is Extract<AppAction, { type: "session/approval/enqueue" }> & {
          approval: Extract<
            Extract<AppAction, { type: "session/approval/enqueue" }>["approval"],
            { kind: "dynamicTool" }
          >;
        } =>
          action.type === "session/approval/enqueue" && action.approval.kind === "dynamicTool",
      );
    expect(enqueueAction?.approval.availableDecisions).toEqual(["accept", "decline", "cancel"]);
    expect(resolveServerRequestMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "req-exec" }),
      expect.anything(),
    );

    await act(async () => {
      await hook.result.current.submitApproval("approval-req-exec", "accept");
    });

    await waitFor(() => {
      expect(resolveServerRequestMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "req-exec", method: "item/tool/call" }),
        expect.objectContaining({
          success: true,
          contentItems: [expect.objectContaining({ text: expect.stringContaining("exitCode: 0") })],
        }),
      );
    });

    expect(execCommandMock).toHaveBeenCalledWith(
      expect.objectContaining({
        cwd: "D:/github/codex",
        timeoutMs: 2000,
      }),
    );
    const firstExecCall = execCommandMock.mock.calls.at(0);
    expect(firstExecCall).toBeDefined();
    if (!firstExecCall) {
      throw new Error("Expected execCommand to be called");
    }
    const execArgs = firstExecCall.at(0) as unknown as { command: string[] } | undefined;
    if (!execArgs) {
      throw new Error("Expected execCommand args");
    }
    expect(execArgs.command.at(-1)).toBe("echo hi");

    expect(dispatchedActions(dispatch)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "desktop.execCommand",
            status: "inProgress",
          }),
        }),
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            kind: "dynamicTool",
            tool: "desktop.execCommand",
            status: "completed",
            success: true,
          }),
        }),
      ]),
    );
  });

  it("maps non-dynamic decisions to cancel for dynamicTool approvals", async () => {
    const state = createInitialState();
    state.session.approvals = [
      {
        kind: "dynamicTool",
        id: "approval-req-exec",
        requestId: "req-exec",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "call-exec",
        createdAt: Date.now(),
        submitting: false,
        submitted: false,
        error: null,
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          callId: "call-exec",
          tool: "desktop.execCommand",
          arguments: { command: "echo hi" },
        },
        availableDecisions: ["accept", "decline", "cancel"],
        selectedDecision: null,
      },
    ];

    const { hook } = renderLifecycle(state);
    await act(async () => {
      await hook.result.current.submitApproval("approval-req-exec", "approved_for_session");
    });

    expect(execCommandMock).not.toHaveBeenCalled();
    expect(resolveServerRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: "req-exec", method: "item/tool/call" }),
      expect.objectContaining({
        success: false,
        contentItems: [expect.objectContaining({ text: expect.stringContaining("cancelled by user") })],
      }),
    );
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

  it("records ChatGPT auth refresh activity in the real session store", async () => {
    const { dispatch } = renderLifecycle();
    if (!serverRequestHandler) {
      throw new Error("Server request handler was not registered");
    }

    act(() => {
      serverRequestHandler?.({
        method: "account/chatgptAuthTokens/refresh",
        id: "req-refresh",
        params: {
          reason: "unauthorized",
          previousAccountId: "acct-1",
        },
      });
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

    expect(dispatchedActions(dispatch)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "session/activity/upsert",
          activity: expect.objectContaining({
            kind: "chatgptAuthRefresh",
            status: "completed",
            chatgptAccountId: "acct-1",
            planType: "plus",
          }),
        }),
      ]),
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

  it("maps unknown review decision inputs to abort (fail-closed)", async () => {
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
    ];

    const { hook } = renderLifecycle(state);
    await act(async () => {
      await hook.result.current.submitApproval("approval-apply", "accept");
    });

    expect(resolveServerRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "applyPatchApproval",
        id: "req-apply",
      }),
      { decision: "abort" },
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
        {
          method: "unknown/server/request",
          threadId: null,
        },
      );
    });
  });
});

