package com.openai.codex.androidtablet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.openai.codex.androidtablet.appearance.codeTextStyle
import com.openai.codex.androidtablet.appearance.codexTokens

enum class CodexPillTone {
    Neutral,
    Accent,
    Success,
    Warning,
    Danger,
    Muted,
}

enum class CodexDiffTone {
    Context,
    Added,
    Removed,
    Meta,
}

enum class CodexActionTone {
    Neutral,
    Primary,
    Danger,
}

@Composable
fun CodexCard(
    modifier: Modifier = Modifier,
    elevated: Boolean = false,
    content: @Composable () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier,
        color = if (elevated) tokens.surfaceElevated else tokens.surface,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusLgDp.dp),
        border = BorderStroke(1.dp, tokens.border),
        tonalElevation = if (elevated) 1.dp else 0.dp,
        shadowElevation = if (elevated) 1.dp else 0.dp,
        content = content,
    )
}

@Composable
fun CodexPill(
    text: String,
    modifier: Modifier = Modifier,
    tone: CodexPillTone = CodexPillTone.Neutral,
    selected: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val tokens = codexTokens()
    val background = when {
        selected -> tokens.accentSoft
        tone == CodexPillTone.Accent -> tokens.accentSoft
        tone == CodexPillTone.Success -> tokens.success.copy(alpha = 0.14f)
        tone == CodexPillTone.Warning -> tokens.warn.copy(alpha = 0.14f)
        tone == CodexPillTone.Danger -> tokens.danger.copy(alpha = 0.14f)
        tone == CodexPillTone.Muted -> Color.Transparent
        else -> tokens.surfaceSubtle
    }
    val foreground = when (tone) {
        CodexPillTone.Accent -> tokens.accent
        CodexPillTone.Success -> tokens.success
        CodexPillTone.Warning -> tokens.warn
        CodexPillTone.Danger -> tokens.danger
        else -> if (selected) tokens.foreground else tokens.foregroundMuted
    }
    Surface(
        modifier = if (onClick != null) modifier.clickable(onClick = onClick) else modifier,
        shape = RoundedCornerShape(999.dp),
        color = background,
        contentColor = foreground,
        border = if (tone == CodexPillTone.Muted || selected) BorderStroke(1.dp, if (selected) tokens.borderStrong else tokens.divider) else null,
    ) {
        Text(
            text = text,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun CodexToolbarButton(
    label: String,
    modifier: Modifier = Modifier,
    detail: String? = null,
    icon: ImageVector? = null,
    selected: Boolean = false,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        color = if (selected) tokens.accentSoft else tokens.surfaceSubtle,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = BorderStroke(1.dp, if (selected) tokens.borderStrong else tokens.divider),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            icon?.let { CodexGlyph(it, selected = selected) }
            Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            detail?.let {
                Text(it, maxLines = 1, overflow = TextOverflow.Ellipsis, color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
fun CodexGlyph(
    icon: ImageVector,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    contentDescription: String? = null,
) {
    val tokens = codexTokens()
    Icon(
        imageVector = icon,
        contentDescription = contentDescription,
        modifier = modifier.size(15.dp),
        tint = if (selected) tokens.accent else tokens.foregroundMuted,
    )
}

@Composable
fun CodexCompactButton(
    label: String,
    modifier: Modifier = Modifier,
    tone: CodexActionTone = CodexActionTone.Neutral,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val tokens = codexTokens()
    val background = when (tone) {
        CodexActionTone.Primary -> if (enabled) tokens.foreground else tokens.foreground.copy(alpha = 0.14f)
        CodexActionTone.Danger -> tokens.danger.copy(alpha = if (enabled) 0.12f else 0.06f)
        CodexActionTone.Neutral -> tokens.surfaceElevated
    }
    val foreground = when (tone) {
        CodexActionTone.Primary -> if (enabled) tokens.surfaceElevated else tokens.foregroundSoft
        CodexActionTone.Danger -> if (enabled) tokens.danger else tokens.foregroundSoft
        CodexActionTone.Neutral -> if (enabled) tokens.foreground else tokens.foregroundSoft
    }
    val border = when (tone) {
        CodexActionTone.Primary -> tokens.foreground.copy(alpha = if (enabled) 1f else 0.2f)
        CodexActionTone.Danger -> tokens.danger.copy(alpha = if (enabled) 0.42f else 0.16f)
        CodexActionTone.Neutral -> tokens.divider
    }
    Surface(
        modifier = modifier.clickable(enabled = enabled, onClick = onClick),
        color = background,
        contentColor = foreground,
        shape = RoundedCornerShape(999.dp),
        border = BorderStroke(1.dp, border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            icon?.let {
                Icon(imageVector = it, contentDescription = null, modifier = Modifier.size(14.dp), tint = foreground)
            }
            Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
fun CodexPaneHeader(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    actions: @Composable () -> Unit = {},
) {
    val tokens = codexTokens()
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            actions()
        }
    }
}

@Composable
fun CodexSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    meta: String? = null,
    count: Int? = null,
) {
    val tokens = codexTokens()
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = tokens.foregroundSoft)
            meta?.let { Text(it, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        count?.let { CodexPill(it.toString()) }
    }
}

@Composable
fun CodexSettingsRow(
    title: String,
    description: String,
    modifier: Modifier = Modifier,
    control: @Composable () -> Unit,
) {
    val tokens = codexTokens()
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, fontWeight = FontWeight.Medium)
            Text(description, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
        }
        Box(modifier = Modifier.widthIn(min = 180.dp, max = 360.dp), contentAlignment = Alignment.CenterEnd) {
            control()
        }
    }
}

@Composable
fun CodexActionRow(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    enabled: Boolean = true,
    onClick: (() -> Unit)? = null,
    leading: @Composable () -> Unit = {},
    trailing: @Composable () -> Unit = {},
) {
    val tokens = codexTokens()
    val clickAction = onClick
    Surface(
        modifier = if (clickAction != null) {
            modifier.fillMaxWidth().clickable(enabled = enabled, onClick = clickAction)
        } else {
            modifier.fillMaxWidth()
        },
        color = if (selected) tokens.sidebarHighlight else Color.Transparent,
        contentColor = if (enabled) tokens.foreground else tokens.foregroundSoft,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            leading()
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(subtitle, color = tokens.foregroundMuted, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            trailing()
        }
    }
}

@Composable
fun CodexCodeBlock(
    value: String,
    modifier: Modifier = Modifier,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = tokens.surfaceSubtle,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = BorderStroke(1.dp, tokens.divider),
    ) {
        Text(
            value,
            modifier = Modifier.fillMaxWidth().padding(10.dp),
            style = codeTextStyle(MaterialTheme.typography.bodySmall),
            color = tokens.foreground,
        )
    }
}

@Composable
fun CodexDiffRow(
    prefix: String,
    content: String,
    tone: CodexDiffTone,
    modifier: Modifier = Modifier,
    wrap: Boolean = true,
) {
    val tokens = codexTokens()
    val background = when (tone) {
        CodexDiffTone.Added -> tokens.success.copy(alpha = 0.12f)
        CodexDiffTone.Removed -> tokens.danger.copy(alpha = 0.10f)
        CodexDiffTone.Meta -> tokens.accentSoft
        CodexDiffTone.Context -> Color.Transparent
    }
    val prefixColor = when (tone) {
        CodexDiffTone.Added -> tokens.success
        CodexDiffTone.Removed -> tokens.danger
        CodexDiffTone.Meta -> tokens.accent
        CodexDiffTone.Context -> tokens.foregroundMuted
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(background)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(prefix, color = prefixColor, style = codeTextStyle(MaterialTheme.typography.bodySmall), fontWeight = FontWeight.SemiBold)
        Text(
            content,
            color = tokens.foreground,
            style = codeTextStyle(MaterialTheme.typography.bodySmall),
            maxLines = if (wrap) Int.MAX_VALUE else 1,
            overflow = if (wrap) TextOverflow.Clip else TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun <T> CodexSegmentedControl(
    options: List<Pair<T, String>>,
    selected: T,
    onSelected: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = codexTokens()
    Surface(color = tokens.surfaceSubtle, contentColor = tokens.foreground, shape = RoundedCornerShape(999.dp), modifier = modifier) {
        Row(modifier = Modifier.padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            options.forEach { (value, label) ->
                Surface(
                    modifier = Modifier.clickable { onSelected(value) },
                    color = if (selected == value) tokens.accentSoft else Color.Transparent,
                    contentColor = if (selected == value) tokens.foreground else tokens.foregroundMuted,
                    shape = RoundedCornerShape(999.dp),
                ) {
                    Text(label, modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp), style = MaterialTheme.typography.labelMedium, fontWeight = if (selected == value) FontWeight.SemiBold else FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
fun CodexInlineEmpty(message: String, modifier: Modifier = Modifier) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = tokens.surfaceSubtle,
        contentColor = tokens.foregroundMuted,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = BorderStroke(1.dp, tokens.divider),
    ) {
        Text(message, modifier = Modifier.padding(12.dp), style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun CodexInfoRow(label: String, value: String, modifier: Modifier = Modifier) {
    val tokens = codexTokens()
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = tokens.foregroundMuted)
        Text(value.ifBlank { "n/a" }, style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun CodexDivider() {
    HorizontalDivider(color = codexTokens().divider)
}
