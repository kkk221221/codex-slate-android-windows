package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.UserInputPrompt
import kotlinx.serialization.json.JsonElement

@Composable
fun SessionPane(
    modifier: Modifier,
    state: TabletAppState,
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
    onStartNewThread: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenBrowser: () -> Unit,
    onOpenGit: () -> Unit,
    onOpenTerminal: () -> Unit,
    onApprovalDecision: (ApprovalPrompt, JsonElement) -> Unit,
    onUserInputSubmit: (UserInputPrompt, Map<String, List<String>>) -> Unit,
) {
    val tokens = codexTokens()
    Column(
        modifier = modifier
            .fillMaxHeight(),
        verticalArrangement = Arrangement.spacedBy(0.dp),
    ) {
        SessionToolbar(
            state = state,
            onStartNewThread = onStartNewThread,
            onOpenBrowser = onOpenBrowser,
            onOpenGit = onOpenGit,
            onOpenTerminal = onOpenTerminal,
            onOpenSettings = onOpenSettings,
        )

        RuntimeStrip(state = state)

        state.turnPlanExplanation?.let { explanation ->
            Card(colors = CardDefaults.cardColors(containerColor = tokens.surfaceSubtle, contentColor = tokens.foreground)) {
                Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 40.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Plan", fontWeight = FontWeight.SemiBold)
                    Text(explanation)
                    state.turnPlanSteps.forEachIndexed { index, step ->
                        Text("${index + 1}. $step", color = tokens.foregroundMuted)
                    }
                }
            }
        }

        if (state.pendingApprovals.isNotEmpty()) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.pendingApprovals.forEach { prompt ->
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        ApprovalCard(
                            prompt = prompt,
                            modifier = Modifier.widthIn(max = 600.dp),
                            onDecision = { decision ->
                                onApprovalDecision(prompt, decision)
                            },
                        )
                    }
                }
            }
        }

        if (state.pendingUserInput.isNotEmpty()) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.pendingUserInput.forEach { prompt ->
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        UserInputPromptCard(
                            prompt = prompt,
                            modifier = Modifier.widthIn(max = 800.dp),
                            onSubmit = { answers ->
                                onUserInputSubmit(prompt, answers)
                            },
                        )
                    }
                }
            }
        }

        TranscriptCard(
            modifier = Modifier.weight(1f),
            selectedThreadId = state.selectedThreadId,
            transcript = state.transcript,
            liveAssistantText = state.liveAssistantText,
            liveReasoningText = state.liveReasoningText,
            notices = state.notices,
            workspaceCaption = selectedWorkspaceCaption(state),
            onUsePromptSuggestion = onComposerChanged,
        )

        ComposerBar(
            modifier = Modifier.fillMaxWidth(),
            value = state.composerText,
            state = state,
            runningTurn = state.runningTurn,
            onValueChange = onComposerChanged,
            onModeChanged = onComposerModeChanged,
            onModelChanged = onComposerModelChanged,
            onEffortChanged = onComposerEffortChanged,
            onPermissionChanged = onComposerPermissionChanged,
            onFileSearchStart = onFileSearchStart,
            onFileSearchChanged = onFileSearchChanged,
            onFileSearchStop = onFileSearchStop,
            onAttachFileSearchResult = onAttachFileSearchResult,
            onAttachSkill = onAttachSkill,
            onAttachImageUrl = onAttachImageUrl,
            onRemoveComposerAttachment = onRemoveComposerAttachment,
            onSend = onSendMessage,
            onInterrupt = onInterruptTurn,
        )
    }
}


fun selectedWorkspaceCaption(state: TabletAppState): String =
    state.workspace.items.firstOrNull { it.id == state.workspace.selectedWorkspaceId }?.absolutePath
        ?: state.workspace.items.firstOrNull()?.absolutePath
        ?: state.workspace.workspacesRoot
