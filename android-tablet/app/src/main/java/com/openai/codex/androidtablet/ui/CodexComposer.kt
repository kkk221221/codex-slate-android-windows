package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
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
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.ComposerUiState
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.TabletAppState

@Composable
fun ComposerBar(
    modifier: Modifier = Modifier,
    value: String,
    state: TabletAppState,
    runningTurn: Boolean,
    onValueChange: (String) -> Unit,
    onModeChanged: (ComposerMode) -> Unit,
    onModelChanged: (String?) -> Unit,
    onEffortChanged: (ComposerEffort) -> Unit,
    onPermissionChanged: (ComposerPermissionMode) -> Unit,
    onFileSearchStart: (String) -> Unit,
    onFileSearchChanged: (String) -> Unit,
    onFileSearchStop: () -> Unit,
    onAttachFileSearchResult: (String) -> Unit,
    onAttachSkill: (String, String) -> Unit,
    onAttachImageUrl: (String) -> Unit,
    onRemoveComposerAttachment: (String) -> Unit,
    onSend: () -> Unit,
    onInterrupt: () -> Unit,
) {
    val tokens = codexTokens()
    val composer = state.composer
    val selectedModel = state.settings.availableModels.firstOrNull { it.id == composer.modelId }
    val modelLabel = selectedModel?.displayName ?: composer.modelId ?: "model from config"
    val pendingInput = state.pendingUserInput.isNotEmpty()
    val fileSearchAvailable = state.connection.phase == ConnectionPhase.Ready
    var expandedPopover by rememberSaveable { mutableStateOf<String?>(null) }
    var imageUrlDraft by rememberSaveable { mutableStateOf("") }
    val latestExpandedPopover by rememberUpdatedState(expandedPopover)
    val latestFileSearchAvailable by rememberUpdatedState(fileSearchAvailable)
    fun setExpandedPopover(next: String?) {
        if (expandedPopover == "files" && next != "files" && fileSearchAvailable) {
            onFileSearchStop()
        }
        expandedPopover = next
    }
    DisposableEffect(Unit) {
        onDispose {
            if (latestExpandedPopover == "files" && latestFileSearchAvailable) {
                onFileSearchStop()
            }
        }
    }
    Box(modifier = modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp), contentAlignment = Alignment.Center) {
        Column(
            modifier = Modifier.widthIn(max = 800.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(108.dp),
                color = tokens.surfaceElevated,
                contentColor = tokens.foreground,
                shape = RoundedCornerShape(16.dp),
                border = androidx.compose.foundation.BorderStroke(1.dp, tokens.border),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    BasicTextField(
                        value = value,
                        onValueChange = { nextValue ->
                            onValueChange(nextValue)
                            if (expandedPopover == "files" && fileSearchAvailable) {
                                onFileSearchChanged(nextValue.substringAfterLast("@", nextValue).trim())
                            }
                        },
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        enabled = !pendingInput,
                        minLines = 2,
                        maxLines = 4,
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = tokens.foreground),
                        decorationBox = { innerTextField ->
                            if (value.isBlank()) {
                                Text(
                                    when {
                                        pendingInput -> "Respond above to continue this turn"
                                        runningTurn -> "Type to steer the AI..."
                                        else -> "Ask Codex anything, @ to add files"
                                    },
                                    color = tokens.foregroundSoft,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                            innerTextField()
                        },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box {
                                ComposerCircleButton(
                                    icon = codexIconVector(CodexIconName.Attach),
                                    enabled = !pendingInput,
                                    contentDescription = "Attach",
                                ) {
                                    val nextValue = if (value.endsWith("@")) value else "$value@"
                                    onValueChange(nextValue)
                                    if (fileSearchAvailable) {
                                        onFileSearchStart(nextValue.substringAfterLast("@", nextValue).trim())
                                    }
                                    setExpandedPopover("files")
                                }
                                CodexPopover(expanded = expandedPopover == "files", width = 320.dp, onDismissRequest = { setExpandedPopover(null) }) {
                                    CodexPopoverHeader("FILES")
                                    val fuzzy = state.fuzzyFileSearch
                                    if (!fileSearchAvailable) {
                                        CodexPopoverRow(
                                            title = "Search unavailable",
                                            subtitle = "WebSocket is not connected",
                                            enabled = false,
                                        )
                                    } else if (fuzzy.error != null) {
                                        CodexPopoverRow(
                                            title = "Search unavailable",
                                            subtitle = fuzzy.error,
                                            enabled = false,
                                        )
                                    } else if (fuzzy.matches.isEmpty()) {
                                        CodexPopoverRow(
                                            title = if (fuzzy.query.isBlank()) "Type after @ to search" else "No matching files",
                                            subtitle = fuzzy.capability.source ?: "fuzzyFileSearch",
                                            enabled = false,
                                        )
                                    } else {
                                        val visibleMatches = fuzzy.matches.take(8)
                                        visibleMatches.forEach { match ->
                                            CodexPopoverRow(
                                                title = match.fileName,
                                                subtitle = match.disabledReason ?: "${match.matchType}  ${match.path}",
                                                enabled = match.disabledReason == null,
                                                selected = false,
                                                onClick = {
                                                    onAttachFileSearchResult(match.path)
                                                    setExpandedPopover(null)
                                                },
                                            )
                                        }
                                        if (fuzzy.matches.size > visibleMatches.size) {
                                            CodexPopoverRow(
                                                title = "${fuzzy.matches.size - visibleMatches.size} more matches",
                                                subtitle = "Keep typing to narrow file search",
                                                enabled = false,
                                            )
                                        }
                                    }
                                }
                            }
                            Box {
                                ComposerCommandPill(
                                    label = "Image URL",
                                    selected = false,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("image-url") },
                                    leadingIcon = CodexIconName.Attach,
                                )
                                CodexPopover(expanded = expandedPopover == "image-url", width = 320.dp, onDismissRequest = { setExpandedPopover(null) }) {
                                    CodexPopoverHeader("IMAGE URL")
                                    OutlinedTextField(
                                        value = imageUrlDraft,
                                        onValueChange = { imageUrlDraft = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        singleLine = true,
                                        label = { Text("https://...") },
                                    )
                                    CodexPopoverRow(
                                        title = "Attach image URL",
                                        subtitle = imageUrlDraft.ifBlank { "Requires http(s) URL" },
                                        enabled = normalizeComposerImageUrl(imageUrlDraft) != null,
                                        onClick = {
                                            normalizeComposerImageUrl(imageUrlDraft)?.let(onAttachImageUrl)
                                            imageUrlDraft = ""
                                            setExpandedPopover(null)
                                        },
                                    )
                                }
                            }
                            Box {
                                ComposerCommandPill(
                                    label = "Skills",
                                    selected = false,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("skills") },
                                    leadingIcon = CodexIconName.Computer,
                                )
                                CodexPopover(expanded = expandedPopover == "skills", width = 320.dp, onDismissRequest = { setExpandedPopover(null) }) {
                                    CodexPopoverHeader("SKILLS")
                                    val skills = state.settings.skills.entries.filter { it.enabled }
                                    if (skills.isEmpty()) {
                                        CodexPopoverRow("No enabled skills", subtitle = "Refresh Skills settings or enable a skill first", enabled = false)
                                    } else {
                                        val visibleSkills = skills.take(12)
                                        visibleSkills.forEach { skill ->
                                            CodexPopoverRow(
                                                title = skill.displayName,
                                                subtitle = skill.path,
                                                onClick = {
                                                    onAttachSkill(skill.name, skill.path)
                                                    setExpandedPopover(null)
                                                },
                                            )
                                        }
                                        if (skills.size > visibleSkills.size) {
                                            CodexPopoverRow(
                                                title = "${skills.size - visibleSkills.size} more skills",
                                                subtitle = "Use Skills settings to manage the enabled set",
                                                enabled = false,
                                            )
                                        }
                                    }
                                }
                            }
                            Box {
                                ComposerCommandPill(
                                    label = "Code",
                                    selected = composer.mode == ComposerMode.Code,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("mode") },
                                    leadingIcon = CodexIconName.Code,
                                )
                                ModePopover(
                                    expanded = expandedPopover == "mode",
                                    composer = composer,
                                    onDismiss = { setExpandedPopover(null) },
                                    onModeChanged = {
                                        onModeChanged(it)
                                        setExpandedPopover(null)
                                    },
                                )
                            }
                            Box {
                                ComposerCommandPill(
                                    label = "Plan",
                                    selected = composer.mode == ComposerMode.Plan,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("mode-plan") },
                                )
                                ModePopover(
                                    expanded = expandedPopover == "mode-plan",
                                    composer = composer,
                                    onDismiss = { setExpandedPopover(null) },
                                    onModeChanged = {
                                        onModeChanged(it)
                                        setExpandedPopover(null)
                                    },
                                )
                            }
                            Box {
                                ComposerCommandPill(
                                    label = modelLabel,
                                    selected = false,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("model") },
                                    trailingIcon = codexIconVector(CodexIconName.ChevronDown),
                                )
                                CodexPopover(expanded = expandedPopover == "model", width = 220.dp, onDismissRequest = { setExpandedPopover(null) }) {
                                    CodexPopoverHeader("CLOUD MODELS")
                                    if (state.settings.availableModels.isEmpty()) {
                                        CodexPopoverRow("model from config", subtitle = "Refresh models after connecting", selected = composer.modelId == null, enabled = true) {
                                            onModelChanged(null)
                                            setExpandedPopover(null)
                                        }
                                    } else {
                                        state.settings.availableModels.forEach { model ->
                                            CodexPopoverRow(
                                                title = model.displayName,
                                                subtitle = model.id,
                                                selected = composer.modelId == model.id || (composer.modelId == null && model.isDefault),
                                                onClick = {
                                                    onModelChanged(model.id)
                                                    setExpandedPopover(null)
                                                },
                                            )
                                        }
                                    }
                                    CodexPopoverHeader("LOCAL MODELS")
                                    CodexPopoverRow("No local runtime model", subtitle = "Remote app-server topology", enabled = false)
                                }
                            }
                            Box {
                                ComposerCommandPill(
                                    label = composer.effort.label,
                                    selected = false,
                                    enabled = !pendingInput,
                                    onClick = { setExpandedPopover("effort") },
                                    trailingIcon = codexIconVector(CodexIconName.ChevronDown),
                                )
                                CodexPopover(expanded = expandedPopover == "effort", width = 220.dp, onDismissRequest = { setExpandedPopover(null) }) {
                                    CodexPopoverHeader("REASONING EFFORT")
                                    ComposerEffort.entries.forEach { effort ->
                                        CodexPopoverRow(
                                            title = effort.label,
                                            subtitle = effort.wireValue,
                                            selected = composer.effort == effort,
                                            onClick = {
                                                onEffortChanged(effort)
                                                setExpandedPopover(null)
                                            },
                                        )
                                    }
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            ComposerCircleButton(
                                icon = codexIconVector(CodexIconName.Mic),
                                enabled = false,
                                contentDescription = "Voice input unavailable until Android microphone realtime capture is wired.",
                            )
                            if (runningTurn) {
                                ComposerCircleButton(icon = codexIconVector(CodexIconName.Stop), enabled = true, danger = true, contentDescription = "Stop", onClick = onInterrupt)
                            } else {
                                ComposerCircleButton(
                                    icon = codexIconVector(CodexIconName.Send),
                                    enabled = (value.isNotBlank() || composer.attachments.isNotEmpty()) && !pendingInput,
                                    primary = true,
                                    contentDescription = "Send",
                                    onClick = onSend,
                                )
                            }
                        }
                    }
                }
            }

            if (composer.attachments.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    composer.attachments.forEach { attachment ->
                        ComposerAttachmentPill(attachment = attachment, onRemove = { onRemoveComposerAttachment(attachment.id) })
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box {
                    ComposerStatusPill(
                        text = if (composer.permissionMode == ComposerPermissionMode.FullAccess) "Full access" else "Default permissions",
                        warning = composer.permissionMode == ComposerPermissionMode.Default,
                        onClick = { setExpandedPopover("permissions") },
                    )
                    CodexPopover(expanded = expandedPopover == "permissions", width = 260.dp, onDismissRequest = { setExpandedPopover(null) }) {
                        CodexPopoverHeader("PERMISSIONS")
                        CodexPopoverRow(
                            title = "Default permissions",
                            subtitle = "Ask before elevated writes or commands",
                            selected = composer.permissionMode == ComposerPermissionMode.Default,
                            onClick = {
                                onPermissionChanged(ComposerPermissionMode.Default)
                                setExpandedPopover(null)
                            },
                        )
                        CodexPopoverRow(
                            title = "Full access",
                            subtitle = "Danger full access for this session",
                            selected = composer.permissionMode == ComposerPermissionMode.FullAccess,
                            onClick = {
                                onPermissionChanged(ComposerPermissionMode.FullAccess)
                                setExpandedPopover(null)
                            },
                        )
                    }
                }
                Row(
                    modifier = Modifier.weight(1f).padding(start = 12.dp),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("git", color = tokens.foregroundMuted, style = MaterialTheme.typography.labelMedium)
                    Spacer(Modifier.width(6.dp))
                    Text(
                        selectedWorkspaceCaption(state),
                        color = tokens.foregroundMuted,
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

private fun normalizeComposerImageUrl(rawUrl: String): String? {
    val trimmed = rawUrl.trim()
    if (trimmed.isBlank()) return null
    val candidate = if ("://" in trimmed) trimmed else "https://$trimmed"
    val scheme = candidate.substringBefore("://", "").lowercase()
    if (scheme != "http" && scheme != "https") return null
    val host = candidate.substringAfter("://", "").substringBefore("/").substringBefore("?").substringBefore("#")
    return candidate.takeIf { host.isNotBlank() }
}

@Composable
fun ComposerCommandPill(
    label: String,
    selected: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    leadingIcon: CodexIconName? = null,
    trailingIcon: ImageVector? = null,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.clickable(enabled = enabled, onClick = onClick),
        color = if (selected) tokens.accentSoft else Color.Transparent,
        contentColor = if (enabled) tokens.foreground else tokens.foregroundSoft,
        shape = RoundedCornerShape(999.dp),
    ) {
        Row(
            modifier = Modifier
                .border(1.dp, if (selected) tokens.borderStrong else tokens.divider, RoundedCornerShape(999.dp))
            .padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            leadingIcon?.let { CodexIcon(it, contentDescription = null, modifier = Modifier.size(14.dp), tint = tokens.foregroundMuted) }
            Text(
                label,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            )
            trailingIcon?.let { Icon(it, contentDescription = null, modifier = Modifier.size(14.dp), tint = tokens.foregroundMuted) }
        }
    }
}

@Composable
private fun ModePopover(
    expanded: Boolean,
    composer: ComposerUiState,
    onDismiss: () -> Unit,
    onModeChanged: (ComposerMode) -> Unit,
) {
    CodexPopover(expanded = expanded, width = 240.dp, onDismissRequest = onDismiss) {
        CodexPopoverRow(
            title = "Code",
            subtitle = "Implement or modify files",
            selected = composer.mode == ComposerMode.Code,
            onClick = { onModeChanged(ComposerMode.Code) },
        )
        CodexPopoverRow(
            title = "Plan",
            subtitle = "Think through a plan before edits",
            selected = composer.mode == ComposerMode.Plan,
            onClick = { onModeChanged(ComposerMode.Plan) },
        )
    }
}

@Composable
private fun ComposerAttachmentPill(
    attachment: ComposerInputItem,
    onRemove: () -> Unit,
) {
    val tokens = codexTokens()
    val typeLabel = when (attachment) {
        is ComposerInputItem.Image -> "image"
        is ComposerInputItem.LocalImage -> "local image"
        is ComposerInputItem.Mention -> "mention"
        is ComposerInputItem.Skill -> "skill"
    }
    Surface(
        color = tokens.surface,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(999.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        Row(
            modifier = Modifier.padding(start = 10.dp, top = 5.dp, end = 6.dp, bottom = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexPill(typeLabel, tone = CodexPillTone.Muted)
            Text(attachment.label, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium)
            TextButton(onClick = onRemove) {
                Text("Remove")
            }
        }
    }
}

@Composable
private fun ComposerCircleButton(
    icon: ImageVector,
    enabled: Boolean,
    contentDescription: String,
    primary: Boolean = false,
    danger: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val tokens = codexTokens()
    val background = when {
        primary -> Color.Black
        danger -> tokens.danger.copy(alpha = 0.16f)
        else -> tokens.surfaceSubtle
    }
    val foreground = when {
        primary -> Color.White
        danger -> tokens.danger
        enabled -> tokens.foreground
        else -> tokens.foregroundSoft
    }
    val clickAction = onClick
    Surface(
        modifier = if (clickAction != null) {
            Modifier
                .size(if (primary || danger) 32.dp else 28.dp)
                .clickable(enabled = enabled, onClick = clickAction)
        } else {
            Modifier.size(if (primary || danger) 32.dp else 28.dp)
        },
        color = if (enabled) background else tokens.surfaceSubtle.copy(alpha = 0.52f),
        contentColor = foreground,
        shape = RoundedCornerShape(999.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = contentDescription, modifier = Modifier.size(15.dp), tint = foreground)
        }
    }
}

@Composable
private fun ComposerStatusPill(
    text: String,
    warning: Boolean,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.clickable(onClick = onClick),
        color = if (warning) tokens.warn.copy(alpha = 0.14f) else tokens.accentSoft,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(999.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CodexIcon(CodexIconName.Security, contentDescription = null, modifier = Modifier.size(14.dp), tint = if (warning) tokens.warn else tokens.accent)
            Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Medium)
            CodexIcon(CodexIconName.ChevronDown, contentDescription = null, modifier = Modifier.size(14.dp), tint = tokens.foregroundMuted)
        }
    }
}
