import type { ThreadItem } from "../../../protocol/v2/ThreadItem";
import type { Turn } from "../../../protocol/v2/Turn";
import type { ToolEventEntry, TranscriptEntry } from "../appTypes";

export interface HydratedThreadData {
  transcript: TranscriptEntry[];
  toolEvents: ToolEventEntry[];
  toolItems: ThreadItem[];
}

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

function makeTranscriptEntry(
  role: TranscriptEntry["role"],
  markdown: string,
  index: number,
  turnId: string,
): TranscriptEntry {
  const timestamp = Date.now() + index;
  return {
    id: `hydrate-${role}-${timestamp}-${index}`,
    timestamp,
    role,
    markdown,
    turnId,
  };
}

function summarizeUserInput(item: Extract<ThreadItem, { type: "userMessage" }>): string {
  const parts = item.content.map((input) => {
    if (input.type === "text") {
      return input.text;
    }
    if (input.type === "image") {
      return `[image] ${input.url}`;
    }
    if (input.type === "localImage") {
      return `[local image] ${input.path}`;
    }
    if (input.type === "mention") {
      return `[@${input.name}]`;
    }
    return `[skill] ${input.name}`;
  });
  return parts.join("\n").trim();
}

function transcriptFromItem(item: ThreadItem, index: number, turnId: string): TranscriptEntry | null {
  if (item.type === "agentMessage") {
    return makeTranscriptEntry("assistant", item.text, index, turnId);
  }
  if (item.type === "reasoning") {
    const text = [...item.summary, ...item.content].filter(Boolean).join("\n\n").trim();
    return text ? makeTranscriptEntry("reasoning", text, index, turnId) : null;
  }
  if (item.type === "userMessage") {
    const text = summarizeUserInput(item);
    return text ? makeTranscriptEntry("user", text, index, turnId) : null;
  }
  return null;
}

function makeToolEvent(
  kind: ToolEventEntry["kind"],
  threadId: string,
  turnId: string,
  itemId: string,
  title: string,
  detail: string,
  index: number,
  itemStatus?: ToolEventEntry["itemStatus"],
): ToolEventEntry {
  const timestamp = Date.now() + index;
  return {
    id: `hydrate-event-${threadId}-${turnId}-${itemId}-${index}`,
    timestamp,
    lastUpdatedAt: timestamp,
    kind,
    threadId,
    turnId,
    itemId,
    title,
    detail,
    ...(itemStatus ? { itemStatus } : {}),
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

function toolEventFromItem(
  threadId: string,
  turnId: string,
  item: ThreadItem,
  index: number,
): ToolEventEntry | null {
  switch (item.type) {
    case "commandExecution":
      return makeToolEvent(
        item.status === "inProgress" ? "itemStarted" : "itemCompleted",
        threadId,
        turnId,
        item.id,
        `command: ${item.command}`,
        item.aggregatedOutput ?? "",
        index,
        item.status,
      );
    case "fileChange":
      return makeToolEvent(
        item.status === "inProgress" ? "itemStarted" : "itemCompleted",
        threadId,
        turnId,
        item.id,
        `file change (${item.status})`,
        `${item.changes.length} file(s)`,
        index,
        item.status,
      );
    case "mcpToolCall":
      return makeToolEvent(
        item.status === "inProgress" ? "itemStarted" : "itemCompleted",
        threadId,
        turnId,
        item.id,
        `mcp: ${item.server}/${item.tool}`,
        item.error?.message ?? (item.result ? JSON.stringify(item.result) : item.status),
        index,
        item.status,
      );
    case "dynamicToolCall":
      return makeToolEvent(
        item.status === "inProgress" ? "itemStarted" : "itemCompleted",
        threadId,
        turnId,
        item.id,
        `tool: ${item.tool}`,
        item.success == null ? item.status : `success=${item.success}`,
        index,
        item.status,
      );
    case "webSearch":
      return makeToolEvent(
        "itemCompleted",
        threadId,
        turnId,
        item.id,
        `web search: ${item.query}`,
        item.action ? JSON.stringify(item.action) : item.query,
        index,
      );
    case "collabAgentToolCall": {
      const prompt =
        typeof item.prompt === "string" && item.prompt.trim().length > 0 ? item.prompt.trim() : "-";
      const receiverSummary =
        item.receiverThreadIds.length > 0 ? item.receiverThreadIds.join(", ") : "-";
      const event = makeToolEvent(
        item.status === "inProgress" ? "itemStarted" : "itemCompleted",
        threadId,
        turnId,
        item.id,
        `collab: ${item.tool}`,
        [
          `status=${item.status}`,
          `sender=${item.senderThreadId}`,
          `receivers=${receiverSummary}`,
          `prompt=${prompt}`,
          `agents=${summarizeCollabAgentsState(item.agentsStates)}`,
        ].join("; "),
        index,
        item.status,
      );
      return {
        ...event,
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

export function hydrateFromTurns(threadId: string, turns: Turn[]): HydratedThreadData {
  const transcript: TranscriptEntry[] = [];
  const toolEvents: ToolEventEntry[] = [];
  const toolItems: ThreadItem[] = [];
  let sequence = 0;

  for (const turn of turns) {
    for (const item of turn.items) {
      sequence += 1;
      const entry = transcriptFromItem(item, sequence, turn.id);
      if (entry) {
        transcript.push(entry);
      }

      const event = toolEventFromItem(threadId, turn.id, item, sequence);
      if (event) {
        toolEvents.push(event);
      }

      switch (item.type) {
        case "commandExecution":
        case "fileChange":
        case "mcpToolCall":
        case "dynamicToolCall":
        case "webSearch":
        case "collabAgentToolCall":
          toolItems.push(item);
          break;
        default:
          break;
      }
    }
  }

  return { transcript, toolEvents, toolItems };
}

