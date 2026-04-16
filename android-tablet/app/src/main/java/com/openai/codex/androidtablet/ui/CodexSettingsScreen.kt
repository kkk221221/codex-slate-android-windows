package com.openai.codex.androidtablet.ui

import android.annotation.SuppressLint
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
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
fun SettingsScreenPage(
    modifier: Modifier,
    state: TabletAppState,
    onBackToSession: () -> Unit,
    onSettingsSectionSelected: (SettingsSection) -> Unit,
    onRuntimeTopologySelected: (RuntimeTopology) -> Unit,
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
    onRefreshGitStatus: () -> Unit,
) {
    BackHandler(onBack = onBackToSession)
    val tokens = codexTokens()
    BoxWithConstraints(
        modifier = modifier
            .background(tokens.appBackground)
            .padding(0.dp),
    ) {
        val compactSettings = maxWidth < 900.dp
        Column(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(0.dp),
        ) {
            if (compactSettings) {
                SettingsPane(
                    modifier = Modifier.fillMaxSize(),
                    state = state,
                    showInlineNav = true,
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
            } else {
                Row(
                    modifier = Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(0.dp),
                ) {
                    SettingsNavRail(
                        modifier = Modifier.width(300.dp).fillMaxHeight(),
                        active = state.settings.section,
                        onSettingsSectionSelected = onSettingsSectionSelected,
                    )
                    SettingsPane(
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                        state = state,
                        showInlineNav = false,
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
                }
            }
        }
    }
}

@Composable
private fun SettingsNavRail(
    modifier: Modifier,
    active: SettingsSection,
    onSettingsSectionSelected: (SettingsSection) -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier,
        color = tokens.sidebarBackground,
        contentColor = tokens.foreground,
    ) {
        Column(modifier = Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Settings", modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal)
            Surface(
                modifier = Modifier.fillMaxWidth().weight(1f).padding(horizontal = 16.dp),
                color = tokens.surface,
                contentColor = tokens.foreground,
                shape = RoundedCornerShape(10.dp),
            ) {
                Column(modifier = Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            SettingsSection.entries.forEach { section ->
                SettingsSectionNavItem(
                    section = section,
                    selected = active == section,
                    onClick = { onSettingsSectionSelected(section) },
                )
            }
                }
            }
        }
    }
}

@Composable
private fun SettingsSectionNavItem(
    section: SettingsSection,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        color = if (selected) tokens.sidebarHighlight else Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsSectionIcon(section)
            Text(settingsSectionTitle(section), modifier = Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun SettingsSectionIcon(section: SettingsSection) {
    when (section) {
        SettingsSection.Appearance -> CodexIcon(CodexIconName.Palette, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.General -> CodexIcon(CodexIconName.Settings, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Models -> CodexIcon(CodexIconName.Computer, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Mcp -> CodexIcon(CodexIconName.Cable, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Skills -> CodexIcon(CodexIconName.Computer, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Apps -> CodexIcon(CodexIconName.Browser, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Account -> CodexIcon(CodexIconName.Account, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Connection -> CodexIcon(CodexIconName.Cable, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Workspace -> CodexIcon(CodexIconName.Storage, contentDescription = null, modifier = Modifier.size(14.dp))
        SettingsSection.Git -> CodexIcon(CodexIconName.Storage, contentDescription = null, modifier = Modifier.size(14.dp))
    }
}

private fun settingsSectionTitle(section: SettingsSection): String = when (section) {
    SettingsSection.Appearance -> "Appearance"
    SettingsSection.General -> "General"
    SettingsSection.Models -> "Models"
    SettingsSection.Mcp -> "MCP Servers"
    SettingsSection.Skills -> "Skills"
    SettingsSection.Apps -> "Apps"
    SettingsSection.Account -> "Account"
    SettingsSection.Connection -> "Connection"
    SettingsSection.Workspace -> "Workspace"
    SettingsSection.Git -> "Git"
}

private fun settingsSectionMeta(section: SettingsSection): String = when (section) {
    SettingsSection.Appearance -> "theme, fonts, density"
    SettingsSection.General -> "instructions and behavior"
    SettingsSection.Models -> "providers and config"
    SettingsSection.Mcp -> "servers and tools"
    SettingsSection.Skills -> "skills and plugins"
    SettingsSection.Apps -> "app integrations"
    SettingsSection.Account -> "login and rate limits"
    SettingsSection.Connection -> "app-server and runtime"
    SettingsSection.Workspace -> "CODEX_HOME and dirs"
    SettingsSection.Git -> "diff and repository shell"
}

@Composable
private fun SettingsPane(
    modifier: Modifier = Modifier,
    state: TabletAppState,
    showInlineNav: Boolean = true,
    onBackToSession: () -> Unit,
    onSettingsSectionSelected: (SettingsSection) -> Unit,
    onRuntimeTopologySelected: (RuntimeTopology) -> Unit,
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
    onRefreshGitStatus: () -> Unit,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 0.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().height(56.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(settingsSectionTitle(state.settings.section), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal)
            CodexCompactButton(label = "Back", onClick = onBackToSession)
        }
        if (showInlineNav) {
            val scrollState = rememberScrollState()
            Row(
                modifier = Modifier.horizontalScroll(scrollState),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SettingsSection.entries.forEach { section ->
                    FilterChip(
                        selected = state.settings.section == section,
                        onClick = { onSettingsSectionSelected(section) },
                        label = { Text(settingsSectionTitle(section)) },
                        leadingIcon = { SettingsSectionIcon(section) },
                    )
                }
            }
        }
        when (state.settings.section) {
            SettingsSection.Appearance -> AppearanceSettingsPane(
                settings = state.settings.draftAppearance,
                dirty = state.settings.appearanceDirty,
                onAppearanceDraftChanged = onAppearanceDraftChanged,
                onSave = onAppearanceSave,
                onReset = onAppearanceReset,
            )
            SettingsSection.General -> GeneralSettingsPane(state)
            SettingsSection.Models -> ModelsSettingsPane(
                state,
                onRefreshModels,
                onRefreshConfig,
                onWriteSelectedModelConfig,
                onBatchWriteComposerDefaultsConfig,
                onStartBrowserLogin,
                onStartDeviceCodeLogin,
                onStartApiKeyLogin,
                onWriteCustomModelProviderConfig,
            )
            SettingsSection.Mcp -> McpSettingsPane(
                state = state,
                onRefreshMcpServers = onRefreshMcpServers,
                onReloadMcpServers = onReloadMcpServers,
                onWriteLocalMcpServerConfig = onWriteLocalMcpServerConfig,
                onBrowsePluginHub = onBrowsePluginHub,
                onBuildMcpServerViaChat = onBuildMcpServerViaChat,
                onStartMcpOAuthLogin = onStartMcpOAuthLogin,
                onReadMcpResource = onReadMcpResource,
            )
            SettingsSection.Skills -> SkillsSettingsPane(
                state = state,
                onRefreshSkills = onRefreshSkills,
                onSkillEnabledChanged = onSkillEnabledChanged,
                onAllSkillsEnabledChanged = onAllSkillsEnabledChanged,
            )
            SettingsSection.Apps -> AppsSettingsPane(state)
            SettingsSection.Account -> AccountSettingsPane(
                state = state,
                onStartBrowserLogin = onStartBrowserLogin,
                onStartDeviceCodeLogin = onStartDeviceCodeLogin,
                onCancelLogin = onCancelLogin,
                onLogout = onLogout,
                onRefreshAccount = onRefreshAccount,
                onSendAddCreditsNudgeEmail = onSendAddCreditsNudgeEmail,
            )
            SettingsSection.Connection -> ConnectionSettingsPane(
                state = state,
                onRuntimeTopologySelected = onRuntimeTopologySelected,
            )
            SettingsSection.Workspace -> WorkspaceSettingsPane(
                state = state,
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
            )
            SettingsSection.Git -> GitSettingsPane(state, onRefreshGitStatus)
        }
    }
}
