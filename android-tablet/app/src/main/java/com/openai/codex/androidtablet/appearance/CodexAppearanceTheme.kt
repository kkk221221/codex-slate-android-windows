package com.openai.codex.androidtablet.appearance

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val LocalCodexTokens = staticCompositionLocalOf {
    buildAppearanceTokens(createDefaultAppearanceSettings(), ResolvedAppearanceMode.LIGHT)
}

@Composable
fun CodexAppearanceTheme(
    settings: AppearanceSettings,
    content: @Composable () -> Unit,
) {
    val resolvedMode = resolveAppearanceMode(settings.mode, isSystemInDarkTheme())
    val tokens = buildAppearanceTokens(settings, resolvedMode)
    val typography = buildTypography(settings, tokens)
    CompositionLocalProvider(LocalCodexTokens provides tokens) {
        MaterialTheme(
            colorScheme = buildColorScheme(tokens),
            typography = typography,
            content = content,
        )
    }
}

fun buildColorScheme(tokens: AppearanceThemeTokens): ColorScheme = ColorScheme(
    primary = tokens.accent,
    onPrimary = tokens.accentText,
    primaryContainer = tokens.accentSoft,
    onPrimaryContainer = tokens.foreground,
    inversePrimary = tokens.accent,
    secondary = tokens.info,
    onSecondary = tokens.accentText,
    secondaryContainer = tokens.surfaceHover,
    onSecondaryContainer = tokens.foreground,
    tertiary = tokens.success,
    onTertiary = tokens.accentText,
    tertiaryContainer = tokens.surfaceElevated,
    onTertiaryContainer = tokens.foreground,
    background = tokens.appBackground,
    onBackground = tokens.foreground,
    surface = tokens.surface,
    onSurface = tokens.foreground,
    surfaceVariant = tokens.surfaceSubtle,
    onSurfaceVariant = tokens.foregroundMuted,
    surfaceTint = tokens.accent,
    inverseSurface = if (tokens.mode == ResolvedAppearanceMode.DARK) Color(0xFFEDE8E0) else Color(0xFF1F1A15),
    inverseOnSurface = if (tokens.mode == ResolvedAppearanceMode.DARK) Color(0xFF1F1A15) else Color(0xFFEDE8E0),
    error = tokens.danger,
    onError = Color.White,
    errorContainer = tokens.danger.copy(alpha = 0.18f),
    onErrorContainer = tokens.foreground,
    outline = tokens.border,
    outlineVariant = tokens.divider,
    scrim = tokens.overlay,
    surfaceBright = tokens.surfaceElevated,
    surfaceContainer = tokens.surfaceSubtle,
    surfaceContainerHigh = tokens.surfaceElevated,
    surfaceContainerHighest = tokens.surfaceHover,
    surfaceContainerLow = tokens.surface,
    surfaceContainerLowest = tokens.appBackground,
    surfaceDim = tokens.appBackgroundOverlay,
)

@Composable
@ReadOnlyComposable
fun codexTokens(): AppearanceThemeTokens = LocalCodexTokens.current

fun codeTextStyle(base: TextStyle): TextStyle = base.copy(fontFamily = FontFamily.Monospace)

private fun buildTypography(
    settings: AppearanceSettings,
    tokens: AppearanceThemeTokens,
): Typography {
    val uiFamily = mapFontFamily(settings.uiFontFamily, code = false)
    val codeFamily = mapFontFamily(settings.codeFontFamily, code = true)
    return Typography(
        headlineLarge = TextStyle(
            fontFamily = uiFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = (tokens.uiFontSizeSp + 10).coerceAtMost(30).sp,
        ),
        headlineMedium = TextStyle(
            fontFamily = uiFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = (tokens.uiFontSizeSp + 6).sp,
        ),
        titleLarge = TextStyle(
            fontFamily = uiFamily,
            fontWeight = FontWeight.Medium,
            fontSize = (tokens.uiFontSizeSp + 2).sp,
        ),
        titleMedium = TextStyle(
            fontFamily = uiFamily,
            fontWeight = FontWeight.Medium,
            fontSize = tokens.uiFontSize,
        ),
        bodyLarge = TextStyle(
            fontFamily = uiFamily,
            fontSize = tokens.uiFontSize,
        ),
        bodyMedium = TextStyle(
            fontFamily = uiFamily,
            fontSize = tokens.uiFontSize,
        ),
        bodySmall = TextStyle(
            fontFamily = uiFamily,
            fontSize = (tokens.uiFontSizeSp - 1).coerceAtLeast(11).sp,
        ),
        labelLarge = TextStyle(
            fontFamily = uiFamily,
            fontWeight = FontWeight.Medium,
            fontSize = tokens.uiFontSize,
        ),
        labelMedium = TextStyle(
            fontFamily = uiFamily,
            fontSize = (tokens.uiFontSizeSp - 1).coerceAtLeast(11).sp,
        ),
        labelSmall = TextStyle(
            fontFamily = uiFamily,
            fontSize = (tokens.uiFontSizeSp - 2).coerceAtLeast(10).sp,
        ),
        displaySmall = TextStyle(
            fontFamily = codeFamily,
            fontWeight = FontWeight.Medium,
            fontSize = tokens.codeFontSize,
        ),
    )
}

internal fun mapFontFamily(value: String, code: Boolean): FontFamily {
    val normalized = value.lowercase()
    return when {
        code -> FontFamily.Monospace
        "mono" in normalized -> FontFamily.Monospace
        "sans" in normalized -> FontFamily.SansSerif
        "serif" in normalized -> FontFamily.Serif
        else -> FontFamily.SansSerif
    }
}
