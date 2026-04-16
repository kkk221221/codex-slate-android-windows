package com.openai.codex.androidtablet.ui

import android.annotation.SuppressLint
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.BrowseGallery
import androidx.compose.material.icons.outlined.Cable
import androidx.compose.material.icons.outlined.ColorLens
import androidx.compose.material.icons.outlined.Computer
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import com.openai.codex.androidtablet.appearance.AppearanceMode
import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.AppPage
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.GitDiffLineTone
import com.openai.codex.androidtablet.model.GitDiffLayout
import com.openai.codex.androidtablet.model.GitDiffSource
import com.openai.codex.androidtablet.model.GitPanelPhase
import com.openai.codex.androidtablet.model.McpResourceUiState
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.SkillUiEntry
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.ThreadSummary
import com.openai.codex.androidtablet.model.TranscriptEntry
import com.openai.codex.androidtablet.model.TranscriptKind
import com.openai.codex.androidtablet.model.UserInputPrompt
import kotlinx.serialization.json.JsonElement

@Composable
@OptIn(ExperimentalComposeUiApi::class)
fun CodexTabletScreen(
    state: TabletAppState,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onReconnect: () -> Unit,
    onRuntimeTopologySelected: (RuntimeTopology) -> Unit,
    onThreadSelected: (String) -> Unit,
    onThreadRead: (String) -> Unit,
    onThreadUnsubscribe: (String) -> Unit,
    onThreadArchive: (String) -> Unit,
    onThreadUnarchive: (String) -> Unit,
    onThreadRename: (String, String) -> Unit,
    onThreadFork: (String) -> Unit,
    onThreadCompact: (String) -> Unit,
    onThreadRollback: (String, Int) -> Unit,
    onStartNewThread: () -> Unit,
    onComposerChanged: (String) -> Unit,
    onComposerModeChanged: (ComposerMode) -> Unit,
    onComposerModelChanged: (String?) -> Unit,
    onComposerEffortChanged: (ComposerEffort) -> Unit,
    onComposerPermissionChanged: (ComposerPermissionMode) -> Unit,
    onFileSearchStart: (String) -> Unit,
    onFileSearchChanged: (String) -> Unit,
    onFileSearchStop: () -> Unit,
    onAttachFileSearchResult: (String) -> Unit,
    onAttachSkill: (String, String) -> Unit,
    onAttachImageUrl: (String) -> Unit,
    onRemoveComposerAttachment: (String) -> Unit,
    onSendMessage: () -> Unit,
    onInterruptTurn: () -> Unit,
    onOpenSettings: () -> Unit,
    onBackToSession: () -> Unit,
    onOpenBrowser: () -> Unit,
    onOpenGit: () -> Unit,
    onOpenTerminal: () -> Unit,
    onCloseRightPane: () -> Unit,
    onSettingsSectionSelected: (SettingsSection) -> Unit,
    onAppearanceDraftChanged: ((AppearanceSettings) -> AppearanceSettings) -> Unit,
    onAppearanceSave: () -> Unit,
    onAppearanceReset: () -> Unit,
    onStartBrowserLogin: () -> Unit,
    onStartDeviceCodeLogin: () -> Unit,
    onStartApiKeyLogin: (String) -> Unit,
    onCancelLogin: () -> Unit,
    onLogout: () -> Unit,
    onRefreshAccount: () -> Unit,
    onSendAddCreditsNudgeEmail: () -> Unit,
    onRefreshModels: () -> Unit,
    onRefreshConfig: () -> Unit,
    onWriteSelectedModelConfig: () -> Unit,
    onBatchWriteComposerDefaultsConfig: () -> Unit,
    onWriteCustomModelProviderConfig: (String, String, String, String, String, String) -> Unit,
    onRefreshMcpServers: () -> Unit,
    onReloadMcpServers: () -> Unit,
    onWriteLocalMcpServerConfig: (String, String, String, String) -> Unit,
    onBrowsePluginHub: () -> Unit,
    onBuildMcpServerViaChat: () -> Unit,
    onStartMcpOAuthLogin: (String, List<String>) -> Unit,
    onReadMcpResource: (McpResourceUiState) -> Unit,
    onRefreshSkills: () -> Unit,
    onSkillEnabledChanged: (SkillUiEntry, Boolean) -> Unit,
    onAllSkillsEnabledChanged: (Boolean) -> Unit,
    onRefreshFileSystem: (String?) -> Unit,
    onOpenFileSystemPath: (String, Boolean) -> Unit,
    onInspectFileSystemMetadata: (String) -> Unit,
    onReadFileSystemFile: (String) -> Unit,
    onWriteFileSystemFile: (String, String) -> Unit,
    onCreateFileSystemDirectory: (String) -> Unit,
    onRemoveFileSystemPath: (String) -> Unit,
    onCopyFileSystemPath: (String, String) -> Unit,
    onWatchFileSystemPath: (String?) -> Unit,
    onUnwatchFileSystemPath: () -> Unit,
    onStartTerminalSession: () -> Unit,
    onSendTerminalInput: (String) -> Unit,
    onStopTerminalSession: () -> Unit,
    onClearTerminal: () -> Unit,
    onRunThreadShellCommand: (String) -> Unit,
    onCleanBackgroundTerminals: () -> Unit,
    onRefreshGitStatus: () -> Unit,
    onSyncThreadGitMetadata: () -> Unit,
    onGitFileSelected: (String) -> Unit,
    onGitSourceSelected: (GitDiffSource) -> Unit,
    onGitLayoutSelected: (GitDiffLayout) -> Unit,
    onGitWrapChanged: (Boolean) -> Unit,
    onGitStage: (String) -> Unit,
    onGitUnstage: (String) -> Unit,
    onGitRestore: (String) -> Unit,
    onGitCommitMessageChanged: (String) -> Unit,
    onGitCommit: (String) -> Unit,
    onStartReviewUncommittedChanges: () -> Unit,
    onStartReviewBaseBranch: (String, Boolean) -> Unit,
    onStartReviewCommit: (String, Boolean) -> Unit,
    onStartReviewCustom: (String, Boolean) -> Unit,
    onWorkspaceCreate: (String) -> Unit,
    onWorkspaceSelect: (String?) -> Unit,
    onBrowserUrlChanged: (String) -> Unit,
    onBrowserStateChanged: (String?, String, Boolean, Boolean) -> Unit,
    onBrowserAssistantControlChanged: (Boolean) -> Unit,
    onApprovalDecision: (ApprovalPrompt, JsonElement) -> Unit,
    onUserInputSubmit: (UserInputPrompt, Map<String, List<String>>) -> Unit,
) {
    val tokens = codexTokens()
    var sidebarCollapsed by rememberSaveable { mutableStateOf(false) }
    Surface(
        modifier = Modifier
            .fillMaxSize()
            .semantics { testTagsAsResourceId = true }
            .testTag("codex-tablet-root"),
        color = tokens.appBackground,
        contentColor = tokens.foreground,
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            if (state.page == AppPage.Settings) {
                SettingsScreenPage(
                    modifier = Modifier.fillMaxSize().testTag("codex-settings-screen"),
                    state = state,
                    onBackToSession = onBackToSession,
                    onSettingsSectionSelected = onSettingsSectionSelected,
                    onRuntimeTopologySelected = onRuntimeTopologySelected,
                    onAppearanceDraftChanged = onAppearanceDraftChanged,
                    onAppearanceSave = onAppearanceSave,
                    onAppearanceReset = onAppearanceReset,
                    onStartBrowserLogin = onStartBrowserLogin,
                    onStartDeviceCodeLogin = onStartDeviceCodeLogin,
                    onStartApiKeyLogin = onStartApiKeyLogin,
                    onCancelLogin = onCancelLogin,
                    onLogout = onLogout,
                    onRefreshAccount = onRefreshAccount,
                    onSendAddCreditsNudgeEmail = onSendAddCreditsNudgeEmail,
                    onRefreshModels = onRefreshModels,
                    onRefreshConfig = onRefreshConfig,
                    onWriteSelectedModelConfig = onWriteSelectedModelConfig,
                    onBatchWriteComposerDefaultsConfig = onBatchWriteComposerDefaultsConfig,
                    onWriteCustomModelProviderConfig = onWriteCustomModelProviderConfig,
                    onRefreshMcpServers = onRefreshMcpServers,
                    onReloadMcpServers = onReloadMcpServers,
                    onWriteLocalMcpServerConfig = onWriteLocalMcpServerConfig,
                    onBrowsePluginHub = onBrowsePluginHub,
                    onBuildMcpServerViaChat = onBuildMcpServerViaChat,
                    onStartMcpOAuthLogin = onStartMcpOAuthLogin,
                    onReadMcpResource = onReadMcpResource,
                    onRefreshSkills = onRefreshSkills,
                    onSkillEnabledChanged = onSkillEnabledChanged,
                    onAllSkillsEnabledChanged = onAllSkillsEnabledChanged,
                    onRefreshFileSystem = onRefreshFileSystem,
                    onOpenFileSystemPath = onOpenFileSystemPath,
                    onInspectFileSystemMetadata = onInspectFileSystemMetadata,
                    onReadFileSystemFile = onReadFileSystemFile,
                    onWriteFileSystemFile = onWriteFileSystemFile,
                    onCreateFileSystemDirectory = onCreateFileSystemDirectory,
                    onRemoveFileSystemPath = onRemoveFileSystemPath,
                    onCopyFileSystemPath = onCopyFileSystemPath,
                    onWatchFileSystemPath = onWatchFileSystemPath,
                    onUnwatchFileSystemPath = onUnwatchFileSystemPath,
                    onRefreshGitStatus = onRefreshGitStatus,
                )
                return@BoxWithConstraints
            }

            val portraitCompact = maxHeight > maxWidth
            val compactTablet = maxWidth < 1100.dp
            val expandedSidebarWidth = when {
                portraitCompact -> 224.dp
                compactTablet -> 286.dp
                else -> 320.dp
            }
            val sidebarWidth = if (sidebarCollapsed) 60.dp else expandedSidebarWidth
            val rightPaneWidth = if (compactTablet) 0.dp else 520.dp
            val rightPaneOpen = state.rightPane != RightPane.None
            Row(modifier = Modifier.fillMaxSize().testTag("codex-session-shell")) {
                if (sidebarCollapsed) {
                    CollapsedSidebarRail(
                        modifier = Modifier.width(sidebarWidth).testTag("codex-sidebar-rail"),
                        state = state,
                        onSidebarExpand = { sidebarCollapsed = false },
                        onStartNewThread = onStartNewThread,
                        onOpenSettings = onOpenSettings,
                        onOpenSkills = { onSettingsSectionSelected(SettingsSection.Skills) },
                    )
                } else {
                    SidebarPane(
                        modifier = Modifier.width(sidebarWidth).testTag("codex-sidebar-pane"),
                        state = state,
                        onConnect = onConnect,
                        onDisconnect = onDisconnect,
                        onReconnect = onReconnect,
                        onThreadSelected = onThreadSelected,
                        onThreadRead = onThreadRead,
                        onThreadUnsubscribe = onThreadUnsubscribe,
                        onThreadArchive = onThreadArchive,
                        onThreadUnarchive = onThreadUnarchive,
                        onThreadRename = onThreadRename,
                        onThreadFork = onThreadFork,
                        onThreadCompact = onThreadCompact,
                        onThreadRollback = onThreadRollback,
                        onStartNewThread = onStartNewThread,
                        onOpenSettings = onOpenSettings,
                        onOpenSkills = { onSettingsSectionSelected(SettingsSection.Skills) },
                        onWorkspaceCreate = onWorkspaceCreate,
                        onWorkspaceSelect = onWorkspaceSelect,
                        onSidebarCollapse = { sidebarCollapsed = true },
                    )
                }
                if (compactTablet && rightPaneOpen) {
                    VerticalDivider(color = tokens.divider)
                    RightPaneContent(
                        modifier = Modifier.weight(1f).testTag("codex-right-pane-compact"),
                        state = state,
                        onCloseRightPane = onCloseRightPane,
                        onBrowserUrlChanged = onBrowserUrlChanged,
                        onBrowserStateChanged = onBrowserStateChanged,
                        onBrowserAssistantControlChanged = onBrowserAssistantControlChanged,
                        onStartTerminalSession = onStartTerminalSession,
                        onSendTerminalInput = onSendTerminalInput,
                        onStopTerminalSession = onStopTerminalSession,
                        onClearTerminal = onClearTerminal,
                        onRunThreadShellCommand = onRunThreadShellCommand,
                        onCleanBackgroundTerminals = onCleanBackgroundTerminals,
                        onRefreshGitStatus = onRefreshGitStatus,
                        onSyncThreadGitMetadata = onSyncThreadGitMetadata,
                        onGitFileSelected = onGitFileSelected,
                        onGitSourceSelected = onGitSourceSelected,
                        onGitLayoutSelected = onGitLayoutSelected,
                        onGitWrapChanged = onGitWrapChanged,
                        onGitStage = onGitStage,
                        onGitUnstage = onGitUnstage,
                        onGitRestore = onGitRestore,
                        onGitCommitMessageChanged = onGitCommitMessageChanged,
                        onGitCommit = onGitCommit,
                        onStartReviewUncommittedChanges = onStartReviewUncommittedChanges,
                        onStartReviewBaseBranch = onStartReviewBaseBranch,
                        onStartReviewCommit = onStartReviewCommit,
                        onStartReviewCustom = onStartReviewCustom,
                    )
                } else {
                    SessionPane(
                        modifier = Modifier.weight(1f).testTag("codex-session-pane"),
                        state = state,
                        onComposerChanged = onComposerChanged,
                        onComposerModeChanged = onComposerModeChanged,
                        onComposerModelChanged = onComposerModelChanged,
                        onComposerEffortChanged = onComposerEffortChanged,
                        onComposerPermissionChanged = onComposerPermissionChanged,
                        onFileSearchStart = onFileSearchStart,
                        onFileSearchChanged = onFileSearchChanged,
                        onFileSearchStop = onFileSearchStop,
                        onAttachFileSearchResult = onAttachFileSearchResult,
                        onAttachSkill = onAttachSkill,
                        onAttachImageUrl = onAttachImageUrl,
                        onRemoveComposerAttachment = onRemoveComposerAttachment,
                        onSendMessage = onSendMessage,
                        onInterruptTurn = onInterruptTurn,
                        onStartNewThread = onStartNewThread,
                        onOpenSettings = onOpenSettings,
                        onOpenBrowser = onOpenBrowser,
                        onOpenGit = onOpenGit,
                        onOpenTerminal = onOpenTerminal,
                        onApprovalDecision = onApprovalDecision,
                        onUserInputSubmit = onUserInputSubmit,
                    )
                    if (rightPaneOpen) {
                        VerticalDivider(color = tokens.divider)
                        RightPaneContent(
                            modifier = Modifier.width(rightPaneWidth).testTag("codex-right-pane"),
                            state = state,
                            onCloseRightPane = onCloseRightPane,
                        onBrowserUrlChanged = onBrowserUrlChanged,
                        onBrowserStateChanged = onBrowserStateChanged,
                        onBrowserAssistantControlChanged = onBrowserAssistantControlChanged,
                        onStartTerminalSession = onStartTerminalSession,
                        onSendTerminalInput = onSendTerminalInput,
                        onStopTerminalSession = onStopTerminalSession,
                        onClearTerminal = onClearTerminal,
                        onRunThreadShellCommand = onRunThreadShellCommand,
                        onCleanBackgroundTerminals = onCleanBackgroundTerminals,
                        onRefreshGitStatus = onRefreshGitStatus,
                        onSyncThreadGitMetadata = onSyncThreadGitMetadata,
                        onGitFileSelected = onGitFileSelected,
                        onGitSourceSelected = onGitSourceSelected,
                        onGitLayoutSelected = onGitLayoutSelected,
                        onGitWrapChanged = onGitWrapChanged,
                        onGitStage = onGitStage,
                        onGitUnstage = onGitUnstage,
                        onGitRestore = onGitRestore,
                            onGitCommitMessageChanged = onGitCommitMessageChanged,
                            onGitCommit = onGitCommit,
                            onStartReviewUncommittedChanges = onStartReviewUncommittedChanges,
                            onStartReviewBaseBranch = onStartReviewBaseBranch,
                            onStartReviewCommit = onStartReviewCommit,
                            onStartReviewCustom = onStartReviewCustom,
                        )
                    }
                }
            }
        }
    }
}
