package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.TerminalStream

@Composable
fun TerminalPane(
    state: TabletAppState,
    onStartTerminalSession: () -> Unit,
    onSendTerminalInput: (String) -> Unit,
    onStopTerminalSession: () -> Unit,
    onClearTerminal: () -> Unit,
    onRunThreadShellCommand: (String) -> Unit,
    onCleanBackgroundTerminals: () -> Unit,
) {
    val tokens = codexTokens()
    val terminal = state.terminal
    val canStartShell = state.connection.phase == ConnectionPhase.Ready && !terminal.running
    val canSendInput = terminal.running
    var terminalInput by rememberSaveable { mutableStateOf("pwd") }

    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        CodexCard {
            Column(
                modifier = Modifier.fillMaxWidth().padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CodexPaneHeader(
                    title = "Terminal session",
                    subtitle = "Persistent interactive shell owned by the Android runtime.",
                ) {
                    CodexPill(terminal.phase.name.lowercase())
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CodexInfoRow("Process", terminal.processId ?: "not started", modifier = Modifier.weight(1f))
                    CodexInfoRow("CWD", terminal.cwd ?: selectedWorkspaceCaption(state), modifier = Modifier.weight(1f))
                    CodexInfoRow("Size", "${terminal.cols}x${terminal.rows}", modifier = Modifier.weight(0.55f))
                }
                Text(
                    terminal.capability.reason ?: "Interactive shell is ready.",
                    color = tokens.foregroundMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
                terminal.lastError?.let { CodexInlineEmpty(it) }
            }
        }

        CodexCard {
            Column(
                modifier = Modifier.fillMaxWidth().padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Shell input", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        modifier = Modifier.weight(1f),
                        value = terminalInput,
                        onValueChange = { terminalInput = it },
                        singleLine = true,
                        label = { Text(if (terminal.running) "stdin" else "prepared command") },
                    )
                    CodexCompactButton(
                        label = if (terminal.running) "Send" else "Start",
                        tone = CodexActionTone.Primary,
                        enabled = if (terminal.running) terminalInput.isNotBlank() else canStartShell,
                        onClick = {
                            if (terminal.running) {
                                onSendTerminalInput(terminalInput)
                                terminalInput = ""
                            } else {
                                onStartTerminalSession()
                            }
                        },
                    )
                    CodexCompactButton(
                        label = "Stop",
                        tone = CodexActionTone.Danger,
                        enabled = canSendInput,
                        onClick = onStopTerminalSession,
                    )
                }
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CodexCompactButton("Clear", onClick = onClearTerminal)
                    CodexCompactButton(
                        label = "thread/shellCommand",
                        enabled = state.selectedThreadId != null && terminalInput.isNotBlank(),
                        onClick = { onRunThreadShellCommand(terminalInput) },
                    )
                    CodexCompactButton(
                        label = "Clean background terminals",
                        enabled = state.selectedThreadId != null,
                        onClick = onCleanBackgroundTerminals,
                    )
                }
            }
        }

        CodexCard(modifier = Modifier.weight(1f)) {
            Column(
                modifier = Modifier.fillMaxSize().padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CodexPaneHeader(
                    title = "Output",
                    subtitle = listOfNotNull(
                        terminal.exitCode?.let { "exit $it" },
                        terminal.decodeErrorSummary(),
                    ).ifEmpty { listOf("stdin/stdout/stderr stream buffer") }.joinToString(" 路 "),
                ) {
                    CodexPill(if (terminal.running) "running" else terminal.phase.name.lowercase())
                }
                CodexCodeBlock(
                    terminalOutputText(state),
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

private fun terminalOutputText(state: TabletAppState): String {
    val terminal = state.terminal
    return terminal.buffer.events.joinToString(separator = "") { event ->
        val prefix = when (event.stream) {
            TerminalStream.Stdout -> ""
            TerminalStream.Stderr -> "[stderr] "
            TerminalStream.System -> "[system] "
        }
        prefix + event.text + if (event.capReached) "\n[truncated]\n" else ""
    }.ifBlank {
        "No terminal output yet. Start the interactive shell, then send input such as `pwd`."
    }
}

private fun com.openai.codex.androidtablet.model.TerminalSessionState.decodeErrorSummary(): String? =
    buffer.decodeErrors.takeIf { it.isNotEmpty() }?.let { "${it.size} decode warning(s)" }
