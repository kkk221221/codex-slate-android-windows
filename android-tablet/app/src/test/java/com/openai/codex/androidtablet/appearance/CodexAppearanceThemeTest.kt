package com.openai.codex.androidtablet.appearance

import androidx.compose.ui.text.font.FontFamily
import org.junit.Assert.assertEquals
import org.junit.Test

class CodexAppearanceThemeTest {
    @Test
    fun mapFontFamily_doesNotTreatSansSerifAsSerif() {
        val settings = createDefaultAppearanceSettings()

        assertEquals(FontFamily.SansSerif, mapFontFamily(settings.uiFontFamily, code = false))
        assertEquals(FontFamily.SansSerif, mapFontFamily("system-ui, sans-serif", code = false))
        assertEquals(FontFamily.Serif, mapFontFamily("Georgia, serif", code = false))
    }

    @Test
    fun mapFontFamily_keepsCodeFontMonospace() {
        val settings = createDefaultAppearanceSettings()

        assertEquals(FontFamily.Monospace, mapFontFamily(settings.codeFontFamily, code = true))
    }
}
