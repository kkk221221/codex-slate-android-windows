import type { ApplyPatchApprovalResponse } from "../protocol/ApplyPatchApprovalResponse";
import type { ClientInfo } from "../protocol/ClientInfo";
import type { ClientNotification } from "../protocol/ClientNotification";
import type { ClientRequest } from "../protocol/ClientRequest";
import type { ExecCommandApprovalResponse } from "../protocol/ExecCommandApprovalResponse";
import type { InitializeCapabilities } from "../protocol/InitializeCapabilities";
import type { InitializeResponse } from "../protocol/InitializeResponse";
import type { RequestId } from "../protocol/RequestId";
import type { ServerNotification } from "../protocol/ServerNotification";
import type { ServerRequest } from "../protocol/ServerRequest";
import type { ChatgptAuthTokensRefreshResponse } from "../protocol/v2/ChatgptAuthTokensRefreshResponse";
import type { CommandExecutionRequestApprovalResponse } from "../protocol/v2/CommandExecutionRequestApprovalResponse";
import type { ThreadStartResponse } from "../protocol/v2/ThreadStartResponse";
import type { ThreadArchiveParams } from "../protocol/v2/ThreadArchiveParams";
import type { ThreadArchiveResponse } from "../protocol/v2/ThreadArchiveResponse";
import type { ThreadForkParams } from "../protocol/v2/ThreadForkParams";
import type { ThreadForkResponse } from "../protocol/v2/ThreadForkResponse";
import type { ThreadListParams } from "../protocol/v2/ThreadListParams";
import type { ThreadListResponse } from "../protocol/v2/ThreadListResponse";
import type { ThreadReadParams } from "../protocol/v2/ThreadReadParams";
import type { ThreadReadResponse } from "../protocol/v2/ThreadReadResponse";
import type { ThreadResumeParams } from "../protocol/v2/ThreadResumeParams";
import type { ThreadResumeResponse } from "../protocol/v2/ThreadResumeResponse";
import type { ThreadRollbackParams } from "../protocol/v2/ThreadRollbackParams";
import type { ThreadRollbackResponse } from "../protocol/v2/ThreadRollbackResponse";
import type { ThreadCompactStartParams } from "../protocol/v2/ThreadCompactStartParams";
import type { ThreadCompactStartResponse } from "../protocol/v2/ThreadCompactStartResponse";
import type { ThreadSetNameParams } from "../protocol/v2/ThreadSetNameParams";
import type { ThreadSetNameResponse } from "../protocol/v2/ThreadSetNameResponse";
import type { ThreadStartParams } from "../protocol/v2/ThreadStartParams";
import type { ThreadUnarchiveParams } from "../protocol/v2/ThreadUnarchiveParams";
import type { ThreadUnarchiveResponse } from "../protocol/v2/ThreadUnarchiveResponse";
import type { TurnInterruptParams } from "../protocol/v2/TurnInterruptParams";
import type { TurnInterruptResponse } from "../protocol/v2/TurnInterruptResponse";
import type { TurnStartResponse } from "../protocol/v2/TurnStartResponse";
import type { TurnSteerParams } from "../protocol/v2/TurnSteerParams";
import type { TurnSteerResponse } from "../protocol/v2/TurnSteerResponse";
import type { WindowsSandboxSetupStartResponse } from "../protocol/v2/WindowsSandboxSetupStartResponse";
import type { ConfigBatchWriteParams } from "../protocol/v2/ConfigBatchWriteParams";
import type { ConfigReadParams } from "../protocol/v2/ConfigReadParams";
import type { ConfigReadResponse } from "../protocol/v2/ConfigReadResponse";
import type { ConfigRequirementsReadResponse } from "../protocol/v2/ConfigRequirementsReadResponse";
import type { ConfigWriteResponse } from "../protocol/v2/ConfigWriteResponse";
import type { DynamicToolCallResponse } from "../protocol/v2/DynamicToolCallResponse";
import type { FileChangeRequestApprovalResponse } from "../protocol/v2/FileChangeRequestApprovalResponse";
import type { GetAccountParams } from "../protocol/v2/GetAccountParams";
import type { GetAccountRateLimitsResponse } from "../protocol/v2/GetAccountRateLimitsResponse";
import type { GetAccountResponse } from "../protocol/v2/GetAccountResponse";
import type { LoginAccountResponse } from "../protocol/v2/LoginAccountResponse";
import type { LogoutAccountResponse } from "../protocol/v2/LogoutAccountResponse";
import type { ListMcpServerStatusParams } from "../protocol/v2/ListMcpServerStatusParams";
import type { ListMcpServerStatusResponse } from "../protocol/v2/ListMcpServerStatusResponse";
import type { McpServerOauthLoginParams } from "../protocol/v2/McpServerOauthLoginParams";
import type { McpServerOauthLoginResponse } from "../protocol/v2/McpServerOauthLoginResponse";
import type { McpServerRefreshResponse } from "../protocol/v2/McpServerRefreshResponse";
import type { ModelListParams } from "../protocol/v2/ModelListParams";
import type { ModelListResponse } from "../protocol/v2/ModelListResponse";
import type { SkillsConfigWriteParams } from "../protocol/v2/SkillsConfigWriteParams";
import type { SkillsConfigWriteResponse } from "../protocol/v2/SkillsConfigWriteResponse";
import type { SkillsListParams } from "../protocol/v2/SkillsListParams";
import type { SkillsListResponse } from "../protocol/v2/SkillsListResponse";
import type { ToolRequestUserInputResponse } from "../protocol/v2/ToolRequestUserInputResponse";
import type { AppsListParams } from "../protocol/v2/AppsListParams";
import type { AppsListResponse } from "../protocol/v2/AppsListResponse";
import type { CommandExecParams } from "../protocol/v2/CommandExecParams";
import type { CommandExecResponse } from "../protocol/v2/CommandExecResponse";
import type { DynamicToolSpec } from "../protocol/v2/DynamicToolSpec";
import type { GetAuthStatusResponse } from "../protocol/GetAuthStatusResponse";
import type { AppearanceSettings } from "./appearance";

export type AppServerMethod = ClientRequest["method"];
export type RequestParams<M extends AppServerMethod> = Extract<
  ClientRequest,
  { method: M }
>["params"];

export type RequestResult<M extends AppServerMethod> = M extends "initialize"
  ? InitializeResponse
  : M extends "thread/start"
    ? ThreadStartResponse
  : M extends "thread/list"
    ? ThreadListResponse
  : M extends "thread/read"
    ? ThreadReadResponse
  : M extends "thread/resume"
    ? ThreadResumeResponse
  : M extends "thread/fork"
    ? ThreadForkResponse
  : M extends "thread/archive"
    ? ThreadArchiveResponse
  : M extends "thread/unarchive"
    ? ThreadUnarchiveResponse
  : M extends "thread/name/set"
    ? ThreadSetNameResponse
  : M extends "thread/compact/start"
    ? ThreadCompactStartResponse
  : M extends "thread/rollback"
    ? ThreadRollbackResponse
  : M extends "turn/start"
      ? TurnStartResponse
  : M extends "turn/steer"
    ? TurnSteerResponse
  : M extends "turn/interrupt"
    ? TurnInterruptResponse
  : M extends "windowsSandbox/setupStart"
    ? WindowsSandboxSetupStartResponse
  : M extends "config/read"
      ? ConfigReadResponse
  : M extends "configRequirements/read"
      ? ConfigRequirementsReadResponse
  : M extends "config/batchWrite"
      ? ConfigWriteResponse
  : M extends "model/list"
    ? ModelListResponse
  : M extends "app/list"
    ? AppsListResponse
  : M extends "command/exec"
    ? CommandExecResponse
  : M extends "mcpServerStatus/list"
    ? ListMcpServerStatusResponse
  : M extends "mcpServer/oauth/login"
    ? McpServerOauthLoginResponse
  : M extends "config/mcpServer/reload"
    ? McpServerRefreshResponse
  : M extends "account/login/start"
    ? LoginAccountResponse
  : M extends "account/logout"
    ? LogoutAccountResponse
  : M extends "account/read"
    ? GetAccountResponse
  : M extends "account/rateLimits/read"
    ? GetAccountRateLimitsResponse
  : M extends "getAuthStatus"
    ? GetAuthStatusResponse
  : M extends "skills/list"
    ? SkillsListResponse
  : M extends "skills/config/write"
    ? SkillsConfigWriteResponse
  : unknown;

export type AppServerNotification = ServerNotification;

export type AppServerRequest = ServerRequest;
export type ServerRequestId = RequestId;
export type ServerRequestMethod = AppServerRequest["method"];
export type ServerRequestPayload<M extends ServerRequestMethod> = Extract<
  AppServerRequest,
  { method: M }
>;
export type ServerRequestParams<M extends ServerRequestMethod> = ServerRequestPayload<M>["params"];
export type ServerRequestResult<M extends ServerRequestMethod> =
  M extends "item/commandExecution/requestApproval"
    ? CommandExecutionRequestApprovalResponse
  : M extends "item/fileChange/requestApproval"
    ? FileChangeRequestApprovalResponse
  : M extends "item/tool/requestUserInput"
    ? ToolRequestUserInputResponse
  : M extends "item/tool/call"
    ? DynamicToolCallResponse
  : M extends "account/chatgptAuthTokens/refresh"
    ? ChatgptAuthTokensRefreshResponse
  : M extends "applyPatchApproval"
    ? ApplyPatchApprovalResponse
  : M extends "execCommandApproval"
    ? ExecCommandApprovalResponse
  : unknown;

export interface ServerRequestError {
  code: number;
  message: string;
  data?: unknown;
}

export interface ServerRequestResponseContext {
  method: string;
  threadId: string | null;
}

export interface InitializeClientInfo {
  name: ClientInfo["name"];
  title: ClientInfo["title"];
  version: ClientInfo["version"];
}

export interface InitializeOptions {
  capabilities?: InitializeCapabilities;
}

export interface LocalEnvironmentFile {
  fileName: string;
  isDefault: boolean;
}

export interface LocalEnvironmentReadParams {
  fileName: string;
}

export interface LocalEnvironmentWriteParams extends LocalEnvironmentReadParams {
  content: string;
}

export type LocalEnvironmentActiveWriteParams = LocalEnvironmentReadParams;

export type ModelByokWireApi = "responses" | "anthropic_messages";

export interface ModelByokProviderContract {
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

export interface ModelByokProviderVerifyParams {
  vendor: string;
  modelSlug?: string | null;
}

export interface ModelByokProviderVerifyResult {
  vendor: string;
  modelSlug: string;
  ok: boolean;
  status: number | null;
  message: string;
}

export interface WorktreeKeepCountWriteParams {
  value: number | null;
}

export interface WorkspacePaths {
  cwd: string;
  codexHome: string;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  roots: string[];
  primaryRoot: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceProjectsSnapshot {
  projects: WorkspaceProject[];
  selectedProjectId: string | null;
  threadProjectIdsByThreadId: Record<string, string>;
}

export interface WorkspaceProjectCreateParams {
  rootPath: string;
  name?: string | null;
}

export interface WorkspaceProjectSelectParams {
  projectId: string | null;
}

export interface WorkspaceProjectRenameParams {
  projectId: string;
  name: string;
}

export interface WorkspaceProjectRootParams {
  projectId: string;
  rootPath: string;
}

export interface WorkspaceProjectSetPrimaryRootParams extends WorkspaceProjectRootParams {}

export interface WorkspaceThreadProjectAssignParams {
  threadId: string;
  projectId: string | null;
}

export interface CodexDesktopApi {
  initialize: (
    clientInfo: InitializeClientInfo,
    options?: InitializeOptions,
  ) => Promise<InitializeResponse>;
  startThread: (
    params: ThreadStartParams & { dynamicTools?: DynamicToolSpec[] | null },
  ) => Promise<ThreadStartResponse>;
  listThreads: (params: ThreadListParams) => Promise<ThreadListResponse>;
  readThread: (params: ThreadReadParams) => Promise<ThreadReadResponse>;
  resumeThread: (params: ThreadResumeParams) => Promise<ThreadResumeResponse>;
  forkThread: (params: ThreadForkParams) => Promise<ThreadForkResponse>;
  archiveThread: (params: ThreadArchiveParams) => Promise<ThreadArchiveResponse>;
  unarchiveThread: (params: ThreadUnarchiveParams) => Promise<ThreadUnarchiveResponse>;
  setThreadName: (params: ThreadSetNameParams) => Promise<ThreadSetNameResponse>;
  startThreadCompaction: (
    params: ThreadCompactStartParams,
  ) => Promise<ThreadCompactStartResponse>;
  rollbackThread: (params: ThreadRollbackParams) => Promise<ThreadRollbackResponse>;
  steerTurn: (params: TurnSteerParams) => Promise<TurnSteerResponse>;
  interruptTurn: (params: TurnInterruptParams) => Promise<TurnInterruptResponse>;
  readConfig: (params: ConfigReadParams) => Promise<ConfigReadResponse>;
  readConfigRequirements: () => Promise<ConfigRequirementsReadResponse>;
  writeConfigEdits: (params: ConfigBatchWriteParams) => Promise<ConfigWriteResponse>;
  listModels: (params: ModelListParams) => Promise<ModelListResponse>;
  listMcpServerStatus: (params: ListMcpServerStatusParams) => Promise<ListMcpServerStatusResponse>;
  loginMcpServerOauth: (
    params: McpServerOauthLoginParams,
  ) => Promise<McpServerOauthLoginResponse>;
  reloadMcpServerConfig: () => Promise<McpServerRefreshResponse>;
  readAccount: (params: GetAccountParams) => Promise<GetAccountResponse>;
  readAccountRateLimits: () => Promise<GetAccountRateLimitsResponse>;
  listApps: (params: AppsListParams) => Promise<AppsListResponse>;
  execCommand: (params: CommandExecParams) => Promise<CommandExecResponse>;
  listSkills: (params: SkillsListParams) => Promise<SkillsListResponse>;
  writeSkillsConfig: (params: SkillsConfigWriteParams) => Promise<SkillsConfigWriteResponse>;
  readAgentsMd: () => Promise<string>;
  writeAgentsMd: (content: string) => Promise<void>;
  readRemoteSshConfig: () => Promise<string>;
  writeRemoteSshConfig: (content: string) => Promise<void>;
  listLocalEnvironments: () => Promise<Array<LocalEnvironmentFile>>;
  readLocalEnvironment: (params: LocalEnvironmentReadParams) => Promise<string>;
  writeLocalEnvironment: (params: LocalEnvironmentWriteParams) => Promise<void>;
  readActiveLocalEnvironment: () => Promise<string>;
  applyActiveLocalEnvironment: (params: LocalEnvironmentActiveWriteParams) => Promise<string>;
  listModelsByokSupportedProviders: () => Promise<ModelByokProviderContract[]>;
  verifyModelsByokProvider: (params: ModelByokProviderVerifyParams) => Promise<ModelByokProviderVerifyResult>;
  readWorktreeKeepCount: () => Promise<number | null>;
  writeWorktreeKeepCount: (params: WorktreeKeepCountWriteParams) => Promise<number | null>;
  readAppearanceSettings: () => Promise<AppearanceSettings>;
  writeAppearanceSettings: (settings: AppearanceSettings) => Promise<AppearanceSettings>;
  readWorkspacePaths: () => Promise<WorkspacePaths>;
  listWorkspaceProjects: () => Promise<WorkspaceProjectsSnapshot>;
  createWorkspaceProject: (params: WorkspaceProjectCreateParams) => Promise<WorkspaceProjectsSnapshot>;
  selectWorkspaceProject: (params: WorkspaceProjectSelectParams) => Promise<WorkspaceProjectsSnapshot>;
  renameWorkspaceProject: (params: WorkspaceProjectRenameParams) => Promise<WorkspaceProjectsSnapshot>;
  addWorkspaceProjectRoot: (params: WorkspaceProjectRootParams) => Promise<WorkspaceProjectsSnapshot>;
  removeWorkspaceProjectRoot: (params: WorkspaceProjectRootParams) => Promise<WorkspaceProjectsSnapshot>;
  setWorkspaceProjectPrimaryRoot: (
    params: WorkspaceProjectSetPrimaryRootParams,
  ) => Promise<WorkspaceProjectsSnapshot>;
  assignThreadWorkspaceProject: (
    params: WorkspaceThreadProjectAssignParams,
  ) => Promise<WorkspaceProjectsSnapshot>;
  pickDirectory: () => Promise<string | null>;
  openExternal: (url: string) => Promise<void>;
  openPath: (path: string) => Promise<void>;
  request: <M extends AppServerMethod>(
    method: M,
    params: RequestParams<M>,
  ) => Promise<RequestResult<M>>;
  onServerRequest: (fn: (request: AppServerRequest) => void) => () => void;
  resolveServerRequest: <M extends ServerRequestMethod>(
    request: ServerRequestPayload<M>,
    result: ServerRequestResult<M>,
  ) => Promise<void>;
  rejectServerRequest: (
    requestId: ServerRequestId,
    error: ServerRequestError,
    context?: ServerRequestResponseContext,
  ) => Promise<void>;
  onNotification: (
    fn: (notification: AppServerNotification) => void,
  ) => () => void;
}

export const INITIALIZED_NOTIFICATION: ClientNotification = {
  method: "initialized",
};
