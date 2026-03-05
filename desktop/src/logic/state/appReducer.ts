import type { AppAction, AppState, ToolEventEntry, TranscriptEntry } from "./appTypes";
import { INITIAL_APP_STATE } from "./appTypes";

const MAX_LOGS = 500;
const MAX_TOOL_EVENTS = 500;
const MAX_COLLAB_LINKS = 500;
const MAX_MODEL_REROUTES = 200;
const MAX_SETTINGS_NOTICE_ITEMS = 200;

function appendTranscriptEntry(
  transcript: TranscriptEntry[],
  role: TranscriptEntry["role"],
  markdown: string,
): TranscriptEntry[] {
  const trimmed = markdown.trim();
  if (!trimmed) {
    return transcript;
  }
  return [
    ...transcript,
    {
      id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      role,
      markdown: trimmed,
    },
  ];
}

function withLog(state: AppState, action: Extract<AppAction, { type: "log/add" }>): AppState {
  const nextLogs = [...state.logs, action.entry];
  return {
    ...state,
    logs: nextLogs.length > MAX_LOGS ? nextLogs.slice(nextLogs.length - MAX_LOGS) : nextLogs,
  };
}

function upsertThread(
  threads: AppState["session"]["threads"],
  thread: AppState["session"]["threads"][number],
): AppState["session"]["threads"] {
  const next = threads.some((item) => item.id === thread.id)
    ? threads.map((item) => (item.id === thread.id ? { ...item, ...thread } : item))
    : [thread, ...threads];
  return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
}

function shouldIgnoreThreadScopedAction(
  state: AppState,
  threadId: string,
): boolean {
  if (!state.session.threadId) {
    return false;
  }
  return state.session.threadId !== threadId;
}

function shouldIgnoreTurnScopedAction(
  state: AppState,
  threadId: string,
  turnId: string,
): boolean {
  if (shouldIgnoreThreadScopedAction(state, threadId)) {
    return true;
  }
  return state.session.activeTurnId !== turnId;
}

function withToolEvent(
  toolEvents: AppState["session"]["toolEvents"],
  event: AppState["session"]["toolEvents"][number],
): AppState["session"]["toolEvents"] {
  const phase = tracePhaseFor(event);
  if (phase === "delta") {
    const next = [...toolEvents, annotateToolEvent(toolEvents, event)];
    return next.length > MAX_TOOL_EVENTS ? next.slice(next.length - MAX_TOOL_EVENTS) : next;
  }

  const traceId = traceIdFor(event);
  let lifecycleIndex = -1;
  for (let index = toolEvents.length - 1; index >= 0; index -= 1) {
    const candidate = toolEvents[index];
    if (!candidate) {
      continue;
    }
    if (traceIdFor(candidate) !== traceId) {
      continue;
    }
    if (tracePhaseFor(candidate) === "delta") {
      continue;
    }
    lifecycleIndex = index;
    break;
  }

  if (lifecycleIndex < 0) {
    const next = [...toolEvents, annotateToolEvent(toolEvents, event)];
    return next.length > MAX_TOOL_EVENTS ? next.slice(next.length - MAX_TOOL_EVENTS) : next;
  }

  const previous = toolEvents[lifecycleIndex];
  if (!previous) {
    return toolEvents;
  }
  const previousPhase = tracePhaseFor(previous);
  if (previousPhase === "itemCompleted" && phase === "itemStarted") {
    return toolEvents;
  }

  const next = [...toolEvents];
  next[lifecycleIndex] = {
    ...event,
    id: previous.id,
    timestamp: previous.timestamp,
    traceId: previous.traceId ?? traceId,
    tracePhase: phase,
    traceSequence: previous.traceSequence ?? 1,
    deltaSequence: undefined,
  };
  return next;
}

function traceIdFor(event: ToolEventEntry): string {
  return event.traceId ?? `${event.threadId}:${event.turnId}:${event.itemId}`;
}

function tracePhaseFor(event: ToolEventEntry): NonNullable<ToolEventEntry["tracePhase"]> {
  if (event.tracePhase) {
    return event.tracePhase;
  }
  if (event.kind === "itemStarted") {
    return "itemStarted";
  }
  if (event.kind === "itemCompleted") {
    return "itemCompleted";
  }
  return "delta";
}

function annotateToolEvent(
  toolEvents: AppState["session"]["toolEvents"],
  event: ToolEventEntry,
): ToolEventEntry {
  const traceId = traceIdFor(event);
  const tracePhase = tracePhaseFor(event);
  const sameTraceEvents = toolEvents.filter((item) => traceIdFor(item) === traceId);
  const traceSequence = event.traceSequence ?? sameTraceEvents.length + 1;
  if (tracePhase !== "delta") {
    return {
      ...event,
      traceId,
      tracePhase,
      traceSequence,
    };
  }
  const priorDeltas = sameTraceEvents.filter((item) => tracePhaseFor(item) === "delta").length;
  return {
    ...event,
    traceId,
    tracePhase,
    traceSequence,
    deltaSequence: event.deltaSequence ?? priorDeltas + 1,
  };
}

function normalizeToolEvents(
  events: AppState["session"]["toolEvents"],
): AppState["session"]["toolEvents"] {
  return events.reduce<AppState["session"]["toolEvents"]>((acc, event) => {
    return withToolEvent(acc, event);
  }, []);
}

type CollabObservability = Pick<
  AppState["session"],
  "agentsRegistry" | "agentsByParentThread" | "collabLinks"
>;

function mergeUniqueStrings(values: string[]): string[] {
  const unique = new Set<string>();
  const merged: string[] = [];
  for (const value of values) {
    if (!value || unique.has(value)) {
      continue;
    }
    unique.add(value);
    merged.push(value);
  }
  return merged;
}

function withTailLimit<T>(items: T[], limit: number): T[] {
  return items.length > limit ? items.slice(items.length - limit) : items;
}

function configWarningKey(warning: AppState["settings"]["configWarnings"][number]): string {
  return JSON.stringify({
    summary: warning.summary,
    details: warning.details,
    path: warning.path ?? null,
    range: warning.range ?? null,
  });
}

function deprecationNoticeKey(notice: AppState["settings"]["deprecationNotices"][number]): string {
  return JSON.stringify({
    summary: notice.summary,
    details: notice.details,
  });
}

function fallbackAgentStatus(
  callStatus: NonNullable<ToolEventEntry["collab"]>["status"],
  previousStatus: AppState["session"]["agentsRegistry"][string]["lastStatus"] | undefined,
): AppState["session"]["agentsRegistry"][string]["lastStatus"] {
  if (previousStatus) {
    return previousStatus;
  }
  if (callStatus === "failed") {
    return "errored";
  }
  if (callStatus === "completed") {
    return "completed";
  }
  return "pendingInit";
}

function buildAgentsByParentThread(
  agentsRegistry: AppState["session"]["agentsRegistry"],
): AppState["session"]["agentsByParentThread"] {
  const byParent: AppState["session"]["agentsByParentThread"] = {};
  for (const [threadId, entry] of Object.entries(agentsRegistry)) {
    if (!entry.parentThreadId) {
      continue;
    }
    if (!byParent[entry.parentThreadId]) {
      byParent[entry.parentThreadId] = [];
    }
    byParent[entry.parentThreadId]?.push(threadId);
  }
  for (const parentThreadId of Object.keys(byParent)) {
    byParent[parentThreadId] = [...(byParent[parentThreadId] ?? [])].sort((left, right) =>
      left.localeCompare(right),
    );
  }
  return byParent;
}

function trimCollabLinks(
  collabLinks: AppState["session"]["collabLinks"],
): AppState["session"]["collabLinks"] {
  const entries = Object.values(collabLinks);
  if (entries.length <= MAX_COLLAB_LINKS) {
    return collabLinks;
  }
  const trimmed = [...entries]
    .sort((left, right) => right.lastUpdatedAt - left.lastUpdatedAt)
    .slice(0, MAX_COLLAB_LINKS);
  const next: AppState["session"]["collabLinks"] = {};
  for (const entry of trimmed) {
    next[entry.id] = entry;
  }
  return next;
}

function deriveCollabObservabilityFromToolEvents(
  toolEvents: AppState["session"]["toolEvents"],
): CollabObservability {
  const agentsRegistry: AppState["session"]["agentsRegistry"] = {};
  const collabLinks: AppState["session"]["collabLinks"] = {};

  for (const event of toolEvents) {
    const collab = event.collab;
    if (!collab) {
      continue;
    }

    for (const receiverThreadId of collab.receiverThreadIds) {
      const previous = agentsRegistry[receiverThreadId];
      const explicitState = collab.agentsStates[receiverThreadId];
      const resolvedStatus = explicitState?.status ?? fallbackAgentStatus(collab.status, previous?.lastStatus);
      const resolvedMessage = explicitState?.message ?? previous?.lastMessage ?? null;
      const parentThreadId =
        collab.tool === "spawnAgent"
          ? collab.senderThreadId
          : (previous?.parentThreadId ?? collab.senderThreadId);
      const failureCount =
        (previous?.failureCount ?? 0) +
        (collab.status === "failed" || resolvedStatus === "errored" || resolvedStatus === "notFound"
          ? 1
          : 0);

      agentsRegistry[receiverThreadId] = {
        threadId: receiverThreadId,
        parentThreadId,
        observedByThreadIds: mergeUniqueStrings([
          ...(previous?.observedByThreadIds ?? []),
          collab.senderThreadId,
        ]),
        lastTool: collab.tool,
        lastCallStatus: collab.status,
        lastStatus: resolvedStatus,
        lastMessage: resolvedMessage,
        lastPrompt: collab.prompt ?? previous?.lastPrompt ?? null,
        lastUpdatedAt: event.timestamp,
        turnId: event.turnId,
        itemId: event.itemId,
        failureCount,
      };

      const linkId = `${collab.senderThreadId}=>${receiverThreadId}`;
      collabLinks[linkId] = {
        id: linkId,
        senderThreadId: collab.senderThreadId,
        receiverThreadId,
        lastTool: collab.tool,
        lastCallStatus: collab.status,
        lastUpdatedAt: event.timestamp,
        turnId: event.turnId,
        itemId: event.itemId,
      };
    }
  }

  return {
    agentsRegistry,
    agentsByParentThread: buildAgentsByParentThread(agentsRegistry),
    collabLinks: trimCollabLinks(collabLinks),
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "ui/page": {
      const nextSettingsDomain =
        action.page === "settings"
          ? (Object.prototype.hasOwnProperty.call(action, "settingsDomain")
              ? action.settingsDomain
              : state.settingsDomain) ?? null
          : state.settingsDomain;
      if (state.page === action.page && state.settingsDomain === nextSettingsDomain) {
        return state;
      }
      return { ...state, page: action.page, settingsDomain: nextSettingsDomain };
    }
    case "ui/reducedMotion":
      return { ...state, reducedMotion: action.value };
    case "log/add":
      return withLog(state, action);
    case "init/start":
      return { ...state, connection: "initializing" };
    case "init/success":
      return { ...state, connection: "ready" };
    case "init/error":
      return {
        ...state,
        connection: "error",
        session: { ...state.session, error: action.error, running: false },
      };
    case "session/prompt":
      return {
        ...state,
        session: { ...state.session, promptDraft: action.prompt },
      };
    case "session/startDraft/update":
      return {
        ...state,
        session: {
          ...state.session,
          startDraft: {
            ...state.session.startDraft,
            ...action.patch,
          },
        },
      };
    case "session/startDraft/reset":
      return {
        ...state,
        session: {
          ...state.session,
          startDraft: {
            model: null,
            cwd: null,
            effort: null,
            summary: null,
            personality: null,
            outputSchema: null,
            collaborationMode: null,
            approvalPolicy: null,
            sandboxPolicy: null,
          },
        },
      };
    case "session/steer/draft":
      return {
        ...state,
        session: { ...state.session, steerDraft: action.value },
      };
    case "session/rollback/draft":
      return {
        ...state,
        session: { ...state.session, rollbackDraft: action.value },
      };
    case "session/newThread/reset":
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: null,
          turnStatus: "idle",
          running: false,
          error: null,
          transcript: [],
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
          toolEvents: [],
          agentsRegistry: {},
          agentsByParentThread: {},
          collabLinks: {},
          approvals: [],
        },
      };
    case "session/panel/open":
      return {
        ...state,
        session: { ...state.session, panelOpen: action.open },
      };
    case "session/panel/tab":
      return {
        ...state,
        session: { ...state.session, panelOpen: true, panelTab: action.tab },
      };
    case "session/thread":
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId ?? state.session.selectedThreadId,
        },
      };
    case "session/thread/closed": {
      const activeThreadClosed = state.session.threadId === action.threadId;
      const selectedThreadClosed = state.session.selectedThreadId === action.threadId;
      const fallbackSelection = selectedThreadClosed
        ? state.session.threads.find((thread) => thread.id !== action.threadId)?.id ?? null
        : state.session.selectedThreadId;
      return {
        ...state,
        session: {
          ...state.session,
          threads: state.session.threads.map((thread) =>
            thread.id === action.threadId
              ? { ...thread, status: { type: "notLoaded" } }
              : thread,
          ),
          selectedThreadId: fallbackSelection,
          ...(activeThreadClosed
            ? {
                threadId: null,
                activeTurnId: null,
                turnStatus: "idle",
                running: false,
                interrupting: false,
                steering: false,
                approvals: [],
              }
            : {}),
        },
      };
    }
    case "session/thread/select":
      return {
        ...state,
        session: { ...state.session, selectedThreadId: action.threadId },
      };
    case "session/threads/load/start":
      return {
        ...state,
        session: { ...state.session, threadsLoading: true, threadsError: null },
      };
    case "session/threads/load/success": {
      const fallbackSelection = state.session.selectedThreadId ?? state.session.threadId ?? action.threads[0]?.id ?? null;
      return {
        ...state,
        session: {
          ...state.session,
          threadsLoading: false,
          threadsError: null,
          threads: action.threads,
          selectedThreadId: fallbackSelection,
        },
      };
    }
    case "session/threads/load/error":
      return {
        ...state,
        session: { ...state.session, threadsLoading: false, threadsError: action.error },
      };
    case "session/threads/showArchived":
      return {
        ...state,
        session: { ...state.session, showArchivedThreads: action.value },
      };
    case "session/thread/upsert":
      return {
        ...state,
        session: {
          ...state.session,
          threads: upsertThread(state.session.threads, action.thread),
        },
      };
    case "session/thread/archiveState":
      return {
        ...state,
        session: {
          ...state.session,
          threads: state.session.threads.map((thread) =>
            thread.id === action.threadId ? { ...thread, archived: action.archived } : thread,
          ),
        },
      };
    case "session/thread/status":
      return {
        ...state,
        session: {
          ...state.session,
          threads: state.session.threads.map((thread) =>
            thread.id === action.threadId ? { ...thread, status: action.status } : thread,
          ),
        },
      };
    case "session/thread/name":
      return {
        ...state,
        session: {
          ...state.session,
          threads: state.session.threads.map((thread) =>
            thread.id === action.threadId ? { ...thread, name: action.name } : thread,
          ),
        },
      };
    case "session/thread/hydrate":
      {
        const normalizedToolEvents = normalizeToolEvents(action.toolEvents);
        const collabObservability = deriveCollabObservabilityFromToolEvents(normalizedToolEvents);
        return {
          ...state,
          session: {
            ...state.session,
            threadId: action.threadId,
            selectedThreadId: action.threadId,
            activeTurnId: null,
            turnStatus: "idle",
            running: false,
            error: null,
            transcript: action.transcript,
            toolEvents: normalizedToolEvents,
            agentsRegistry: collabObservability.agentsRegistry,
            agentsByParentThread: collabObservability.agentsByParentThread,
            collabLinks: collabObservability.collabLinks,
            liveAssistantMarkdown: "",
            liveReasoningMarkdown: "",
            turnPlanExplanation: null,
            turnPlanSteps: [],
            turnPlanDelta: "",
            turnDiff: "",
          },
        };
      }
    case "session/turn/start":
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          turnStatus: "inProgress",
          running: true,
          error: null,
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
          transcript: appendTranscriptEntry(state.session.transcript, "user", action.prompt),
        },
      };
    case "session/turn/startedRemote":
      if (shouldIgnoreThreadScopedAction(state, action.threadId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          turnStatus: "inProgress",
          running: true,
          error: null,
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
        },
      };
    case "session/turn/status": {
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      const nextTranscript = action.status === "failed" && action.error
        ? appendTranscriptEntry(
            state.session.transcript,
            "system",
            `**Turn failed**\n\n${action.error}`,
          )
        : state.session.transcript;
      if (action.status === "inProgress") {
        return {
          ...state,
          session: {
            ...state.session,
            turnStatus: action.status,
            running: true,
          },
        };
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: null,
          turnStatus: action.status,
          running: false,
          error: action.error ?? null,
          transcript: appendTranscriptEntry(
            appendTranscriptEntry(nextTranscript, "reasoning", state.session.liveReasoningMarkdown),
            "assistant",
            state.session.liveAssistantMarkdown,
          ),
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
        },
      };
    }
    case "session/turn/plan":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          turnPlanExplanation: action.explanation,
          turnPlanSteps: action.steps,
        },
      };
    case "session/turn/planDelta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          turnPlanDelta: `${state.session.turnPlanDelta}${action.delta}`,
        },
      };
    case "session/turn/diff":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          turnDiff: action.diff,
        },
      };
    case "session/agent/delta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveAssistantMarkdown: `${state.session.liveAssistantMarkdown}${action.delta}`,
        },
      };
    case "session/reasoning/delta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveReasoningMarkdown: `${state.session.liveReasoningMarkdown}${action.delta}`,
        },
      };
    case "session/agent/final":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveAssistantMarkdown: action.text,
        },
      };
    case "session/reasoning/final":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveReasoningMarkdown: action.text,
        },
      };
    case "session/toolEvent/add":
      {
        const nextToolEvents = withToolEvent(state.session.toolEvents, action.event);
        const collabObservability = deriveCollabObservabilityFromToolEvents(nextToolEvents);
        return {
          ...state,
          session: {
            ...state.session,
            toolEvents: nextToolEvents,
            agentsRegistry: collabObservability.agentsRegistry,
            agentsByParentThread: collabObservability.agentsByParentThread,
            collabLinks: collabObservability.collabLinks,
          },
        };
      }
    case "session/model/rerouted": {
      const existingIndex = state.session.modelReroutes.findIndex(
        (item) => item.threadId === action.event.threadId && item.turnId === action.event.turnId,
      );
      const next =
        existingIndex >= 0
          ? state.session.modelReroutes.map((item, index) =>
              index === existingIndex ? action.event : item,
            )
          : [...state.session.modelReroutes, action.event];
      return {
        ...state,
        session: {
          ...state.session,
          modelReroutes: withTailLimit(next, MAX_MODEL_REROUTES),
        },
      };
    }
    case "session/interrupt/start":
      return {
        ...state,
        session: { ...state.session, interrupting: true },
      };
    case "session/interrupt/end":
      return {
        ...state,
        session: { ...state.session, interrupting: false },
      };
    case "session/steer/start":
      return {
        ...state,
        session: { ...state.session, steering: true },
      };
    case "session/steer/end":
      return {
        ...state,
        session: { ...state.session, steering: false, steerDraft: "" },
      };
    case "session/approval/enqueue": {
      const filtered = state.session.approvals.filter(
        (item) => item.requestId !== action.approval.requestId,
      );
      return {
        ...state,
        session: {
          ...state.session,
          approvals: [...filtered, action.approval],
        },
      };
    }
    case "session/approval/submitting":
      return {
        ...state,
        session: {
          ...state.session,
          approvals: state.session.approvals.map((item) => {
            if (item.id !== action.approvalId) {
              return item;
            }
            return {
              ...item,
              selectedDecision: action.decision,
              submitting: true,
              error: null,
            };
          }),
        },
      };
    case "session/approval/submitted":
      return {
        ...state,
        session: {
          ...state.session,
          approvals: state.session.approvals.map((item) =>
            item.id === action.approvalId
              ? { ...item, submitting: false, submitted: true, error: null }
              : item,
          ),
        },
      };
    case "session/approval/error":
      return {
        ...state,
        session: {
          ...state.session,
          approvals: state.session.approvals.map((item) =>
            item.id === action.approvalId
              ? { ...item, submitting: false, submitted: false, error: action.error }
              : item,
          ),
        },
      };
    case "session/approval/resolved":
      return {
        ...state,
        session: {
          ...state.session,
          approvals: state.session.approvals.filter((item) => item.requestId !== action.requestId),
        },
      };
    case "session/git/requestStart":
      return {
        ...state,
        session: {
          ...state.session,
          git: {
            ...state.session.git,
            requestingByMethod: {
              ...state.session.git.requestingByMethod,
              [action.method]: true,
            },
            requestIdsByMethod: {
              ...state.session.git.requestIdsByMethod,
              [action.method]: action.requestId,
            },
            errorByMethod: {
              ...state.session.git.errorByMethod,
              [action.method]: null,
            },
          },
        },
      };
    case "session/git/requestSuccess":
      if (state.session.git.requestIdsByMethod[action.method] !== action.requestId) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          git: {
            ...state.session.git,
            lastValuesByMethod: {
              ...state.session.git.lastValuesByMethod,
              [action.method]: action.value,
            },
            ...(action.method === "synced-branch-state"
              ? { lastSyncedBranchState: action.value }
              : {}),
            lastUpdatedAt: Date.now(),
            errorByMethod: {
              ...state.session.git.errorByMethod,
              [action.method]: null,
            },
          },
        },
      };
    case "session/git/requestError":
      if (state.session.git.requestIdsByMethod[action.method] !== action.requestId) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          git: {
            ...state.session.git,
            errorByMethod: {
              ...state.session.git.errorByMethod,
              [action.method]: action.error,
            },
          },
        },
      };
    case "session/git/requestEnd":
      if (state.session.git.requestIdsByMethod[action.method] !== action.requestId) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          git: {
            ...state.session.git,
            requestingByMethod: {
              ...state.session.git.requestingByMethod,
              [action.method]: false,
            },
            requestIdsByMethod: {
              ...state.session.git.requestIdsByMethod,
              [action.method]: null,
            },
          },
        },
      };
    case "session/error":
      if (action.threadId && shouldIgnoreThreadScopedAction(state, action.threadId)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          ...(action.threadId
            ? { threadId: action.threadId, selectedThreadId: action.threadId }
            : {}),
          running: false,
          turnStatus: "failed",
          error: action.error,
        },
      };
    case "settings/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          loading: true,
          error: null,
          saveNote: null,
        },
      };
    case "settings/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          loading: false,
          error: null,
          config: action.config,
          requirements: action.requirements,
          configVersionHint: action.configVersionHint,
          originHint: action.originHint,
          developerInstructionsDraft: action.config?.developer_instructions ?? "",
        },
      };
    case "settings/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          loading: false,
          error: action.error,
        },
      };
    case "settings/draft":
      return {
        ...state,
        settings: {
          ...state.settings,
          developerInstructionsDraft: action.value,
          saveNote: null,
        },
      };
    case "settings/save/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          saving: true,
          error: null,
          saveNote: null,
        },
      };
    case "settings/save/success": {
      const updatedConfig = state.settings.config
        ? ({
            ...state.settings.config,
            developer_instructions: action.savedValue,
          } as AppState["settings"]["config"])
        : state.settings.config;
      return {
        ...state,
        settings: {
          ...state.settings,
          saving: false,
          saveNote: action.note,
          config: updatedConfig,
        },
      };
    }
    case "settings/save/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          saving: false,
          error: action.error,
        },
      };
    case "settings/configWarning/upsert": {
      const key = configWarningKey(action.warning);
      const existingIndex = state.settings.configWarnings.findIndex(
        (item) => configWarningKey(item) === key,
      );
      const next =
        existingIndex >= 0
          ? state.settings.configWarnings.map((item, index) =>
              index === existingIndex ? action.warning : item,
            )
          : [...state.settings.configWarnings, action.warning];
      return {
        ...state,
        settings: {
          ...state.settings,
          configWarnings: withTailLimit(next, MAX_SETTINGS_NOTICE_ITEMS),
        },
      };
    }
    case "settings/deprecationNotice/upsert": {
      const key = deprecationNoticeKey(action.notice);
      const existingIndex = state.settings.deprecationNotices.findIndex(
        (item) => deprecationNoticeKey(item) === key,
      );
      const next =
        existingIndex >= 0
          ? state.settings.deprecationNotices.map((item, index) =>
              index === existingIndex ? action.notice : item,
            )
          : [...state.settings.deprecationNotices, action.notice];
      return {
        ...state,
        settings: {
          ...state.settings,
          deprecationNotices: withTailLimit(next, MAX_SETTINGS_NOTICE_ITEMS),
        },
      };
    }
    case "settings/apps/listUpdated":
      return {
        ...state,
        settings: {
          ...state.settings,
          appsCatalog: [...action.apps],
          appsCatalogUpdatedAt: action.timestamp,
        },
      };
    case "settings/mcp/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            loading: true,
            error: null,
          },
        },
      };
    case "settings/mcp/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            loading: false,
            error: null,
            servers: action.append
              ? [...state.settings.mcp.servers, ...action.servers]
              : action.servers,
            nextCursor: action.nextCursor,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/mcp/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            loading: false,
            error: action.error,
          },
        },
      };
    case "settings/mcp/reload/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            reloading: true,
            error: null,
            saveNote: null,
          },
        },
      };
    case "settings/mcp/reload/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            reloading: false,
            saveNote: action.note,
          },
        },
      };
    case "settings/mcp/reload/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            reloading: false,
            error: action.error,
          },
        },
      };
    case "settings/mcp/oauth/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            oauthPendingByServer: {
              ...state.settings.mcp.oauthPendingByServer,
              [action.name]: true,
            },
          },
        },
      };
    case "settings/mcp/oauth/completed":
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            oauthPendingByServer: {
              ...state.settings.mcp.oauthPendingByServer,
              [action.name]: false,
            },
            oauthLatestByServer: {
              ...state.settings.mcp.oauthLatestByServer,
              [action.name]: {
                name: action.name,
                success: action.success,
                error: action.error,
                timestamp: action.timestamp,
              },
            },
            error: action.success ? state.settings.mcp.error : (action.error ?? state.settings.mcp.error),
          },
        },
      };
    case "settings/skills/scanTargets":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            scanTargets: action.scanTargets,
            error: null,
          },
        },
      };
    case "settings/skills/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            loading: true,
            reloading: action.forceReload,
            error: null,
          },
        },
      };
    case "settings/skills/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            loading: false,
            reloading: false,
            error: null,
            data: action.data,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/skills/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            loading: false,
            reloading: false,
            error: action.error,
          },
        },
      };
    case "settings/skills/toggle/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            writingByPath: {
              ...state.settings.skills.writingByPath,
              [action.path]: true,
            },
            error: null,
          },
        },
      };
    case "settings/skills/toggle/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            writingByPath: {
              ...state.settings.skills.writingByPath,
              [action.path]: false,
            },
            data: state.settings.skills.data.map((entry) => ({
              ...entry,
              skills: entry.skills.map((skill) =>
                skill.path === action.path
                  ? { ...skill, enabled: action.effectiveEnabled }
                  : skill,
              ),
            })),
          },
        },
      };
    case "settings/skills/toggle/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          skills: {
            ...state.settings.skills,
            writingByPath: {
              ...state.settings.skills.writingByPath,
              [action.path]: false,
            },
            error: action.error,
          },
        },
      };
    case "settings/account/rateLimits/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          accountRateLimits: {
            ...state.settings.accountRateLimits,
            loading: true,
            error: null,
          },
        },
      };
    case "settings/account/rateLimits/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          accountRateLimits: {
            ...state.settings.accountRateLimits,
            loading: false,
            error: null,
            rateLimits: action.rateLimits,
            rateLimitsByLimitId: action.rateLimitsByLimitId,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/account/rateLimits/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          accountRateLimits: {
            ...state.settings.accountRateLimits,
            loading: false,
            error: action.error,
          },
        },
      };
    case "settings/account/rateLimits/updated":
      return {
        ...state,
        settings: {
          ...state.settings,
          accountRateLimits: {
            ...state.settings.accountRateLimits,
            rateLimits: action.rateLimits,
            rateLimitsByLimitId: action.rateLimits.limitId
              ? {
                  ...state.settings.accountRateLimits.rateLimitsByLimitId,
                  [action.rateLimits.limitId]: action.rateLimits,
                }
              : state.settings.accountRateLimits.rateLimitsByLimitId,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/modelsByok/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            loading: true,
            error: null,
          },
        },
      };
    case "settings/modelsByok/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            loading: false,
            error: null,
            files: action.files,
            selectedFileName: action.selectedFileName,
            activeFileName: action.activeFileName,
            contentDraft: action.contentDraft,
            supportedProviders: action.supportedProviders,
          },
        },
      };
    case "settings/modelsByok/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            loading: false,
            error: action.error,
          },
        },
      };
    case "settings/modelsByok/selectFile":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            selectedFileName: action.fileName,
          },
        },
      };
    case "settings/modelsByok/draft":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            contentDraft: action.contentDraft,
          },
        },
      };
    case "settings/modelsByok/save/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            saving: true,
            error: null,
          },
        },
      };
    case "settings/modelsByok/save/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            saving: false,
            selectedFileName: action.fileName,
            contentDraft: action.contentDraft,
            activeFileName:
              state.settings.modelsByok.activeFileName === action.fileName
                ? action.fileName
                : state.settings.modelsByok.activeFileName,
            lastAppliedAt: Date.now(),
          },
        },
      };
    case "settings/modelsByok/save/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            saving: false,
            error: action.error,
          },
        },
      };
    case "settings/modelsByok/active/apply/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            switchingActive: true,
            error: null,
            activeFileName: action.fileName,
          },
        },
      };
    case "settings/modelsByok/active/apply/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            switchingActive: false,
            activeFileName: action.fileName,
            lastAppliedAt: Date.now(),
          },
        },
      };
    case "settings/modelsByok/active/apply/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            switchingActive: false,
            error: action.error,
          },
        },
      };
    case "settings/modelsByok/providerVerify/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            providerVerify: {
              ...state.settings.modelsByok.providerVerify,
              [action.vendor]: {
                ...(state.settings.modelsByok.providerVerify[action.vendor] ?? {
                  ok: null,
                  status: null,
                  message: null,
                  modelSlug: null,
                  lastCheckedAt: null,
                }),
                verifying: true,
              },
            },
          },
        },
      };
    case "settings/modelsByok/providerVerify/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            providerVerify: {
              ...state.settings.modelsByok.providerVerify,
              [action.vendor]: {
                verifying: false,
                ok: true,
                status: action.status,
                message: action.message,
                modelSlug: action.modelSlug,
                lastCheckedAt: Date.now(),
              },
            },
          },
        },
      };
    case "settings/modelsByok/providerVerify/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          modelsByok: {
            ...state.settings.modelsByok,
            providerVerify: {
              ...state.settings.modelsByok.providerVerify,
              [action.vendor]: {
                verifying: false,
                ok: false,
                status: action.status,
                message: action.error,
                modelSlug: action.modelSlug,
                lastCheckedAt: Date.now(),
              },
            },
          },
        },
      };
    default:
      return state;
  }
}

export function createInitialState(): AppState {
  return INITIAL_APP_STATE;
}

