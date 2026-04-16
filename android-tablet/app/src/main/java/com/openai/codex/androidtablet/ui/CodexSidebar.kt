package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.AppPage
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.ThreadSummary

@Composable
fun SidebarPane(
    modifier: Modifier = Modifier,
    state: TabletAppState,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onReconnect: () -> Unit,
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
    onOpenSettings: () -> Unit,
    onOpenSkills: () -> Unit,
    onWorkspaceCreate: (String) -> Unit,
    onWorkspaceSelect: (String?) -> Unit,
) {
    val tokens = codexTokens()
    var workspaceName by rememberSaveable { mutableStateOf("") }
    var workspaceDialogOpen by rememberSaveable { mutableStateOf(false) }
    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(tokens.sidebarBackground)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            ShellNavItem(
                icon = codexIconVector(CodexIconName.Add),
                label = "New thread",
                meta = "",
                selected = state.page == AppPage.Session && state.rightPane == RightPane.None && state.selectedThreadId == null,
                onClick = onStartNewThread,
            )
            ShellNavItem(
                icon = codexIconVector(CodexIconName.Refresh),
                label = "Automations",
                meta = "not available",
                selected = false,
                enabled = false,
                onClick = null,
            )
            ShellNavItem(
                icon = codexIconVector(CodexIconName.Storage),
                label = "Skills",
                meta = "",
                selected = state.page == AppPage.Settings && state.settings.section == SettingsSection.Skills,
                onClick = onOpenSkills,
            )
            ShellNavItem(
                icon = codexIconVector(CodexIconName.Settings),
                label = "Settings",
                meta = "",
                selected = state.page == AppPage.Settings,
                onClick = onOpenSettings,
            )
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            item("workspaces-header") {
                CodexSectionHeader(
                    title = "Workspaces",
                    count = state.workspace.items.size,
                )
            }
            item("workspace-create") {
                ProjectFolderRow(
                    label = "New workspace",
                    meta = "Create app-private workspace",
                    selected = false,
                    trailingIcon = codexIconVector(CodexIconName.Add),
                    onClick = {
                        workspaceName = defaultWorkspaceName(state.workspace.items.map { it.name }.toSet())
                        workspaceDialogOpen = true
                    },
                )
            }
            if (state.workspace.items.isEmpty()) {
                item("empty-workspaces") {
                    SidebarEmptyRow("No workspaces")
                }
            }
            items(state.workspace.items, key = { "workspace-${it.id}" }) { workspace ->
                ProjectFolderRow(
                    label = workspace.name,
                    meta = workspace.absolutePath.substringAfterLast('\\').substringAfterLast('/'),
                    selected = state.workspace.selectedWorkspaceId == workspace.id,
                    onClick = { onWorkspaceSelect(workspace.id) },
                )
            }
            item("threads-header") {
                CodexSectionHeader(
                    title = "Threads",
                    count = state.threads.size,
                )
            }
            if (state.threads.isEmpty()) {
                item("empty-threads") {
                    SidebarEmptyRow("No threads")
                }
            }
            items(state.threads, key = ThreadSummary::id) { thread ->
                val loaded = state.loadedThreadIds.contains(thread.id)
                ThreadRow(
                    thread = thread,
                    loaded = loaded,
                    selected = state.selectedThreadId == thread.id,
                    onClick = { onThreadSelected(thread.id) },
                    onRead = { onThreadRead(thread.id) },
                    onUnsubscribe = { onThreadUnsubscribe(thread.id) },
                    onArchive = { onThreadArchive(thread.id) },
                    onRename = { name -> onThreadRename(thread.id, name) },
                    onFork = { onThreadFork(thread.id) },
                    onCompact = { onThreadCompact(thread.id) },
                    onRollback = { count -> onThreadRollback(thread.id, count) },
                )
            }
            item("archived-header") {
                CodexSectionHeader(
                    title = "Archived",
                    count = state.archivedThreads.size,
                )
            }
            if (state.archivedThreads.isEmpty()) {
                item("empty-archived-threads") {
                    SidebarEmptyRow("No archived threads")
                }
            }
            items(state.archivedThreads, key = { "archived-${it.id}" }) { thread ->
                ArchivedThreadRow(
                    thread = thread,
                    onUnarchive = { onThreadUnarchive(thread.id) },
                )
            }
        }
        SidebarConnectionFooter(
            phase = state.connection.phase,
            endpoint = state.connection.endpointUrl,
            error = state.connection.error,
            onConnect = onConnect,
            onReconnect = onReconnect,
            onDisconnect = onDisconnect,
        )
    }
    if (workspaceDialogOpen) {
        AlertDialog(
            onDismissRequest = { workspaceDialogOpen = false },
            title = { Text("Create workspace") },
            text = {
                OutlinedTextField(
                    value = workspaceName,
                    onValueChange = { workspaceName = it },
                    label = { Text("Workspace name") },
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(
                    enabled = workspaceName.isNotBlank(),
                    onClick = {
                        val name = workspaceName.trim()
                        workspaceDialogOpen = false
                        workspaceName = ""
                        onWorkspaceCreate(name)
                    },
                ) {
                    Text("Create")
                }
            },
            dismissButton = {
                TextButton(onClick = { workspaceDialogOpen = false }) {
                    Text("Cancel")
                }
            },
        )
    }
}

@Composable
private fun ShellNavItem(
    icon: ImageVector,
    label: String,
    meta: String,
    selected: Boolean,
    enabled: Boolean = true,
    onClick: (() -> Unit)?,
) {
    val tokens = codexTokens()
    val modifier = if (enabled && onClick != null) {
        Modifier.fillMaxWidth().clickable(onClick = onClick)
    } else {
        Modifier.fillMaxWidth()
    }
    Surface(
        modifier = modifier,
        color = if (selected) tokens.sidebarHighlight else Color.Transparent,
        contentColor = if (enabled) tokens.foreground else tokens.foregroundSoft,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CodexGlyph(icon, selected = selected)
                Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (selected) {
                CodexGlyph(codexIconVector(CodexIconName.ExternalLink), selected = true)
            } else if (meta.isNotBlank()) {
                Text(meta, color = tokens.foregroundSoft, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun ProjectFolderRow(
    label: String,
    meta: String,
    selected: Boolean,
    icon: ImageVector = codexIconVector(CodexIconName.Folder),
    trailingIcon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        color = if (selected) tokens.sidebarHighlight else Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexGlyph(icon, selected = selected)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (meta.isNotBlank()) {
                    Text(meta, color = tokens.foregroundSoft, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            trailingIcon?.let { CodexGlyph(it) }
        }
    }
}

private fun defaultWorkspaceName(existingNames: Set<String>): String {
    var index = existingNames.size + 1
    while (true) {
        val candidate = "workspace-$index"
        if (candidate !in existingNames) {
            return candidate
        }
        index += 1
    }
}

@Composable
private fun ThreadRow(
    thread: ThreadSummary,
    loaded: Boolean,
    selected: Boolean,
    onClick: () -> Unit,
    onRead: () -> Unit,
    onUnsubscribe: () -> Unit,
    onArchive: () -> Unit,
    onRename: (String) -> Unit,
    onFork: () -> Unit,
    onCompact: () -> Unit,
    onRollback: (Int) -> Unit,
) {
    val tokens = codexTokens()
    var menuExpanded by remember { mutableStateOf(false) }
    var renameDialogOpen by remember { mutableStateOf(false) }
    var draftName by remember(thread.id, thread.name, thread.preview) { mutableStateOf(thread.name ?: thread.preview) }
    val statusIcon = when {
        thread.waitingOnApproval -> codexIconVector(CodexIconName.Warning)
        thread.waitingOnUserInput -> codexIconVector(CodexIconName.Help)
        else -> codexIconVector(CodexIconName.Play)
    }
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = if (selected) tokens.sidebarHighlight else Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(10.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexGlyph(statusIcon, selected = selected)
            val statusLabel = when {
                loaded -> "loaded"
                else -> thread.statusLabel.ifBlank { thread.cwd?.substringAfterLast('\\')?.substringAfterLast('/') ?: "" }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    thread.name ?: thread.preview,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                )
                if (statusLabel.isNotBlank()) {
                    Text(
                        statusLabel,
                        color = tokens.foregroundSoft,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Box {
                IconButton(modifier = Modifier.size(26.dp), onClick = { menuExpanded = true }) {
                    Icon(codexIconVector(CodexIconName.MoreHorizontal), contentDescription = "Thread actions", tint = tokens.foregroundMuted, modifier = Modifier.size(16.dp))
                }
                DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }) {
                    DropdownMenuItem(
                        text = { Text("Read thread history") },
                        onClick = {
                            menuExpanded = false
                            onRead()
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Rename thread") },
                        onClick = {
                            menuExpanded = false
                            draftName = thread.name ?: thread.preview
                            renameDialogOpen = true
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Fork thread") },
                        onClick = {
                            menuExpanded = false
                            onFork()
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Compact context") },
                        onClick = {
                            menuExpanded = false
                            onCompact()
                        },
                    )
                    listOf(1, 3, 5).forEach { count ->
                        DropdownMenuItem(
                            text = { Text(if (count == 1) "Rollback last turn" else "Rollback last $count turns") },
                            onClick = {
                                menuExpanded = false
                                onRollback(count)
                            },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("Unsubscribe loaded thread") },
                        enabled = loaded,
                        onClick = {
                            menuExpanded = false
                            onUnsubscribe()
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Archive") },
                        onClick = {
                            menuExpanded = false
                            onArchive()
                        },
                    )
                }
            }
        }
    }
    if (renameDialogOpen) {
        AlertDialog(
            onDismissRequest = { renameDialogOpen = false },
            title = { Text("Rename thread") },
            text = {
                OutlinedTextField(
                    value = draftName,
                    onValueChange = { draftName = it },
                    label = { Text("Thread name") },
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(
                    enabled = draftName.isNotBlank(),
                    onClick = {
                        renameDialogOpen = false
                        onRename(draftName)
                    },
                ) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { renameDialogOpen = false }) {
                    Text("Cancel")
                }
            },
        )
    }
}

@Composable
private fun ArchivedThreadRow(
    thread: ThreadSummary,
    onUnarchive: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexGlyph(codexIconVector(CodexIconName.Storage))
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    thread.name ?: thread.preview,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.labelMedium,
                )
                Text(
                    thread.cwd?.substringAfterLast('\\')?.substringAfterLast('/') ?: "archived",
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = tokens.foregroundSoft,
                    style = MaterialTheme.typography.labelSmall,
                )
            }
            TextButton(onClick = onUnarchive) {
                Text("Unarchive")
            }
        }
    }
}

@Composable
private fun SidebarEmptyRow(message: String) {
    val tokens = codexTokens()
    Text(
        message,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
        color = tokens.foregroundSoft,
        style = MaterialTheme.typography.labelMedium,
    )
}

@Composable
private fun SidebarConnectionFooter(
    phase: ConnectionPhase,
    endpoint: String,
    error: String?,
    onConnect: () -> Unit,
    onReconnect: () -> Unit,
    onDisconnect: () -> Unit,
) {
    val tokens = codexTokens()
    val busy = phase == ConnectionPhase.Connecting || phase == ConnectionPhase.Reconnecting
    val canConnect = phase == ConnectionPhase.Disconnected || phase == ConnectionPhase.Failed
    val canReconnect = !busy
    val canDisconnect = phase != ConnectionPhase.Disconnected
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(phase.name.lowercase(), color = if (error == null) tokens.foregroundMuted else tokens.danger, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SidebarFooterAction("connect", canConnect, onConnect)
                SidebarFooterAction("retry", canReconnect, onReconnect)
                SidebarFooterAction("stop", canDisconnect, onDisconnect)
            }
        }
        Text(error ?: endpoint, color = if (error == null) tokens.foregroundSoft else tokens.danger, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SidebarFooterAction(
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    Text(
        label,
        modifier = if (enabled) Modifier.clickable(onClick = onClick) else Modifier,
        color = if (enabled) tokens.foregroundMuted else tokens.foregroundSoft,
        style = MaterialTheme.typography.labelSmall,
    )
}
