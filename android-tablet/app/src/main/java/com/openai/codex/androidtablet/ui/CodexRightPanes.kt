package com.openai.codex.androidtablet.ui

import android.annotation.SuppressLint
import android.os.Message
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.GitDiffLine
import com.openai.codex.androidtablet.model.GitDiffLineTone
import com.openai.codex.androidtablet.model.GitDiffLayout
import com.openai.codex.androidtablet.model.GitDiffSource
import com.openai.codex.androidtablet.model.GitFileChange
import com.openai.codex.androidtablet.model.GitPanelPhase
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.TabletAppState

@Composable
fun RightPaneContent(
    modifier: Modifier,
    state: TabletAppState,
    onCloseRightPane: () -> Unit,
    onBrowserUrlChanged: (String) -> Unit,
    onBrowserStateChanged: (String?, String, Boolean, Boolean) -> Unit,
    onBrowserAssistantControlChanged: (Boolean) -> Unit,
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
) {
    val tokens = codexTokens()
    val paneTitle = when (state.rightPane) {
        RightPane.Browser -> "Browser"
        RightPane.Git -> "Git"
        RightPane.Terminal -> "Terminal"
        RightPane.None -> "Right pane"
    }
    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(tokens.appBackgroundOverlay)
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(paneTitle, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            CodexCompactButton(label = "Close", onClick = onCloseRightPane)
        }
        when (state.rightPane) {
            RightPane.Browser -> BrowserPane(
                state = state,
                onUrlChanged = onBrowserUrlChanged,
                onBrowserStateChanged = onBrowserStateChanged,
                onAssistantControlChanged = onBrowserAssistantControlChanged,
            )

            RightPane.Git -> GitPane(
                state = state,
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

            RightPane.Terminal -> TerminalPane(
                state = state,
                onStartTerminalSession = onStartTerminalSession,
                onSendTerminalInput = onSendTerminalInput,
                onStopTerminalSession = onStopTerminalSession,
                onClearTerminal = onClearTerminal,
                onRunThreadShellCommand = onRunThreadShellCommand,
                onCleanBackgroundTerminals = onCleanBackgroundTerminals,
            )

            RightPane.None -> Unit
        }
    }
}

@Composable
private fun GitPane(
    state: TabletAppState,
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
) {
    val tokens = codexTokens()
    val git = state.git
    val selectedFile = git.files.firstOrNull { it.path == git.selectedPath } ?: git.files.firstOrNull()
    var reviewBaseBranch by remember { mutableStateOf("main") }
    var reviewCommit by remember { mutableStateOf(git.headSha.orEmpty()) }
    var reviewCustom by remember { mutableStateOf("") }
    var reviewDetached by remember { mutableStateOf(false) }
    var confirmCommit by rememberSaveable { mutableStateOf(false) }
    var copyNotice by rememberSaveable { mutableStateOf<String?>(null) }
    val clipboard = LocalClipboardManager.current
    val hasSelectedThread = state.selectedThreadId != null
    val canStageFile = git.source == GitDiffSource.Unstaged && selectedFile != null
    val canUnstageFile = git.source == GitDiffSource.Staged && selectedFile != null
    val canRestoreFile = git.source == GitDiffSource.Unstaged && selectedFile != null
    Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Surface(color = tokens.surface, contentColor = tokens.foreground, shape = RoundedCornerShape(tokens.radiusLgDp.dp)) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, tokens.border, RoundedCornerShape(tokens.radiusLgDp.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text("Workspace changes", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text(git.repositoryLabel ?: selectedWorkspaceCaption(state), color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CodexPill(git.phase.name.lowercase(), tone = if (git.phase == GitPanelPhase.Error) CodexPillTone.Danger else CodexPillTone.Neutral)
                        CodexPill(git.branchLabel ?: "no branch")
                        CodexCompactButton(
                            label = "Refresh",
                            icon = codexIconVector(CodexIconName.Refresh),
                            onClick = onRefreshGitStatus,
                        )
                        CodexCompactButton(
                            label = "Sync thread",
                            enabled = hasSelectedThread && (git.headSha != null || git.branchLabel != null || git.originUrl != null),
                            onClick = onSyncThreadGitMetadata,
                        )
                        CodexCompactButton(
                            label = "Review",
                            icon = codexIconVector(CodexIconName.Play),
                            enabled = hasSelectedThread,
                            onClick = onStartReviewUncommittedChanges,
                        )
                    }
                }
                git.backend.reason?.let { reason ->
                    CodexInlineEmpty("Backend: $reason")
                }
                if (git.headSha != null || git.originUrl != null) {
                    Text(
                        listOfNotNull(
                            git.headSha?.take(12)?.let { "HEAD $it" },
                            git.originUrl?.let { "origin $it" },
                        ).joinToString("  "),
                        color = tokens.foregroundMuted,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Commit staged changes", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        OutlinedTextField(
                            value = git.commitMessage,
                            onValueChange = onGitCommitMessageChanged,
                            label = { Text("Commit message") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        CodexCompactButton(
                            label = "Commit",
                            enabled = git.commitMessage.isNotBlank(),
                            onClick = { confirmCommit = true },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    listOf(GitDiffSource.Unstaged, GitDiffSource.Staged, GitDiffSource.Branch).forEach { source ->
                        CodexPill(
                            text = source.name.lowercase(),
                            selected = git.source == source,
                            tone = if (git.source == source) CodexPillTone.Accent else CodexPillTone.Muted,
                            onClick = { onGitSourceSelected(source) },
                        )
                    }
                    if (git.source == GitDiffSource.Turn) {
                        CodexPill("turn", selected = true, tone = CodexPillTone.Accent)
                    }
                    GitDiffLayout.entries.forEach { layout ->
                        CodexPill(
                            text = layout.name.lowercase(),
                            selected = git.layout == layout,
                            tone = if (git.layout == layout) CodexPillTone.Accent else CodexPillTone.Muted,
                            onClick = { onGitLayoutSelected(layout) },
                        )
                    }
                    CodexPill(
                        if (git.wrap) "wrap on" else "wrap off",
                        tone = CodexPillTone.Muted,
                        onClick = { onGitWrapChanged(!git.wrap) },
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Detached review", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall)
                        Switch(checked = reviewDetached, onCheckedChange = { reviewDetached = it })
                    }
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        OutlinedTextField(
                            value = reviewBaseBranch,
                            onValueChange = { reviewBaseBranch = it },
                            label = { Text("Base branch") },
                            singleLine = true,
                            modifier = Modifier.width(180.dp),
                        )
                        CodexCompactButton(label = "Review base", enabled = hasSelectedThread && reviewBaseBranch.isNotBlank(), onClick = { onStartReviewBaseBranch(reviewBaseBranch, reviewDetached) })
                        OutlinedTextField(
                            value = reviewCommit,
                            onValueChange = { reviewCommit = it },
                            label = { Text("Commit") },
                            singleLine = true,
                            modifier = Modifier.width(180.dp),
                        )
                        CodexCompactButton(label = "Review commit", enabled = hasSelectedThread && reviewCommit.isNotBlank(), onClick = { onStartReviewCommit(reviewCommit, reviewDetached) })
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = reviewCustom,
                            onValueChange = { reviewCustom = it },
                            label = { Text("Custom review instructions") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        CodexCompactButton(label = "Review custom", enabled = hasSelectedThread && reviewCustom.isNotBlank(), onClick = { onStartReviewCustom(reviewCustom, reviewDetached) })
                    }
                }
            }
        }
        Surface(
            modifier = Modifier.fillMaxWidth().weight(1f),
            color = tokens.surface,
            contentColor = tokens.foreground,
            shape = RoundedCornerShape(tokens.radiusLgDp.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .fillMaxHeight()
                    .border(1.dp, tokens.border, RoundedCornerShape(tokens.radiusLgDp.dp)),
            ) {
                Column(
                    modifier = Modifier.width(150.dp).fillMaxHeight().background(tokens.surfaceSubtle).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("Files", style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                    if (git.files.isEmpty()) {
                        CodexInlineEmpty(
                            when (git.phase) {
                                GitPanelPhase.Loading -> "Loading changes..."
                                GitPanelPhase.NonGit -> "Selected workspace is not a Git repository."
                                GitPanelPhase.Error -> git.error ?: "Git state failed to load."
                                else -> "No changed files."
                            },
                        )
                    } else {
                        LazyColumn(
                            modifier = Modifier.fillMaxWidth().weight(1f),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(git.files, key = { it.path }) { file ->
                                CodexActionRow(
                                    title = file.path.substringAfterLast('/'),
                                    subtitle = "${file.changeType}  +${file.additions} -${file.deletions}",
                                    selected = selectedFile?.path == file.path,
                                    onClick = { onGitFileSelected(file.path) },
                                )
                            }
                        }
                    }
                }
                VerticalDivider(color = tokens.divider)
                Column(modifier = Modifier.weight(1f).fillMaxHeight().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(if (git.layout == GitDiffLayout.Unified) "Unified diff" else "Split diff", fontWeight = FontWeight.SemiBold)
                            Text(selectedFile?.path ?: "No file selected", color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            CodexCompactButton(
                                label = "copy patch",
                                enabled = selectedFile?.lines?.isNotEmpty() == true,
                                onClick = {
                                    selectedFile?.let { file ->
                                        clipboard.setText(AnnotatedString(gitPatchText(file)))
                                        copyNotice = "Copied patch for ${file.path.substringAfterLast('/')}"
                                    }
                                },
                            )
                            CodexCompactButton(
                                label = "stage",
                                enabled = canStageFile,
                                onClick = { selectedFile?.path?.let(onGitStage) },
                            )
                            CodexCompactButton(
                                label = "unstage",
                                enabled = canUnstageFile,
                                onClick = { selectedFile?.path?.let(onGitUnstage) },
                            )
                            CodexCompactButton(
                                label = "restore",
                                enabled = canRestoreFile,
                                tone = CodexActionTone.Danger,
                                onClick = { selectedFile?.path?.let(onGitRestore) },
                            )
                        }
                    }
                    copyNotice?.let { CodexInlineEmpty(it) }
                    if (selectedFile?.lines.isNullOrEmpty()) {
                        CodexCodeBlock(
                            git.error ?: when (git.phase) {
                                GitPanelPhase.Loading -> "Loading Git state through app-server command/exec..."
                                GitPanelPhase.NonGit -> "Selected workspace is not a Git repository."
                                GitPanelPhase.Empty -> "No changed files. Git state is loaded through app-server command/exec."
                                else -> "No diff body for this file."
                            },
                        )
                    } else {
                        Surface(
                            modifier = Modifier.fillMaxWidth().weight(1f),
                            color = tokens.surfaceSubtle,
                            contentColor = tokens.foreground,
                            shape = RoundedCornerShape(tokens.radiusMdDp.dp),
                            border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
                        ) {
                            LazyColumn(modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)) {
                                if (git.layout == GitDiffLayout.Split) {
                                    items(selectedFile?.lines.orEmpty()) { line ->
                                        SplitGitDiffRow(line = line, wrap = git.wrap)
                                    }
                                } else {
                                    items(selectedFile?.lines.orEmpty()) { line ->
                                        CodexDiffRow(
                                            prefix = line.prefix,
                                            content = line.content,
                                            tone = line.toCodexDiffTone(),
                                            wrap = git.wrap,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if (confirmCommit) {
        AlertDialog(
            onDismissRequest = { confirmCommit = false },
            title = { Text("Commit staged changes?") },
            text = {
                Text(
                    git.commitMessage.ifBlank { "Enter a commit message before committing." },
                    color = tokens.foregroundMuted,
                )
            },
            confirmButton = {
                Button(
                    enabled = git.commitMessage.isNotBlank(),
                    onClick = {
                        confirmCommit = false
                        onGitCommit(git.commitMessage)
                    },
                ) {
                    Text("Commit")
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmCommit = false }) {
                    Text("Cancel")
                }
            },
        )
    }
}

@Composable
private fun SplitGitDiffRow(line: GitDiffLine, wrap: Boolean) {
    when (line.tone) {
        GitDiffLineTone.Meta -> CodexDiffRow(
            prefix = line.prefix,
            content = line.content,
            tone = CodexDiffTone.Meta,
            wrap = wrap,
        )

        GitDiffLineTone.Context -> Row(modifier = Modifier.fillMaxWidth()) {
            CodexDiffRow(prefix = " ", content = line.content, tone = CodexDiffTone.Context, modifier = Modifier.weight(1f), wrap = wrap)
            CodexDiffRow(prefix = " ", content = line.content, tone = CodexDiffTone.Context, modifier = Modifier.weight(1f), wrap = wrap)
        }

        GitDiffLineTone.Removed -> Row(modifier = Modifier.fillMaxWidth()) {
            CodexDiffRow(prefix = "-", content = line.content, tone = CodexDiffTone.Removed, modifier = Modifier.weight(1f), wrap = wrap)
            CodexDiffRow(prefix = " ", content = "", tone = CodexDiffTone.Context, modifier = Modifier.weight(1f), wrap = wrap)
        }

        GitDiffLineTone.Added -> Row(modifier = Modifier.fillMaxWidth()) {
            CodexDiffRow(prefix = " ", content = "", tone = CodexDiffTone.Context, modifier = Modifier.weight(1f), wrap = wrap)
            CodexDiffRow(prefix = "+", content = line.content, tone = CodexDiffTone.Added, modifier = Modifier.weight(1f), wrap = wrap)
        }
    }
}

private fun GitDiffLine.toCodexDiffTone(): CodexDiffTone = when (tone) {
    GitDiffLineTone.Context -> CodexDiffTone.Context
    GitDiffLineTone.Added -> CodexDiffTone.Added
    GitDiffLineTone.Removed -> CodexDiffTone.Removed
    GitDiffLineTone.Meta -> CodexDiffTone.Meta
}

private fun gitPatchText(file: GitFileChange): String =
    file.lines.joinToString("\n") { line ->
        when (line.tone) {
            GitDiffLineTone.Added -> "+${line.content}"
            GitDiffLineTone.Removed -> "-${line.content}"
            GitDiffLineTone.Context -> " ${line.content}"
            GitDiffLineTone.Meta -> line.content
        }
    }

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun BrowserPane(
    state: TabletAppState,
    onUrlChanged: (String) -> Unit,
    onBrowserStateChanged: (String?, String, Boolean, Boolean) -> Unit,
    onAssistantControlChanged: (Boolean) -> Unit,
) {
    val tokens = codexTokens()
    var draftUrl by remember(state.browser.currentUrl) { mutableStateOf(state.browser.currentUrl) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            CodexPill(if (state.browser.assistantControl) "assistant control" else "user control", tone = CodexPillTone.Muted)
            CodexPill(state.browser.title ?: "Browser", tone = CodexPillTone.Muted)
        }
        Surface(
            color = tokens.surface,
            contentColor = tokens.foreground,
            shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, tokens.border, RoundedCornerShape(tokens.radiusMdDp.dp))
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val activeTab = state.browser.tabs.firstOrNull { it.active } ?: state.browser.tabs.firstOrNull()
                    Surface(
                        color = tokens.accentSoft,
                        contentColor = tokens.foreground,
                        shape = RoundedCornerShape(999.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.borderStrong),
                    ) {
                        Text(
                            activeTab?.title ?: "Single WebView",
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    CodexPill("single WebView", tone = CodexPillTone.Muted)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BrowserChromePill("<", state.browser.canGoBack) { webViewRef?.goBack() }
                    BrowserChromePill(">", state.browser.canGoForward) { webViewRef?.goForward() }
                    BrowserChromePill("reload", true) { webViewRef?.reload() }
                    Surface(
                        modifier = Modifier.weight(1f),
                        color = tokens.surface,
                        contentColor = tokens.foreground,
                        shape = RoundedCornerShape(999.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
                    ) {
                        BasicTextField(
                            value = draftUrl,
                            onValueChange = {
                                draftUrl = it
                            },
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
                            singleLine = true,
                            textStyle = MaterialTheme.typography.labelMedium.copy(color = tokens.foreground),
                            decorationBox = { innerTextField ->
                                if (draftUrl.isBlank()) Text("Search or enter address", color = tokens.foregroundSoft, style = MaterialTheme.typography.labelMedium)
                                innerTextField()
                            },
                        )
                    }
                    BrowserChromePill("open", draftUrl.isNotBlank()) {
                        normalizeBrowserUrl(draftUrl)?.let { normalized ->
                            draftUrl = normalized
                            onUrlChanged(normalized)
                            if (webViewRef?.url != normalized) {
                                webViewRef?.loadUrl(normalized)
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    ComposerCommandPill("Assistant control", state.browser.assistantControl, true, { onAssistantControlChanged(true) })
                    ComposerCommandPill("User control", !state.browser.assistantControl, true, { onAssistantControlChanged(false) })
                }
            }
        }
        Card(
            modifier = Modifier.fillMaxWidth().weight(1f),
            colors = CardDefaults.cardColors(containerColor = tokens.surface, contentColor = tokens.foreground),
        ) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    WebView(context).apply {
                        val webView = this
                        CookieManager.getInstance().apply {
                            setAcceptCookie(true)
                            setAcceptThirdPartyCookies(webView, true)
                        }
                        settings.javaScriptEnabled = true
                        settings.javaScriptCanOpenWindowsAutomatically = true
                        settings.domStorageEnabled = true
                        settings.setSupportMultipleWindows(true)
                        webChromeClient = object : WebChromeClient() {
                            override fun onReceivedTitle(view: WebView?, title: String?) {
                                val currentUrl = view?.url ?: draftUrl
                                onBrowserStateChanged(title, currentUrl, view?.canGoBack() == true, view?.canGoForward() == true)
                            }

                            override fun onCreateWindow(
                                view: WebView?,
                                isDialog: Boolean,
                                isUserGesture: Boolean,
                                resultMsg: Message?,
                            ): Boolean {
                                val parent = view ?: webView
                                val popup = WebView(parent.context).apply {
                                    webViewClient = object : WebViewClient() {
                                        override fun shouldOverrideUrlLoading(
                                            view: WebView?,
                                            request: WebResourceRequest?,
                                        ): Boolean {
                                            request?.url?.toString()?.let { url ->
                                                draftUrl = url
                                                onUrlChanged(url)
                                                parent.loadUrl(url)
                                            }
                                            return true
                                        }

                                        override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                                            url?.let {
                                                draftUrl = it
                                                onUrlChanged(it)
                                                parent.loadUrl(it)
                                            }
                                            return true
                                        }
                                    }
                                }
                                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                                transport.webView = popup
                                resultMsg.sendToTarget()
                                return true
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun onPageFinished(view: WebView?, url: String?) {
                                val resolved = url ?: draftUrl
                                draftUrl = resolved
                                onUrlChanged(resolved)
                                onBrowserStateChanged(view?.title, resolved, view?.canGoBack() == true, view?.canGoForward() == true)
                            }
                        }
                        normalizeBrowserUrl(draftUrl)?.let(::loadUrl)
                        webViewRef = this
                    }
                },
                update = { view ->
                    webViewRef = view
                    val targetUrl = normalizeBrowserUrl(state.browser.currentUrl)
                    if (targetUrl != null && view.url != targetUrl) {
                        view.loadUrl(targetUrl)
                    }
                },
            )
        }
        CodexCard {
            Row(
                modifier = Modifier.fillMaxWidth().padding(10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Browser automation backend", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        state.browser.automation.capability.reason
                            ?: "Native WebView is ready for app-server browser events.",
                        color = tokens.foregroundMuted,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                CodexPill(state.browser.automation.capability.phase.name.lowercase(), tone = CodexPillTone.Muted)
            }
        }
    }
}

private fun normalizeBrowserUrl(value: String): String? {
    val trimmed = value.trim()
    if (trimmed.isEmpty()) return null
    return when {
        trimmed.startsWith("http://", ignoreCase = true) -> trimmed
        trimmed.startsWith("https://", ignoreCase = true) -> trimmed
        else -> "https://$trimmed"
    }
}

@Composable
private fun BrowserChromePill(label: String, enabled: Boolean, onClick: (() -> Unit)? = null) {
    val tokens = codexTokens()
    val interactive = enabled && onClick != null
    Surface(
        modifier = if (interactive) Modifier.clickable(onClick = onClick) else Modifier,
        color = if (interactive) tokens.surfaceSubtle else tokens.surfaceSubtle.copy(alpha = 0.45f),
        contentColor = if (interactive) tokens.foreground else tokens.foregroundSoft,
        shape = RoundedCornerShape(999.dp),
    ) {
        Text(label, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp), style = MaterialTheme.typography.labelSmall)
    }
}
