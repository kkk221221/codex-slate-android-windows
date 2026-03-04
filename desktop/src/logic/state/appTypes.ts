import type { Config } from "../../../protocol/v2/Config";
import type { ConfigRequirements } from "../../../protocol/v2/ConfigRequirements";
import type { RequestId } from "../../../protocol/RequestId";
import type { ApplyPatchApprovalParams } from "../../../protocol/ApplyPatchApprovalParams";
import type { CommandExecutionApprovalDecision } from "../../../protocol/v2/CommandExecutionApprovalDecision";
import type { CommandExecutionRequestApprovalParams } from "../../../protocol/v2/CommandExecutionRequestApprovalParams";
import type { ExecCommandApprovalParams } from "../../../protocol/ExecCommandApprovalParams";
import type { FileChangeApprovalDecision } from "../../../protocol/v2/FileChangeApprovalDecision";
import type { FileChangeRequestApprovalParams } from "../../../protocol/v2/FileChangeRequestApprovalParams";
import type { ReviewDecision } from "../../../protocol/ReviewDecision";
import type { Thread } from "../../../protocol/v2/Thread";
import type { ToolRequestUserInputParams } from "../../../protocol/v2/ToolRequestUserInputParams";
import type { TurnPlanStep } from "../../../protocol/v2/TurnPlanStep";
import type { TurnStatus } from "../../../protocol/v2/TurnStatus";

export type PageId = "session" | "settings";
export type ConnectionState = "idle" | "initializing" | "ready" | "error";
export type LogLevel = "sys" | "evt" | "err";
export type MessageRole = "user" | "assistant" | "reasoning" | "system";

export interface LogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  label: string;
  detail: string;
}

export interface TranscriptEntry {
  id: string;
  timestamp: number;
  role: MessageRole;
  markdown: string;
}

export interface ThreadListEntry {
  id: string;
  preview: string;
  name: string | null;
  modelProvider: string;
  cwd: string;
  createdAt: number;
  updatedAt: number;
  status: Thread["status"];
  archived: boolean;
  ephemeral: boolean;
}

export type ToolEventKind =
  | "itemStarted"
  | "itemCompleted"
  | "commandOutput"
  | "fileOutput"
  | "terminalInput"
  | "mcpProgress"
  | "planDelta";

export type ToolEventTracePhase = "itemStarted" | "delta" | "itemCompleted";

export interface ToolEventEntry {
  id: string;
  timestamp: number;
  kind: ToolEventKind;
  threadId: string;
  turnId: string;
  itemId: string;
  title: string;
  detail: string;
  traceId?: string;
  tracePhase?: ToolEventTracePhase;
  traceSequence?: number;
  deltaSequence?: number;
}

interface ApprovalRequestBase {
  id: string;
  requestId: RequestId;
  threadId: string;
  turnId: string;
  itemId: string;
  createdAt: number;
  submitting: boolean;
  submitted: boolean;
  error: string | null;
}

export interface CommandApprovalRequest extends ApprovalRequestBase {
  kind: "command";
  params: CommandExecutionRequestApprovalParams;
  selectedDecision: ApprovalDecisionInput | null;
}

export interface FileApprovalRequest extends ApprovalRequestBase {
  kind: "file";
  params: FileChangeRequestApprovalParams;
  selectedDecision: ApprovalDecisionInput | null;
}

export interface ToolInputApprovalRequest extends ApprovalRequestBase {
  kind: "toolInput";
  params: ToolRequestUserInputParams;
  selectedDecision: ApprovalDecisionInput | null;
}

export interface ApplyPatchApprovalRequest extends ApprovalRequestBase {
  kind: "applyPatch";
  params: ApplyPatchApprovalParams;
  selectedDecision: ApprovalDecisionInput | null;
}

export interface ExecCommandApprovalRequest extends ApprovalRequestBase {
  kind: "execCommand";
  params: ExecCommandApprovalParams;
  selectedDecision: ApprovalDecisionInput | null;
}

export type PendingApprovalRequest =
  | CommandApprovalRequest
  | FileApprovalRequest
  | ToolInputApprovalRequest
  | ApplyPatchApprovalRequest
  | ExecCommandApprovalRequest;
export type ApprovalDecisionValue =
  | CommandExecutionApprovalDecision
  | FileChangeApprovalDecision
  | ReviewDecision
  | `toolInput:${string}`
  | "submit";
export type ApprovalDecisionInput = Extract<ApprovalDecisionValue, string>;

export interface SessionState {
  threadId: string | null;
  selectedThreadId: string | null;
  threads: ThreadListEntry[];
  threadsLoading: boolean;
  threadsError: string | null;
  showArchivedThreads: boolean;
  activeTurnId: string | null;
  turnStatus: TurnStatus | "idle";
  promptDraft: string;
  steerDraft: string;
  rollbackDraft: string;
  interrupting: boolean;
  steering: boolean;
  running: boolean;
  error: string | null;
  transcript: TranscriptEntry[];
  liveAssistantMarkdown: string;
  liveReasoningMarkdown: string;
  turnPlanExplanation: string | null;
  turnPlanSteps: TurnPlanStep[];
  turnPlanDelta: string;
  turnDiff: string;
  toolEvents: ToolEventEntry[];
  approvals: PendingApprovalRequest[];
}

export interface SettingsState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  saveNote: string | null;
  configVersionHint: string | null;
  originHint: string | null;
  config: Config | null;
  requirements: ConfigRequirements | null;
  developerInstructionsDraft: string;
}

export interface AppState {
  page: PageId;
  settingsDomain: string | null;
  connection: ConnectionState;
  reducedMotion: boolean;
  logs: LogEntry[];
  session: SessionState;
  settings: SettingsState;
}

export type AppAction =
  | { type: "ui/page"; page: PageId; settingsDomain?: string | null }
  | { type: "ui/reducedMotion"; value: boolean }
  | { type: "log/add"; entry: LogEntry }
  | { type: "init/start" }
  | { type: "init/success" }
  | { type: "init/error"; error: string }
  | { type: "session/prompt"; prompt: string }
  | { type: "session/steer/draft"; value: string }
  | { type: "session/rollback/draft"; value: string }
  | { type: "session/thread"; threadId: string | null }
  | { type: "session/thread/select"; threadId: string | null }
  | { type: "session/threads/load/start" }
  | { type: "session/threads/load/success"; threads: ThreadListEntry[] }
  | { type: "session/threads/load/error"; error: string }
  | { type: "session/threads/showArchived"; value: boolean }
  | { type: "session/thread/upsert"; thread: ThreadListEntry }
  | { type: "session/thread/archiveState"; threadId: string; archived: boolean }
  | { type: "session/thread/status"; threadId: string; status: Thread["status"] }
  | { type: "session/thread/name"; threadId: string; name: string | null }
  | {
      type: "session/thread/hydrate";
      threadId: string;
      transcript: TranscriptEntry[];
      toolEvents: ToolEventEntry[];
    }
  | { type: "session/turn/start"; threadId: string; turnId: string; prompt: string }
  | { type: "session/turn/startedRemote"; threadId: string; turnId: string }
  | {
      type: "session/turn/status";
      threadId: string;
      turnId: string;
      status: TurnStatus;
      error?: string | null;
    }
  | {
      type: "session/turn/plan";
      threadId: string;
      turnId: string;
      explanation: string | null;
      steps: TurnPlanStep[];
    }
  | {
      type: "session/turn/planDelta";
      threadId: string;
      turnId: string;
      itemId: string;
      delta: string;
    }
  | { type: "session/turn/diff"; threadId: string; turnId: string; diff: string }
  | { type: "session/agent/delta"; threadId: string; turnId: string; delta: string }
  | { type: "session/reasoning/delta"; threadId: string; turnId: string; delta: string }
  | { type: "session/agent/final"; threadId: string; turnId: string; text: string }
  | { type: "session/reasoning/final"; threadId: string; turnId: string; text: string }
  | { type: "session/toolEvent/add"; event: ToolEventEntry }
  | { type: "session/interrupt/start" }
  | { type: "session/interrupt/end" }
  | { type: "session/steer/start" }
  | { type: "session/steer/end" }
  | { type: "session/approval/enqueue"; approval: PendingApprovalRequest }
  | { type: "session/approval/submitting"; approvalId: string; decision: ApprovalDecisionInput }
  | { type: "session/approval/submitted"; approvalId: string }
  | { type: "session/approval/error"; approvalId: string; error: string }
  | { type: "session/approval/resolved"; requestId: RequestId }
  | { type: "session/error"; error: string; threadId?: string }
  | { type: "settings/load/start" }
  | {
      type: "settings/load/success";
      config: SettingsState["config"];
      requirements: ConfigRequirements | null;
      configVersionHint: string | null;
      originHint: string | null;
    }
  | { type: "settings/load/error"; error: string }
  | { type: "settings/draft"; value: string }
  | { type: "settings/save/start" }
  | { type: "settings/save/success"; note: string; savedValue: string }
  | { type: "settings/save/error"; error: string };

export const INITIAL_APP_STATE: AppState = {
  page: "session",
  settingsDomain: null,
  connection: "idle",
  reducedMotion: false,
  logs: [],
  session: {
    threadId: null,
    selectedThreadId: null,
    threads: [],
    threadsLoading: false,
    threadsError: null,
    showArchivedThreads: false,
    activeTurnId: null,
    turnStatus: "idle",
    promptDraft: "explain this codebase to me",
    steerDraft: "",
    rollbackDraft: "1",
    interrupting: false,
    steering: false,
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
    approvals: [],
  },
  settings: {
    loading: false,
    saving: false,
    error: null,
    saveNote: null,
    configVersionHint: null,
    originHint: null,
    config: null,
    requirements: null,
    developerInstructionsDraft: "",
  },
};

