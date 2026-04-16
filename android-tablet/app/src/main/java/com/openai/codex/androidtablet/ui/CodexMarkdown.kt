package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codeTextStyle
import com.openai.codex.androidtablet.appearance.codexTokens

private sealed interface MarkdownBlock {
    data class Paragraph(val text: String) : MarkdownBlock
    data class Heading(val level: Int, val text: String) : MarkdownBlock
    data class ListItems(val ordered: Boolean, val items: List<String>) : MarkdownBlock
    data class Quote(val text: String) : MarkdownBlock
    data class Code(val language: String?, val body: String) : MarkdownBlock
}

@Composable
fun CodexMarkdown(
    value: String,
    modifier: Modifier = Modifier,
) {
    val blocks = remember(value) { parseMarkdownBlocks(value.ifBlank { " " }) }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        blocks.forEach { block ->
            when (block) {
                is MarkdownBlock.Paragraph -> MarkdownInline(block.text)
                is MarkdownBlock.Heading -> MarkdownHeading(block)
                is MarkdownBlock.ListItems -> MarkdownList(block)
                is MarkdownBlock.Quote -> MarkdownQuote(block.text)
                is MarkdownBlock.Code -> MarkdownCode(block)
            }
        }
    }
}

@Composable
private fun MarkdownHeading(block: MarkdownBlock.Heading) {
    val style = when (block.level) {
        1 -> MaterialTheme.typography.titleMedium
        2 -> MaterialTheme.typography.titleSmall
        else -> MaterialTheme.typography.labelLarge
    }
    MarkdownInline(block.text, fontWeight = FontWeight.SemiBold, style = style)
}

@Composable
private fun MarkdownList(block: MarkdownBlock.ListItems) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        block.items.forEachIndexed { index, item ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Text(
                    if (block.ordered) "${index + 1}." else "•",
                    color = codexTokens().foregroundMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
                MarkdownInline(item, modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun MarkdownQuote(text: String) {
    val tokens = codexTokens()
    Surface(
        color = tokens.surfaceSubtle,
        contentColor = tokens.foreground,
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(tokens.radiusMdDp.dp),
    ) {
        MarkdownInline(text, modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp))
    }
}

@Composable
private fun MarkdownCode(block: MarkdownBlock.Code) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        block.language?.takeIf { it.isNotBlank() }?.let {
            CodexPill(it, tone = CodexPillTone.Muted)
        }
        CodexCodeBlock(block.body)
    }
}

@Composable
private fun MarkdownInline(
    value: String,
    modifier: Modifier = Modifier,
    fontWeight: FontWeight? = null,
    style: androidx.compose.ui.text.TextStyle = MaterialTheme.typography.bodySmall,
) {
    val tokens = codexTokens()
    val codeStyle = codeTextStyle(style)
    Text(
        buildAnnotatedString {
            value.split('`').forEachIndexed { index, segment ->
                if (segment.isEmpty()) return@forEachIndexed
                if (index % 2 == 1) {
                    withStyle(
                        SpanStyle(
                            color = tokens.foreground,
                            background = tokens.surfaceSubtle,
                            fontFamily = codeStyle.fontFamily,
                            fontWeight = FontWeight.Medium,
                        ),
                    ) {
                        append(segment)
                    }
                } else {
                    appendStyledInline(segment)
                }
            }
        },
        modifier = modifier,
        style = style,
        fontWeight = fontWeight,
        color = tokens.foreground,
    )
}

private fun androidx.compose.ui.text.AnnotatedString.Builder.appendStyledInline(value: String) {
    val strongPattern = Regex("""\*\*(.+?)\*\*""")
    var cursor = 0
    strongPattern.findAll(value).forEach { match ->
        appendLinkStyled(value.substring(cursor, match.range.first))
        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) {
            appendLinkStyled(match.groupValues[1])
        }
        cursor = match.range.last + 1
    }
    appendLinkStyled(value.substring(cursor))
}

private fun androidx.compose.ui.text.AnnotatedString.Builder.appendLinkStyled(value: String) {
    val linkPattern = Regex("""\[([^\]]+)]\(([^)]+)\)""")
    var cursor = 0
    linkPattern.findAll(value).forEach { match ->
        append(value.substring(cursor, match.range.first))
        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) {
            append(match.groupValues[1])
        }
        append(" ↗")
        cursor = match.range.last + 1
    }
    append(value.substring(cursor))
}

private fun parseMarkdownBlocks(value: String): List<MarkdownBlock> {
    val lines = value.replace("\r\n", "\n").lines()
    val blocks = mutableListOf<MarkdownBlock>()
    val paragraph = mutableListOf<String>()
    var index = 0

    fun flushParagraph() {
        if (paragraph.isNotEmpty()) {
            blocks += MarkdownBlock.Paragraph(paragraph.joinToString("\n").trim())
            paragraph.clear()
        }
    }

    while (index < lines.size) {
        val line = lines[index]
        val trimmed = line.trim()
        when {
            trimmed.isBlank() -> {
                flushParagraph()
                index += 1
            }

            trimmed.startsWith("```") -> {
                flushParagraph()
                val language = trimmed.removePrefix("```").trim().ifBlank { null }
                index += 1
                val code = mutableListOf<String>()
                while (index < lines.size && !lines[index].trim().startsWith("```")) {
                    code += lines[index]
                    index += 1
                }
                if (index < lines.size) index += 1
                blocks += MarkdownBlock.Code(language, code.joinToString("\n"))
            }

            trimmed.startsWith("#") -> {
                flushParagraph()
                val level = trimmed.takeWhile { it == '#' }.length.coerceIn(1, 3)
                blocks += MarkdownBlock.Heading(level, trimmed.drop(level).trim())
                index += 1
            }

            trimmed.startsWith(">") -> {
                flushParagraph()
                val quote = mutableListOf<String>()
                while (index < lines.size && lines[index].trim().startsWith(">")) {
                    quote += lines[index].trim().removePrefix(">").trim()
                    index += 1
                }
                blocks += MarkdownBlock.Quote(quote.joinToString("\n"))
            }

            trimmed.startsWith("- ") || trimmed.startsWith("* ") -> {
                flushParagraph()
                val items = mutableListOf<String>()
                while (index < lines.size) {
                    val item = lines[index].trim()
                    if (!item.startsWith("- ") && !item.startsWith("* ")) break
                    items += item.drop(2).trim()
                    index += 1
                }
                blocks += MarkdownBlock.ListItems(ordered = false, items = items)
            }

            Regex("""^\d+\.\s+.*""").matches(trimmed) -> {
                flushParagraph()
                val items = mutableListOf<String>()
                while (index < lines.size) {
                    val item = lines[index].trim()
                    if (!Regex("""^\d+\.\s+.*""").matches(item)) break
                    items += item.substringAfter(".").trim()
                    index += 1
                }
                blocks += MarkdownBlock.ListItems(ordered = true, items = items)
            }

            trimmed.startsWith("diff --git ") -> {
                flushParagraph()
                blocks += MarkdownBlock.Code("diff", lines.drop(index).joinToString("\n"))
                index = lines.size
            }

            else -> {
                paragraph += line
                index += 1
            }
        }
    }
    flushParagraph()
    return blocks
}
