package com.openai.codex.androidtablet.appearance

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.absoluteValue
import kotlinx.serialization.Serializable

const val DEFAULT_ENDPOINT_URL = "ws://10.0.2.2:8765"

@Serializable
enum class AppearanceMode {
    LIGHT,
    DARK,
    SYSTEM,
}

enum class ResolvedAppearanceMode {
    LIGHT,
    DARK,
}

@Serializable
data class AppearancePalette(
    val accentColor: String,
    val backgroundColor: String,
    val foregroundColor: String,
)

@Serializable
data class AppearanceSettings(
    val mode: AppearanceMode = AppearanceMode.SYSTEM,
    val lightPalette: AppearancePalette = DEFAULT_LIGHT_PALETTE,
    val darkPalette: AppearancePalette = DEFAULT_DARK_PALETTE,
    val uiFontFamily: String = DEFAULT_UI_FONT_FAMILY,
    val codeFontFamily: String = DEFAULT_CODE_FONT_FAMILY,
    val uiFontSize: Int = 13,
    val codeFontSize: Int = 13,
    val contrast: Int = 45,
    val translucentSidebar: Boolean = false,
)

data class AppearanceThemeTokens(
    val mode: ResolvedAppearanceMode,
    val accent: Color,
    val accentSoft: Color,
    val accentText: Color,
    val appBackground: Color,
    val appBackgroundOverlay: Color,
    val sidebarBackground: Color,
    val sidebarSolidBackground: Color,
    val sidebarHighlight: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val surfaceSubtle: Color,
    val surfaceHover: Color,
    val overlay: Color,
    val foreground: Color,
    val foregroundMuted: Color,
    val foregroundSoft: Color,
    val border: Color,
    val borderStrong: Color,
    val divider: Color,
    val focusRing: Color,
    val danger: Color,
    val warn: Color,
    val success: Color,
    val info: Color,
    val uiFontSizeSp: Int,
    val codeFontSizeSp: Int,
    val contentSurfaceRadiusDp: Int,
    val radiusSmDp: Int,
    val radiusMdDp: Int,
    val radiusLgDp: Int,
    val radiusXlDp: Int,
    val sidebarTranslucent: Boolean,
)

private val DEFAULT_LIGHT_PALETTE = AppearancePalette(
    accentColor = "#0A6BFF",
    backgroundColor = "#FFFFFF",
    foregroundColor = "#111111",
)

private val DEFAULT_DARK_PALETTE = AppearancePalette(
    accentColor = "#7cb1a4",
    backgroundColor = "#171613",
    foregroundColor = "#f3eee6",
)

private const val DEFAULT_UI_FONT_FAMILY =
    "\"Segoe UI Variable Text\", \"Inter\", \"SF Pro Text\", \"Helvetica Neue\", system-ui, sans-serif"
private const val DEFAULT_CODE_FONT_FAMILY =
    "\"Cascadia Code\", \"Iosevka Fixed\", \"SFMono-Regular\", Consolas, \"Liberation Mono\", monospace"

fun createDefaultAppearanceSettings(): AppearanceSettings = AppearanceSettings()

fun resolveAppearanceMode(
    mode: AppearanceMode,
    systemDark: Boolean,
): ResolvedAppearanceMode = when (mode) {
    AppearanceMode.LIGHT -> ResolvedAppearanceMode.LIGHT
    AppearanceMode.DARK -> ResolvedAppearanceMode.DARK
    AppearanceMode.SYSTEM -> if (systemDark) ResolvedAppearanceMode.DARK else ResolvedAppearanceMode.LIGHT
}

fun normalizeAppearanceSettings(value: AppearanceSettings): AppearanceSettings = AppearanceSettings(
    mode = value.mode,
    lightPalette = normalizeAppearancePalette(value.lightPalette, DEFAULT_LIGHT_PALETTE),
    darkPalette = normalizeAppearancePalette(value.darkPalette, DEFAULT_DARK_PALETTE),
    uiFontFamily = normalizeString(value.uiFontFamily, DEFAULT_UI_FONT_FAMILY),
    codeFontFamily = normalizeString(value.codeFontFamily, DEFAULT_CODE_FONT_FAMILY),
    uiFontSize = clampRounded(value.uiFontSize, 13, 19),
    codeFontSize = clampRounded(value.codeFontSize, 12, 17),
    contrast = clampRounded(value.contrast, 20, 90),
    translucentSidebar = value.translucentSidebar,
)

fun buildAppearanceTokens(
    settings: AppearanceSettings,
    resolvedMode: ResolvedAppearanceMode,
): AppearanceThemeTokens {
    val normalized = normalizeAppearanceSettings(settings)
    val palette = if (resolvedMode == ResolvedAppearanceMode.DARK) normalized.darkPalette else normalized.lightPalette
    val accent = parseColor(palette.accentColor)
    val background = parseColor(palette.backgroundColor)
    val foreground = parseColor(palette.foregroundColor)
    val contrastRatio = normalized.contrast / 100f
    val isLight = resolvedMode == ResolvedAppearanceMode.LIGHT
    val surface = if (isLight) background else mix(background, foreground, 0.08f + contrastRatio * 0.07f)
    val surfaceElevated = if (isLight) Color(0xFFFFFFFF) else mix(surface, foreground, 0.10f)
    val surfaceSubtle = if (isLight) Color(0xFFF6F6F7) else mix(background, surface, 0.38f)
    val sidebarBase = if (isLight) Color(0xFFF6F6F7) else mix(background, foreground, 0.06f)
    val sidebarBackground = if (normalized.translucentSidebar) sidebarBase.copy(alpha = if (isLight) 0.92f else 0.78f) else sidebarBase
    val divider = if (isLight) Color(0xFFEAEAEA) else mix(background, foreground, 0.22f)
    val borderStrong = if (isLight) Color(0xFFD1D5DB) else mix(background, foreground, 0.30f)
    val accentText = pickOnColor(accent, Color(0xFFFFFFFF), Color(0xFF111111))
    return AppearanceThemeTokens(
        mode = resolvedMode,
        accent = accent,
        accentSoft = if (isLight) Color(0xFFE0E9FB) else accent.copy(alpha = 0.22f),
        accentText = accentText,
        appBackground = background,
        appBackgroundOverlay = if (isLight) Color(0xFFFAFAFA) else mix(background, foreground, 0.06f),
        sidebarBackground = sidebarBackground,
        sidebarSolidBackground = sidebarBase,
        sidebarHighlight = if (isLight) Color(0xFFE0E9FB) else accent.copy(alpha = 0.18f),
        surface = surface,
        surfaceElevated = surfaceElevated,
        surfaceSubtle = surfaceSubtle,
        surfaceHover = if (isLight) Color(0xFFF3F4F6) else mix(surfaceElevated, accent, 0.08f),
        overlay = Color.Black.copy(alpha = if (isLight) 0.18f else 0.36f),
        foreground = foreground,
        foregroundMuted = if (isLight) Color(0xFF555555) else foreground.copy(alpha = 0.72f),
        foregroundSoft = if (isLight) Color(0xFF888888) else foreground.copy(alpha = 0.54f),
        border = if (isLight) Color(0xFFEAEBF0) else divider,
        borderStrong = borderStrong,
        divider = divider.copy(alpha = 0.92f),
        focusRing = accent.copy(alpha = 0.55f),
        danger = if (isLight) Color(0xFFEF4444) else Color(0xFFCD5C5C),
        warn = if (isLight) Color(0xFFD97706) else Color(0xFFD08D4E),
        success = if (isLight) Color(0xFF10B981) else Color(0xFF5F9A72),
        info = if (isLight) Color(0xFF0A6BFF) else Color(0xFF5D87C0),
        uiFontSizeSp = normalized.uiFontSize,
        codeFontSizeSp = normalized.codeFontSize,
        contentSurfaceRadiusDp = 16,
        radiusSmDp = 6,
        radiusMdDp = 8,
        radiusLgDp = 12,
        radiusXlDp = 16,
        sidebarTranslucent = normalized.translucentSidebar,
    )
}

fun sanitizeWorkspaceName(input: String): String {
    val cleaned = input.trim()
        .replace(Regex("[^a-zA-Z0-9._ -]+"), "-")
        .replace(Regex("\\s+"), "-")
        .trim('-')
    if (cleaned.isNotBlank()) {
        return cleaned.take(48)
    }
    return "workspace-${input.hashCode().absoluteValue}"
}

private fun normalizeAppearancePalette(
    value: AppearancePalette,
    fallback: AppearancePalette,
): AppearancePalette = AppearancePalette(
    accentColor = normalizeHexColor(value.accentColor, fallback.accentColor),
    backgroundColor = normalizeHexColor(value.backgroundColor, fallback.backgroundColor),
    foregroundColor = normalizeHexColor(value.foregroundColor, fallback.foregroundColor),
)

private fun normalizeString(value: String, fallback: String): String {
    val trimmed = value.trim()
    return if (trimmed.isNotEmpty()) trimmed else fallback
}

private fun clampRounded(value: Int, min: Int, max: Int): Int = value.coerceIn(min, max)

fun normalizeHexColor(value: String, fallback: String): String {
    val trimmed = value.trim().lowercase()
    val match = Regex("^#?([0-9a-f]{3}|[0-9a-f]{6})$").matchEntire(trimmed) ?: return fallback.lowercase()
    val hex = match.groupValues[1]
    return if (hex.length == 3) {
        "#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}"
    } else {
        "#$hex"
    }
}

private fun parseColor(hex: String): Color {
    val normalized = normalizeHexColor(hex, "#000000").removePrefix("#")
    val red = normalized.substring(0, 2).toInt(16) / 255f
    val green = normalized.substring(2, 4).toInt(16) / 255f
    val blue = normalized.substring(4, 6).toInt(16) / 255f
    return Color(red = red, green = green, blue = blue, alpha = 1f)
}

private fun mix(left: Color, right: Color, ratio: Float): Color {
    val amount = ratio.coerceIn(0f, 1f)
    return Color(
        red = left.red + (right.red - left.red) * amount,
        green = left.green + (right.green - left.green) * amount,
        blue = left.blue + (right.blue - left.blue) * amount,
        alpha = left.alpha + (right.alpha - left.alpha) * amount,
    )
}

private fun pickOnColor(color: Color, light: Color, dark: Color): Color {
    val luminance = color.red * 0.2126f + color.green * 0.7152f + color.blue * 0.0722f
    return if (luminance > 0.42f) dark else light
}

val AppearanceThemeTokens.uiFontSize get() = uiFontSizeSp.sp
val AppearanceThemeTokens.codeFontSize get() = codeFontSizeSp.sp
val AppearanceThemeTokens.radiusSm get() = radiusSmDp.dp
val AppearanceThemeTokens.radiusMd get() = radiusMdDp.dp
val AppearanceThemeTokens.radiusLg get() = radiusLgDp.dp
val AppearanceThemeTokens.radiusXl get() = radiusXlDp.dp
val AppearanceThemeTokens.contentSurfaceRadius get() = contentSurfaceRadiusDp.dp
