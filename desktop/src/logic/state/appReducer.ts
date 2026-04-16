import type { AppAction, AppState, ToolEventEntry, TranscriptEntry } from "./appTypes";
import type { SessionThreadViewState } from "./appTypes";
import { INITIAL_APP_STATE } from "./appTypes";
import { filterThreadsForProject, resolveThreadProjectId } from "./session/workspaceProjects";

const MAX_LOGS = 500;
const MAX_TOOL_EVENTS = 500;
const MAX_COLLAB_LINKS = 500;
const MAX_MODEL_REROUTES = 200;
const MAX_ACTIVITY_CARDS = 100;
const MAX_SETTINGS_NOTICE_ITEMS = 200;

function appendTranscriptEntry(
  transcript: TranscriptEntry[],
  role: TranscriptEntry["role"],
  markdown: string,
  turnId?: string | null,
): TranscriptEntry[] {
  const trimmed = markdown.trim();
  if (!trimmed) {
    return transcript;
  }
  const timestamp = Math.max(Date.now(), (transcript[transcript.length - 1]?.timestamp ?? 0) + 1);
  return [
    ...transcript,
    {
      id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      role,
      markdown: trimmed,
      turnId: turnId ?? null,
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

function emptySessionThreadView(): SessionThreadViewState {
  return {
    activeTurnId: null,
    turnStatus: "idle",
    running: false,
    error: null,
    interrupting: false,
    steering: false,
    transcript: [],
    liveAssistantMarkdown: "",
    liveReasoningMarkdown: "",
    turnPlanExplanation: null,
    turnPlanSteps: [],
    turnPlanDelta: "",
    planProposalsByTurnId: {},
    turnDiff: "",
    toolEvents: [],
    toolItems: [],
    agentsRegistry: {},
    agentsByParentThread: {},
    collabLinks: {},
    modelReroutes: [],
    activityCards: [],
    approvals: [],
    resolvedApprovalRequests: [],
    allowWritesUnder: [],
  };
}

function cloneSessionThreadView(view: SessionThreadViewState): SessionThreadViewState {
  return {
    ...view,
    transcript: [...view.transcript],
    turnPlanSteps: [...view.turnPlanSteps],
    planProposalsByTurnId: { ...view.planProposalsByTurnId },
    toolEvents: [...view.toolEvents],
    toolItems: [...view.toolItems],
    agentsRegistry: { ...view.agentsRegistry },
    agentsByParentThread: Object.fromEntries(
      Object.entries(view.agentsByParentThread).map(([threadId, children]) => [threadId, [...children]]),
    ),
    collabLinks: { ...view.collabLinks },
    modelReroutes: [...view.modelReroutes],
    activityCards: [...view.activityCards],
    approvals: [...view.approvals],
    resolvedApprovalRequests: [...view.resolvedApprovalRequests],
    allowWritesUnder: [...view.allowWritesUnder],
  };
}

function captureSessionThreadView(session: AppState["session"]): SessionThreadViewState {
  return cloneSessionThreadView({
    activeTurnId: session.activeTurnId,
    turnStatus: session.turnStatus,
    running: session.running,
    error: session.error,
    interrupting: session.interrupting,
    steering: session.steering,
    transcript: session.transcript,
    liveAssistantMarkdown: session.liveAssistantMarkdown,
    liveReasoningMarkdown: session.liveReasoningMarkdown,
    turnPlanExplanation: session.turnPlanExplanation,
    turnPlanSteps: session.turnPlanSteps,
    turnPlanDelta: session.turnPlanDelta,
    planProposalsByTurnId: session.planProposalsByTurnId,
    turnDiff: session.turnDiff,
    toolEvents: session.toolEvents,
    toolItems: session.toolItems,
    agentsRegistry: session.agentsRegistry,
    agentsByParentThread: session.agentsByParentThread,
    collabLinks: session.collabLinks,
    modelReroutes: session.modelReroutes,
    activityCards: session.activityCards,
    approvals: session.approvals,
    resolvedApprovalRequests: session.resolvedApprovalRequests,
    allowWritesUnder: session.allowWritesUnder,
  });
}

function saveCurrentThreadView(session: AppState["session"]): Record<string, SessionThreadViewState> {
  if (!session.threadId) {
    return session.threadViewsById;
  }
  return {
    ...session.threadViewsById,
    [session.threadId]: captureSessionThreadView(session),
  };
}

function applySessionThreadView(
  session: AppState["session"],
  threadId: string | null,
): AppState["session"] {
  const threadViewsById = saveCurrentThreadView(session);
  const nextView =
    threadId === null
      ? emptySessionThreadView()
      : cloneSessionThreadView(threadViewsById[threadId] ?? emptySessionThreadView());
  return {
    ...session,
    threadId,
    selectedThreadId: threadId ?? session.selectedThreadId,
    threadViewsById,
    ...nextView,
  };
}

function syncSessionThreadSelection(
  session: AppState["session"],
  threadId: string | null,
): AppState["session"] {
  const nextSession = applySessionThreadView(session, threadId);
  return {
    ...nextSession,
    selectedThreadId: threadId,
  };
}

function trackedTurnIdForThread(session: AppState["session"], threadId: string): string | null {
  if (session.threadId === threadId) {
    return session.activeTurnId;
  }
  return session.threadViewsById[threadId]?.activeTurnId ?? null;
}

function getTrackedThreadView(
  session: AppState["session"],
  threadId: string,
): SessionThreadViewState | null {
  if (session.threadId === threadId) {
    return captureSessionThreadView(session);
  }
  const existing = session.threadViewsById[threadId];
  return existing ? cloneSessionThreadView(existing) : null;
}

function updateTrackedThreadView(
  session: AppState["session"],
  threadId: string,
  updater: (view: SessionThreadViewState) => SessionThreadViewState,
): AppState["session"] | null {
  const trackedView = getTrackedThreadView(session, threadId);
  if (!trackedView) {
    return null;
  }
  const nextView = cloneSessionThreadView(updater(cloneSessionThreadView(trackedView)));
  const threadViewsById = {
    ...session.threadViewsById,
    [threadId]: nextView,
  };

  if (session.threadId === threadId) {
    return {
      ...session,
      threadViewsById,
      ...nextView,
    };
  }

  return {
    ...session,
    threadViewsById,
  };
}

function selectThreadForProject(
  state: AppState,
  projectId: string | null,
  preferredThreadId?: string | null,
): string | null {
  if (preferredThreadId) {
    const preferredThread = state.session.threads.find((thread) => thread.id === preferredThreadId) ?? null;
    if (
      preferredThread &&
      (projectId === null ||
        resolveThreadProjectId(
          preferredThread,
          state.session.projects,
          state.session.threadProjectIdsByThreadId,
        ) === projectId)
    ) {
      return preferredThreadId;
    }
  }
  const threads = filterThreadsForProject(
    state.session.threads,
    state.session.projects,
    state.session.threadProjectIdsByThreadId,
    projectId,
  );
  return threads[0]?.id ?? null;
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
  const trackedTurnId = trackedTurnIdForThread(state.session, threadId);
  if (!trackedTurnId) {
    return true;
  }
  return trackedTurnId !== turnId;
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
    lastUpdatedAt: event.lastUpdatedAt ?? event.timestamp,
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
      lastUpdatedAt: event.lastUpdatedAt ?? event.timestamp,
    };
  }
  const priorDeltas = sameTraceEvents.filter((item) => tracePhaseFor(item) === "delta").length;
  return {
    ...event,
    traceId,
    tracePhase,
    traceSequence,
    deltaSequence: event.deltaSequence ?? priorDeltas + 1,
    lastUpdatedAt: event.lastUpdatedAt ?? event.timestamp,
  };
}

function upsertToolItem(
  toolItems: AppState["session"]["toolItems"],
  item: AppState["session"]["toolItems"][number],
): AppState["session"]["toolItems"] {
  const index = toolItems.findIndex((candidate) => candidate.id === item.id);
  if (index < 0) {
    return [...toolItems, item];
  }
  const next = [...toolItems];
  next[index] = item;
  return next;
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

function upsertActivityCard(
  activityCards: AppState["session"]["activityCards"],
  activity: AppState["session"]["activityCards"][number],
): AppState["session"]["activityCards"] {
  const next = activityCards.some((item) => item.id === activity.id)
    ? activityCards.map((item) => (item.id === activity.id ? activity : item))
    : [...activityCards, activity];
  return withTailLimit(
    [...next].sort((left, right) => left.timestamp - right.timestamp),
    MAX_ACTIVITY_CARDS,
  );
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
    case "session/newThread/reset": {
      const nextSession = syncSessionThreadSelection(state.session, action.threadId);
      return {
        ...state,
        session: {
          ...nextSession,
          mainView: "chat",
        },
      };
    }
    case "session/panel/open":
      return {
        ...state,
        session: {
          ...state.session,
          panelOpen: action.open,
          gitPanelOpen: action.open ? false : state.session.gitPanelOpen,
        },
      };
    case "session/gitPanel/open":
      return {
        ...state,
        session: {
          ...state.session,
          gitPanelOpen: action.open,
          panelOpen: action.open ? false : state.session.panelOpen,
        },
      };
    case "session/panel/tab":
      return {
        ...state,
        session: {
          ...state.session,
          panelOpen: true,
          gitPanelOpen: false,
          panelTab: action.tab,
        },
      };
    case "session/mainView/set":
      return {
        ...state,
        session: {
          ...state.session,
          mainView: action.mainView,
          panelOpen: action.mainView === "chat" ? state.session.panelOpen : false,
          gitPanelOpen: action.mainView === "chat" ? state.session.gitPanelOpen : false,
        },
      };
    case "session/thread":
      return {
        ...state,
        session: applySessionThreadView(state.session, action.threadId),
      };
    case "session/thread/closed": {
      const activeThreadClosed = state.session.threadId === action.threadId;
      const selectedThreadClosed = state.session.selectedThreadId === action.threadId;
      const fallbackSelection = selectedThreadClosed
        ? state.session.threads.find((thread) => thread.id !== action.threadId)?.id ?? null
        : state.session.selectedThreadId;
      const nextThreadViewsById = { ...state.session.threadViewsById };
      delete nextThreadViewsById[action.threadId];
      const nextSessionBase = {
        ...state.session,
        threadViewsById: nextThreadViewsById,
        threads: state.session.threads.map((thread) =>
          thread.id === action.threadId
            ? { ...thread, status: { type: "notLoaded" as const } }
            : thread,
        ),
      };
      const nextSession = activeThreadClosed
        ? syncSessionThreadSelection({ ...nextSessionBase, threadId: null }, fallbackSelection)
        : {
            ...nextSessionBase,
            selectedThreadId: fallbackSelection,
          };
      return {
        ...state,
        session: nextSession,
      };
    }
    case "session/thread/select":
      return {
        ...state,
        session: {
          ...syncSessionThreadSelection(state.session, action.threadId),
          selectedProjectId:
            action.threadId === null
              ? state.session.selectedProjectId
              : (() => {
                  const thread = state.session.threads.find((entry) => entry.id === action.threadId) ?? null;
                  if (!thread) {
                    return state.session.selectedProjectId;
                  }
                  return (
                    resolveThreadProjectId(
                      thread,
                      state.session.projects,
                      state.session.threadProjectIdsByThreadId,
                    ) ?? state.session.selectedProjectId
                  );
                })(),
          mainView: "chat",
        },
      };
    case "session/projects/load/start":
      return {
        ...state,
        session: {
          ...state.session,
          projectsLoading: true,
          projectsError: null,
        },
      };
    case "session/projects/load/success": {
      const nextState = {
        ...state,
        session: {
          ...state.session,
          projectsLoading: false,
          projectsError: null,
          projects: action.projects,
          selectedProjectId: action.selectedProjectId ?? action.projects[0]?.id ?? null,
          threadProjectIdsByThreadId: action.threadProjectIdsByThreadId,
        },
      };
      if (state.session.mainView === "newThread") {
        return {
          ...nextState,
          session: {
            ...nextState.session,
            selectedThreadId: null,
          },
        };
      }
      const selectedThreadId = selectThreadForProject(
        nextState,
        nextState.session.selectedProjectId,
        nextState.session.selectedThreadId ?? nextState.session.threadId,
      );
      return {
        ...nextState,
        session: syncSessionThreadSelection(nextState.session, selectedThreadId),
      };
    }
    case "session/projects/load/error":
      return {
        ...state,
        session: {
          ...state.session,
          projectsLoading: false,
          projectsError: action.error,
        },
      };
    case "session/project/select": {
      const nextState = {
        ...state,
        session: {
          ...state.session,
          selectedProjectId: action.projectId,
          mainView: "chat" as const,
        },
      };
      if (state.session.mainView === "newThread") {
        return {
          ...nextState,
          session: {
            ...nextState.session,
            selectedThreadId: null,
          },
        };
      }
      return {
        ...nextState,
        session: syncSessionThreadSelection(
          nextState.session,
          selectThreadForProject(
            nextState,
            action.projectId,
            nextState.session.selectedThreadId,
          ),
        ),
      };
    }
    case "session/project/threadAssignment": {
      const nextThreadProjectIds = { ...state.session.threadProjectIdsByThreadId };
      if (action.projectId === null) {
        delete nextThreadProjectIds[action.threadId];
      } else {
        nextThreadProjectIds[action.threadId] = action.projectId;
      }
      return {
        ...state,
        session: {
          ...state.session,
          threadProjectIdsByThreadId: nextThreadProjectIds,
          selectedProjectId:
            state.session.selectedThreadId === action.threadId && action.projectId !== null
              ? action.projectId
              : state.session.selectedProjectId,
        },
      };
    }
    case "session/threads/load/start":
      return {
        ...state,
        session: { ...state.session, threadsLoading: true, threadsError: null },
      };
    case "session/threads/load/success": {
      const nextState = {
        ...state,
        session: {
          ...state.session,
          threadsLoading: false,
          threadsError: null,
          threads: action.threads,
        },
      };
      if (state.session.mainView === "newThread") {
        return {
          ...nextState,
          session: {
            ...nextState.session,
            selectedThreadId: null,
          },
        };
      }
      const fallbackSelection = selectThreadForProject(
        nextState,
        nextState.session.selectedProjectId,
        nextState.session.selectedThreadId ?? nextState.session.threadId ?? action.threads[0]?.id ?? null,
      );
      return {
        ...nextState,
        session: syncSessionThreadSelection(nextState.session, fallbackSelection),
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
        const nextView = cloneSessionThreadView({
          activeTurnId: null,
          turnStatus: "idle",
          running: false,
          error: null,
          interrupting: false,
          steering: false,
          transcript: action.transcript,
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          planProposalsByTurnId: {},
          turnDiff: "",
          toolEvents: normalizedToolEvents,
          toolItems: action.toolItems,
          agentsRegistry: collabObservability.agentsRegistry,
          agentsByParentThread: collabObservability.agentsByParentThread,
          collabLinks: collabObservability.collabLinks,
          modelReroutes: [],
          activityCards: [],
          approvals: [],
          resolvedApprovalRequests: [],
          allowWritesUnder: [],
        });
        return {
          ...state,
          session: {
            ...state.session,
            threadId: action.threadId,
            selectedThreadId: action.threadId,
            threadViewsById: {
              ...saveCurrentThreadView(state.session),
              [action.threadId]: nextView,
            },
            ...nextView,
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
          modelReroutes: [],
          activityCards: [],
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
          transcript: appendTranscriptEntry(state.session.transcript, "user", action.prompt, action.turnId),
        },
      };
    case "session/turn/startedRemote":
      if (shouldIgnoreThreadScopedAction(state, action.threadId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          activeTurnId: action.turnId,
          turnStatus: "inProgress",
          running: true,
          error: null,
          modelReroutes: [],
          activityCards: [],
          turnPlanExplanation: null,
          turnPlanSteps: [],
          turnPlanDelta: "",
          turnDiff: "",
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/turn/status": {
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => {
        const nextTranscript = action.status === "failed" && action.error
          ? appendTranscriptEntry(
              view.transcript,
              "system",
              `**Turn failed**\n\n${action.error}`,
              action.turnId,
            )
          : view.transcript;
        if (action.status === "inProgress") {
          return {
            ...view,
            turnStatus: action.status,
            running: true,
          };
        }
        return {
          ...view,
          activeTurnId: null,
          turnStatus: action.status,
          running: false,
          error: action.error ?? null,
          transcript: appendTranscriptEntry(
            appendTranscriptEntry(
              nextTranscript,
              "reasoning",
              view.liveReasoningMarkdown,
              action.turnId,
            ),
            "assistant",
            view.liveAssistantMarkdown,
            action.turnId,
          ),
          liveAssistantMarkdown: "",
          liveReasoningMarkdown: "",
        };
      });
      if (!nextSession) {
        return state;
      }
      return {
        ...state,
        session: nextSession,
      };
    }
    case "session/turn/plan":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          turnPlanExplanation: action.explanation,
          turnPlanSteps: action.steps,
          planProposalsByTurnId: view.activeTurnId
            ? {
                ...view.planProposalsByTurnId,
                [view.activeTurnId]: {
                  turnId: view.activeTurnId,
                  explanation: action.explanation,
                  markdown: view.turnPlanDelta,
                },
              }
            : view.planProposalsByTurnId,
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/turn/planDelta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          turnPlanDelta: `${view.turnPlanDelta}${action.delta}`,
          planProposalsByTurnId: {
            ...view.planProposalsByTurnId,
            [action.turnId]: {
              turnId: action.turnId,
              explanation:
                view.activeTurnId === action.turnId
                  ? view.turnPlanExplanation
                  : (view.planProposalsByTurnId[action.turnId]?.explanation ?? null),
              markdown: `${view.turnPlanDelta}${action.delta}`,
            },
          },
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/turn/diff":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          turnDiff: action.diff,
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/agent/delta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveAssistantMarkdown: `${view.liveAssistantMarkdown}${action.delta}`,
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/reasoning/delta":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          liveReasoningMarkdown: `${view.liveReasoningMarkdown}${action.delta}`,
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/agent/final":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          transcript: appendTranscriptEntry(view.transcript, "assistant", action.text, action.turnId),
          liveAssistantMarkdown: "",
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/reasoning/final":
      if (shouldIgnoreTurnScopedAction(state, action.threadId, action.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          activeTurnId: action.turnId,
          running: true,
          turnStatus: "inProgress",
          transcript: appendTranscriptEntry(view.transcript, "reasoning", action.text, action.turnId),
          liveReasoningMarkdown: "",
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/toolEvent/add":
      if (shouldIgnoreTurnScopedAction(state, action.event.threadId, action.event.turnId)) {
        return state;
      }
      {
        const nextSession = updateTrackedThreadView(state.session, action.event.threadId, (view) => {
          const nextToolEvents = withToolEvent(view.toolEvents, action.event);
          const collabObservability = deriveCollabObservabilityFromToolEvents(nextToolEvents);
          return {
            ...view,
            toolEvents: nextToolEvents,
            agentsRegistry: collabObservability.agentsRegistry,
            agentsByParentThread: collabObservability.agentsByParentThread,
            collabLinks: collabObservability.collabLinks,
          };
        });
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
        };
      }
    case "session/toolItem/upsert":
      {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          toolItems: upsertToolItem(view.toolItems, action.item),
        }));
        if (!nextSession) {
          return state;
        }
        return {
          ...state,
          session: nextSession,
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
    case "session/model/rerouted/dismiss":
      return {
        ...state,
        session: {
          ...state.session,
          modelReroutes: state.session.modelReroutes.filter(
            (item) => item.threadId !== action.threadId || item.turnId !== action.turnId,
          ),
        },
      };
    case "session/activity/upsert":
      return {
        ...state,
        session: {
          ...state.session,
          activityCards: upsertActivityCard(state.session.activityCards, action.activity),
        },
      };
    case "session/activity/dismiss":
      return {
        ...state,
        session: {
          ...state.session,
          activityCards: state.session.activityCards.filter((item) => item.id !== action.activityId),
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
          resolvedApprovalRequests: [
            ...state.session.resolvedApprovalRequests,
            { requestId: action.requestId, timestamp: Date.now() },
          ].slice(-50),
        },
      };
    case "session/allowWritesUnder/add": {
      const root = action.root.trim();
      if (!root) {
        return state;
      }
      if (state.session.allowWritesUnder.includes(root)) {
        return state;
      }
      return {
        ...state,
        session: {
          ...state.session,
          allowWritesUnder: [...state.session.allowWritesUnder, root].slice(-50),
        },
      };
    }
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
      if (
        action.method !== "synced-branch-state" &&
        state.session.git.requestIdsByMethod[action.method] !== action.requestId
      ) {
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
      if (action.threadId) {
        const nextSession = updateTrackedThreadView(state.session, action.threadId, (view) => ({
          ...view,
          running: false,
          turnStatus: "failed",
          error: action.error,
        }));
        if (nextSession) {
          return {
            ...state,
            session: nextSession,
          };
        }
        if (shouldIgnoreThreadScopedAction(state, action.threadId)) {
          return state;
        }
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
    case "settings/appearance/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            loading: true,
            error: null,
            saveNote: null,
          },
        },
      };
    case "settings/appearance/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            loading: false,
            error: null,
            data: action.appearance,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/appearance/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            loading: false,
            error: action.error,
          },
        },
      };
    case "settings/appearance/update":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            data: {
              ...state.settings.appearance.data,
              ...action.patch,
            },
            error: null,
            saveNote: null,
          },
        },
      };
    case "settings/appearance/save/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            saving: true,
            error: null,
            saveNote: null,
          },
        },
      };
    case "settings/appearance/save/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            saving: false,
            error: null,
            saveNote: action.note,
            data: action.appearance,
            lastSavedAt: Date.now(),
          },
        },
      };
    case "settings/appearance/save/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          appearance: {
            ...state.settings.appearance,
            saving: false,
            error: action.error,
          },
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
    case "settings/configWarning/dismiss":
      return {
        ...state,
        settings: {
          ...state.settings,
          configWarnings: state.settings.configWarnings.filter((item) => item.summary !== action.summary),
        },
      };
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
    case "settings/deprecationNotice/dismiss":
      return {
        ...state,
        settings: {
          ...state.settings,
          deprecationNotices: state.settings.deprecationNotices.filter((item) => item.summary !== action.summary),
        },
      };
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
    case "settings/mcp/oauth/dismiss": {
      const nextLatest = { ...state.settings.mcp.oauthLatestByServer };
      delete nextLatest[action.name];
      return {
        ...state,
        settings: {
          ...state.settings,
          mcp: {
            ...state.settings.mcp,
            oauthLatestByServer: nextLatest,
          },
        },
      };
    }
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
    case "settings/account/load/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            loading: true,
            error: null,
          },
        },
      };
    case "settings/account/load/success":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            loading: false,
            error: null,
            account: action.account,
            requiresOpenaiAuth: action.requiresOpenaiAuth,
            lastLoadedAt: Date.now(),
          },
        },
      };
    case "settings/account/load/error":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            loading: false,
            error: action.error,
          },
        },
      };
    case "settings/account/authMode":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            authMode: action.authMode,
          },
        },
      };
    case "settings/account/login/start":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            loginPending: true,
            error: null,
            lastLoginError: null,
          },
        },
      };
    case "settings/account/login/completed":
      return {
        ...state,
        settings: {
          ...state.settings,
          account: {
            ...state.settings.account,
            loginPending: false,
            lastLoginId: action.loginId,
            lastLoginSuccess: action.success,
            lastLoginError: action.error,
            error: action.success ? state.settings.account.error : (action.error ?? state.settings.account.error),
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
  return structuredClone(INITIAL_APP_STATE);
}

