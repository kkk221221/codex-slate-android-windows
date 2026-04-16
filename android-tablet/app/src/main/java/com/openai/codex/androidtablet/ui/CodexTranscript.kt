package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.GitDiffLineTone
import com.openai.codex.androidtablet.model.TerminalEvent
import com.openai.codex.androidtablet.model.TerminalStream
import com.openai.codex.androidtablet.model.TranscriptEntry
import com.openai.codex.androidtablet.model.TranscriptKind
import com.openai.codex.androidtablet.model.UiNotice

@Composable
fun TranscriptCard(
    modifier: Modifier,
    selectedThreadId: String?,
    transcript: List<TranscriptEntry>,
    liveAssistantText: String,
    liveReasoningText: String,
    notices: List<UiNotice>,
    workspaceCaption: String,
    onUsePromptSuggestion: (String) -> Unit,
) {
    val tokens = codexTokens()
    val listState = rememberLazyListState()
    Box(
        modifier = modifier.fillMaxWidth(),
        contentAlignment = Alignment.TopCenter,
    ) {
        val transcriptGroups = groupTranscriptEntries(transcript)
        val showLanding = selectedThreadId == null && transcript.isEmpty() && liveAssistantText.isBlank() && liveReasoningText.isBlank()
        val transcriptItemCount =
            (if (showLanding) 1 else 0) +
                transcriptGroups.size +
                (if (liveReasoningText.isNotBlank()) 1 else 0) +
                (if (liveAssistantText.isNotBlank()) 1 else 0) +
                notices.size
        LaunchedEffect(
            transcriptItemCount,
            transcript.lastOrNull()?.id,
            liveReasoningText.length,
            liveAssistantText.length,
            notices.lastOrNull()?.id,
        ) {
            if (transcriptItemCount > 0) {
                listState.animateScrollToItem(transcriptItemCount - 1)
            }
        }
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 800.dp)
                .padding(horizontal = 40.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (showLanding) {
                item("new-thread-landing") {
                    NewThreadLanding(
                        workspaceCaption = workspaceCaption,
                        onUsePromptSuggestion = onUsePromptSuggestion,
                    )
                }
            }
            items(transcriptGroups, key = { it.id }) { group ->
                TranscriptTurnGroupCard(group)
            }
            if (liveReasoningText.isNotBlank()) {
                item("live-reasoning") {
                    TranscriptBubble(
                        TranscriptEntry("live-reasoning", TranscriptKind.Reasoning, body = liveReasoningText),
                    )
                }
            }
            if (liveAssistantText.isNotBlank()) {
                item("live-assistant") {
                    TranscriptBubble(
                        TranscriptEntry("live-assistant", TranscriptKind.Assistant, body = liveAssistantText),
                    )
                }
            }
            if (notices.isNotEmpty()) {
                items(notices, key = { it.id }) { notice ->
                    Card(colors = CardDefaults.cardColors(containerColor = tokens.surfaceSubtle, contentColor = tokens.foregroundMuted)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(notice.title, color = tokens.foreground, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                            Text(notice.message, style = MaterialTheme.typography.bodySmall)
                            notice.details?.let { detail ->
                                Text(detail, maxLines = 3, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}

private data class TranscriptTurnGroup(
    val id: String,
    val index: Int,
    val entries: List<TranscriptEntry>,
)

private fun groupTranscriptEntries(entries: List<TranscriptEntry>): List<TranscriptTurnGroup> {
    if (entries.isEmpty()) {
        return emptyList()
    }
    val groups = mutableListOf<MutableList<TranscriptEntry>>()
    val ids = mutableListOf<String>()
    for (entry in entries) {
        val turnId = entry.turnId
        val shouldStartNew = groups.isEmpty() ||
            entry.kind == TranscriptKind.User ||
            (turnId != null && ids.lastOrNull() != turnId)
        if (shouldStartNew) {
            groups += mutableListOf(entry)
            ids += turnId ?: entry.id
        } else {
            groups.last() += entry
        }
    }
    return groups.mapIndexed { index, group ->
        TranscriptTurnGroup(
            id = group.firstOrNull()?.turnId ?: group.joinToString(":") { it.id },
            index = index + 1,
            entries = group,
        )
    }
}

@Composable
private fun TranscriptTurnGroupCard(group: TranscriptTurnGroup) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = Color.Transparent,
        contentColor = tokens.foreground,
    ) {
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Turn ${group.index}", style = MaterialTheme.typography.labelSmall, color = tokens.foregroundSoft, fontWeight = FontWeight.SemiBold)
            }
            group.entries.forEach { entry -> TranscriptBubble(entry) }
        }
    }
}

@Composable
private fun NewThreadLanding(
    workspaceCaption: String,
    onUsePromptSuggestion: (String) -> Unit,
) {
    val tokens = codexTokens()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 0.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = Color.Transparent,
            contentColor = tokens.foreground,
            shape = RoundedCornerShape(tokens.radiusXlDp.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 36.dp, bottom = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Let's build", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.SemiBold)
                Surface(
                    color = tokens.surface,
                    contentColor = tokens.foreground,
                    shape = RoundedCornerShape(999.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Workspace", fontWeight = FontWeight.SemiBold)
                        Text(
                            workspaceCaption,
                            color = tokens.foregroundMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.labelMedium,
                        )
                    }
                }
                Text(
                    "Use the selected workspace, choose Code or Plan below, then ask Codex to inspect, edit, run tools, or explain the project.",
                    modifier = Modifier.widthIn(max = 720.dp),
                    color = tokens.foregroundMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "STARTERS",
                color = tokens.foregroundMuted,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
            SuggestionCard(
                title = "Fix a bug",
                body = "Find the root cause, patch it, and run focused tests.",
                prompt = "Find the root cause of the most important bug in this workspace, patch it, and run focused tests.",
                modifier = Modifier.weight(1f),
                onClick = onUsePromptSuggestion,
            )
            SuggestionCard(
                title = "Explain code",
                body = "Map the relevant files and summarize the implementation.",
                prompt = "Explain the architecture of this workspace and identify the key files.",
                modifier = Modifier.weight(1f),
                onClick = onUsePromptSuggestion,
            )
            SuggestionCard(
                title = "Plan work",
                body = "Produce a concrete plan before changing the workspace.",
                prompt = "Plan the next implementation pass for this workspace with verification steps.",
                modifier = Modifier.weight(1f),
                onClick = onUsePromptSuggestion,
            )
        }
    }
}

@Composable
private fun SuggestionCard(
    title: String,
    body: String,
    prompt: String,
    modifier: Modifier = Modifier,
    onClick: (String) -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier.clickable { onClick(prompt) },
        color = tokens.surface,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusLgDp.dp),
    ) {
        Column(
            modifier = Modifier
                .border(1.dp, tokens.divider, RoundedCornerShape(tokens.radiusLgDp.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Surface(modifier = Modifier.size(24.dp), shape = RoundedCornerShape(8.dp), color = tokens.surfaceSubtle, contentColor = tokens.foregroundMuted) {
                Box(contentAlignment = Alignment.Center) {
                    CodexGlyph(codexIconVector(CodexIconName.Play))
                }
            }
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(body, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun TranscriptBubble(entry: TranscriptEntry) {
    val tokens = codexTokens()
    val tone = when (entry.kind) {
        TranscriptKind.User -> tokens.accentSoft
        TranscriptKind.Assistant -> tokens.surface
        TranscriptKind.Reasoning -> tokens.surfaceSubtle
        TranscriptKind.Plan -> tokens.surfaceSubtle
        TranscriptKind.Tool -> tokens.surfaceHover
        TranscriptKind.System -> tokens.surfaceSubtle
    }
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = if (entry.kind == TranscriptKind.Tool || entry.kind == TranscriptKind.Plan) tone else Color.Transparent,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(vertical = if (entry.kind == TranscriptKind.Tool || entry.kind == TranscriptKind.Plan) 10.dp else 4.dp, horizontal = if (entry.kind == TranscriptKind.Tool || entry.kind == TranscriptKind.Plan) 12.dp else 0.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(entry.title ?: when (entry.kind) {
                        TranscriptKind.User -> "You"
                        TranscriptKind.Assistant -> "Codex"
                        TranscriptKind.Reasoning -> "Reasoning"
                        TranscriptKind.Plan -> "Plan"
                        TranscriptKind.Tool -> "Tool trace"
                        TranscriptKind.System -> "System"
                    }, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Text(entry.kind.name.lowercase(), color = tokens.foregroundSoft, style = MaterialTheme.typography.labelSmall)
                }
                entry.status?.let { CodexPill(it) }
            }
            TranscriptEntryBody(entry)
        }
    }
}

@Composable
private fun TranscriptEntryBody(entry: TranscriptEntry) {
    val tokens = codexTokens()
    val body = entry.body.ifBlank { " " }
    when {
        entry.kind == TranscriptKind.Tool -> {
            Surface(color = tokens.surfaceSubtle, contentColor = tokens.foreground, shape = RoundedCornerShape(tokens.radiusMdDp.dp)) {
                Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        CodexPill("tool trace", tone = CodexPillTone.Accent)
                        entry.status?.let { CodexPill(it) }
                    }
                    CodexMarkdown(body)
                    if (entry.terminalEvents.isNotEmpty()) {
                        TranscriptTerminalBlock(entry.terminalEvents)
                    }
                    if (entry.diffLines.isNotEmpty()) {
                        TranscriptDiffBlock(entry)
                    }
                }
            }
        }

        else -> CodexMarkdown(body)
    }
}

@Composable
private fun TranscriptTerminalBlock(events: List<TerminalEvent>) {
    val tokens = codexTokens()
    Surface(
        color = tokens.surface,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Turn-scoped terminal", style = MaterialTheme.typography.labelSmall, color = tokens.foregroundMuted, fontWeight = FontWeight.SemiBold)
                if (events.size > 80) {
                    CodexPill("${events.size - 80} earlier")
                }
            }
            events.takeLast(80).forEach { event ->
                val prefix = when (event.stream) {
                    TerminalStream.Stdout -> "out"
                    TerminalStream.Stderr -> "err"
                    TerminalStream.System -> "sys"
                }
                val tone = when (event.stream) {
                    TerminalStream.Stdout -> CodexDiffTone.Context
                    TerminalStream.Stderr -> CodexDiffTone.Removed
                    TerminalStream.System -> CodexDiffTone.Meta
                }
                CodexDiffRow(prefix = prefix, content = event.text.trimEnd(), tone = tone)
            }
        }
    }
}

@Composable
private fun TranscriptDiffBlock(entry: TranscriptEntry) {
    val tokens = codexTokens()
    Surface(
        color = tokens.surface,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Structured diff", style = MaterialTheme.typography.labelSmall, color = tokens.foregroundMuted, fontWeight = FontWeight.SemiBold)
                if (entry.diffLines.size > 120) {
                    CodexPill("${entry.diffLines.size - 120} more")
                }
            }
            entry.diffLines.take(120).forEach { line ->
                CodexDiffRow(
                    prefix = line.prefix,
                    content = line.content,
                    tone = when (line.tone) {
                        GitDiffLineTone.Context -> CodexDiffTone.Context
                        GitDiffLineTone.Added -> CodexDiffTone.Added
                        GitDiffLineTone.Removed -> CodexDiffTone.Removed
                        GitDiffLineTone.Meta -> CodexDiffTone.Meta
                    },
                )
            }
        }
    }
}
