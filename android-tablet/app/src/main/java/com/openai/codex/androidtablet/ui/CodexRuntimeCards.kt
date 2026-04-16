package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codexTokens
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.UserInputPrompt
import com.openai.codex.androidtablet.model.UserInputPromptKind
import com.openai.codex.androidtablet.model.UserInputQuestion
import kotlinx.serialization.json.JsonElement

@Composable
fun ApprovalCard(
    prompt: ApprovalPrompt,
    onDecision: (JsonElement) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = codexTokens()
    val approvalKind = when (prompt.method) {
        "item/commandExecution/requestApproval" -> "command"
        "item/fileChange/requestApproval" -> "file change"
        "item/permissions/requestApproval" -> "permissions"
        else -> "approval"
    }
    Surface(
        modifier = modifier,
        color = tokens.surfaceElevated,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.border),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(prompt.title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Text("Execution is paused until this ${approvalKind} request is resolved.", color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CodexPill(approvalKind, tone = if (approvalKind == "command") CodexPillTone.Warning else CodexPillTone.Accent)
                    CodexPill(prompt.turnId ?: "turn")
                }
            }
            when (approvalKind) {
                "command" -> CodexCodeBlock(prompt.body)
                "file change" -> {
                    Surface(color = tokens.accentSoft, contentColor = tokens.foreground, shape = RoundedCornerShape(tokens.radiusMdDp.dp)) {
                        Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Grant root / patch boundary", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelMedium)
                            Text(prompt.body, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                "permissions" -> CodexCodeBlock(prompt.body)
                else -> Text(prompt.body, color = tokens.foregroundMuted)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                prompt.decisions.forEach { option ->
                    val strong = option.label.contains("Approve", ignoreCase = true) || option.label.contains("Allow", ignoreCase = true)
                    CodexCompactButton(
                        label = option.label,
                        tone = if (strong) CodexActionTone.Primary else CodexActionTone.Neutral,
                        onClick = { onDecision(option.payload) },
                    )
                }
            }
        }
    }
}


@Composable
fun UserInputPromptCard(
    prompt: UserInputPrompt,
    onSubmit: (Map<String, List<String>>) -> Unit,
    modifier: Modifier = Modifier,
) {
    var answers by remember(prompt.requestId) {
        mutableStateOf(prompt.questions.associate { it.id to it.defaultValues })
    }
    var validationErrors by remember(prompt.requestId) {
        mutableStateOf(emptyMap<String, String>())
    }
    val tokens = codexTokens()
    CodexCard(modifier = modifier, elevated = true) {
        Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(prompt.title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        prompt.description ?: when (prompt.kind) {
                            UserInputPromptKind.ToolRequest -> "Free composer input is locked until this request_user_input card is submitted."
                            UserInputPromptKind.McpElicitationForm -> "An MCP server is requesting structured input. Submitting accepts the elicitation."
                            UserInputPromptKind.McpElicitationUrl -> "An MCP server is requesting that Android open or acknowledge a URL."
                        },
                        color = tokens.foregroundMuted,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CodexPill(
                        prompt.itemId ?: when (prompt.kind) {
                            UserInputPromptKind.ToolRequest -> "tool input"
                            UserInputPromptKind.McpElicitationForm -> "mcp form"
                            UserInputPromptKind.McpElicitationUrl -> "mcp url"
                        },
                        tone = CodexPillTone.Accent,
                    )
                    CodexPill(prompt.turnId ?: "turn")
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                prompt.questions.forEach { question ->
                    Surface(color = tokens.surface, contentColor = tokens.foreground, shape = RoundedCornerShape(tokens.radiusMdDp.dp)) {
                        Column(modifier = Modifier.fillMaxWidth().border(1.dp, tokens.divider, RoundedCornerShape(tokens.radiusMdDp.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text(question.header, fontWeight = FontWeight.SemiBold)
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (question.allowsMultiple) CodexPill("multi-select", tone = CodexPillTone.Accent)
                                    if (question.isOther) CodexPill("Other", tone = CodexPillTone.Muted)
                                    if (question.isSecret) CodexPill("secret", tone = CodexPillTone.Warning)
                                    if (question.required) CodexPill("required", tone = CodexPillTone.Warning)
                                }
                            }
                            Text(question.question, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                            if (question.validationHints.isNotEmpty()) {
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    question.validationHints.forEach { hint ->
                                        CodexPill(hint, tone = CodexPillTone.Muted)
                                    }
                                }
                            }
                            validationErrors[question.id]?.let { error ->
                                Text(error, color = tokens.danger, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
                            }
                            if (question.options.isNotEmpty()) {
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    question.options.forEach { option ->
                                        val selectedValues = answers[question.id].orEmpty()
                                        CodexPill(
                                            text = option.label,
                                            selected = option.value in selectedValues,
                                            onClick = {
                                                validationErrors = validationErrors - question.id
                                                answers = answers.toMutableMap().apply {
                                                    put(
                                                        question.id,
                                                        if (question.allowsMultiple) {
                                                            if (option.value in selectedValues) {
                                                                selectedValues - option.value
                                                            } else {
                                                                selectedValues + option.value
                                                            }
                                                        } else {
                                                            listOf(option.value)
                                                        },
                                                    )
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                            if (question.options.isEmpty() || question.isOther) {
                                RuntimeTextField(
                                    value = answers[question.id].orEmpty().joinToString("\n"),
                                    onValueChange = { value ->
                                        validationErrors = validationErrors - question.id
                                        answers = answers.toMutableMap().apply {
                                            put(question.id, listOf(value).filter { it.isNotBlank() })
                                        }
                                    },
                                    singleLine = !question.isOther,
                                    keyboardOptions = KeyboardOptions(keyboardType = if (question.isSecret) KeyboardType.Password else KeyboardType.Text),
                                    visualTransformation = if (question.isSecret) PasswordVisualTransformation() else VisualTransformation.None,
                                )
                            }
                        }
                    }
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                CodexCompactButton(label = "Clear", onClick = { answers = prompt.questions.associate { it.id to emptyList() } })
                Spacer(Modifier.width(8.dp))
                CodexCompactButton(
                    label = "Submit input",
                    tone = CodexActionTone.Primary,
                    onClick = {
                        val errors = validatePromptAnswers(prompt, answers)
                        validationErrors = errors
                        if (errors.isEmpty()) {
                            onSubmit(answers.mapValues { (_, values) -> values.filter { it.isNotBlank() } })
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun RuntimeTextField(
    value: String,
    onValueChange: (String) -> Unit,
    singleLine: Boolean,
    keyboardOptions: KeyboardOptions,
    visualTransformation: VisualTransformation,
) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = tokens.surfaceElevated,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier
                .fillMaxWidth()
                .height(if (singleLine) 34.dp else 58.dp)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            singleLine = singleLine,
            keyboardOptions = keyboardOptions,
            visualTransformation = visualTransformation,
            textStyle = MaterialTheme.typography.bodySmall.copy(color = tokens.foreground),
        )
    }
}

private fun validatePromptAnswers(
    prompt: UserInputPrompt,
    answers: Map<String, List<String>>,
): Map<String, String> = buildMap {
    prompt.questions.forEach { question ->
        val values = answers[question.id].orEmpty().map { it.trim() }.filter { it.isNotBlank() }
        validateQuestionAnswer(question, values)?.let { error -> put(question.id, error) }
    }
}

private fun validateQuestionAnswer(question: UserInputQuestion, values: List<String>): String? {
    if (question.required && values.isEmpty()) {
        return "This field is required."
    }
    question.minValues?.let { min ->
        if (values.size < min) return "Select at least $min value${if (min == 1) "" else "s"}."
    }
    question.maxValues?.let { max ->
        if (values.size > max) return "Select at most $max value${if (max == 1) "" else "s"}."
    }
    question.minLength?.let { min ->
        if (values.any { it.length < min }) return "Enter at least $min characters."
    }
    question.maxLength?.let { max ->
        if (values.any { it.length > max }) return "Enter at most $max characters."
    }
    return when (question.format) {
        "uri" -> values.firstOrNull { !looksLikeUri(it) }?.let { "Enter a valid URI." }
        "email" -> values.firstOrNull { "@" !in it || "." !in it.substringAfter("@", "") }?.let { "Enter a valid email address." }
        else -> null
    }
}

private fun looksLikeUri(value: String): Boolean =
    value.startsWith("http://", ignoreCase = true) ||
        value.startsWith("https://", ignoreCase = true) ||
        Regex("^[A-Za-z][A-Za-z0-9+.-]*:").containsMatchIn(value)
