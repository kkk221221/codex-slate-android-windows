import type { Config } from "../../protocol/v2/Config";
import type { ConfigRequirements } from "../../protocol/v2/ConfigRequirements";
import type { RequestId } from "../../protocol/RequestId";
import type { ApplyPatchApprovalParams } from "../../protocol/ApplyPatchApprovalParams";
import type { CommandExecutionApprovalDecision } from "../../protocol/v2/CommandExecutionApprovalDecision";
import type { CommandExecutionRequestApprovalParams } from "../../protocol/v2/CommandExecutionRequestApprovalParams";
import type { DynamicToolCallParams } from "../../protocol/v2/DynamicToolCallParams";
import type { ExecCommandApprovalParams } from "../../protocol/ExecCommandApprovalParams";
import type { FileChangeApprovalDecision } from "../../protocol/v2/FileChangeApprovalDecision";
import type { FileChangeRequestApprovalParams } from "../../protocol/v2/FileChangeRequestApprovalParams";
import type { JsonValue } from "../../protocol/serde_json/JsonValue";
import type { Personality } from "../../protocol/Personality";
import type { ReasoningSummary } from "../../protocol/ReasoningSummary";
import type { ReviewDecision } from "../../protocol/ReviewDecision";
import type { Thread } from "../../protocol/v2/Thread";
import type { ThreadItem } from "../../protocol/v2/ThreadItem";
import type { AppInfo } from "../../protocol/v2/AppInfo";
import type { ConfigWarningNotification } from "../../protocol/v2/ConfigWarningNotification";
import type { DeprecationNoticeNotification } from "../../protocol/v2/DeprecationNoticeNotification";
import type { ModelReroutedNotification } from "../../protocol/v2/ModelReroutedNotification";
import type { ToolRequestUserInputParams } from "../../protocol/v2/ToolRequestUserInputParams";
import type { TurnPlanStep } from "../../protocol/v2/TurnPlanStep";
import type { TurnStatus } from "../../protocol/v2/TurnStatus";
import type { CollabAgentState } from "../../protocol/v2/CollabAgentState";
import type { CollabAgentStatus } from "../../protocol/v2/CollabAgentStatus";
import type { CollabAgentTool } from "../../protocol/v2/CollabAgentTool";
import type { CollabAgentToolCallStatus } from "../../protocol/v2/CollabAgentToolCallStatus";
import type { AskForApproval } from "../../protocol/v2/AskForApproval";
import type { SandboxPolicy } from "../../protocol/v2/SandboxPolicy";
import type { CollaborationMode } from "../../protocol/CollaborationMode";
import type { ReasoningEffort } from "../../protocol/ReasoningEffort";
import type { McpServerStatus } from "../../protocol/v2/McpServerStatus";
import type { SkillsListEntry } from "../../protocol/v2/SkillsListEntry";
import type { RateLimitSnapshot } from "../../protocol/v2/RateLimitSnapshot";
import type { Account } from "../../protocol/v2/Account";
import type { AuthMode } from "../../protocol/AuthMode";
import type { WorkspaceProject } from "../../shared/appserver";
import type { AppearanceSettings } from "../../shared/appearance";
import { createDefaultAppearanceSettings } from "../../shared/appearance";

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
  turnId?: string | null;
}

export interface PlanProposalEntry {
  turnId: string;
  explanation: string | null;
  markdown: string;
}

export interface ThreadListEntry {
  id: string;
  preview: string;
  name: string | null;
  modelProvider: string;
  cwd: string;
  /** Unix timestamp in milliseconds used by desktop state/UI. */
  createdAt: number;
  /** Unix timestamp in milliseconds used by desktop state/UI. */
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
export type ToolEventItemStatus = "inProgress" | "completed" | "failed" | "declined";

export interface ToolEventEntry {
  id: string;
  timestamp: number;
  lastUpdatedAt?: number;
  kind: ToolEventKind;
  threadId: string;
  turnId: string;
  itemId: string;
  title: string;
  detail: string;
  itemStatus?: ToolEventItemStatus;
  traceId?: string;
  tracePhase?: ToolEventTracePhase;
  traceSequence?: number;
  deltaSequence?: number;
  collab?: CollabToolEventMetadata;
}

export interface CollabToolEventMetadata {
  senderThreadId: string;
  receiverThreadIds: string[];
  tool: CollabAgentTool;
  status: CollabAgentToolCallStatus;
  prompt: string | null;
  agentsStates: Record<string, CollabAgentState>;
}

export interface AgentRegistryEntry {
  threadId: string;
  parentThreadId: string | null;
  observedByThreadIds: string[];
  lastTool: CollabAgentTool;
  lastCallStatus: CollabAgentToolCallStatus;
  lastStatus: CollabAgentStatus;
  lastMessage: string | null;
  lastPrompt: string | null;
  lastUpdatedAt: number;
  turnId: string;
  itemId: string;
  failureCount: number;
}

export interface CollabLinkEntry {
  id: string;
  senderThreadId: string;
  receiverThreadId: string;
  lastTool: CollabAgentTool;
  lastCallStatus: CollabAgentToolCallStatus;
  lastUpdatedAt: number;
  turnId: string;
  itemId: string;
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

export interface DynamicToolApprovalRequest extends ApprovalRequestBase {
  kind: "dynamicTool";
  params: DynamicToolCallParams;
  availableDecisions: Array<"accept" | "decline" | "cancel">;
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
  | DynamicToolApprovalRequest
  | ApplyPatchApprovalRequest
  | ExecCommandApprovalRequest;

// Some server-side approval decisions are object variants (e.g. acceptWithExecpolicyAmendment).
// The UI stores user choice as a string, so we encode those object decisions as JSON.
export type EncodedCommandDecision = `cmdDecision:${string}`;
export type ApprovalDecisionValue =
  | CommandExecutionApprovalDecision
  | FileChangeApprovalDecision
  | ReviewDecision
  | `toolInput:${string}`
  | EncodedCommandDecision
  | "submit";
export type ApprovalDecisionInput = Extract<ApprovalDecisionValue, string>;

export interface SessionTurnStartDraft {
  model: string | null;
  cwd: string | null;
  effort: ReasoningEffort | null;
  summary: ReasoningSummary | null;
  personality: Personality | null;
  outputSchema: JsonValue | null;
  collaborationMode: CollaborationMode | null;
  approvalPolicy: AskForApproval | null;
  sandboxPolicy: SandboxPolicy | null;
}

export type SessionPanelTab = "toolEvents" | "plan" | "diff";

export interface SessionGitWorkerState {
  requestingByMethod: Record<string, boolean>;
  requestIdsByMethod: Record<string, string | null>;
  errorByMethod: Record<string, string | null>;
  lastValuesByMethod: Record<string, unknown>;
  lastSyncedBranchState: unknown | null;
  lastUpdatedAt: number | null;
}

interface SessionActivityBase {
  id: string;
  requestId: RequestId;
  timestamp: number;
  threadId: string | null;
  turnId: string | null;
}

export interface DynamicToolActivityCard extends SessionActivityBase {
  kind: "dynamicTool";
  tool: string;
  action: string | null;
  callId: string;
  status: "inProgress" | "completed";
  argumentsText: string;
  outputText: string | null;
  outputImages: string[];
  success: boolean | null;
  url: string | null;
}

export interface ChatGptAuthRefreshActivityCard extends SessionActivityBase {
  kind: "chatgptAuthRefresh";
  status: "completed" | "failed";
  chatgptAccountId: string | null;
  planType: string | null;
  detail: string | null;
}

export type SessionActivityCard =
  | DynamicToolActivityCard
  | ChatGptAuthRefreshActivityCard;

export interface SessionThreadViewState {
  activeTurnId: string | null;
  turnStatus: TurnStatus | "idle";
  running: boolean;
  error: string | null;
  interrupting: boolean;
  steering: boolean;
  transcript: TranscriptEntry[];
  liveAssistantMarkdown: string;
  liveReasoningMarkdown: string;
  turnPlanExplanation: string | null;
  turnPlanSteps: TurnPlanStep[];
  turnPlanDelta: string;
  planProposalsByTurnId: Record<string, PlanProposalEntry>;
  turnDiff: string;
  toolEvents: ToolEventEntry[];
  toolItems: ThreadItem[];
  agentsRegistry: Record<string, AgentRegistryEntry>;
  agentsByParentThread: Record<string, string[]>;
  collabLinks: Record<string, CollabLinkEntry>;
  modelReroutes: ModelReroutedNotification[];
  activityCards: SessionActivityCard[];
  approvals: PendingApprovalRequest[];
  resolvedApprovalRequests: Array<{ requestId: RequestId; timestamp: number }>;
  allowWritesUnder: string[];
}

export interface SessionState {
  threadId: string | null;
  selectedThreadId: string | null;
  mainView: "chat" | "skills" | "newThread";
  projects: WorkspaceProject[];
  selectedProjectId: string | null;
  threadProjectIdsByThreadId: Record<string, string>;
  threads: ThreadListEntry[];
  threadsLoading: boolean;
  threadsError: string | null;
  projectsLoading: boolean;
  projectsError: string | null;
  showArchivedThreads: boolean;
  activeTurnId: string | null;
  turnStatus: TurnStatus | "idle";
  promptDraft: string;
  steerDraft: string;
  rollbackDraft: string;
  interrupting: boolean;
  steering: boolean;
  panelOpen: boolean;
  gitPanelOpen: boolean;
  panelTab: SessionPanelTab;
  startDraft: SessionTurnStartDraft;
  running: boolean;
  error: string | null;
  transcript: TranscriptEntry[];
  liveAssistantMarkdown: string;
  liveReasoningMarkdown: string;
  turnPlanExplanation: string | null;
  turnPlanSteps: TurnPlanStep[];
  turnPlanDelta: string;
  planProposalsByTurnId: Record<string, PlanProposalEntry>;
  turnDiff: string;
  toolEvents: ToolEventEntry[];
  toolItems: ThreadItem[];
  agentsRegistry: Record<string, AgentRegistryEntry>;
  agentsByParentThread: Record<string, string[]>;
  collabLinks: Record<string, CollabLinkEntry>;
  modelReroutes: ModelReroutedNotification[];
  activityCards: SessionActivityCard[];
  approvals: PendingApprovalRequest[];
  resolvedApprovalRequests: Array<{ requestId: RequestId; timestamp: number }>;
  allowWritesUnder: string[];
  threadViewsById: Record<string, SessionThreadViewState>;
  git: SessionGitWorkerState;
}

export interface McpOauthCompletion {
  name: string;
  success: boolean;
  error: string | null;
  timestamp: number;
}

export interface McpSettingsState {
  loading: boolean;
  reloading: boolean;
  error: string | null;
  saveNote: string | null;
  servers: McpServerStatus[];
  nextCursor: string | null;
  oauthPendingByServer: Record<string, boolean>;
  oauthLatestByServer: Record<string, McpOauthCompletion>;
  lastLoadedAt: number | null;
}

export interface LocalEnvironmentStateFile {
  fileName: string;
  isDefault: boolean;
}

export type ModelByokWireApi = "responses" | "anthropic_messages";

export interface ModelByokProviderContractState {
  vendor: string;
  displayName: string;
  defaultModelSlug: string;
  wireApi: ModelByokWireApi;
  apiKeyEnvKeys: string[];
  baseUrlEnvKeys: string[];
  versionEnvKeys: string[];
  requiresApiKey: boolean;
  requiresBaseUrl: boolean;
}

export interface ModelByokProviderVerifyState {
  verifying: boolean;
  ok: boolean | null;
  status: number | null;
  message: string | null;
  modelSlug: string | null;
  lastCheckedAt: number | null;
}

export interface ModelByokSettingsState {
  loading: boolean;
  saving: boolean;
  switchingActive: boolean;
  error: string | null;
  files: LocalEnvironmentStateFile[];
  selectedFileName: string;
  activeFileName: string;
  contentDraft: string;
  supportedProviders: ModelByokProviderContractState[];
  providerVerify: Record<string, ModelByokProviderVerifyState>;
  lastAppliedAt: number | null;
}

export interface SkillsScanTarget {
  cwd: string;
  extraUserRoots: string[];
}

export interface SkillsSettingsState {
  loading: boolean;
  reloading: boolean;
  error: string | null;
  writingByPath: Record<string, boolean>;
  data: SkillsListEntry[];
  scanTargets: SkillsScanTarget[];
  lastLoadedAt: number | null;
}

export interface AccountRateLimitsState {
  loading: boolean;
  error: string | null;
  rateLimits: RateLimitSnapshot | null;
  rateLimitsByLimitId: Record<string, RateLimitSnapshot>;
  lastLoadedAt: number | null;
}

export interface AccountSettingsState {
  loading: boolean;
  loginPending: boolean;
  error: string | null;
  authMode: AuthMode | null;
  account: Account | null;
  requiresOpenaiAuth: boolean;
  lastLoadedAt: number | null;
  lastLoginId: string | null;
  lastLoginSuccess: boolean | null;
  lastLoginError: string | null;
}

export interface AppearanceSettingsState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  saveNote: string | null;
  lastLoadedAt: number | null;
  lastSavedAt: number | null;
  data: AppearanceSettings;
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
  configWarnings: ConfigWarningNotification[];
  deprecationNotices: DeprecationNoticeNotification[];
  appsCatalog: AppInfo[];
  appsCatalogUpdatedAt: number | null;
  mcp: McpSettingsState;
  skills: SkillsSettingsState;
  account: AccountSettingsState;
  accountRateLimits: AccountRateLimitsState;
  modelsByok: ModelByokSettingsState;
  appearance: AppearanceSettingsState;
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
  | { type: "session/startDraft/update"; patch: Partial<SessionTurnStartDraft> }
  | { type: "session/startDraft/reset" }
  | { type: "session/steer/draft"; value: string }
  | { type: "session/rollback/draft"; value: string }
  | { type: "session/newThread/reset"; threadId: string | null }
  | { type: "session/panel/open"; open: boolean }
  | { type: "session/gitPanel/open"; open: boolean }
  | { type: "session/panel/tab"; tab: SessionPanelTab }
  | { type: "session/thread"; threadId: string | null }
  | { type: "session/thread/closed"; threadId: string }
  | { type: "session/thread/select"; threadId: string | null }
  | { type: "session/projects/load/start" }
  | {
      type: "session/projects/load/success";
      projects: WorkspaceProject[];
      selectedProjectId: string | null;
      threadProjectIdsByThreadId: Record<string, string>;
    }
  | { type: "session/projects/load/error"; error: string }
  | { type: "session/project/select"; projectId: string | null }
  | {
      type: "session/project/threadAssignment";
      threadId: string;
      projectId: string | null;
    }
  | { type: "session/mainView/set"; mainView: SessionState["mainView"] }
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
      toolItems: ThreadItem[];
    }
  | {
      type: "session/turn/start";
      threadId: string;
      turnId: string;
      prompt: string;
    }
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
  | { type: "session/toolItem/upsert"; threadId: string; item: ThreadItem }
  | { type: "session/model/rerouted"; event: ModelReroutedNotification }
  | { type: "session/model/rerouted/dismiss"; threadId: string; turnId: string }
  | { type: "session/activity/upsert"; activity: SessionActivityCard }
  | { type: "session/activity/dismiss"; activityId: string }
  | { type: "session/interrupt/start" }
  | { type: "session/interrupt/end" }
  | { type: "session/steer/start" }
  | { type: "session/steer/end" }
  | { type: "session/approval/enqueue"; approval: PendingApprovalRequest }
  | { type: "session/approval/submitting"; approvalId: string; decision: ApprovalDecisionInput }
  | { type: "session/approval/submitted"; approvalId: string }
  | { type: "session/approval/error"; approvalId: string; error: string }
  | { type: "session/approval/resolved"; requestId: RequestId }
  | { type: "session/allowWritesUnder/add"; root: string }
  | { type: "session/git/requestStart"; method: string; requestId: string }
  | { type: "session/git/requestSuccess"; method: string; requestId: string; value: unknown }
  | { type: "session/git/requestError"; method: string; requestId: string; error: string }
  | { type: "session/git/requestEnd"; method: string; requestId: string }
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
  | { type: "settings/save/error"; error: string }
  | { type: "settings/appearance/load/start" }
  | { type: "settings/appearance/load/success"; appearance: AppearanceSettings }
  | { type: "settings/appearance/load/error"; error: string }
  | { type: "settings/appearance/update"; patch: Partial<AppearanceSettings> }
  | { type: "settings/appearance/save/start" }
  | {
      type: "settings/appearance/save/success";
      appearance: AppearanceSettings;
      note: string;
    }
  | { type: "settings/appearance/save/error"; error: string }
  | { type: "settings/configWarning/upsert"; warning: ConfigWarningNotification }
  | { type: "settings/configWarning/dismiss"; summary: string }
  | { type: "settings/deprecationNotice/upsert"; notice: DeprecationNoticeNotification }
  | { type: "settings/deprecationNotice/dismiss"; summary: string }
  | { type: "settings/apps/listUpdated"; apps: AppInfo[]; timestamp: number }
  | { type: "settings/mcp/load/start" }
  | {
      type: "settings/mcp/load/success";
      servers: McpServerStatus[];
      nextCursor: string | null;
      append: boolean;
    }
  | { type: "settings/mcp/load/error"; error: string }
  | { type: "settings/mcp/reload/start" }
  | { type: "settings/mcp/reload/success"; note: string | null }
  | { type: "settings/mcp/reload/error"; error: string }
  | { type: "settings/mcp/oauth/start"; name: string }
  | {
      type: "settings/mcp/oauth/completed";
      name: string;
      success: boolean;
      error: string | null;
      timestamp: number;
    }
  | { type: "settings/mcp/oauth/dismiss"; name: string }
  | { type: "settings/skills/scanTargets"; scanTargets: SkillsScanTarget[] }
  | { type: "settings/skills/load/start"; forceReload: boolean }
  | { type: "settings/skills/load/success"; data: SkillsListEntry[] }
  | { type: "settings/skills/load/error"; error: string }
  | { type: "settings/skills/toggle/start"; path: string }
  | { type: "settings/skills/toggle/success"; path: string; effectiveEnabled: boolean }
  | { type: "settings/skills/toggle/error"; path: string; error: string }
  | { type: "settings/account/load/start" }
  | {
      type: "settings/account/load/success";
      account: Account | null;
      requiresOpenaiAuth: boolean;
    }
  | { type: "settings/account/load/error"; error: string }
  | { type: "settings/account/authMode"; authMode: AuthMode | null }
  | { type: "settings/account/login/start" }
  | {
      type: "settings/account/login/completed";
      loginId: string | null;
      success: boolean;
      error: string | null;
    }
  | { type: "settings/account/rateLimits/load/start" }
  | {
      type: "settings/account/rateLimits/load/success";
      rateLimits: RateLimitSnapshot;
      rateLimitsByLimitId: Record<string, RateLimitSnapshot>;
    }
  | { type: "settings/account/rateLimits/load/error"; error: string }
  | { type: "settings/account/rateLimits/updated"; rateLimits: RateLimitSnapshot }
  | { type: "settings/modelsByok/load/start" }
  | {
      type: "settings/modelsByok/load/success";
      files: LocalEnvironmentStateFile[];
      selectedFileName: string;
      activeFileName: string;
      contentDraft: string;
      supportedProviders: ModelByokProviderContractState[];
    }
  | { type: "settings/modelsByok/load/error"; error: string }
  | { type: "settings/modelsByok/selectFile"; fileName: string }
  | { type: "settings/modelsByok/draft"; contentDraft: string }
  | { type: "settings/modelsByok/save/start" }
  | { type: "settings/modelsByok/save/success"; fileName: string; contentDraft: string }
  | { type: "settings/modelsByok/save/error"; error: string }
  | { type: "settings/modelsByok/active/apply/start"; fileName: string }
  | { type: "settings/modelsByok/active/apply/success"; fileName: string }
  | { type: "settings/modelsByok/active/apply/error"; error: string }
  | { type: "settings/modelsByok/providerVerify/start"; vendor: string }
  | {
      type: "settings/modelsByok/providerVerify/success";
      vendor: string;
      modelSlug: string;
      status: number | null;
      message: string;
    }
  | {
      type: "settings/modelsByok/providerVerify/error";
      vendor: string;
      modelSlug: string | null;
      status: number | null;
      error: string;
    };

export const INITIAL_APP_STATE: AppState = {
  page: "session",
  settingsDomain: null,
  connection: "idle",
  reducedMotion: false,
  logs: [],
  session: {
    threadId: null,
    selectedThreadId: null,
    mainView: "chat",
    projects: [],
    selectedProjectId: null,
    threadProjectIdsByThreadId: {},
    threads: [],
    threadsLoading: false,
    threadsError: null,
    projectsLoading: false,
    projectsError: null,
    showArchivedThreads: false,
    activeTurnId: null,
    turnStatus: "idle",
    promptDraft: "explain this codebase to me",
    steerDraft: "",
    rollbackDraft: "1",
    interrupting: false,
    steering: false,
    panelOpen: false,
    gitPanelOpen: false,
    panelTab: "toolEvents",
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
    running: false,
    error: null,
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
    threadViewsById: {},
    git: {
      requestingByMethod: {},
      requestIdsByMethod: {},
      errorByMethod: {},
      lastValuesByMethod: {},
      lastSyncedBranchState: null,
      lastUpdatedAt: null,
    },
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
    configWarnings: [],
    deprecationNotices: [],
    appsCatalog: [],
    appsCatalogUpdatedAt: null,
    mcp: {
      loading: false,
      reloading: false,
      error: null,
      saveNote: null,
      servers: [],
      nextCursor: null,
      oauthPendingByServer: {},
      oauthLatestByServer: {},
      lastLoadedAt: null,
    },
    skills: {
      loading: false,
      reloading: false,
      error: null,
      writingByPath: {},
      data: [],
      scanTargets: [],
      lastLoadedAt: null,
    },
    account: {
      loading: false,
      loginPending: false,
      error: null,
      authMode: null,
      account: null,
      requiresOpenaiAuth: false,
      lastLoadedAt: null,
      lastLoginId: null,
      lastLoginSuccess: null,
      lastLoginError: null,
    },
    accountRateLimits: {
      loading: false,
      error: null,
      rateLimits: null,
      rateLimitsByLimitId: {},
      lastLoadedAt: null,
    },
    modelsByok: {
      loading: false,
      saving: false,
      switchingActive: false,
      error: null,
      files: [],
      selectedFileName: "default.toml",
      activeFileName: "default.toml",
      contentDraft: "",
      supportedProviders: [],
      providerVerify: {},
      lastAppliedAt: null,
    },
    appearance: {
      loading: false,
      saving: false,
      error: null,
      saveNote: null,
      lastLoadedAt: null,
      lastSavedAt: null,
      data: createDefaultAppearanceSettings(),
    },
  },
};

