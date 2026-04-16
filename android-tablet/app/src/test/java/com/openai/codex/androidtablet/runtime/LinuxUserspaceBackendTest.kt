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

class LinuxUserspaceBackendTest {
    @Test
    fun connectStartsProotLinuxRuntimeAndDelegatesWebsocketInitialize() = runBlocking {
        val root = createTempDirectory("codex-linux-userspace-test").toFile()
        val layout = testWorkspaceLayout(root)
        val proot = File(root, "linux/bin/proot").apply {
            parentFile?.mkdirs()
            writeText("proot")
            setExecutable(true)
        }
        val fakeProcess = LinuxFakeLocalRuntimeProcess()
        val fakeFactory = LinuxRecordingProcessFactory(fakeProcess)
        val fakeBackend = LinuxFakeRuntimeBackend()
        val provisioner = FakeLinuxProvisioner(
            runtime = LinuxUserspaceRuntime(
                prootFile = proot,
                args = listOf("-0", "-r", "/rootfs", "/usr/local/bin/codex-app-server", "--listen", "ws://127.0.0.1:39876"),
                env = mapOf("CODEX_HOME" to "/codex-home", "PATH" to "/usr/bin"),
                cwd = layout.workspacesRoot,
                summary = "linux userspace ready",
            ),
        )
        try {
            val backend = LinuxUserspaceBackend(
                workspaceLayout = layout,
                provisioner = provisioner,
                appServerBackend = fakeBackend,
                processFactory = fakeFactory,
                portAllocator = LinuxFixedPortAllocator(39876),
                healthProbe = LinuxReadyHealthProbe,
            )

            val info = backend.connect("ws://ignored")

            assertEquals("ws://127.0.0.1:39876", info.endpointUrl)
            assertEquals("ws://127.0.0.1:39876", provisioner.preparedEndpoint)
            assertEquals("ws://127.0.0.1:39876", fakeBackend.connectedEndpoint)
            assertEquals(proot.absolutePath, fakeFactory.startedBinary?.absolutePath)
            assertEquals(requireNotNull(provisioner.runtime).args, fakeFactory.startedArgs)
            assertEquals("/codex-home", fakeFactory.startedEnv["CODEX_HOME"])
            assertEquals(layout.workspacesRoot.absolutePath, fakeFactory.startedCwd?.absolutePath)
            assertTrue(fakeFactory.startedStdoutLog?.name.orEmpty().startsWith("codex-linux-userspace-"))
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
    fun connectReportsProvisioningFailureWithoutStartingProcess() = runBlocking {
        val root = createTempDirectory("codex-linux-userspace-test").toFile()
        val layout = testWorkspaceLayout(root)
        val fakeProcess = LinuxFakeLocalRuntimeProcess()
        val fakeFactory = LinuxRecordingProcessFactory(fakeProcess)
        try {
            val backend = LinuxUserspaceBackend(
                workspaceLayout = layout,
                provisioner = FakeLinuxProvisioner(errorMessage = "missing rootfs"),
                appServerBackend = LinuxFakeRuntimeBackend(),
                processFactory = fakeFactory,
                portAllocator = LinuxFixedPortAllocator(39876),
                healthProbe = LinuxReadyHealthProbe,
            )

            val error = runCatching { backend.connect("ws://ignored") }.exceptionOrNull()

            assertTrue(error is IllegalStateException)
            assertTrue(error?.message.orEmpty().contains("missing rootfs"))
            assertEquals(null, fakeFactory.startedBinary)
            val state = backend.connectionState.value
            assertTrue(state is AppServerConnectionState.Failed)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun connectDestroysLinuxRuntimeWhenHealthCheckFails() = runBlocking {
        val root = createTempDirectory("codex-linux-userspace-test").toFile()
        val layout = testWorkspaceLayout(root)
        val proot = File(root, "linux/bin/proot").apply {
            parentFile?.mkdirs()
            writeText("proot")
            setExecutable(true)
        }
        val fakeProcess = LinuxFakeLocalRuntimeProcess()
        try {
            val backend = LinuxUserspaceBackend(
                workspaceLayout = layout,
                provisioner = FakeLinuxProvisioner(
                    LinuxUserspaceRuntime(
                        prootFile = proot,
                        args = listOf("-0"),
                        env = emptyMap(),
                        cwd = layout.workspacesRoot,
                        summary = "linux userspace ready",
                    ),
                ),
                appServerBackend = LinuxFakeRuntimeBackend(),
                processFactory = LinuxRecordingProcessFactory(fakeProcess),
                portAllocator = LinuxFixedPortAllocator(39876),
                healthProbe = LinuxNotReadyHealthProbe,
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

private class FakeLinuxProvisioner(
    val runtime: LinuxUserspaceRuntime? = null,
    private val errorMessage: String? = null,
) : LinuxUserspaceRuntimeProvisioner {
    var preparedEndpoint: String? = null
        private set

    override val disabledReason: String? = null

    override suspend fun prepare(
        workspaceLayout: WorkspaceLayout,
        localEndpoint: String,
    ): LinuxUserspaceRuntime {
        preparedEndpoint = localEndpoint
        errorMessage?.let { error(it) }
        return requireNotNull(runtime)
    }
}

private class LinuxFakeRuntimeBackend : CodexRuntimeBackend {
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

private class LinuxRecordingProcessFactory(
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

private class LinuxFakeLocalRuntimeProcess : LocalRuntimeProcess {
    var destroyed: Boolean = false
        private set

    override var isAlive: Boolean = true
        private set

    override fun destroy() {
        destroyed = true
        isAlive = false
    }
}

private class LinuxFixedPortAllocator(
    private val port: Int,
) : LocalRuntimePortAllocator {
    override fun allocate(): Int = port
}

private object LinuxReadyHealthProbe : LocalRuntimeHealthProbe {
    override suspend fun awaitReady(port: Int, timeoutMs: Long): Boolean = true
}

private object LinuxNotReadyHealthProbe : LocalRuntimeHealthProbe {
    override suspend fun awaitReady(port: Int, timeoutMs: Long): Boolean = false
}
