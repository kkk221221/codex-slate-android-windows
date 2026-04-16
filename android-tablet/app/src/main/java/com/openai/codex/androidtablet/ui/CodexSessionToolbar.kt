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
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.ThreadSummary
import com.openai.codex.androidtablet.model.TranscriptEntry
import com.openai.codex.androidtablet.model.TranscriptKind
import com.openai.codex.androidtablet.model.UserInputPrompt
import kotlinx.serialization.json.JsonElement

@Composable
fun SessionToolbar(
    state: TabletAppState,
    onStartNewThread: () -> Unit,
    onOpenBrowser: () -> Unit,
    onOpenGit: () -> Unit,
    onOpenTerminal: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth().height(44.dp),
        color = tokens.appBackground,
        contentColor = tokens.foreground,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CodexToolbarButton(
                    label = "Open",
                    detail = state.workspace.items.firstOrNull { it.id == state.workspace.selectedWorkspaceId }?.name
                        ?: "workspace",
                    icon = codexIconVector(CodexIconName.Storage),
                    onClick = onStartNewThread,
                )
                CodexToolbarButton(
                    label = "Commit",
                    detail = "Git",
                    icon = codexIconVector(CodexIconName.Play),
                    onClick = onOpenGit,
                )
                VerticalDivider(modifier = Modifier.height(28.dp), color = tokens.divider)
                ToolbarIconPill(
                    label = if (state.runningTurn) "Activity running" else "Activity idle",
                    icon = codexIconVector(CodexIconName.Computer),
                    active = state.runningTurn || state.pendingApprovals.isNotEmpty() || state.pendingUserInput.isNotEmpty(),
                )
                ToolbarDiffPill(onClick = onOpenGit)
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ToolbarIconPill(
                    label = "Browser",
                    icon = codexIconVector(CodexIconName.Browser),
                    active = state.rightPane == RightPane.Browser,
                    onClick = onOpenBrowser,
                )
                ToolbarIconPill(
                    label = "Git",
                    icon = codexIconVector(CodexIconName.Storage),
                    active = state.rightPane == RightPane.Git,
                    onClick = onOpenGit,
                )
                ToolbarIconPill(
                    label = "Terminal",
                    icon = codexIconVector(CodexIconName.Computer),
                    active = state.rightPane == RightPane.Terminal,
                    onClick = onOpenTerminal,
                )
                ToolbarIconPill(
                    label = "Settings",
                    icon = codexIconVector(CodexIconName.Settings),
                    active = state.page == AppPage.Settings,
                    onClick = onOpenSettings,
                )
            }
    }
}
}

@Composable
private fun ToolbarIconPill(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    active: Boolean,
    onClick: (() -> Unit)? = null,
) {
    val tokens = codexTokens()
    val clickAction = onClick
    Surface(
        modifier = if (clickAction != null) Modifier.clickable(onClick = clickAction) else Modifier,
        color = if (active) tokens.accentSoft else Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(999.dp),
    ) {
        Row(
            modifier = Modifier
                .border(1.dp, if (active) tokens.borderStrong else Color.Transparent, RoundedCornerShape(8.dp))
                .padding(horizontal = 8.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexGlyph(icon, selected = active)
            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun ToolbarDiffPill(onClick: () -> Unit) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.clickable(onClick = onClick),
        color = Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(999.dp),
    ) {
        Row(
            modifier = Modifier
                .padding(horizontal = 8.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("+0", color = tokens.success, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            Text("-0", color = tokens.danger, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun RuntimeStrip(state: TabletAppState) {
    val tokens = codexTokens()
    val hasTokenUsage = state.tokenUsage.total.totalTokens > 0
    if (!state.runningTurn && state.pendingApprovals.isEmpty() && state.pendingUserInput.isEmpty() && state.notices.isEmpty() && !hasTokenUsage) {
        return
    }
    Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
        Row(modifier = Modifier.widthIn(max = 800.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            RuntimeMiniCard("Activity", if (state.runningTurn) "Turn in progress" else "Waiting", Modifier.weight(1f))
            RuntimeMiniCard("Approvals", state.pendingApprovals.firstOrNull()?.title ?: "No pending approvals", Modifier.weight(1f))
            RuntimeMiniCard("Input", state.pendingUserInput.firstOrNull()?.questions?.firstOrNull()?.header ?: "No tool input", Modifier.weight(1f))
            if (hasTokenUsage) {
                val usage = state.tokenUsage
                val context = usage.modelContextWindow?.let { " / $it ctx" }.orEmpty()
                RuntimeMiniCard("Tokens", "${usage.total.totalTokens} total$context", Modifier.weight(1f))
            }
            if (state.notices.isNotEmpty()) {
                Surface(
                    modifier = Modifier.weight(1f),
                    color = tokens.surfaceSubtle,
                    contentColor = tokens.foreground,
                    shape = RoundedCornerShape(tokens.radiusMdDp.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
                ) {
                    Column(modifier = Modifier.padding(9.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        val notice = state.notices.last()
                        Text(notice.title, style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
                        Text(notice.message, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun RuntimeMiniCard(title: String, body: String, modifier: Modifier = Modifier) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier,
        color = tokens.surfaceSubtle,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        Column(modifier = Modifier.padding(9.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
            Text(body, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
        }
    }
}
