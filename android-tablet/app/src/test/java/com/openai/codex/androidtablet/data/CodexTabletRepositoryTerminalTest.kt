package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.model.TerminalSessionPhase
import com.openai.codex.androidtablet.model.TerminalStream
import com.openai.codex.androidtablet.runtime.CodexRuntimeBackend
import com.openai.codex.androidtablet.runtime.InteractiveTerminalEvent
import com.openai.codex.androidtablet.runtime.InteractiveTerminalInfo
import com.openai.codex.androidtablet.runtime.InteractiveTerminalSession
import com.openai.codex.androidtablet.runtime.WorkspaceLayout
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryTerminalTest {
    @Test
    fun interactiveTerminalSessionStreamsInputAndOutput() = runTest {
        val root = createTempDirectory("codex-repository-terminal-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            backend.connectionState.value = AppServerConnectionState.Ready(AppServerConnectionInfo("ws://127.0.0.1:4444"))
            repository.connect()
            runCurrent()

            assertEquals(ConnectionPhase.Ready, repository.state.value.connection.phase)

            repository.startTerminalSession()
            runCurrent()

            val processId = repository.state.value.terminal.processId.orEmpty()
            assertTrue(processId.startsWith("android-terminal-"))
            assertEquals(TerminalSessionPhase.Running, repository.state.value.terminal.phase)
            assertTrue(repository.state.value.terminal.running)
            assertEquals("/workspaces/workspace-1", backend.openedCwd)

            repository.sendTerminalInput("pwd")
            runCurrent()
            assertEquals(listOf("pwd\n"), backend.session.writes)

            backend.emitOutput(
                processId = processId,
                stream = TerminalStream.Stdout,
                text = "/workspaces/workspace-1\n",
            )
            advanceUntilIdle()

            val terminal = repository.state.value.terminal
            assertTrue(terminal.buffer.events.any { it.stream == TerminalStream.System && it.text == "> pwd\n" })
            assertTrue(terminal.stdout.contains("/workspaces/workspace-1\n"))

            backend.emitExit(processId, 0)
            advanceUntilIdle()

            val exited = repository.state.value.terminal
            assertEquals(TerminalSessionPhase.Exited, exited.phase)
            assertEquals(0, exited.exitCode)
            assertEquals(false, exited.running)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun turnScopedTerminalInteractionUpdatesTerminalBuffer() = runTest {
        val root = createTempDirectory("codex-repository-terminal-interaction-test").toFile()
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            runCurrent()
            backend.emitNotification(
                "item/commandExecution/terminalInteraction",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "cmd-1")
                    put("processId", "proc-1")
                    put("stdin", "y\n")
                },
            )
            runCurrent()

            val terminal = repository.state.value.terminal
            assertEquals("proc-1", terminal.processId)
            assertEquals(TerminalSessionPhase.Running, terminal.phase)
            assertTrue(terminal.running)
            assertTrue(terminal.buffer.events.any { it.stream == TerminalStream.System && it.text == "stdin: y\n" })
            val transcriptEntry = repository.state.value.transcript.single { it.id == "cmd-1" }
            assertTrue(transcriptEntry.body.contains("stdin [proc-1]: y"))
            assertTrue(transcriptEntry.terminalEvents.any { it.stream == TerminalStream.System && it.text.contains("stdin [proc-1]: y") })
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun itemOutputDeltaNotificationsUpsertTypedTranscriptEntries() = runTest {
        val root = createTempDirectory("codex-repository-item-output-test").toFile()
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            runCurrent()
            backend.emitNotification(
                "item/commandExecution/outputDelta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "cmd-output-1")
                    put("delta", "running tests")
                },
            )
            backend.emitNotification(
                "item/fileChange/outputDelta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "file-change-1")
                    put("delta", "+new line")
                },
            )
            runCurrent()

            val commandOutput = repository.state.value.transcript.single { it.id == "cmd-output-1" }
            val fileChange = repository.state.value.transcript.single { it.id == "file-change-1" }
            assertEquals("Command output", commandOutput.title)
            assertEquals("streaming", commandOutput.status)
            assertEquals("running tests", commandOutput.body)
            assertEquals(TerminalStream.Stdout, commandOutput.terminalEvents.single().stream)
            assertEquals("running tests", commandOutput.terminalEvents.single().text)
            assertEquals("File change", fileChange.title)
            assertEquals("diff", fileChange.status)
            assertEquals("+new line", fileChange.body)
            assertEquals(1, fileChange.diffLines.size)
            assertEquals("+", fileChange.diffLines.single().prefix)
            assertEquals("new line", fileChange.diffLines.single().content)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    private class FakePreferencesDataSource(
        selectedWorkspaceId: String?,
    ) : PreferencesDataSource {
        override val snapshots: Flow<PreferencesSnapshot> = MutableStateFlow(
            PreferencesSnapshot(selectedWorkspaceId = selectedWorkspaceId),
        )

        override suspend fun saveEndpoint(url: String) = Unit
        override suspend fun saveAppearance(settings: com.openai.codex.androidtablet.appearance.AppearanceSettings) = Unit
        override suspend fun saveSelectedWorkspace(workspaceId: String?) = Unit
        override suspend fun saveRuntimeTopology(topology: RuntimeTopology) = Unit
        override suspend fun saveLocalRuntimeConfigSummary(summary: String?) = Unit
        override suspend fun saveLocalRuntimeLastHealth(health: String?) = Unit
    }

    private class FakeRuntimeBackend : CodexRuntimeBackend {
        data class RequestRecord(val method: String, val params: JsonObject)

        override val topology: RuntimeTopology = RuntimeTopology.LinuxUserspace
        override val connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
        private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 16)
        override val inbound: SharedFlow<AppServerInbound> = inboundFlow
        override val disabledReason: String? = null
        override val interactiveTerminalDisabledReason: String? = null
        val requests = mutableListOf<RequestRecord>()
        val session = FakeInteractiveTerminalSession()
        var openedCwd: String? = null

        override suspend fun connect(endpointUrl: String): AppServerConnectionInfo =
            AppServerConnectionInfo(endpointUrl)

        override suspend fun request(method: String, params: JsonObject, timeoutMs: Long) =
            buildJsonObject {}.also {
            requests += RequestRecord(method, params)
        }

        override fun notify(method: String, params: JsonObject?) = Unit
        override fun respondSuccess(id: String, result: JsonElement) = Unit
        override fun respondError(id: String, code: Int, message: String) = Unit
        override fun disconnect() = Unit

        override suspend fun openInteractiveTerminal(
            cwd: String?,
            rows: Int,
            cols: Int,
            onEvent: (InteractiveTerminalEvent) -> Unit,
        ): InteractiveTerminalSession {
            openedCwd = cwd
            session.info = session.info.copy(
                cwd = cwd,
                rows = rows,
                cols = cols,
            )
            session.onEvent = onEvent
            return session
        }

        fun emitNotification(method: String, params: JsonObject) {
            inboundFlow.tryEmit(AppServerInbound.Notification(method, params))
        }

        fun emitOutput(
            processId: String,
            stream: TerminalStream,
            text: String,
        ) {
            session.onEvent(InteractiveTerminalEvent.Output(processId, stream, text))
        }

        fun emitExit(processId: String, exitCode: Int) {
            session.onEvent(InteractiveTerminalEvent.Exited(processId, exitCode))
        }
    }

    private class FakeInteractiveTerminalSession : InteractiveTerminalSession {
        override var info: InteractiveTerminalInfo = InteractiveTerminalInfo(processId = "android-terminal-test")
        var onEvent: (InteractiveTerminalEvent) -> Unit = {}
        val writes = mutableListOf<String>()

        override suspend fun write(input: String) {
            writes += input
        }

        override fun terminate() = Unit
    }

    private fun testWorkspaceLayout(root: File): WorkspaceLayout =
        WorkspaceLayout(
            runtimeRoot = File(root, "runtime"),
            codexHome = File(root, "runtime/codex-home"),
            logsDir = File(root, "runtime/logs"),
            sqliteDir = File(root, "runtime/sqlite"),
            authDir = File(root, "runtime/auth"),
            skillsDir = File(root, "runtime/skills"),
            pluginsDir = File(root, "runtime/plugins"),
            workspacesRoot = File(root, "workspaces"),
        )
}
