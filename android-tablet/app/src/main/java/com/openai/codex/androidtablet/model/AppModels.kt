package com.openai.codex.androidtablet.model

import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.appearance.DEFAULT_ENDPOINT_URL
import kotlinx.serialization.json.JsonElement

enum class RuntimeTopology {
    RemoteAppServer,
    LinuxUserspace,
    TermuxLocal,
}

enum class ConnectionPhase {
    Disconnected,
    Connecting,
    Ready,
    Reconnecting,
    Failed,
}

enum class AppPage {
    Session,
    Settings,
}

enum class RightPane {
    None,
    Browser,
    Git,
    Terminal,
}

enum class SettingsSection {
    Appearance,
    General,
    Models,
    Mcp,
    Skills,
    Apps,
    Account,
    Connection,
    Workspace,
    Git,
}

enum class TranscriptKind {
    User,
    Assistant,
    Reasoning,
    Plan,
    Tool,
    System,
}

enum class ComposerMode {
    Code,
    Plan,
}

enum class ComposerEffort(val wireValue: String, val label: String) {
    Minimal("minimal", "Minimal"),
    Low("low", "Low"),
    Medium("medium", "Medium"),
    High("high", "High"),
    XHigh("xhigh", "Max"),
    None("none", "Off"),
}

enum class ComposerPermissionMode {
    Default,
    FullAccess,
}

enum class GitDiffSource {
    Unstaged,
    Staged,
    Branch,
    Turn,
}

enum class GitDiffLayout {
    Unified,
    Split,
}

enum class GitPanelPhase {
    Empty,
    Loading,
    Ready,
    NonGit,
    Error,
}

enum class BackendCapabilityPhase {
    NotLoaded,
    Loading,
    Ready,
    Disabled,
    Error,
}

data class BackendCapabilityState(
    val phase: BackendCapabilityPhase = BackendCapabilityPhase.NotLoaded,
    val reason: String? = null,
    val source: String? = null,
)

enum class TerminalStream {
    Stdout,
    Stderr,
    System,
}

enum class TerminalSessionPhase {
    Idle,
    Starting,
    Running,
    Exited,
    Error,
}

data class TerminalEvent(
    val id: String,
    val stream: TerminalStream,
    val text: String,
    val capReached: Boolean = false,
)

data class TerminalBuffer(
    val events: List<TerminalEvent> = emptyList(),
    val decodeErrors: List<String> = emptyList(),
)

data class TerminalSessionState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "Connect to the runtime before starting an interactive shell.",
        source = "interactive/local-shell",
    ),
    val processId: String? = null,
    val commandText: String = "",
    val argv: List<String> = emptyList(),
    val cwd: String? = null,
    val tty: Boolean = true,
    val rows: Int = 24,
    val cols: Int = 80,
    val phase: TerminalSessionPhase = TerminalSessionPhase.Idle,
    val running: Boolean = false,
    val exitCode: Int? = null,
    val stdout: String = "",
    val stderr: String = "",
    val buffer: TerminalBuffer = TerminalBuffer(),
    val lastError: String? = null,
)

data class ConnectionUiState(
    val endpointUrl: String = DEFAULT_ENDPOINT_URL,
    val phase: ConnectionPhase = ConnectionPhase.Disconnected,
    val platformFamily: String? = null,
    val platformOs: String? = null,
    val codexHome: String? = null,
    val serverUserAgent: String? = null,
    val error: String? = null,
)

data class ThreadSummary(
    val id: String,
    val preview: String,
    val name: String? = null,
    val createdAtSeconds: Long? = null,
    val updatedAtSeconds: Long? = null,
    val statusLabel: String = "idle",
    val waitingOnApproval: Boolean = false,
    val waitingOnUserInput: Boolean = false,
    val cwd: String? = null,
    val ephemeral: Boolean = false,
    val gitInfo: ThreadGitInfo? = null,
)

data class ThreadGitInfo(
    val sha: String? = null,
    val branch: String? = null,
    val originUrl: String? = null,
)

data class TranscriptEntry(
    val id: String,
    val kind: TranscriptKind,
    val turnId: String? = null,
    val title: String? = null,
    val body: String,
    val status: String? = null,
    val diffLines: List<GitDiffLine> = emptyList(),
    val terminalEvents: List<TerminalEvent> = emptyList(),
)

data class ApprovalDecisionOption(
    val label: String,
    val payload: JsonElement,
)

data class ApprovalPrompt(
    val requestId: String,
    val method: String,
    val threadId: String? = null,
    val turnId: String? = null,
    val title: String,
    val body: String,
    val decisions: List<ApprovalDecisionOption>,
    val permissionsPayload: JsonElement? = null,
)

data class UserInputQuestion(
    val id: String,
    val header: String,
    val question: String,
    val options: List<UserInputOption> = emptyList(),
    val isOther: Boolean = false,
    val isSecret: Boolean = false,
    val allowsMultiple: Boolean = false,
    val required: Boolean = false,
    val defaultValues: List<String> = emptyList(),
    val validationHints: List<String> = emptyList(),
    val minValues: Int? = null,
    val maxValues: Int? = null,
    val minLength: Int? = null,
    val maxLength: Int? = null,
    val format: String? = null,
)

data class UserInputOption(
    val label: String,
    val value: String = label,
    val description: String? = null,
)

enum class UserInputPromptKind {
    ToolRequest,
    McpElicitationForm,
    McpElicitationUrl,
}

data class UserInputPrompt(
    val requestId: String,
    val threadId: String? = null,
    val turnId: String? = null,
    val itemId: String? = null,
    val title: String = "Tool input required",
    val description: String? = null,
    val kind: UserInputPromptKind = UserInputPromptKind.ToolRequest,
    val questions: List<UserInputQuestion>,
)

data class AccountSummary(
    val authMode: String? = null,
    val accountLabel: String? = null,
    val requiresOpenAiAuth: Boolean = false,
    val workspaceRole: String? = null,
    val isWorkspaceOwner: Boolean = false,
    val primaryRateLimit: String? = null,
    val secondaryRateLimit: String? = null,
    val credits: String? = null,
    val pendingLoginId: String? = null,
    val verificationUrl: String? = null,
    val deviceCode: String? = null,
    val loginStatus: String? = null,
    val addCreditsNudgeThreadId: String? = null,
    val addCreditsNudgeStatus: String? = null,
)

data class ModelSummary(
    val id: String,
    val displayName: String,
    val description: String? = null,
    val isDefault: Boolean = false,
)

data class WorkspaceInfo(
    val id: String,
    val name: String,
    val absolutePath: String,
)

data class WorkspaceLayoutState(
    val runtimeRoot: String,
    val codexHome: String,
    val logsDir: String,
    val sqliteDir: String,
    val authDir: String,
    val skillsDir: String,
    val pluginsDir: String,
    val workspacesRoot: String,
    val items: List<WorkspaceInfo> = emptyList(),
    val selectedWorkspaceId: String? = null,
)

data class FileSystemUiState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "Filesystem RPC has not been loaded yet.",
        source = "fs/*",
    ),
    val currentPath: String? = null,
    val selectedPath: String? = null,
    val entries: List<FileSystemEntryUiState> = emptyList(),
    val metadata: FileSystemMetadataUiState? = null,
    val selectedFileText: String? = null,
    val selectedFileReadDisabledReason: String? = null,
    val selectedFileDirty: Boolean = false,
    val watchId: String? = null,
    val watchedPath: String? = null,
    val changedPaths: List<String> = emptyList(),
    val error: String? = null,
)

data class FileSystemEntryUiState(
    val name: String,
    val path: String,
    val isDirectory: Boolean,
    val isFile: Boolean,
)

data class FileSystemMetadataUiState(
    val path: String,
    val isDirectory: Boolean,
    val isFile: Boolean,
    val createdAtMs: Long,
    val modifiedAtMs: Long,
)

enum class FuzzyFileSearchPhase {
    Idle,
    Starting,
    Searching,
    Ready,
    Completed,
    Error,
}

data class FuzzyFileSearchMatch(
    val root: String,
    val path: String,
    val matchType: String,
    val fileName: String,
    val score: Int,
    val indices: List<Int> = emptyList(),
    val disabledReason: String? = null,
)

data class FuzzyFileSearchState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "Fuzzy file search has not been started.",
        source = "fuzzyFileSearch/*",
    ),
    val sessionId: String? = null,
    val query: String = "",
    val roots: List<String> = emptyList(),
    val matches: List<FuzzyFileSearchMatch> = emptyList(),
    val phase: FuzzyFileSearchPhase = FuzzyFileSearchPhase.Idle,
    val error: String? = null,
)

data class BrowserUiState(
    val visible: Boolean = false,
    val currentUrl: String = "https://openai.com",
    val title: String? = null,
    val tabs: List<BrowserTabUiState> = listOf(
        BrowserTabUiState(
            id = "active",
            title = "Active tab",
            url = "https://openai.com",
            active = true,
        ),
    ),
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val assistantControl: Boolean = true,
    val automation: BrowserAutomationState = BrowserAutomationState(),
)

data class BrowserTabUiState(
    val id: String,
    val title: String,
    val url: String,
    val active: Boolean,
)

data class BrowserAutomationState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "app-server protocol has no browser/* automation request or notification; Android keeps the native WebView host and waits for a first-class backend event surface.",
        source = "app-server-protocol common.rs: no browser/automation methods; README only documents realtime/OAuth browser usage.",
    ),
    val pendingAction: String? = null,
    val planSteps: List<String> = emptyList(),
)

data class ComposerUiState(
    val mode: ComposerMode = ComposerMode.Code,
    val modelId: String? = null,
    val effort: ComposerEffort = ComposerEffort.Medium,
    val permissionMode: ComposerPermissionMode = ComposerPermissionMode.Default,
    val attachments: List<ComposerInputItem> = emptyList(),
)

data class SettingsUiState(
    val section: SettingsSection = SettingsSection.Appearance,
    val savedAppearance: AppearanceSettings = AppearanceSettings(),
    val draftAppearance: AppearanceSettings = AppearanceSettings(),
    val appearanceDirty: Boolean = false,
    val availableModels: List<ModelSummary> = emptyList(),
    val currentConfigSummary: String? = null,
    val configRequirementsSummary: String? = null,
    val configWriteStatus: String? = null,
    val developerInstructionsSummary: String = "No Android-local developer instructions override is configured.",
    val runtimeTopology: RuntimeTopology = RuntimeTopology.LinuxUserspace,
    val localRuntimeConfigSummary: String? = null,
    val localRuntimeLastHealth: String? = null,
    val localRuntimeDisabledReason: String? = null,
    val mcp: McpSettingsState = McpSettingsState(),
    val skills: SkillsSettingsState = SkillsSettingsState(),
    val plugins: PluginSettingsState = PluginSettingsState(),
    val apps: AppsSettingsState = AppsSettingsState(),
)

data class McpSettingsState(
    val capability: BackendCapabilityState = BackendCapabilityState(),
    val servers: List<McpServerUiState> = emptyList(),
    val oauth: McpOAuthUiState = McpOAuthUiState(),
    val resourceRead: McpResourceReadUiState = McpResourceReadUiState(),
    val progress: List<McpProgressUiState> = emptyList(),
    val error: String? = null,
)

data class McpProgressUiState(
    val itemId: String,
    val threadId: String,
    val turnId: String,
    val latestMessage: String,
    val messages: List<String> = listOf(latestMessage),
)

data class McpOAuthUiState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "No MCP OAuth login has been started.",
        source = "mcpServer/oauth/login",
    ),
    val serverName: String? = null,
    val requestedScopes: List<String> = emptyList(),
    val authorizationUrl: String? = null,
    val completed: Boolean = false,
    val success: Boolean? = null,
    val error: String? = null,
)

data class McpServerUiState(
    val name: String,
    val authStatus: String,
    val startupStatus: String? = null,
    val toolCount: Int = 0,
    val resourceCount: Int = 0,
    val resourceTemplateCount: Int = 0,
    val resources: List<McpResourceUiState> = emptyList(),
    val resourceTemplates: List<McpResourceTemplateUiState> = emptyList(),
    val error: String? = null,
)

data class McpResourceUiState(
    val serverName: String,
    val name: String,
    val uri: String,
    val title: String? = null,
    val description: String? = null,
    val mimeType: String? = null,
    val size: Long? = null,
)

data class McpResourceTemplateUiState(
    val serverName: String,
    val name: String,
    val uriTemplate: String,
    val title: String? = null,
    val description: String? = null,
    val mimeType: String? = null,
)

data class McpResourceContentUiState(
    val uri: String,
    val mimeType: String? = null,
    val text: String? = null,
    val blobBase64: String? = null,
)

data class McpResourceReadUiState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        reason = "Select a thread and an MCP resource to read.",
        source = "mcpServer/resource/read",
    ),
    val serverName: String? = null,
    val uri: String? = null,
    val contents: List<McpResourceContentUiState> = emptyList(),
    val error: String? = null,
)

data class SkillsSettingsState(
    val capability: BackendCapabilityState = BackendCapabilityState(),
    val entries: List<SkillUiEntry> = emptyList(),
    val errors: List<String> = emptyList(),
)

data class SkillUiEntry(
    val name: String,
    val displayName: String,
    val description: String,
    val scope: String,
    val path: String,
    val enabled: Boolean,
    val dependencies: List<SkillDependencyUiEntry> = emptyList(),
)

data class SkillDependencyUiEntry(
    val type: String,
    val value: String,
    val description: String? = null,
    val transport: String? = null,
    val command: String? = null,
    val url: String? = null,
)

data class PluginSettingsState(
    val capability: BackendCapabilityState = BackendCapabilityState(),
    val errors: List<String> = emptyList(),
)

data class AppsSettingsState(
    val capability: BackendCapabilityState = BackendCapabilityState(
        phase = BackendCapabilityPhase.NotLoaded,
        source = "app/list",
    ),
    val entries: List<AppUiEntry> = emptyList(),
    val nextCursor: String? = null,
    val error: String? = null,
)

data class AppUiEntry(
    val id: String,
    val name: String,
    val description: String? = null,
    val logoUrl: String? = null,
    val distributionChannel: String? = null,
    val installUrl: String? = null,
    val isAccessible: Boolean = false,
    val isEnabled: Boolean = true,
    val pluginDisplayNames: List<String> = emptyList(),
)

data class UiNotice(
    val id: String,
    val message: String,
    val kind: UiNoticeKind = UiNoticeKind.Info,
    val title: String = "Notice",
    val threadId: String? = null,
    val turnId: String? = null,
    val details: String? = null,
    val path: String? = null,
    val rangeLabel: String? = null,
)

enum class UiNoticeKind {
    Info,
    Error,
    ConfigWarning,
    Deprecation,
    ModelReroute,
    TokenUsage,
}

data class TokenUsageBreakdownUiState(
    val totalTokens: Long = 0,
    val inputTokens: Long = 0,
    val cachedInputTokens: Long = 0,
    val outputTokens: Long = 0,
    val reasoningOutputTokens: Long = 0,
)

data class TokenUsageUiState(
    val threadId: String? = null,
    val turnId: String? = null,
    val total: TokenUsageBreakdownUiState = TokenUsageBreakdownUiState(),
    val last: TokenUsageBreakdownUiState = TokenUsageBreakdownUiState(),
    val modelContextWindow: Long? = null,
)

data class GitDiffLine(
    val prefix: String,
    val content: String,
    val tone: GitDiffLineTone,
)

enum class GitDiffLineTone {
    Context,
    Added,
    Removed,
    Meta,
}

data class GitFileChange(
    val path: String,
    val changeType: String,
    val additions: Int = 0,
    val deletions: Int = 0,
    val lines: List<GitDiffLine> = emptyList(),
)

data class GitUiState(
    val phase: GitPanelPhase = GitPanelPhase.Empty,
    val backend: BackendCapabilityState = BackendCapabilityState(),
    val source: GitDiffSource = GitDiffSource.Unstaged,
    val layout: GitDiffLayout = GitDiffLayout.Unified,
    val wrap: Boolean = true,
    val repositoryLabel: String? = null,
    val branchLabel: String? = null,
    val headSha: String? = null,
    val originUrl: String? = null,
    val selectedPath: String? = null,
    val files: List<GitFileChange> = emptyList(),
    val commitMessage: String = "",
    val error: String? = null,
    val lastCommand: String? = null,
)

data class TabletAppState(
    val page: AppPage = AppPage.Session,
    val connection: ConnectionUiState = ConnectionUiState(),
    val threads: List<ThreadSummary> = emptyList(),
    val archivedThreads: List<ThreadSummary> = emptyList(),
    val loadedThreadIds: List<String> = emptyList(),
    val selectedThreadId: String? = null,
    val selectedThreadTitle: String? = null,
    val activeTurnId: String? = null,
    val transcript: List<TranscriptEntry> = emptyList(),
    val liveAssistantText: String = "",
    val liveReasoningText: String = "",
    val turnPlanExplanation: String? = null,
    val turnPlanSteps: List<String> = emptyList(),
    val runningTurn: Boolean = false,
    val pendingApprovals: List<ApprovalPrompt> = emptyList(),
    val pendingUserInput: List<UserInputPrompt> = emptyList(),
    val account: AccountSummary = AccountSummary(),
    val browser: BrowserUiState = BrowserUiState(),
    val workspace: WorkspaceLayoutState = WorkspaceLayoutState(
        runtimeRoot = "",
        codexHome = "",
        logsDir = "",
        sqliteDir = "",
        authDir = "",
        skillsDir = "",
        pluginsDir = "",
        workspacesRoot = "",
    ),
    val fileSystem: FileSystemUiState = FileSystemUiState(),
    val fuzzyFileSearch: FuzzyFileSearchState = FuzzyFileSearchState(),
    val git: GitUiState = GitUiState(),
    val terminal: TerminalSessionState = TerminalSessionState(),
    val settings: SettingsUiState = SettingsUiState(),
    val rightPane: RightPane = RightPane.None,
    val composerText: String = "",
    val composer: ComposerUiState = ComposerUiState(),
    val visualFixtureName: String? = null,
    val visualFixtureVersion: Long = 0,
    val lastError: String? = null,
    val notices: List<UiNotice> = emptyList(),
    val tokenUsage: TokenUsageUiState = TokenUsageUiState(),
)

sealed interface AppExternalAction {
    data class OpenUrl(val url: String) : AppExternalAction
}
