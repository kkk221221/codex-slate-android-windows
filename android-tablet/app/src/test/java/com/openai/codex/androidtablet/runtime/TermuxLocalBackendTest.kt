package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.io.path.createTempDirectory

class TermuxLocalBackendTest {
    @Test
    fun connectReportsMissingBinaryAndCreatesRuntimeDirectories() = runBlocking {
        val root = createTempDirectory("codex-termux-runtime-test").toFile()
        val layout = testWorkspaceLayout(root)
        try {
            val backend = TermuxLocalBackend(
                workspaceLayout = layout,
                binaryFile = File(root, "missing-codex-app-server"),
                appServerBackend = FakeRuntimeBackend(),
            )

            val error = runCatching { backend.connect("ws://ignored") }.exceptionOrNull()

            assertTrue(error is IllegalStateException)
            assertTrue(error?.message.orEmpty().contains("binary is missing"))
            assertTrue(layout.codexHome.isDirectory)
            assertTrue(layout.workspacesRoot.isDirectory)
            val state = backend.connectionState.value
            assertTrue(state is AppServerConnectionState.Failed)
            assertTrue((state as AppServerConnectionState.Failed).message.contains("binary is missing"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun connectStartsLocalProcessAndDelegatesWebsocketInitialize() = runBlocking {
        val root = createTempDirectory("codex-termux-runtime-test").toFile()
        val layout = testWorkspaceLayout(root)
        val binary = File(root, "codex-app-server").apply {
            writeText("binary")
            setExecutable(true)
        }
        val fakeProcess = FakeLocalRuntimeProcess()
        val fakeFactory = RecordingProcessFactory(fakeProcess)
        val fakeBackend = FakeRuntimeBackend()
        try {
            val backend = TermuxLocalBackend(
                workspaceLayout = layout,
                binaryFile = binary,
                appServerBackend = fakeBackend,
                processFactory = fakeFactory,
                portAllocator = FixedPortAllocator(39876),
                healthProbe = ReadyHealthProbe,
            )

            val info = backend.connect("ws://ignored")

            assertEquals("ws://127.0.0.1:39876", info.endpointUrl)
            assertEquals("ws://127.0.0.1:39876", fakeBackend.connectedEndpoint)
            assertEquals(binary.absolutePath, fakeFactory.startedBinary?.absolutePath)
            assertEquals(listOf("--listen", "ws://127.0.0.1:39876", "--session-source", "android-tablet"), fakeFactory.startedArgs)
            assertEquals(layout.codexHome.absolutePath, fakeFactory.startedEnv["CODEX_HOME"])
            assertEquals(layout.workspacesRoot.absolutePath, fakeFactory.startedCwd?.absolutePath)
            assertTrue(fakeFactory.startedStdoutLog?.parentFile?.isDirectory == true)
            assertEquals(AppServerConnectionState.Ready(info), backend.connectionState.value)
            assertEquals(JsonPrimitive("ok"), backend.request("test/request", buildJsonObject {}))

            backend.disconnect()

            assertTrue(fakeProcess.destroyed)
            assertFalse(fakeProcess.isAlive)
            assertTrue(fakeBackend.disconnected)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun connectDestroysProcessWhenHealthCheckFails() = runBlocking {
        val root = createTempDirectory("codex-termux-runtime-test").toFile()
        val layout = testWorkspaceLayout(root)
        val binary = File(root, "codex-app-server").apply {
            writeText("binary")
            setExecutable(true)
        }
        val fakeProcess = FakeLocalRuntimeProcess()
        try {
            val backend = TermuxLocalBackend(
                workspaceLayout = layout,
                binaryFile = binary,
                appServerBackend = FakeRuntimeBackend(),
                processFactory = RecordingProcessFactory(fakeProcess),
                portAllocator = FixedPortAllocator(39876),
                healthProbe = NotReadyHealthProbe,
                healthTimeoutMs = 1,
            )

            val error = runCatching { backend.connect("ws://ignored") }.exceptionOrNull()

            assertTrue(error is IllegalStateException)
            assertTrue(error?.message.orEmpty().contains("did not become ready"))
            assertTrue(fakeProcess.destroyed)
            val state = backend.connectionState.value
            assertTrue(state is AppServerConnectionState.Failed)
        } finally {
            root.deleteRecursively()
        }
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

private class FakeRuntimeBackend : CodexRuntimeBackend {
    private val _connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
    private val _inbound = MutableSharedFlow<AppServerInbound>()

    var connectedEndpoint: String? = null
        private set
    var disconnected: Boolean = false
        private set

    override val topology: RuntimeTopology = RuntimeTopology.RemoteAppServer
    override val connectionState: StateFlow<AppServerConnectionState> = _connectionState
    override val inbound: SharedFlow<AppServerInbound> = _inbound
    override val disabledReason: String? = null

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo {
        connectedEndpoint = endpointUrl
        val info = AppServerConnectionInfo(endpointUrl = endpointUrl, serverUserAgent = "fake")
        _connectionState.value = AppServerConnectionState.Ready(info)
        return info
    }

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement = JsonPrimitive("ok")

    override fun notify(method: String, params: JsonObject?) = Unit

    override fun respondSuccess(id: String, result: JsonElement) = Unit

    override fun respondError(id: String, code: Int, message: String) = Unit

    override fun disconnect() {
        disconnected = true
        _connectionState.value = AppServerConnectionState.Disconnected
    }
}

private class RecordingProcessFactory(
    private val process: LocalRuntimeProcess,
) : LocalRuntimeProcessFactory {
    var startedBinary: File? = null
        private set
    var startedArgs: List<String> = emptyList()
        private set
    var startedEnv: Map<String, String> = emptyMap()
        private set
    var startedCwd: File? = null
        private set
    var startedStdoutLog: File? = null
        private set

    override fun start(
        binaryFile: File,
        args: List<String>,
        env: Map<String, String>,
        cwd: File,
        stdoutLog: File,
        stderrLog: File,
    ): LocalRuntimeProcess {
        startedBinary = binaryFile
        startedArgs = args
        startedEnv = env
        startedCwd = cwd
        startedStdoutLog = stdoutLog
        return process
    }
}

private class FakeLocalRuntimeProcess : LocalRuntimeProcess {
    var destroyed: Boolean = false
        private set

    override var isAlive: Boolean = true
        private set

    override fun destroy() {
        destroyed = true
        isAlive = false
    }
}

private class FixedPortAllocator(
    private val port: Int,
) : LocalRuntimePortAllocator {
    override fun allocate(): Int = port
}

private object ReadyHealthProbe : LocalRuntimeHealthProbe {
    override suspend fun awaitReady(port: Int, timeoutMs: Long): Boolean = true
}

private object NotReadyHealthProbe : LocalRuntimeHealthProbe {
    override suspend fun awaitReady(port: Int, timeoutMs: Long): Boolean = false
}
