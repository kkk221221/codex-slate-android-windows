package com.openai.codex.androidtablet.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AppModelsTest {
    @Test
    fun tabletAppState_defaultsExposeHostSurfaceState() {
        val state = TabletAppState()

        assertEquals(AppPage.Session, state.page)
        assertEquals(RightPane.None, state.rightPane)
        assertEquals(SettingsSection.Appearance, state.settings.section)
        assertEquals(ComposerMode.Code, state.composer.mode)
        assertEquals(ComposerEffort.Medium, state.composer.effort)
        assertEquals(ComposerPermissionMode.Default, state.composer.permissionMode)
        assertTrue(state.browser.assistantControl)
        assertEquals(BackendCapabilityPhase.Disabled, state.browser.automation.capability.phase)
        assertEquals(GitPanelPhase.Empty, state.git.phase)
        assertEquals(BackendCapabilityPhase.NotLoaded, state.git.backend.phase)
        assertEquals(BackendCapabilityPhase.NotLoaded, state.settings.mcp.capability.phase)
        assertEquals(BackendCapabilityPhase.NotLoaded, state.settings.skills.capability.phase)
        assertEquals(null, state.visualFixtureName)
        assertEquals(0L, state.visualFixtureVersion)
    }

    @Test
    fun composerEffort_usesAppServerWireValues() {
        assertEquals("medium", ComposerEffort.Medium.wireValue)
        assertEquals("xhigh", ComposerEffort.XHigh.wireValue)
        assertEquals("none", ComposerEffort.None.wireValue)
    }

    @Test
    fun visualFixturesExposeRegressionStates() {
        val runtime = visualFixtureState("runtime")
        val git = visualFixtureState("git")
        val browser = visualFixtureState("browser")
        val account = visualFixtureState("account")
        val connection = visualFixtureState("connection")
        val mcp = visualFixtureState("mcp")
        val skills = visualFixtureState("skills")

        assertTrue(runtime.pendingApprovals.isNotEmpty())
        assertTrue(runtime.pendingUserInput.isNotEmpty())
        assertEquals(GitPanelPhase.Ready, git.git.phase)
        assertTrue(git.git.files.isNotEmpty())
        assertEquals(RightPane.Browser, browser.rightPane)
        assertTrue(browser.browser.tabs.size >= 2)
        assertEquals(SettingsSection.Account, account.settings.section)
        assertEquals(SettingsSection.Connection, connection.settings.section)
        assertEquals(null, connection.settings.localRuntimeDisabledReason)
        assertTrue(connection.settings.localRuntimeLastHealth.orEmpty().contains("ws://127.0.0.1"))
        assertEquals(SettingsSection.Mcp, mcp.settings.section)
        assertTrue(mcp.settings.mcp.servers.isNotEmpty())
        assertEquals(SettingsSection.Skills, skills.settings.section)
        assertTrue(skills.settings.skills.entries.isNotEmpty())
    }

    @Test
    fun visualFixturesSwitchInProcessWithMonotonicVersion() {
        val shell = visualFixtureState("shell")
        val transcript = visualFixtureState("transcript", shell)
        val runtime = visualFixtureState("runtime", transcript)

        assertEquals("shell", shell.visualFixtureName)
        assertEquals("transcript", transcript.visualFixtureName)
        assertEquals("runtime", runtime.visualFixtureName)
        assertEquals(shell.visualFixtureVersion + 1, transcript.visualFixtureVersion)
        assertEquals(transcript.visualFixtureVersion + 1, runtime.visualFixtureVersion)
        assertTrue(transcript.transcript.isNotEmpty())
        assertTrue(runtime.pendingUserInput.isNotEmpty())
    }
}
