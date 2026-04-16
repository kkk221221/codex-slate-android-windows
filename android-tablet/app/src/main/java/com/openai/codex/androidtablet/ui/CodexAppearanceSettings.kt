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
fun AppearanceSettingsPane(
    settings: AppearanceSettings,
    dirty: Boolean,
    onAppearanceDraftChanged: ((AppearanceSettings) -> AppearanceSettings) -> Unit,
    onSave: () -> Unit,
    onReset: () -> Unit,
) {
    val tokens = codexTokens()
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Surface(
            color = tokens.surface,
            contentColor = tokens.foreground,
            shape = RoundedCornerShape(tokens.radiusXlDp.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, tokens.border, RoundedCornerShape(tokens.radiusXlDp.dp))
                    .padding(20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Appearance", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                    Text(
                        "One token set controls shell chrome, cards, composer, settings, and right-pane surfaces.",
                        color = tokens.foregroundMuted,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        CodexPill("mode ${settings.mode.name.lowercase()}")
                        CodexPill("ui ${settings.uiFontSize}sp")
                        CodexPill("code ${settings.codeFontSize}sp")
                        CodexPill("contrast ${settings.contrast}")
                    }
                }
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    AppearanceModeSelector(settings.mode) { mode ->
                        onAppearanceDraftChanged { it.copy(mode = mode) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CodexCompactButton(label = "Reset", enabled = dirty, onClick = onReset)
                        CodexCompactButton(
                            label = if (dirty) "Save appearance" else "Saved",
                            enabled = dirty,
                            tone = CodexActionTone.Primary,
                            onClick = onSave,
                        )
                    }
                }
            }
        }

        AppearancePreview(settings)

        Surface(
            color = tokens.surface,
            contentColor = tokens.foreground,
            shape = RoundedCornerShape(tokens.radiusXlDp.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, tokens.border, RoundedCornerShape(tokens.radiusXlDp.dp)),
            ) {
                AppearanceSectionTitle("Light theme", "Palette used when light mode is active or system resolves to light.")
                AppearanceColorRow("Accent", "Primary action and selected row color.", settings.lightPalette.accentColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(lightPalette = current.lightPalette.copy(accentColor = value)) }
                }
                AppearanceColorRow("Background", "Window and low-elevation app base.", settings.lightPalette.backgroundColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(lightPalette = current.lightPalette.copy(backgroundColor = value)) }
                }
                AppearanceColorRow("Foreground", "Primary text and icon color.", settings.lightPalette.foregroundColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(lightPalette = current.lightPalette.copy(foregroundColor = value)) }
                }
                HorizontalDivider(color = tokens.divider)
                AppearanceSectionTitle("Dark theme", "Palette used when dark mode is active or system resolves to dark.")
                AppearanceColorRow("Accent", "Primary action and selected row color.", settings.darkPalette.accentColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(darkPalette = current.darkPalette.copy(accentColor = value)) }
                }
                AppearanceColorRow("Background", "Window and low-elevation app base.", settings.darkPalette.backgroundColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(darkPalette = current.darkPalette.copy(backgroundColor = value)) }
                }
                AppearanceColorRow("Foreground", "Primary text and icon color.", settings.darkPalette.foregroundColor) { value ->
                    onAppearanceDraftChanged { current -> current.copy(darkPalette = current.darkPalette.copy(foregroundColor = value)) }
                }
                HorizontalDivider(color = tokens.divider)
                AppearanceSectionTitle("Typography and density", "Applied through the root appearance theme, not per-page overrides.")
                AppearanceTextRow("UI font family", "Interface font used across shell, settings, and cards.", settings.uiFontFamily) { value ->
                    onAppearanceDraftChanged { it.copy(uiFontFamily = value) }
                }
                AppearanceTextRow("Code font family", "Monospaced font used for code and diffs.", settings.codeFontFamily) { value ->
                    onAppearanceDraftChanged { it.copy(codeFontFamily = value) }
                }
                AppearanceSliderRow("UI font size", "Base interface size.", settings.uiFontSize.toFloat(), 13f..19f, "sp") { value ->
                    onAppearanceDraftChanged { it.copy(uiFontSize = value.toInt()) }
                }
                AppearanceSliderRow("Code font size", "Base code and diff size.", settings.codeFontSize.toFloat(), 12f..17f, "sp") { value ->
                    onAppearanceDraftChanged { it.copy(codeFontSize = value.toInt()) }
                }
                AppearanceSliderRow("Contrast", "Controls surface separation and border strength.", settings.contrast.toFloat(), 20f..90f, "") { value ->
                    onAppearanceDraftChanged { it.copy(contrast = value.toInt()) }
                }
                AppearanceToggleRow("Translucent sidebar", "Blend the left rail into the shell instead of using a flat opaque fill.", settings.translucentSidebar) { checked ->
                    onAppearanceDraftChanged { it.copy(translucentSidebar = checked) }
                }
            }
        }
    }
}

@Composable
private fun AppearanceModeSelector(
    mode: AppearanceMode,
    onModeSelected: (AppearanceMode) -> Unit,
) {
    val tokens = codexTokens()
    Surface(color = tokens.surfaceSubtle, contentColor = tokens.foreground, shape = RoundedCornerShape(999.dp)) {
        Row(modifier = Modifier.padding(5.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            AppearanceSegment("Light", mode == AppearanceMode.LIGHT) { onModeSelected(AppearanceMode.LIGHT) }
            AppearanceSegment("Dark", mode == AppearanceMode.DARK) { onModeSelected(AppearanceMode.DARK) }
            AppearanceSegment("System", mode == AppearanceMode.SYSTEM) { onModeSelected(AppearanceMode.SYSTEM) }
        }
    }
}

@Composable
private fun AppearanceSegment(label: String, selected: Boolean, onClick: () -> Unit) {
    val tokens = codexTokens()
    Surface(
        modifier = Modifier.clickable(onClick = onClick),
        color = if (selected) tokens.accentSoft else Color.Transparent,
        contentColor = if (selected) tokens.foreground else tokens.foregroundMuted,
        shape = RoundedCornerShape(999.dp),
    ) {
        Text(label, modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp), style = MaterialTheme.typography.labelMedium, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium)
    }
}

@Composable
private fun AppearanceSectionTitle(title: String, subtitle: String) {
    val tokens = codexTokens()
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Text(subtitle, color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun AppearanceRowShell(
    title: String,
    description: String,
    control: @Composable () -> Unit,
) {
    CodexSettingsRow(title = title, description = description, control = control)
}

@Composable
private fun AppearanceColorRow(title: String, description: String, value: String, onValueChange: (String) -> Unit) {
    AppearanceRowShell(title, description) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            ColorSwatch(value, "")
            AppearanceTextInput(value = value, onValueChange = onValueChange, modifier = Modifier.width(220.dp))
        }
    }
}

@Composable
private fun AppearanceTextRow(title: String, description: String, value: String, onValueChange: (String) -> Unit) {
    AppearanceRowShell(title, description) {
        AppearanceTextInput(value = value, onValueChange = onValueChange, modifier = Modifier.width(360.dp))
    }
}

@Composable
private fun AppearanceTextInput(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = codexTokens()
    Surface(
        modifier = modifier.height(36.dp),
        color = tokens.surfaceElevated,
        contentColor = tokens.foreground,
        shape = RoundedCornerShape(tokens.radiusMdDp.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, tokens.divider),
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
            textStyle = MaterialTheme.typography.bodySmall.copy(color = tokens.foreground),
        )
    }
}

@Composable
private fun AppearanceSliderRow(
    title: String,
    description: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    unit: String,
    onValueChange: (Float) -> Unit,
) {
    AppearanceRowShell(title, description) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            androidx.compose.material3.Slider(value = value, onValueChange = onValueChange, valueRange = range, modifier = Modifier.width(220.dp))
            Surface(color = codexTokens().surfaceSubtle, shape = RoundedCornerShape(12.dp)) {
                Text("${value.toInt()} $unit".trim(), modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@Composable
private fun AppearanceToggleRow(title: String, description: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    AppearanceRowShell(title, description) {
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}


@Composable
private fun AppearancePreview(settings: AppearanceSettings) {
    val tokens = codexTokens()
    Card(colors = CardDefaults.cardColors(containerColor = tokens.surfaceElevated, contentColor = tokens.foreground)) {
        Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("Preview", fontWeight = FontWeight.SemiBold)
                    Text("${settings.uiFontFamily} / ${settings.uiFontSize}sp", color = tokens.foregroundMuted, style = MaterialTheme.typography.bodySmall)
                }
                CodexPill(settings.mode.name.lowercase())
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ColorSwatch(settings.lightPalette.accentColor, "Light")
                ColorSwatch(settings.darkPalette.accentColor, "Dark")
                CodexPill("contrast ${settings.contrast}")
            }
            CodexCodeBlock("val theme = CodexTheme(accent = \"${settings.lightPalette.accentColor}\")")
        }
    }
}

@Composable
private fun ColorSwatch(value: String, label: String) {
    val parsed = runCatching { Color(android.graphics.Color.parseColor(value)) }.getOrDefault(Color.Transparent)
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(16.dp)
                .background(parsed, RoundedCornerShape(8.dp))
                .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(8.dp)),
        )
        Text(label, style = MaterialTheme.typography.labelSmall)
    }
}
