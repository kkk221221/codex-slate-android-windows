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
import androidx.compose.material3.AlertDialog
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
import com.openai.codex.androidtablet.model.AppUiEntry
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.AppPage
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.FileSystemEntryUiState
import com.openai.codex.androidtablet.model.BackendCapabilityPhase
import com.openai.codex.androidtablet.model.GitDiffLineTone
import com.openai.codex.androidtablet.model.GitDiffLayout
import com.openai.codex.androidtablet.model.GitDiffSource
import com.openai.codex.androidtablet.model.GitPanelPhase
import com.openai.codex.androidtablet.model.McpResourceTemplateUiState
import com.openai.codex.androidtablet.model.McpResourceUiState
import com.openai.codex.androidtablet.model.McpServerUiState
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.SkillDependencyUiEntry
import com.openai.codex.androidtablet.model.SkillUiEntry
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.ThreadSummary
import com.openai.codex.androidtablet.model.TranscriptEntry
import com.openai.codex.androidtablet.model.TranscriptKind
import com.openai.codex.androidtablet.model.UserInputPrompt
import kotlinx.serialization.json.JsonElement

@Composable
fun GeneralSettingsPane(state: TabletAppState) {
    val tokens = codexTokens()
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader(
                    title = "General",
                    subtitle = "Tablet host behavior aligned with the Windows settings domain.",
                ) {
                    CodexPill("Android native")
                }
                CodexSettingsRow(
                    title = "Developer instructions",
                    description = "Entry point for project-level guidance. Android displays the app-server/config summary until local editing is wired.",
                ) {
                    CodexPill("summary only", tone = CodexPillTone.Muted)
                }
                CodexDivider()
                CodexSettingsRow(
                    title = "Automations",
                    description = "Not available on Android yet. The current upstream protocol does not expose a dedicated automations manager or realtime scheduling request, so the sidebar entry is an explicit boundary note rather than an enabled workflow.",
                ) {
                    CodexPill("disabled", tone = CodexPillTone.Muted)
                }
                CodexDivider()
                CodexSettingsRow(
                    title = "Runtime mode",
                    description = "Repository talks through a runtime backend abstraction. LinuxUserspace is the product runtime and starts codex app-server inside a bundled proot Linux rootfs; TermuxLocal remains a native fallback.",
                ) {
                    CodexPill(state.settings.runtimeTopology.name)
                }
                state.settings.localRuntimeDisabledReason?.let { reason ->
                    CodexInlineEmpty(reason)
                }
                CodexCodeBlock(state.settings.developerInstructionsSummary)
            }
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Warnings and notices", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                if (state.notices.isEmpty()) {
                    CodexInlineEmpty("No config warnings or runtime notices.")
                } else {
                    state.notices.forEach { notice ->
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("${notice.kind}: ${notice.title}", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                            Text(notice.message, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                            notice.details?.let { detail ->
                                Text(detail, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                            }
                            notice.path?.let { path ->
                                Text(
                                    listOfNotNull(path, notice.rangeLabel).joinToString(" "),
                                    color = tokens.foregroundMuted,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ConnectionSettingsPane(
    state: TabletAppState,
    onRuntimeTopologySelected: (RuntimeTopology) -> Unit,
) {
    val tokens = codexTokens()
    val terminal = state.terminal
    Card(colors = CardDefaults.cardColors(containerColor = tokens.surface, contentColor = tokens.foreground)) {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Connection", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text("Current topology: Android native UI -> runtime backend -> app-server websocket. LinuxUserspace starts codex app-server inside the bundled proot Linux rootfs; TermuxLocal keeps the older native app-server fallback; RemoteAppServerBackend remains available for external endpoints.")
            CodexInfoRow("Endpoint", state.connection.endpointUrl)
            CodexInfoRow("Runtime topology", state.settings.runtimeTopology.name)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RuntimeTopology.entries.forEach { topology ->
                    FilterChip(
                        selected = state.settings.runtimeTopology == topology,
                        onClick = { onRuntimeTopologySelected(topology) },
                        label = { Text(topology.name) },
                    )
                }
            }
            CodexInfoRow("Local runtime health", state.settings.localRuntimeLastHealth ?: "not started")
            CodexInfoRow("Local runtime config", state.settings.localRuntimeConfigSummary ?: "not configured")
            CodexInfoRow("Phase", state.connection.phase.name)
            CodexInfoRow("Platform", listOfNotNull(state.connection.platformFamily, state.connection.platformOs).joinToString(" / "))
            CodexInfoRow("Codex home", state.connection.codexHome ?: "unknown")
            CodexInfoRow("User agent", state.connection.serverUserAgent ?: "unknown")
            state.settings.localRuntimeDisabledReason?.let { reason ->
                CodexInfoRow("Local runtime", reason)
            }
            CodexDivider()
            CodexInfoRow("Terminal", "Use the session toolbar Terminal pane for command/exec. Stdin, resize, and stop are disabled when the protocol does not expose their methods.")
            CodexInfoRow("Terminal phase", terminal.phase.name)
            CodexInfoRow("Terminal process", terminal.processId ?: "not started")
            terminal.lastError?.let { CodexInlineEmpty(it) }
        }
    }
}


@Composable
fun AccountSettingsPane(
    state: TabletAppState,
    onStartBrowserLogin: () -> Unit,
    onStartDeviceCodeLogin: () -> Unit,
    onCancelLogin: () -> Unit,
    onLogout: () -> Unit,
    onRefreshAccount: () -> Unit,
    onSendAddCreditsNudgeEmail: () -> Unit,
) {
    val tokens = codexTokens()
    CodexCard {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            CodexPaneHeader("Account", "Identity, login, and rate-limit status from app-server.") {
                CodexPill(state.account.authMode ?: "signed out")
            }
            CodexInfoRow("Auth mode", state.account.authMode ?: "none")
            CodexInfoRow("Account", state.account.accountLabel ?: "Not signed in")
            CodexInfoRow("Workspace role", state.account.workspaceRole ?: "unknown")
            CodexInfoRow("Credits", state.account.credits ?: "n/a")
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                CodexCard(modifier = Modifier.weight(1f)) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Primary limit", style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                        Text(state.account.primaryRateLimit ?: "n/a", style = MaterialTheme.typography.bodySmall)
                    }
                }
                CodexCard(modifier = Modifier.weight(1f)) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Secondary limit", style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                        Text(state.account.secondaryRateLimit ?: "n/a", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            state.account.deviceCode?.let { CodexInfoRow("Device code", it) }
            state.account.verificationUrl?.let { CodexInfoRow("Verification URL", it) }
            state.account.pendingLoginId?.let { CodexInfoRow("Pending login", it) }
            state.account.loginStatus?.let { CodexInfoRow("Login status", it) }
            state.account.addCreditsNudgeStatus?.let { status ->
                val thread = state.account.addCreditsNudgeThreadId ?: state.selectedThreadId ?: "unknown"
                CodexInfoRow("Credits nudge", "$status / $thread")
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CodexCompactButton(
                    label = "Browser login",
                    icon = codexIconVector(CodexIconName.ExternalLink),
                    tone = CodexActionTone.Primary,
                    onClick = onStartBrowserLogin,
                )
                CodexCompactButton(
                    label = "Device code",
                    icon = codexIconVector(CodexIconName.Link),
                    onClick = onStartDeviceCodeLogin,
                )
                if (state.account.pendingLoginId != null) {
                    CodexCompactButton(
                        label = "Cancel login",
                        icon = codexIconVector(CodexIconName.Stop),
                        tone = CodexActionTone.Danger,
                        onClick = onCancelLogin,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CodexCompactButton(
                    label = "Refresh",
                    icon = codexIconVector(CodexIconName.Refresh),
                    onClick = onRefreshAccount,
                )
                CodexCompactButton(
                    label = "Logout",
                    icon = codexIconVector(CodexIconName.Logout),
                    tone = CodexActionTone.Danger,
                    onClick = onLogout,
                )
                CodexCompactButton(
                    label = "Notify owner",
                    icon = codexIconVector(CodexIconName.Send),
                    enabled = state.selectedThreadId != null && state.account.addCreditsNudgeStatus != "requesting",
                    onClick = onSendAddCreditsNudgeEmail,
                )
            }
        }
    }
}

@Composable
fun ModelsSettingsPane(
    state: TabletAppState,
    onRefreshModels: () -> Unit,
    onRefreshConfig: () -> Unit,
    onWriteSelectedModelConfig: () -> Unit,
    onBatchWriteComposerDefaultsConfig: () -> Unit,
    onStartBrowserLogin: () -> Unit,
    onStartDeviceCodeLogin: () -> Unit,
    onStartApiKeyLogin: (String) -> Unit,
    onWriteCustomModelProviderConfig: (String, String, String, String, String, String) -> Unit,
) {
    val tokens = codexTokens()
    var openAiApiKeyDraft by rememberSaveable { mutableStateOf("") }
    var customProviderIdDraft by rememberSaveable { mutableStateOf("openai-compatible") }
    var customProviderNameDraft by rememberSaveable { mutableStateOf("OpenAI-compatible provider") }
    var customBaseUrlDraft by rememberSaveable { mutableStateOf("https://api.example.com/v1") }
    var customModelIdDraft by rememberSaveable { mutableStateOf(state.composer.modelId ?: "gpt-5.3-codex") }
    var customApiKeyDraft by rememberSaveable { mutableStateOf("") }
    val activeModel = state.composer.modelId ?: state.settings.availableModels.firstOrNull { it.isDefault }?.id
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            CodexCompactButton(
                label = "Refresh config",
                icon = codexIconVector(CodexIconName.Refresh),
                onClick = onRefreshConfig,
            )
            CodexCompactButton(
                label = "Refresh provider metadata",
                icon = codexIconVector(CodexIconName.Refresh),
                onClick = onRefreshModels,
            )
            CodexCompactButton(
                label = "Save active model",
                icon = codexIconVector(CodexIconName.Send),
                enabled = state.composer.modelId != null || state.settings.availableModels.isNotEmpty(),
                onClick = onWriteSelectedModelConfig,
            )
            CodexCompactButton(
                label = "Save defaults",
                icon = codexIconVector(CodexIconName.Storage),
                enabled = state.composer.modelId != null || state.settings.availableModels.isNotEmpty(),
                onClick = onBatchWriteComposerDefaultsConfig,
            )
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("OpenAI account", "Use ChatGPT login or an OpenAI API key for the official provider. The model page no longer expands the built-in Codex model catalog.") {
                    CodexPill(state.account.authMode ?: "signed out")
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    CodexCard(modifier = Modifier.weight(1f), elevated = true) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Identity", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelMedium)
                            Text(state.account.accountLabel ?: "Not signed in", fontWeight = FontWeight.Medium)
                            Text(state.account.workspaceRole ?: "No workspace role", color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    CodexCard(modifier = Modifier.weight(1f), elevated = true) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Active model", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelMedium)
                            Text(activeModel ?: "Not selected", fontWeight = FontWeight.Medium)
                            Text("${state.settings.availableModels.size} server models cached", color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    CodexCompactButton(label = "ChatGPT login", icon = codexIconVector(CodexIconName.Account), onClick = onStartBrowserLogin)
                    CodexCompactButton(label = "Device code", icon = codexIconVector(CodexIconName.Link), onClick = onStartDeviceCodeLogin)
                }
                OutlinedTextField(
                    value = openAiApiKeyDraft,
                    onValueChange = { openAiApiKeyDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("OpenAI API key") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                )
                CodexCompactButton(
                    label = "Save OpenAI API key login",
                    icon = codexIconVector(CodexIconName.Storage),
                    enabled = openAiApiKeyDraft.isNotBlank(),
                    onClick = { onStartApiKeyLogin(openAiApiKeyDraft) },
                )
                state.account.pendingLoginId?.let { CodexInfoRow("Pending login", it) }
                state.account.loginStatus?.let { CodexInfoRow("Login status", it) }
            }
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("Custom API provider", "Register an OpenAI-compatible provider in Codex config and select its default model.") {
                    CodexPill("config/batchWrite", tone = CodexPillTone.Accent)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = customProviderIdDraft,
                        onValueChange = { customProviderIdDraft = it },
                        modifier = Modifier.weight(1f),
                        label = { Text("Provider id") },
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = customProviderNameDraft,
                        onValueChange = { customProviderNameDraft = it },
                        modifier = Modifier.weight(1f),
                        label = { Text("Display name") },
                        singleLine = true,
                    )
                }
                OutlinedTextField(
                    value = customBaseUrlDraft,
                    onValueChange = { customBaseUrlDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Base URL") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = customModelIdDraft,
                        onValueChange = { customModelIdDraft = it },
                        modifier = Modifier.weight(1f),
                        label = { Text("Model id") },
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = customApiKeyDraft,
                        onValueChange = { customApiKeyDraft = it },
                        modifier = Modifier.weight(1f),
                        label = { Text("Provider API key") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                }
                CodexInlineEmpty("Custom provider keys are written to the app-private Codex config as `experimental_bearer_token`; use OpenAI login above for official OpenAI auth.")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    CodexPill("responses API", tone = CodexPillTone.Accent)
                    CodexPill("OpenAI-compatible")
                    CodexCompactButton(
                        label = "Save provider",
                        icon = codexIconVector(CodexIconName.Storage),
                        enabled = customProviderIdDraft.isNotBlank() && customBaseUrlDraft.isNotBlank() && customModelIdDraft.isNotBlank(),
                        onClick = {
                            onWriteCustomModelProviderConfig(
                                customProviderIdDraft,
                                customProviderNameDraft,
                                customBaseUrlDraft,
                                customModelIdDraft,
                                customApiKeyDraft,
                                "responses",
                            )
                        },
                    )
                }
            }
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                CodexPaneHeader("Effective config", "Read-only summary from app-server after provider writes and refreshes.") {
                    CodexPill("config/read")
                }
                CodexCodeBlock(state.settings.currentConfigSummary ?: "No config loaded yet.")
                CodexDivider()
                CodexPaneHeader("Managed requirements", "Settings respects server and MDM requirements from configRequirements/read.") {
                    CodexPill("requirements")
                }
                CodexCodeBlock(state.settings.configRequirementsSummary ?: "No requirements loaded yet.")
                state.settings.configWriteStatus?.let { status ->
                    CodexInfoRow("Last write", status)
                }
            }
        }
    }
}

@Composable
fun WorkspaceSettingsPane(
    state: TabletAppState,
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
) {
    val tokens = codexTokens()
    val fileSystem = state.fileSystem
    val filesystemControlsEnabled = fileSystem.capability.phase != BackendCapabilityPhase.Disabled
    var directoryName by rememberSaveable(fileSystem.currentPath) { mutableStateOf("") }
    var metadataPath by rememberSaveable(fileSystem.currentPath) { mutableStateOf(fileSystem.currentPath.orEmpty()) }
    var copyDestination by rememberSaveable(fileSystem.selectedPath) { mutableStateOf("") }
    var pendingRemovePath by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingCopySource by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingCopyDestination by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingWritePath by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingWriteText by rememberSaveable { mutableStateOf<String?>(null) }
    var editorText by remember(fileSystem.selectedPath, fileSystem.selectedFileText) {
        mutableStateOf(fileSystem.selectedFileText.orEmpty())
    }
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Workspace layout", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                CodexInfoRow("Runtime root", state.workspace.runtimeRoot)
                CodexInfoRow("CODEX_HOME", state.workspace.codexHome)
                CodexInfoRow("Logs", state.workspace.logsDir)
                CodexInfoRow("SQLite", state.workspace.sqliteDir)
                CodexInfoRow("Auth", state.workspace.authDir)
                CodexInfoRow("Skills", state.workspace.skillsDir)
                CodexInfoRow("Plugins", state.workspace.pluginsDir)
                CodexInfoRow("Workspaces", state.workspace.workspacesRoot)
                Text(
                    "App-private directories are ready. The packaged app-server currently exposes command/exec, not fs/* RPC; filesystem controls stay disabled until fs/* is added upstream.",
                    color = tokens.foregroundMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }

        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                CodexPaneHeader("Filesystem RPC", "Disabled for the packaged app-server protocol; use Terminal command/exec for shell-level file inspection.") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill(fileSystem.capability.phase.name.lowercase(), tone = CodexPillTone.Muted)
                        CodexCompactButton(
                            label = "Refresh",
                            icon = codexIconVector(CodexIconName.Refresh),
                            enabled = filesystemControlsEnabled,
                            onClick = { onRefreshFileSystem(fileSystem.currentPath) },
                        )
                        if (fileSystem.watchId == null) {
                            CodexCompactButton(
                                label = "Watch",
                                enabled = filesystemControlsEnabled,
                                onClick = { onWatchFileSystemPath(fileSystem.currentPath) },
                            )
                        } else {
                            CodexCompactButton(
                                label = "Unwatch",
                                tone = CodexActionTone.Neutral,
                                enabled = filesystemControlsEnabled,
                                onClick = onUnwatchFileSystemPath,
                            )
                        }
                    }
                }
                fileSystem.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                fileSystem.error?.let { CodexCodeBlock(it) }
                CodexInfoRow("Current path", fileSystem.currentPath ?: "not loaded")
                fileSystem.watchedPath?.let { CodexInfoRow("Watched path", it) }
                if (fileSystem.changedPaths.isNotEmpty()) {
                    CodexCodeBlock("fs/changed\n" + fileSystem.changedPaths.joinToString("\n"))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = metadataPath,
                        onValueChange = { metadataPath = it },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        label = { Text("Metadata path") },
                    )
                    CodexCompactButton(
                        label = "Inspect",
                        enabled = filesystemControlsEnabled && metadataPath.isNotBlank(),
                        onClick = { onInspectFileSystemMetadata(resolveFsInputPath(fileSystem.currentPath, metadataPath)) },
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = directoryName,
                        onValueChange = { directoryName = it },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        label = { Text("New directory name or absolute path") },
                    )
                    CodexCompactButton(
                        label = "Create dir",
                        enabled = filesystemControlsEnabled && directoryName.isNotBlank(),
                        onClick = {
                            val path = resolveFsInputPath(fileSystem.currentPath, directoryName)
                            onCreateFileSystemDirectory(path)
                            directoryName = ""
                        },
                    )
                }
                if (fileSystem.entries.isEmpty()) {
                    CodexInlineEmpty("No directory entries loaded yet. Use Refresh after connecting to app-server.")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        fileSystem.entries.take(80).forEach { entry ->
                            FileSystemEntryRow(
                                entry = entry,
                                selected = fileSystem.selectedPath == entry.path,
                                onOpen = { onOpenFileSystemPath(entry.path, entry.isDirectory) },
                                onRead = { onReadFileSystemFile(entry.path) },
                                onRemove = { pendingRemovePath = entry.path },
                            )
                        }
                    }
                }
            }
        }

        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("Selected file", fileSystem.selectedPath ?: "No file selected") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        fileSystem.metadata?.let { metadata ->
                            CodexPill(if (metadata.isDirectory) "directory" else if (metadata.isFile) "file" else "path")
                        }
                        if (fileSystem.selectedFileDirty) {
                            CodexPill("changed on disk", tone = CodexPillTone.Warning)
                        }
                        CodexCompactButton(
                            label = "Read",
                            enabled = filesystemControlsEnabled && !fileSystem.selectedPath.isNullOrBlank(),
                            onClick = { fileSystem.selectedPath?.let(onReadFileSystemFile) },
                        )
                        CodexCompactButton(
                            label = "Write",
                            enabled = filesystemControlsEnabled && !fileSystem.selectedPath.isNullOrBlank() && !fileSystem.selectedFileDirty && fileSystem.selectedFileReadDisabledReason == null,
                            tone = CodexActionTone.Primary,
                            onClick = {
                                fileSystem.selectedPath?.let {
                                    pendingWritePath = it
                                    pendingWriteText = editorText
                                }
                            },
                        )
                    }
                }
                if (fileSystem.selectedFileDirty) {
                    CodexInlineEmpty("Selected file changed after fs/watch; read it again before writing to avoid overwriting external edits.")
                }
                fileSystem.selectedFileReadDisabledReason?.let { reason ->
                    CodexInlineEmpty(reason)
                }
                fileSystem.metadata?.let { metadata ->
                    CodexInfoRow("Modified", metadata.modifiedAtMs.toString())
                    CodexInfoRow("Created", metadata.createdAtMs.toString())
                }
                OutlinedTextField(
                    value = editorText,
                    onValueChange = { editorText = it },
                    modifier = Modifier.fillMaxWidth().height(180.dp),
                    enabled = filesystemControlsEnabled && fileSystem.selectedFileReadDisabledReason == null,
                    label = { Text("fs/readFile text buffer") },
                    textStyle = MaterialTheme.typography.bodySmall,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = copyDestination,
                        onValueChange = { copyDestination = it },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        label = { Text("Copy destination absolute path") },
                    )
                    CodexCompactButton(
                        label = "Copy",
                        enabled = filesystemControlsEnabled && !fileSystem.selectedPath.isNullOrBlank() && copyDestination.isNotBlank(),
                        onClick = {
                            fileSystem.selectedPath?.let {
                                pendingCopySource = it
                                pendingCopyDestination = copyDestination
                            }
                        },
                    )
                    CodexCompactButton(
                        label = "Remove",
                        enabled = filesystemControlsEnabled && !fileSystem.selectedPath.isNullOrBlank(),
                        tone = CodexActionTone.Danger,
                        onClick = { pendingRemovePath = fileSystem.selectedPath },
                    )
                }
            }
        }
    }
    pendingCopySource?.let { source ->
        val destination = pendingCopyDestination.orEmpty()
        AlertDialog(
            onDismissRequest = {
                pendingCopySource = null
                pendingCopyDestination = null
            },
            title = { Text("Copy filesystem path") },
            text = {
                Text("Copy $source to $destination? Existing destination policy is owned by app-server fs/copy.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onCopyFileSystemPath(source, destination)
                        pendingCopySource = null
                        pendingCopyDestination = null
                    },
                ) {
                    Text("Copy")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        pendingCopySource = null
                        pendingCopyDestination = null
                    },
                ) {
                    Text("Cancel")
                }
            },
        )
    }
    pendingWritePath?.let { path ->
        val text = pendingWriteText.orEmpty()
        AlertDialog(
            onDismissRequest = {
                pendingWritePath = null
                pendingWriteText = null
            },
            title = { Text("Write filesystem file") },
            text = { Text("Write ${text.length} characters to $path? The editor is disabled when fs/watch reports the file changed on disk.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onWriteFileSystemFile(path, text)
                        pendingWritePath = null
                        pendingWriteText = null
                    },
                ) {
                    Text("Write")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        pendingWritePath = null
                        pendingWriteText = null
                    },
                ) {
                    Text("Cancel")
                }
            },
        )
    }
    pendingRemovePath?.let { path ->
        AlertDialog(
            onDismissRequest = { pendingRemovePath = null },
            title = { Text("Remove filesystem path") },
            text = { Text("Remove $path? This calls app-server fs/remove and may be destructive.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onRemoveFileSystemPath(path)
                        pendingRemovePath = null
                    },
                ) {
                    Text("Remove")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingRemovePath = null }) {
                    Text("Cancel")
                }
            },
        )
    }
}

@Composable
private fun FileSystemEntryRow(
    entry: FileSystemEntryUiState,
    selected: Boolean,
    onOpen: () -> Unit,
    onRead: () -> Unit,
    onRemove: () -> Unit,
) {
    CodexActionRow(
        title = entry.name,
        subtitle = listOf(if (entry.isDirectory) "directory" else "file", entry.path).joinToString(" · "),
        selected = selected,
        onClick = onOpen,
        leading = {
            CodexIcon(
                if (entry.isDirectory) CodexIconName.Folder else CodexIconName.Attach,
                contentDescription = null,
                modifier = Modifier.size(15.dp),
            )
        },
        trailing = {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                if (!entry.isDirectory) {
                    CodexCompactButton(label = "Read", onClick = onRead)
                }
                CodexCompactButton(label = "Remove", tone = CodexActionTone.Neutral, onClick = onRemove)
            }
        },
    )
}

private fun resolveFsInputPath(currentPath: String?, value: String): String {
    val trimmed = value.trim()
    if (trimmed.isEmpty()) return trimmed
    if (trimmed.startsWith("/") || Regex("^[A-Za-z]:[\\\\/].*").matches(trimmed)) return trimmed
    val base = currentPath?.trimEnd('/', '\\').orEmpty()
    if (base.isEmpty()) return trimmed
    val separator = if ("\\" in base && "/" !in base) "\\" else "/"
    return base + separator + trimmed
}

@Composable
fun GitSettingsPane(
    state: TabletAppState,
    onRefreshGitStatus: () -> Unit,
) {
    val git = state.git
    CodexCard {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            CodexPaneHeader("Git and diff", "Repository state is loaded through app-server command/exec; there is no dedicated git/* RPC in protocol v2.") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    CodexPill(git.phase.name.lowercase(), tone = if (git.phase == GitPanelPhase.Error) CodexPillTone.Danger else CodexPillTone.Muted)
                    CodexCompactButton(
                        label = "Refresh",
                        icon = codexIconVector(CodexIconName.Refresh),
                        onClick = onRefreshGitStatus,
                    )
                }
            }
            CodexInfoRow("Backend source", git.backend.source ?: "not loaded")
            git.backend.reason?.let { CodexInlineEmpty("Backend: $it") }
            CodexInfoRow("Repository", git.repositoryLabel ?: "unknown")
            CodexInfoRow("Branch", git.branchLabel ?: "unknown")
            CodexInfoRow("Last command", git.lastCommand ?: "not run")
            if (git.files.isEmpty()) {
                CodexInlineEmpty(git.error ?: "No changed files loaded.")
            } else {
                git.files.take(8).forEach { file ->
                    CodexActionRow(
                        title = file.path,
                        subtitle = "${file.changeType}  +${file.additions} -${file.deletions}",
                        selected = git.selectedPath == file.path,
                    )
                }
            }
            CodexInlineEmpty("Open the right Git pane to stage, unstage, restore, enter a commit message, confirm commit, and start code review through repository-owned command/exec and review/start paths.")
        }
    }
}

@Composable
fun SkillsSettingsPane(
    state: TabletAppState,
    onRefreshSkills: () -> Unit,
    onSkillEnabledChanged: (SkillUiEntry, Boolean) -> Unit,
    onAllSkillsEnabledChanged: (Boolean) -> Unit,
) {
    val skills = state.settings.skills
    val plugins = state.settings.plugins
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("Skills", "Install, enable, and review Codex skills exposed by app-server skills/list.") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill(skills.capability.phase.compactLabel(), tone = CodexPillTone.Muted)
                        CodexCompactButton(
                            label = "Reload",
                            icon = codexIconVector(CodexIconName.Refresh),
                            onClick = onRefreshSkills,
                        )
                        CodexCompactButton(
                            label = "Enable all",
                            enabled = skills.entries.isNotEmpty(),
                            onClick = { onAllSkillsEnabledChanged(true) },
                        )
                        CodexCompactButton(
                            label = "Disable all",
                            enabled = skills.entries.isNotEmpty(),
                            tone = CodexActionTone.Neutral,
                            onClick = { onAllSkillsEnabledChanged(false) },
                        )
                    }
                }
                skills.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                if (skills.errors.isNotEmpty()) CodexCodeBlock(skills.errors.joinToString("\n"))
                if (skills.entries.isEmpty()) {
                    CodexInlineEmpty("No skills loaded yet. Connect to app-server or reload after selecting a workspace.")
                } else {
                    skills.entries.take(24).chunked(2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                            row.forEach { skill ->
                                SkillIntegrationCard(
                                    skill = skill,
                                    onSkillEnabledChanged = onSkillEnabledChanged,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            if (row.size == 1) Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
                SettingsInstallHelpCard(
                    title = "Need more Skills?",
                    description = "Reload the skill registry or enable the current workspace skill set.",
                    primaryLabel = "Reload Skills",
                    secondaryLabel = "Enable All",
                    tertiaryLabel = "Disable All",
                    primaryEnabled = true,
                    onPrimary = onRefreshSkills,
                    onSecondary = { onAllSkillsEnabledChanged(true) },
                    onTertiary = { onAllSkillsEnabledChanged(false) },
                )
            }
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("Plugins", "Disabled in this packaged Android runtime.") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill(plugins.capability.phase.compactLabel(), tone = CodexPillTone.Muted)
                    }
                }
                plugins.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                if (plugins.errors.isNotEmpty()) {
                    CodexCodeBlock(plugins.errors.joinToString("\n"))
                }
                CodexInlineEmpty("No plugin marketplace UI is shown on Android until the bundled app-server exposes plugin/list, plugin/read, plugin/install, and plugin/uninstall. Skills and Apps remain available through their current protocol paths.")
            }
        }
    }
}

@Composable
fun AppsSettingsPane(state: TabletAppState) {
    val tokens = codexTokens()
    val apps = state.settings.apps
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("Apps", "Repository-backed app/list inventory for app integrations and plugin exposure.") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill(apps.capability.phase.name.lowercase(), tone = CodexPillTone.Muted)
                        apps.nextCursor?.let { CodexPill("more", tone = CodexPillTone.Accent) }
                    }
                }
                apps.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                apps.error?.let { CodexCodeBlock(it) }
                if (apps.entries.isEmpty()) {
                    CodexInlineEmpty("No apps returned by app/list. Connect app-server or install plugins that expose apps.")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        apps.entries.forEach { app ->
                            AppSettingsRow(app)
                        }
                    }
                }
            }
        }
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Activation boundary", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(
                    "app/list is wired for inventory and app/list/updated refreshes this state. Activation/trust review remains disabled until upstream exposes a dedicated app activation request.",
                    color = tokens.foregroundMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun AppSettingsRow(app: AppUiEntry) {
    val tokens = codexTokens()
    CodexCard(elevated = true) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexPill(if (app.isAccessible) "accessible" else "locked", tone = if (app.isAccessible) CodexPillTone.Success else CodexPillTone.Warning)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(app.name, fontWeight = FontWeight.SemiBold)
                Text(app.description ?: app.id, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    listOfNotNull(app.id, app.distributionChannel, app.installUrl).joinToString(" · "),
                    color = tokens.foregroundSoft,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (app.pluginDisplayNames.isNotEmpty()) {
                    Text("Plugins: ${app.pluginDisplayNames.joinToString()}", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall)
                }
            }
            CodexPill(if (app.isEnabled) "enabled" else "disabled", tone = if (app.isEnabled) CodexPillTone.Accent else CodexPillTone.Muted)
        }
    }
}

@Composable
private fun SettingsIntegrationCard(
    title: String,
    description: String,
    status: String,
    modifier: Modifier = Modifier,
    icon: CodexIconName = CodexIconName.Cable,
    statusTone: CodexPillTone = CodexPillTone.Muted,
    meta: String? = null,
    actions: @Composable () -> Unit = {},
) {
    val tokens = codexTokens()
    CodexCard(modifier = modifier, elevated = true) {
        Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                Surface(
                    color = tokens.surfaceSubtle,
                    contentColor = tokens.foregroundMuted,
                    shape = RoundedCornerShape(tokens.radiusMdDp.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
                ) {
                    CodexIcon(icon, contentDescription = null, modifier = Modifier.padding(8.dp).size(18.dp), tint = tokens.foregroundMuted)
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill(status, tone = statusTone)
                        meta?.let { Text(it, color = tokens.foregroundSoft, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    Text(description, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                actions()
            }
        }
    }
}

@Composable
private fun SettingsInstallHelpCard(
    title: String,
    description: String,
    primaryLabel: String,
    secondaryLabel: String,
    tertiaryLabel: String,
    primaryEnabled: Boolean = true,
    secondaryEnabled: Boolean = true,
    tertiaryEnabled: Boolean = true,
    onPrimary: () -> Unit,
    onSecondary: () -> Unit,
    onTertiary: () -> Unit,
) {
    val tokens = codexTokens()
    CodexCard {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Surface(
                color = tokens.accentSoft,
                contentColor = tokens.accent,
                shape = RoundedCornerShape(tokens.radiusMdDp.dp),
            ) {
                CodexIcon(CodexIconName.Help, contentDescription = null, modifier = Modifier.padding(8.dp).size(18.dp), tint = tokens.accent)
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(title, fontWeight = FontWeight.SemiBold)
                Text(description, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    CodexCompactButton(primaryLabel, icon = codexIconVector(CodexIconName.Browser), enabled = primaryEnabled, onClick = onPrimary)
                    CodexCompactButton(secondaryLabel, icon = codexIconVector(CodexIconName.Code), enabled = secondaryEnabled, onClick = onSecondary)
                    CodexCompactButton(tertiaryLabel, icon = codexIconVector(CodexIconName.Folder), enabled = tertiaryEnabled, onClick = onTertiary)
                }
            }
        }
    }
}

@Composable
private fun SkillIntegrationCard(
    skill: SkillUiEntry,
    modifier: Modifier = Modifier,
    onSkillEnabledChanged: (SkillUiEntry, Boolean) -> Unit,
) {
    val dependencySummary = skill.dependencies.joinToString { dependency -> dependency.compactLabel() }
    SettingsIntegrationCard(
        modifier = modifier,
        title = skill.displayName,
        description = if (dependencySummary.isBlank()) skill.description else "${skill.description} Dependencies: $dependencySummary",
        status = if (skill.enabled) "Enabled" else "Disabled",
        statusTone = if (skill.enabled) CodexPillTone.Success else CodexPillTone.Muted,
        meta = skill.scope,
        icon = CodexIconName.Computer,
    ) {
        Switch(
            checked = skill.enabled,
            onCheckedChange = { enabled -> onSkillEnabledChanged(skill, enabled) },
        )
    }
}

@Composable
private fun McpServerIntegrationCard(
    server: McpServerUiState,
    oauthScopesDraft: String,
    resourceReadEnabled: Boolean,
    modifier: Modifier = Modifier,
    onStartMcpOAuthLogin: (String, List<String>) -> Unit,
    onReadMcpResource: (McpResourceUiState) -> Unit,
) {
    val statusTone = when {
        server.error != null -> CodexPillTone.Danger
        server.authStatus.contains("required", ignoreCase = true) -> CodexPillTone.Warning
        server.authStatus.contains("connected", ignoreCase = true) || server.authStatus.contains("authenticated", ignoreCase = true) -> CodexPillTone.Success
        else -> CodexPillTone.Muted
    }
    val firstResource = server.resources.firstOrNull()
    SettingsIntegrationCard(
        modifier = modifier,
        title = server.name,
        description = server.error ?: server.startupStatus ?: "${server.toolCount} tools, ${server.resourceCount} resources, ${server.resourceTemplateCount} templates.",
        status = server.authStatus,
        statusTone = statusTone,
        meta = "mcpServerStatus/list",
        icon = CodexIconName.Cable,
    ) {
        CodexCompactButton(
            label = "OAuth login",
            icon = codexIconVector(CodexIconName.ExternalLink),
            enabled = server.authStatus.contains("required", ignoreCase = true) || server.authStatus.contains("unauth", ignoreCase = true),
            onClick = { onStartMcpOAuthLogin(server.name, parseScopeDraft(oauthScopesDraft)) },
        )
        CodexCompactButton(
            label = "Read resource",
            icon = codexIconVector(CodexIconName.Link),
            enabled = resourceReadEnabled && firstResource != null,
            onClick = { firstResource?.let(onReadMcpResource) },
        )
    }
}

private fun SkillDependencyUiEntry.compactLabel(): String =
    listOfNotNull(type, value, transport, command, url).joinToString("/")

private fun Enum<*>.compactLabel(): String =
    name.replace(Regex("([a-z])([A-Z])"), "$1 $2").lowercase()

@Composable
fun McpSettingsPane(
    state: TabletAppState,
    onRefreshMcpServers: () -> Unit,
    onReloadMcpServers: () -> Unit,
    onWriteLocalMcpServerConfig: (String, String, String, String) -> Unit,
    onBrowsePluginHub: () -> Unit,
    onBuildMcpServerViaChat: () -> Unit,
    onStartMcpOAuthLogin: (String, List<String>) -> Unit,
    onReadMcpResource: (McpResourceUiState) -> Unit,
) {
    val tokens = codexTokens()
    val mcp = state.settings.mcp
    var manualResourceServer by rememberSaveable(mcp.servers.map { it.name }.joinToString("|")) {
        mutableStateOf(mcp.servers.firstOrNull()?.name.orEmpty())
    }
    var manualResourceUri by rememberSaveable { mutableStateOf("") }
    var oauthScopesDraft by rememberSaveable { mutableStateOf("") }
    var showLocalExecutableDialog by rememberSaveable { mutableStateOf(false) }
    var templateDrafts by remember { mutableStateOf(emptyMap<String, String>()) }
    val resourceReadEnabled = state.selectedThreadId != null
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        CodexCard {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                CodexPaneHeader("MCP Servers", "Model Context Protocol servers extend Codex with external tools and context.") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill("config ${mcp.capability.phase.compactLabel()}", tone = CodexPillTone.Muted)
                        CodexCompactButton(
                            label = "Refresh",
                            icon = codexIconVector(CodexIconName.Refresh),
                            onClick = onRefreshMcpServers,
                        )
                        CodexCompactButton(
                            label = "Reload",
                            icon = codexIconVector(CodexIconName.Refresh),
                            onClick = onReloadMcpServers,
                        )
                    }
                }
                mcp.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                mcp.error?.let { CodexCodeBlock(it) }
                if (mcp.servers.isEmpty()) {
                    CodexInlineEmpty("No MCP servers returned. This can mean config has no servers, or app-server is not connected.")
                } else {
                    mcp.servers.chunked(2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                            row.forEach { server ->
                                McpServerIntegrationCard(
                                    server = server,
                                    oauthScopesDraft = oauthScopesDraft,
                                    resourceReadEnabled = resourceReadEnabled,
                                    onStartMcpOAuthLogin = onStartMcpOAuthLogin,
                                    onReadMcpResource = onReadMcpResource,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            if (row.size == 1) Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
                OutlinedTextField(
                    value = oauthScopesDraft,
                    onValueChange = { oauthScopesDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("OAuth scopes for Connect Account actions") },
                )
                SettingsInstallHelpCard(
                    title = "Need more MCP Servers?",
                    description = "Ask Codex to build a server or add a local executable.",
                    primaryLabel = "Plugin Hub unavailable",
                    secondaryLabel = "Build via Chat",
                    tertiaryLabel = "Add Local Executable",
                    primaryEnabled = false,
                    onPrimary = onBrowsePluginHub,
                    onSecondary = onBuildMcpServerViaChat,
                    onTertiary = { showLocalExecutableDialog = true },
                )
                CodexCard(elevated = true) {
                    Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        CodexPaneHeader("Activity and OAuth", "Live MCP progress and account connection state.") {
                            CodexPill("${mcp.progress.size} active", tone = CodexPillTone.Muted)
                            CodexPill(mcp.oauth.capability.phase.compactLabel(), tone = CodexPillTone.Muted)
                        }
                        CodexInfoRow("OAuth server", mcp.oauth.serverName ?: "not started")
                        mcp.oauth.authorizationUrl?.let { CodexInfoRow("Authorization URL", it) }
                        mcp.oauth.success?.let { success -> CodexInfoRow("OAuth completed", if (success) "success" else "failed") }
                        mcp.oauth.error?.let { CodexInlineEmpty(it) }
                        if (mcp.progress.isEmpty()) {
                            CodexInlineEmpty("No MCP tool progress has been reported in this session.")
                        } else {
                            mcp.progress.asReversed().take(4).forEach { progress ->
                                CodexActionRow(
                                    title = progress.itemId,
                                    subtitle = listOf(progress.turnId, progress.latestMessage).filter { it.isNotBlank() }.joinToString(" · "),
                                    selected = false,
                                    trailing = { CodexPill("${progress.messages.size} updates", tone = CodexPillTone.Muted) },
                                )
                            }
                        }
                    }
                }
                CodexCard(elevated = true) {
                    Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        CodexPaneHeader("Resource viewer", "Backed by app-server mcpServer/resource/read.") {
                            CodexPill(mcp.resourceRead.capability.phase.compactLabel(), tone = CodexPillTone.Muted)
                        }
                        if (!resourceReadEnabled) {
                            CodexInlineEmpty("Resource read is disabled until a thread is selected; upstream params require threadId.")
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = manualResourceServer,
                                onValueChange = { manualResourceServer = it },
                                modifier = Modifier.weight(0.35f),
                                singleLine = true,
                                label = { Text("Server") },
                            )
                            OutlinedTextField(
                                value = manualResourceUri,
                                onValueChange = { manualResourceUri = it },
                                modifier = Modifier.weight(0.65f),
                                singleLine = true,
                                label = { Text("Resource URI") },
                            )
                            CodexCompactButton(
                                label = "Read URI",
                                enabled = resourceReadEnabled && manualResourceServer.isNotBlank() && manualResourceUri.isNotBlank(),
                                onClick = {
                                    onReadMcpResource(
                                        McpResourceUiState(
                                            serverName = manualResourceServer.trim(),
                                            name = manualResourceUri.trim(),
                                            uri = manualResourceUri.trim(),
                                        ),
                                    )
                                },
                            )
                        }
                        val templates = mcp.servers.flatMap { it.resourceTemplates }
                        if (templates.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Template parameter reader", style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                                templates.take(6).forEach { template ->
                                    McpResourceTemplateReader(
                                        template = template,
                                        drafts = templateDrafts,
                                        resourceReadEnabled = resourceReadEnabled,
                                        onDraftsChanged = { templateDrafts = it },
                                        onReadMcpResource = onReadMcpResource,
                                    )
                                }
                            }
                        }
                        mcp.resourceRead.capability.reason?.let { CodexInlineEmpty("Backend: $it") }
                        mcp.resourceRead.error?.let { CodexCodeBlock(it) }
                        if (mcp.resourceRead.contents.isEmpty() && mcp.resourceRead.error == null) {
                            CodexInlineEmpty("Select a readable resource, enter a URI, or fill a template. Resource read requires an active thread because upstream params include threadId.")
                        }
                        mcp.resourceRead.contents.forEach { content ->
                            Text(content.uri, style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                            content.text?.let { CodexCodeBlock(it) }
                            content.blobBase64?.let { blob ->
                                CodexCodeBlock("Blob resource (${content.mimeType ?: "unknown mime"}) is base64 and not previewed inline yet.\n${blob.take(240)}")
                            }
                        }
                    }
                }
            }
        }
    }
    if (showLocalExecutableDialog) {
        LocalMcpExecutableDialog(
            onDismiss = { showLocalExecutableDialog = false },
            onSave = { name, command, args, cwd ->
                onWriteLocalMcpServerConfig(name, command, args, cwd)
                showLocalExecutableDialog = false
            },
        )
    }
}

@Composable
private fun LocalMcpExecutableDialog(
    onDismiss: () -> Unit,
    onSave: (String, String, String, String) -> Unit,
) {
    var serverName by rememberSaveable { mutableStateOf("") }
    var command by rememberSaveable { mutableStateOf("") }
    var args by rememberSaveable { mutableStateOf("") }
    var cwd by rememberSaveable { mutableStateOf("") }
    val canSave = serverName.matches(Regex("[A-Za-z0-9_-]+")) && command.isNotBlank()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add local MCP executable") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Writes mcp_servers.<name> to Codex config through config/batchWrite, then reloads MCP config.",
                    style = MaterialTheme.typography.bodySmall,
                    color = codexTokens().foregroundMuted,
                )
                OutlinedTextField(
                    value = serverName,
                    onValueChange = { serverName = it.trim() },
                    singleLine = true,
                    label = { Text("Server name") },
                    placeholder = { Text("local-tools") },
                )
                OutlinedTextField(
                    value = command,
                    onValueChange = { command = it },
                    singleLine = true,
                    label = { Text("Executable command") },
                    placeholder = { Text("node") },
                )
                OutlinedTextField(
                    value = args,
                    onValueChange = { args = it },
                    singleLine = true,
                    label = { Text("Arguments") },
                    placeholder = { Text("/path/to/server.js --stdio") },
                )
                OutlinedTextField(
                    value = cwd,
                    onValueChange = { cwd = it },
                    singleLine = true,
                    label = { Text("Working directory") },
                    placeholder = { Text("optional") },
                )
                if (serverName.isNotBlank() && !serverName.matches(Regex("[A-Za-z0-9_-]+"))) {
                    CodexInlineEmpty("Use only letters, numbers, '_' or '-' in the server name.")
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = canSave,
                onClick = { onSave(serverName, command, args, cwd) },
            ) {
                Text("Save and reload")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        },
    )
}

@Composable
private fun McpResourceTemplateReader(
    template: McpResourceTemplateUiState,
    drafts: Map<String, String>,
    resourceReadEnabled: Boolean,
    onDraftsChanged: (Map<String, String>) -> Unit,
    onReadMcpResource: (McpResourceUiState) -> Unit,
) {
    val tokens = codexTokens()
    val variables = extractTemplateVariables(template.uriTemplate)
    val prefix = "${template.serverName}:${template.uriTemplate}"
    val resolvedUri = resolveTemplateUri(template.uriTemplate, variables.associateWith { drafts["$prefix:$it"].orEmpty() })
    CodexCard(elevated = true) {
        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(template.title ?: template.name, fontWeight = FontWeight.SemiBold)
                    Text(template.uriTemplate, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                    template.description?.let { Text(it, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall) }
                }
                template.mimeType?.let { CodexPill(it, tone = CodexPillTone.Muted) }
            }
            if (variables.isEmpty()) {
                CodexInlineEmpty("Template has no placeholder variables; it can be read directly.")
            } else {
                variables.forEach { variable ->
                    OutlinedTextField(
                        value = drafts["$prefix:$variable"].orEmpty(),
                        onValueChange = { value ->
                            onDraftsChanged(drafts.toMutableMap().apply { put("$prefix:$variable", value) })
                        },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text(variable) },
                    )
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(resolvedUri, modifier = Modifier.weight(1f), color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                CodexCompactButton(
                    label = "Read template",
                    enabled = resourceReadEnabled && variables.all { drafts["$prefix:$it"].orEmpty().isNotBlank() },
                    onClick = {
                        onReadMcpResource(
                            McpResourceUiState(
                                serverName = template.serverName,
                                name = template.name,
                                uri = resolvedUri,
                                title = template.title,
                                description = template.description,
                                mimeType = template.mimeType,
                            ),
                        )
                    },
                )
            }
        }
    }
}

private fun extractTemplateVariables(template: String): List<String> =
    Regex("\\{([^}/?#]+)\\}").findAll(template).map { match -> match.groupValues[1] }.distinct().toList()

private fun resolveTemplateUri(template: String, values: Map<String, String>): String =
    values.entries.fold(template) { current, (key, value) -> current.replace("{$key}", value.trim()) }

private fun parseScopeDraft(value: String): List<String> =
    value.split(',', ' ', '\n', '\t').map { it.trim() }.filter { it.isNotBlank() }.distinct()

@Composable
private fun McpResourceRow(
    resource: McpResourceUiState,
    resourceReadEnabled: Boolean,
    onReadMcpResource: (McpResourceUiState) -> Unit,
) {
    val tokens = codexTokens()
    CodexCard(elevated = true) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(resource.title ?: resource.name, fontWeight = FontWeight.SemiBold)
                Text(resource.uri, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                resource.description?.let {
                    Text(it, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                resource.mimeType?.let { CodexPill(it, tone = CodexPillTone.Muted) }
                CodexCompactButton(
                    label = "Read",
                    icon = codexIconVector(CodexIconName.Link),
                    enabled = resourceReadEnabled,
                    onClick = { onReadMcpResource(resource) },
                )
            }
        }
    }
}
