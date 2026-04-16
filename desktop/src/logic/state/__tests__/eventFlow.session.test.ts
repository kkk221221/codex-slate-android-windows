import { describe, expect, it } from "vitest";
import type { AppServerNotification } from "../../../shared/appserver";
import { handleServerNotification } from "../eventFlow";
import type { AppAction } from "../appTypes";

function dispatchActions(notification: AppServerNotification): AppAction[] {
  const actions: AppAction[] = [];
  handleServerNotification(notification, (action) => {
    actions.push(action);
  });
  return actions;
}

function findAction<T extends AppAction["type"]>(actions: AppAction[], type: T): Extract<AppAction, { type: T }> | undefined {
  return actions.find((action): action is Extract<AppAction, { type: T }> => action.type === type);
}

function expectLogLabel(notification: AppServerNotification, expectedLabel: string) {
  const actions = dispatchActions(notification);
  const logAction = findAction(actions, "log/add");
  expect(logAction?.entry.label).toBe(expectedLabel);
}

describe("eventFlow session notification mapping", () => {
  it("maps thread/started into thread state actions", () => {
    const notification = {
      method: "thread/started",
      params: {
        thread: {
          id: "thread-1",
          preview: "hello",
          name: "Thread One",
          modelProvider: "openai",
          cwd: "D:/github/codex",
          createdAt: 1,
          updatedAt: 2,
          status: { type: "idle" },
          archived: false,
          ephemeral: true,
          path: null,
          cliVersion: "0.1.0",
          source: "appServer",
          agentNickname: null,
          agentRole: null,
          gitInfo: null,
          turns: [],
        },
      },
    } as unknown as AppServerNotification;

    const actions = dispatchActions(notification);
    const setThread = findAction(actions, "session/thread");
    const upsertThread = findAction(actions, "session/thread/upsert");

    expect(setThread?.threadId).toBe("thread-1");
    expect(upsertThread?.thread.id).toBe("thread-1");
    expect(upsertThread?.thread.modelProvider).toBe("openai");
    expect(upsertThread?.thread.createdAt).toBe(1_000);
    expect(upsertThread?.thread.updatedAt).toBe(2_000);
  });

  it("maps plan delta notifications into plan and tool-event actions", () => {
    const notification = {
      method: "item/plan/delta",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        delta: "step-1",
      },
    } as unknown as AppServerNotification;

    const actions = dispatchActions(notification);
    const planDelta = findAction(actions, "session/turn/planDelta");
    const toolEvent = findAction(actions, "session/toolEvent/add");

    expect(planDelta?.delta).toBe("step-1");
    expect(planDelta?.threadId).toBe("thread-1");
    expect(planDelta?.turnId).toBe("turn-1");
    expect(toolEvent?.event.kind).toBe("planDelta");
    expect(toolEvent?.event.threadId).toBe("thread-1");
  });

  it("maps turn plan/diff updates with thread+turn identifiers", () => {
    const planNotification = {
      method: "turn/plan/updated",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        explanation: "next",
        plan: [],
      },
    } as unknown as AppServerNotification;
    const diffNotification = {
      method: "turn/diff/updated",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        diff: "@@",
      },
    } as unknown as AppServerNotification;

    const planActions = dispatchActions(planNotification);
    const diffActions = dispatchActions(diffNotification);
    const plan = findAction(planActions, "session/turn/plan");
    const diff = findAction(diffActions, "session/turn/diff");

    expect(plan?.threadId).toBe("thread-1");
    expect(plan?.turnId).toBe("turn-1");
    expect(diff?.threadId).toBe("thread-1");
    expect(diff?.turnId).toBe("turn-1");
  });

  it("maps item/started webSearch detail into serialized tool event", () => {
    const notification = {
      method: "item/started",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        item: {
          type: "webSearch",
          id: "item-web-1",
          query: "codex desktop",
          action: {
            type: "search",
            query: "codex desktop",
            queries: ["codex desktop"],
          },
        },
      },
    } as unknown as AppServerNotification;

    const actions = dispatchActions(notification);
    const toolEvent = findAction(actions, "session/toolEvent/add");
    const toolItem = findAction(actions, "session/toolItem/upsert");

    expect(toolEvent?.event.kind).toBe("itemStarted");
    expect(toolEvent?.event.title).toContain("web search");
    expect(toolEvent?.event.detail).toContain("\"type\": \"search\"");
    expect(toolItem?.threadId).toBe("thread-1");
    expect(toolItem?.item.type).toBe("webSearch");
  });

  it("maps collabAgentToolCall notifications into tool events", () => {
    const notification = {
      method: "item/completed",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        item: {
          type: "collabAgentToolCall",
          id: "item-collab-1",
          tool: "wait",
          status: "failed",
          senderThreadId: "thread-1",
          receiverThreadIds: ["thread-2", "thread-3"],
          prompt: null,
          agentsStates: {
            "thread-2": {
              status: "completed",
              message: null,
            },
            "thread-3": {
              status: "errored",
              message: "timed out",
            },
          },
        },
      },
    } as unknown as AppServerNotification;

    const actions = dispatchActions(notification);
    const toolEvent = findAction(actions, "session/toolEvent/add");

    expect(toolEvent?.event.kind).toBe("itemCompleted");
    expect(toolEvent?.event.title).toBe("collab: wait");
    expect(toolEvent?.event.detail).toContain("status=failed");
    expect(toolEvent?.event.itemStatus).toBe("failed");
    expect(toolEvent?.event.detail).toContain("receivers=thread-2, thread-3");
    expect(toolEvent?.event.detail).toContain("agents=completed=1, errored=1");
    expect(toolEvent?.event.collab).toMatchObject({
      senderThreadId: "thread-1",
      receiverThreadIds: ["thread-2", "thread-3"],
      tool: "wait",
      status: "failed",
    });
  });

  it("maps serverRequest/resolved into approval resolved action", () => {
    const notification = {
      method: "serverRequest/resolved",
      params: {
        threadId: "thread-1",
        requestId: "request-1",
      },
    } as unknown as AppServerNotification;

    const actions = dispatchActions(notification);
    const resolved = findAction(actions, "session/approval/resolved");

    expect(resolved?.requestId).toBe("request-1");
  });

  it("maps thread/closed and thread/compacted into explicit log labels", () => {
    expectLogLabel(
      {
        method: "thread/closed",
        params: {},
      } as unknown as AppServerNotification,
      "Thread closed",
    );
    expectLogLabel(
      {
        method: "thread/compacted",
        params: {},
      } as unknown as AppServerNotification,
      "Thread compacted",
    );
  });

  it("maps thread/closed into session/thread/closed action", () => {
    const actions = dispatchActions({
      method: "thread/closed",
      params: {
        threadId: "thread-closed-1",
      },
    } as unknown as AppServerNotification);

    const mapped = findAction(actions, "session/thread/closed");
    expect(mapped?.threadId).toBe("thread-closed-1");
  });

  it("maps thread/tokenUsage/updated into explicit log label", () => {
    expectLogLabel(
      {
        method: "thread/tokenUsage/updated",
        params: {},
      } as unknown as AppServerNotification,
      "Thread token usage updated",
    );
  });

  it("maps account and app notifications into explicit log labels", () => {
    expectLogLabel(
      {
        method: "app/list/updated",
        params: {},
      } as unknown as AppServerNotification,
      "App list updated",
    );
    expectLogLabel(
      {
        method: "account/login/completed",
        params: {},
      } as unknown as AppServerNotification,
      "Account login completed",
    );
    expectLogLabel(
      {
        method: "account/rateLimits/updated",
        params: { rateLimits: { limitId: null, limitName: null, primary: null, secondary: null, credits: null, planType: null } },
      } as unknown as AppServerNotification,
      "Account rate limits updated",
    );
    expectLogLabel(
      {
        method: "loginChatGptComplete",
        params: {},
      } as unknown as AppServerNotification,
      "ChatGPT login completed",
    );
    expectLogLabel(
      {
        method: "authStatusChange",
        params: {},
      } as unknown as AppServerNotification,
      "Auth status changed",
    );
    expectLogLabel(
      {
        method: "mcpServer/oauthLogin/completed",
        params: { name: "github", success: true },
      } as unknown as AppServerNotification,
      "MCP OAuth login completed",
    );
  });

  it("maps account/rateLimits/updated into settings rate-limits action", () => {
    const actions = dispatchActions({
      method: "account/rateLimits/updated",
      params: {
        rateLimits: {
          limitId: "codex",
          limitName: "Codex",
          primary: null,
          secondary: null,
          credits: null,
          planType: null,
        },
      },
    } as unknown as AppServerNotification);

    const mapped = findAction(actions, "settings/account/rateLimits/updated");
    expect(mapped?.rateLimits.limitId).toBe("codex");
  });

  it("maps mcp oauth completion into settings state action", () => {
    const actions = dispatchActions({
      method: "mcpServer/oauthLogin/completed",
      params: {
        name: "github",
        success: false,
        error: "oauth denied",
      },
    } as unknown as AppServerNotification);

    const completion = findAction(actions, "settings/mcp/oauth/completed");
    expect(completion?.name).toBe("github");
    expect(completion?.success).toBe(false);
    expect(completion?.error).toBe("oauth denied");
  });

  it("maps warnings, notices and reroute notifications into explicit log labels", () => {
    expectLogLabel(
      {
        method: "configWarning",
        params: {},
      } as unknown as AppServerNotification,
      "Config warning",
    );
    expectLogLabel(
      {
        method: "deprecationNotice",
        params: {},
      } as unknown as AppServerNotification,
      "Deprecation notice",
    );
    expectLogLabel(
      {
        method: "model/rerouted",
        params: {},
      } as unknown as AppServerNotification,
      "Model rerouted",
    );
  });

  it("maps app-list, warnings, notices and reroute notifications into state actions", () => {
    const appActions = dispatchActions({
      method: "app/list/updated",
      params: {
        data: [
          {
            id: "app-1",
            name: "Browser",
            description: null,
            logoUrl: null,
            logoUrlDark: null,
            distributionChannel: null,
            branding: null,
            appMetadata: null,
            labels: null,
            installUrl: null,
            isAccessible: true,
            isEnabled: true,
          },
        ],
      },
    } as unknown as AppServerNotification);
    const appList = findAction(appActions, "settings/apps/listUpdated");
    expect(appList?.apps[0]?.id).toBe("app-1");
    expect(typeof appList?.timestamp).toBe("number");

    const warningActions = dispatchActions({
      method: "configWarning",
      params: {
        summary: "Invalid config",
        details: "unknown model",
        path: "config.toml",
      },
    } as unknown as AppServerNotification);
    const warning = findAction(warningActions, "settings/configWarning/upsert");
    expect(warning?.warning.summary).toBe("Invalid config");

    const noticeActions = dispatchActions({
      method: "deprecationNotice",
      params: {
        summary: "old config key",
        details: "use new key",
      },
    } as unknown as AppServerNotification);
    const notice = findAction(noticeActions, "settings/deprecationNotice/upsert");
    expect(notice?.notice.summary).toBe("old config key");

    const rerouteActions = dispatchActions({
      method: "model/rerouted",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        fromModel: "deepseek:chat",
        toModel: "openai:gpt-5-mini",
        reason: "highRiskCyberActivity",
      },
    } as unknown as AppServerNotification);
    const reroute = findAction(rerouteActions, "session/model/rerouted");
    expect(reroute?.event.toModel).toBe("openai:gpt-5-mini");
  });

  it("maps reasoning summary part and raw response notifications into explicit log labels", () => {
    expectLogLabel(
      {
        method: "item/reasoning/summaryPartAdded",
        params: {},
      } as unknown as AppServerNotification,
      "Reasoning summary part added",
    );
    expectLogLabel(
      {
        method: "rawResponseItem/completed",
        params: {},
      } as unknown as AppServerNotification,
      "Raw response item completed",
    );
  });

  it("maps thread realtime notifications into explicit log labels", () => {
    expectLogLabel(
      {
        method: "thread/realtime/started",
        params: {},
      } as unknown as AppServerNotification,
      "Thread realtime started",
    );
    expectLogLabel(
      {
        method: "thread/realtime/itemAdded",
        params: {},
      } as unknown as AppServerNotification,
      "Thread realtime item added",
    );
    expectLogLabel(
      {
        method: "thread/realtime/outputAudio/delta",
        params: {},
      } as unknown as AppServerNotification,
      "Thread realtime output audio delta",
    );
    expectLogLabel(
      {
        method: "thread/realtime/error",
        params: {},
      } as unknown as AppServerNotification,
      "Thread realtime error",
    );
    expectLogLabel(
      {
        method: "thread/realtime/closed",
        params: {},
      } as unknown as AppServerNotification,
      "Thread realtime closed",
    );
  });

  it("maps windows, sessionConfigured and fuzzy file search notifications into explicit log labels", () => {
    expectLogLabel(
      {
        method: "windows/worldWritableWarning",
        params: {},
      } as unknown as AppServerNotification,
      "Windows world writable warning",
    );
    expectLogLabel(
      {
        method: "windowsSandbox/setupCompleted",
        params: {},
      } as unknown as AppServerNotification,
      "Windows sandbox setup completed",
    );
    expectLogLabel(
      {
        method: "sessionConfigured",
        params: {},
      } as unknown as AppServerNotification,
      "Session configured",
    );
    expectLogLabel(
      {
        method: "fuzzyFileSearch/sessionUpdated",
        params: {},
      } as unknown as AppServerNotification,
      "Fuzzy file search session updated",
    );
    expectLogLabel(
      {
        method: "fuzzyFileSearch/sessionCompleted",
        params: {},
      } as unknown as AppServerNotification,
      "Fuzzy file search session completed",
    );
  });
});

