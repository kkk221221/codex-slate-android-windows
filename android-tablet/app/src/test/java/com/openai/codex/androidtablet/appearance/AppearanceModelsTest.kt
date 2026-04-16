package com.openai.codex.androidtablet.appearance

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AppearanceModelsTest {
    @Test
    fun normalizeAppearanceSettings_clampsAndNormalizesValues() {
        val normalized = normalizeAppearanceSettings(
            AppearanceSettings(
                mode = AppearanceMode.DARK,
                lightPalette = AppearancePalette("#abc", "fff", "xyz"),
                darkPalette = AppearancePalette("123456", "#222222", "#ffffff"),
                uiFontFamily = "  ",
                codeFontFamily = "",
                uiFontSize = 99,
                codeFontSize = 1,
                contrast = 999,
                translucentSidebar = false,
            ),
        )

        assertEquals("#aabbcc", normalized.lightPalette.accentColor)
        assertEquals("#ffffff", normalized.lightPalette.backgroundColor)
        assertEquals("#111111", normalized.lightPalette.foregroundColor)
        assertEquals(19, normalized.uiFontSize)
        assertEquals(12, normalized.codeFontSize)
        assertEquals(90, normalized.contrast)
        assertTrue(!normalized.translucentSidebar)
    }

    @Test
    fun buildAppearanceTokens_resolvesPrototypeLightSurfaces() {
        val tokens = buildAppearanceTokens(
            settings = createDefaultAppearanceSettings(),
            resolvedMode = ResolvedAppearanceMode.LIGHT,
        )

        assertEquals(13, tokens.uiFontSizeSp)
        assertEquals(13, tokens.codeFontSizeSp)
        assertEquals(tokens.appBackground, tokens.surface)
        assertEquals(tokens.surface, tokens.surfaceElevated)
        assertTrue(tokens.surfaceSubtle != tokens.surface)
    }
}
