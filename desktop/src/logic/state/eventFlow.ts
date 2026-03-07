import type { AppServerNotification } from "../../shared/appserver";
import type { Thread } from "../../protocol/v2/Thread";
import type { ThreadItem } from "../../protocol/v2/ThreadItem";
import type { AppAction, LogEntry, LogLevel, ThreadListEntry, ToolEventEntry } from "./appTypes";

export type AppDispatch = (action: AppAction) => void;

function compactCollabAgentStates(
  agentsStates: Extract<ThreadItem, { type: "collabAgentToolCall" }>["agentsStates"],
): NonNullable<ToolEventEntry["collab"]>["agentsStates"] {
  const next: NonNullable<ToolEventEntry["collab"]>["agentsStates"] = {};
  for (const [threadId, agentState] of Object.entries(agentsStates)) {
    if (!agentState) {
      continue;
    }
    next[threadId] = agentState;
  }
  return next;
}

function makeLog(level: LogLevel, label: string, detail: string): LogEntry {
  return {
    id: `${level}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    level,
    label,
    detail,
  };
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch (_error) {
    return String(value);
  }
}

function normalizeItemToText(item: ThreadItem): { role: "agent" | "reasoning"; text: string } | null {
  switch (item.type) {
    case "agentMessage":
      return { role: "agent", text: item.text };
    case "reasoning": {
      const summary = item.summary.join("\n");
      const content = item.content.join("\n");
      const text = [summary, content].filter((part) => part.trim().length > 0).join("\n\n");
      return text ? { role: "reasoning", text } : null;
    }
    default:
      return null;
  }
}

function isInspectableToolItem(item: ThreadItem): boolean {
  switch (item.type) {
    case "commandExecution":
    case "fileChange":
    case "mcpToolCall":
    case "dynamicToolCall":
    case "collabAgentToolCall":
    case "webSearch":
      return true;
    default:
      return false;
  }
}

function makeToolEvent(
  kind: ToolEventEntry["kind"],
  threadId: string,
  turnId: string,
  itemId: string,
  title: string,
  detail: string,
  itemStatus?: ToolEventEntry["itemStatus"],
  collab?: ToolEventEntry["collab"],
): ToolEventEntry {
  const now = Date.now();
  return {
    id: `${kind}-${threadId}-${turnId}-${itemId}-${now}`,
    timestamp: now,
    lastUpdatedAt: now,
    kind,
    threadId,
    turnId,
    itemId,
    title,
    detail,
    ...(itemStatus ? { itemStatus } : {}),
    ...(collab ? { collab } : {}),
  };
}

function toThreadListEntry(thread: Thread, archived = false): ThreadListEntry {
  return {
    id: thread.id,
    preview: thread.preview,
    name: thread.name,
    modelProvider: thread.modelProvider,
    cwd: thread.cwd,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    status: thread.status,
    archived,
    ephemeral: thread.ephemeral,
  };
}

function summarizeCollabAgentsState(
  agentsStates: Extract<ThreadItem, { type: "collabAgentToolCall" }>["agentsStates"],
): string {
  const entries = Object.entries(agentsStates);
  if (entries.length === 0) {
    return "none";
  }
  const statusCounts = new Map<string, number>();
  for (const [, agentState] of entries) {
    if (!agentState) {
      continue;
    }
    statusCounts.set(agentState.status, (statusCounts.get(agentState.status) ?? 0) + 1);
  }
  return Array.from(statusCounts.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([status, count]) => `${status}=${count}`)
    .join(", ");
}

type ToolEventSummary = {
  title: string;
  detail: string;
  itemStatus?: ToolEventEntry["itemStatus"];
  collab?: ToolEventEntry["collab"];
};

function summarizeThreadItemForToolEvent(item: ThreadItem): ToolEventSummary | null {
  switch (item.type) {
    case "commandExecution":
      return {
        title: `command: ${item.command}`,
        detail: item.aggregatedOutput ?? "",
        itemStatus: item.status,
      };
    case "fileChange":
      return {
        title: `file change (${item.status})`,
        detail: `${item.changes.length} file(s)`,
        itemStatus: item.status,
      };
    case "mcpToolCall":
      return {
        title: `mcp: ${item.server}/${item.tool}`,
        detail: item.error?.message ?? (item.result ? JSON.stringify(item.result) : item.status),
        itemStatus: item.status,
      };
    case "dynamicToolCall":
      return {
        title: `tool: ${item.tool}`,
        detail: item.success == null ? item.status : `success=${item.success}`,
        itemStatus: item.status,
      };
    case "plan":
      return { title: "plan item", detail: item.text };
    case "webSearch":
      return {
        title: `web search: ${item.query}`,
        detail: item.action ? safeStringify(item.action) : "started",
      };
    case "collabAgentToolCall": {
      const prompt =
        typeof item.prompt === "string" && item.prompt.trim().length > 0 ? item.prompt.trim() : "-";
      const receiverSummary =
        item.receiverThreadIds.length > 0 ? item.receiverThreadIds.join(", ") : "-";
      return {
        title: `collab: ${item.tool}`,
        detail: [
          `status=${item.status}`,
          `sender=${item.senderThreadId}`,
          `receivers=${receiverSummary}`,
          `prompt=${prompt}`,
          `agents=${summarizeCollabAgentsState(item.agentsStates)}`,
        ].join("; "),
        itemStatus: item.status,
        collab: {
          senderThreadId: item.senderThreadId,
          receiverThreadIds: [...item.receiverThreadIds],
          tool: item.tool,
          status: item.status,
          prompt: item.prompt,
          agentsStates: compactCollabAgentStates(item.agentsStates),
        },
      };
    }
    default:
      return null;
  }
}

function summarizeNotification(notification: AppServerNotification): { label: string; detail: string } {
  const detail = safeStringify(notification.params);
  switch (notification.method) {
    case "thread/started":
      return { label: "Thread started", detail };
    case "thread/closed":
      return { label: "Thread closed", detail };
    case "thread/tokenUsage/updated":
      return { label: "Thread token usage updated", detail };
    case "thread/compacted":
      return { label: "Thread compacted", detail };
    case "turn/started":
      return { label: "Turn started", detail };
    case "turn/completed":
      return { label: "Turn completed", detail };
    case "item/started":
      return { label: "Item started", detail };
    case "item/completed":
      return { label: "Item completed", detail };
    case "rawResponseItem/completed":
      return { label: "Raw response item completed", detail };
    case "item/agentMessage/delta":
      return { label: "Agent delta", detail };
    case "item/reasoning/summaryTextDelta":
    case "item/reasoning/textDelta":
      return { label: "Reasoning delta", detail };
    case "item/reasoning/summaryPartAdded":
      return { label: "Reasoning summary part added", detail };
    case "mcpServer/oauthLogin/completed":
      return { label: "MCP OAuth login completed", detail };
    case "app/list/updated":
      return { label: "App list updated", detail };
    case "account/login/completed":
      return { label: "Account login completed", detail };
    case "account/rateLimits/updated":
      return { label: "Account rate limits updated", detail };
    case "loginChatGptComplete":
      return { label: "ChatGPT login completed", detail };
    case "authStatusChange":
      return { label: "Auth status changed", detail };
    case "configWarning":
      return { label: "Config warning", detail };
    case "deprecationNotice":
      return { label: "Deprecation notice", detail };
    case "model/rerouted":
      return { label: "Model rerouted", detail };
    case "thread/realtime/started":
      return { label: "Thread realtime started", detail };
    case "thread/realtime/itemAdded":
      return { label: "Thread realtime item added", detail };
    case "thread/realtime/outputAudio/delta":
      return { label: "Thread realtime output audio delta", detail };
    case "thread/realtime/error":
      return { label: "Thread realtime error", detail };
    case "thread/realtime/closed":
      return { label: "Thread realtime closed", detail };
    case "windows/worldWritableWarning":
      return { label: "Windows world writable warning", detail };
    case "windowsSandbox/setupCompleted":
      return { label: "Windows sandbox setup completed", detail };
    case "sessionConfigured":
      return { label: "Session configured", detail };
    case "fuzzyFileSearch/sessionUpdated":
      return { label: "Fuzzy file search session updated", detail };
    case "fuzzyFileSearch/sessionCompleted":
      return { label: "Fuzzy file search session completed", detail };
    case "error":
      return { label: "Server error", detail };
    default:
      return { label: notification.method, detail };
  }
}

export function dispatchSystemLog(dispatch: AppDispatch, label: string, detail: string, level: LogLevel = "sys") {
  dispatch({
    type: "log/add",
    entry: makeLog(level, label, detail),
  });
}

export function handleServerNotification(notification: AppServerNotification, dispatch: AppDispatch) {
  const summary = summarizeNotification(notification);
  dispatch({
    type: "log/add",
    entry: makeLog(notification.method === "error" ? "err" : "evt", summary.label, summary.detail),
  });

  switch (notification.method) {
    case "thread/started":
      dispatch({ type: "session/thread", threadId: notification.params.thread.id });
      dispatch({ type: "session/thread/upsert", thread: toThreadListEntry(notification.params.thread) });
      break;
    case "thread/status/changed":
      dispatch({
        type: "session/thread/status",
        threadId: notification.params.threadId,
        status: notification.params.status,
      });
      break;
    case "thread/name/updated":
      dispatch({
        type: "session/thread/name",
        threadId: notification.params.threadId,
        name: notification.params.threadName ?? null,
      });
      break;
    case "thread/archived":
      dispatch({
        type: "session/thread/archiveState",
        threadId: notification.params.threadId,
        archived: true,
      });
      break;
    case "thread/unarchived":
      dispatch({
        type: "session/thread/archiveState",
        threadId: notification.params.threadId,
        archived: false,
      });
      break;
    case "thread/closed":
      dispatch({
        type: "session/thread/closed",
        threadId: notification.params.threadId,
      });
      break;
    case "thread/tokenUsage/updated":
    case "thread/compacted":
    case "loginChatGptComplete":
    case "authStatusChange":
    case "item/reasoning/summaryPartAdded":
    case "rawResponseItem/completed":
    case "thread/realtime/started":
    case "thread/realtime/itemAdded":
    case "thread/realtime/outputAudio/delta":
    case "thread/realtime/error":
    case "thread/realtime/closed":
    case "windows/worldWritableWarning":
    case "windowsSandbox/setupCompleted":
    case "sessionConfigured":
    case "fuzzyFileSearch/sessionUpdated":
    case "fuzzyFileSearch/sessionCompleted":
      break;
    case "app/list/updated":
      dispatch({
        type: "settings/apps/listUpdated",
        apps: notification.params.data,
        timestamp: Date.now(),
      });
      break;
    case "account/login/completed":
      dispatch({
        type: "settings/account/login/completed",
        loginId: notification.params.loginId,
        success: notification.params.success,
        error: notification.params.error ?? null,
      });
      break;
    case "account/updated":
      dispatch({
        type: "settings/account/authMode",
        authMode: notification.params.authMode,
      });
      break;
    case "configWarning":
      dispatch({
        type: "settings/configWarning/upsert",
        warning: notification.params,
      });
      break;
    case "deprecationNotice":
      dispatch({
        type: "settings/deprecationNotice/upsert",
        notice: notification.params,
      });
      break;
    case "model/rerouted":
      dispatch({
        type: "session/model/rerouted",
        event: notification.params,
      });
      break;
    case "account/rateLimits/updated":
      dispatch({
        type: "settings/account/rateLimits/updated",
        rateLimits: notification.params.rateLimits,
      });
      break;
    case "mcpServer/oauthLogin/completed":
      dispatch({
        type: "settings/mcp/oauth/completed",
        name: notification.params.name,
        success: notification.params.success,
        error: notification.params.error ?? null,
        timestamp: Date.now(),
      });
      break;
    case "turn/started":
      dispatch({
        type: "session/turn/startedRemote",
        threadId: notification.params.threadId,
        turnId: notification.params.turn.id,
      });
      break;
    case "item/agentMessage/delta":
      dispatch({
        type: "session/agent/delta",
        threadId: notification.params.threadId,
        turnId: notification.params.turnId,
        delta: notification.params.delta,
      });
      break;
    case "item/reasoning/summaryTextDelta":
    case "item/reasoning/textDelta":
      dispatch({
        type: "session/reasoning/delta",
        threadId: notification.params.threadId,
        turnId: notification.params.turnId,
        delta: notification.params.delta,
      });
      break;
    case "turn/plan/updated":
      dispatch({
        type: "session/turn/plan",
        threadId: notification.params.threadId,
        turnId: notification.params.turnId,
        explanation: notification.params.explanation,
        steps: notification.params.plan,
      });
      break;
    case "turn/diff/updated":
      dispatch({
        type: "session/turn/diff",
        threadId: notification.params.threadId,
        turnId: notification.params.turnId,
        diff: notification.params.diff,
      });
      break;
    case "item/plan/delta":
      dispatch({
        type: "session/turn/planDelta",
        threadId: notification.params.threadId,
        turnId: notification.params.turnId,
        itemId: notification.params.itemId,
        delta: notification.params.delta,
      });
      dispatch({
        type: "session/toolEvent/add",
        event: makeToolEvent(
          "planDelta",
          notification.params.threadId,
          notification.params.turnId,
          notification.params.itemId,
          "plan delta",
          notification.params.delta,
        ),
      });
      break;
    case "item/commandExecution/outputDelta":
      dispatch({
        type: "session/toolEvent/add",
        event: makeToolEvent(
          "commandOutput",
          notification.params.threadId,
          notification.params.turnId,
          notification.params.itemId,
          "command output",
          notification.params.delta,
        ),
      });
      break;
    case "item/fileChange/outputDelta":
      dispatch({
        type: "session/toolEvent/add",
        event: makeToolEvent(
          "fileOutput",
          notification.params.threadId,
          notification.params.turnId,
          notification.params.itemId,
          "file change output",
          notification.params.delta,
        ),
      });
      break;
    case "item/commandExecution/terminalInteraction":
      dispatch({
        type: "session/toolEvent/add",
        event: makeToolEvent(
          "terminalInput",
          notification.params.threadId,
          notification.params.turnId,
          notification.params.itemId,
          "terminal input",
          notification.params.stdin,
        ),
      });
      break;
    case "item/mcpToolCall/progress":
      dispatch({
        type: "session/toolEvent/add",
        event: makeToolEvent(
          "mcpProgress",
          notification.params.threadId,
          notification.params.turnId,
          notification.params.itemId,
          "mcp progress",
          notification.params.message,
        ),
      });
      break;
    case "serverRequest/resolved":
      dispatch({
        type: "session/approval/resolved",
        requestId: notification.params.requestId,
      });
      break;
    case "item/started": {
      if (isInspectableToolItem(notification.params.item)) {
        dispatch({
          type: "session/toolItem/upsert",
          threadId: notification.params.threadId,
          item: notification.params.item,
        });
      }
      const summaryEvent = summarizeThreadItemForToolEvent(notification.params.item);
      if (summaryEvent) {
        dispatch({
          type: "session/toolEvent/add",
          event: makeToolEvent(
            "itemStarted",
            notification.params.threadId,
            notification.params.turnId,
            notification.params.item.id,
            summaryEvent.title,
            summaryEvent.detail,
            summaryEvent.itemStatus,
            summaryEvent.collab,
          ),
        });
      }
      break;
    }
    case "item/completed": {
      if (isInspectableToolItem(notification.params.item)) {
        dispatch({
          type: "session/toolItem/upsert",
          threadId: notification.params.threadId,
          item: notification.params.item,
        });
      }
      const normalized = normalizeItemToText(notification.params.item);
      if (!normalized) {
        const summaryEvent = summarizeThreadItemForToolEvent(notification.params.item);
        if (summaryEvent) {
          dispatch({
            type: "session/toolEvent/add",
            event: makeToolEvent(
              "itemCompleted",
              notification.params.threadId,
              notification.params.turnId,
              notification.params.item.id,
              summaryEvent.title,
              summaryEvent.detail,
              summaryEvent.itemStatus,
              summaryEvent.collab,
            ),
          });
        }
        break;
      }
      if (normalized.role === "agent") {
        dispatch({
          type: "session/agent/final",
          threadId: notification.params.threadId,
          turnId: notification.params.turnId,
          text: normalized.text,
        });
      } else {
        dispatch({
          type: "session/reasoning/final",
          threadId: notification.params.threadId,
          turnId: notification.params.turnId,
          text: normalized.text,
        });
      }
      const summaryEvent = summarizeThreadItemForToolEvent(notification.params.item);
      if (summaryEvent) {
        dispatch({
          type: "session/toolEvent/add",
          event: makeToolEvent(
            "itemCompleted",
            notification.params.threadId,
            notification.params.turnId,
              notification.params.item.id,
              summaryEvent.title,
              summaryEvent.detail,
              summaryEvent.itemStatus,
              summaryEvent.collab,
            ),
          });
      }
      break;
    }
    case "turn/completed":
      dispatch({
        type: "session/turn/status",
        threadId: notification.params.threadId,
        turnId: notification.params.turn.id,
        status: notification.params.turn.status,
        error: notification.params.turn.error?.message ?? null,
      });
      break;
    case "error":
      dispatch({
        type: "session/error",
        threadId: notification.params.threadId,
        error: notification.params.error.message,
      });
      break;
    default:
      break;
  }
}

export function parseErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return safeStringify(error);
}

