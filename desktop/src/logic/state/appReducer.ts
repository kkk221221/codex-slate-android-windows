import type { AppAction, AppState, ToolEventEntry, TranscriptEntry } from "./appTypes";
import { INITIAL_APP_STATE } from "./appTypes";

const MAX_LOGS = 500;
const MAX_TOOL_EVENTS = 500;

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
  const next = [...toolEvents, annotateToolEvent(toolEvents, event)];
  return next.length > MAX_TOOL_EVENTS ? next.slice(next.length - MAX_TOOL_EVENTS) : next;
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
    return [...acc, annotateToolEvent(acc, event)];
  }, []);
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
    case "session/thread":
      return {
        ...state,
        session: {
          ...state.session,
          threadId: action.threadId,
          selectedThreadId: action.threadId ?? state.session.selectedThreadId,
        },
      };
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
          toolEvents: normalizeToolEvents(action.toolEvents),
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
        },
      };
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
      return {
        ...state,
        session: {
          ...state.session,
          toolEvents: withToolEvent(state.session.toolEvents, action.event),
        },
      };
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
    default:
      return state;
  }
}

export function createInitialState(): AppState {
  return INITIAL_APP_STATE;
}

