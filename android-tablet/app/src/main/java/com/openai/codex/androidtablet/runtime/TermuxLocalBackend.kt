package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.io.File
import java.time.Instant
import java.util.UUID

internal class TermuxLocalBackend(
    private val workspaceLayout: WorkspaceLayout,
    private val binaryFile: File,
    private val appServerBackend: CodexRuntimeBackend = RemoteAppServerBackend(),
    private val processFactory: LocalRuntimeProcessFactory = ProcessBuilderLocalRuntimeProcessFactory(),
    private val portAllocator: LocalRuntimePortAllocator = LoopbackPortAllocator(),
    private val healthProbe: LocalRuntimeHealthProbe = TcpLocalRuntimeHealthProbe(),
    private val healthTimeoutMs: Long = 15_000,
) : CodexRuntimeBackend {
    private val _connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)

    private var localProcess: LocalRuntimeProcess? = null
    private val interactiveSessions = linkedSetOf<InteractiveTerminalSession>()

    override val topology: RuntimeTopology = RuntimeTopology.TermuxLocal
    override val connectionState: StateFlow<AppServerConnectionState> = _connectionState.asStateFlow()
    override val inbound: SharedFlow<AppServerInbound> = appServerBackend.inbound
    override val disabledReason: String? = null
    override val interactiveTerminalDisabledReason: String? = null

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo {
        workspaceLayout.ensureCreated()
        disconnect()
        _connectionState.value = AppServerConnectionState.Connecting

        if (!binaryFile.exists()) {
            fail("Android codex app-server binary is missing: ${binaryFile.absolutePath}")
        }
        if (!binaryFile.canExecute() && !binaryFile.setExecutable(true)) {
            fail("Android codex app-server binary is not executable: ${binaryFile.absolutePath}")
        }

        val port = portAllocator.allocate()
        val localEndpoint = "ws://127.0.0.1:$port"
        val timestamp = Instant.now().toString().replace(':', '-')
        val stdoutLog = File(workspaceLayout.logsDir, "codex-app-server-$timestamp.stdout.log")
        val stderrLog = File(workspaceLayout.logsDir, "codex-app-server-$timestamp.stderr.log")
        val tmpDir = File(workspaceLayout.runtimeRoot, "tmp").also { it.mkdirs() }

        val process = runCatching {
            withContext(Dispatchers.IO) {
                processFactory.start(
                    binaryFile = binaryFile,
                    args = listOf(
                        "--listen",
                        localEndpoint,
                        "--session-source",
                        "android-tablet",
                    ),
                    env = mapOf(
                        "CODEX_HOME" to workspaceLayout.codexHome.absolutePath,
                        "HOME" to workspaceLayout.codexHome.absolutePath,
                        "TMPDIR" to tmpDir.absolutePath,
                        "RUST_LOG" to "info",
                    ),
                    cwd = workspaceLayout.workspacesRoot,
                    stdoutLog = stdoutLog,
                    stderrLog = stderrLog,
                )
            }
        }.getOrElse { throwable ->
            fail("Failed to start local codex app-server: ${throwable.message ?: throwable::class.java.simpleName}")
        }
        localProcess = process

        val ready = runCatching { healthProbe.awaitReady(port, healthTimeoutMs) }.getOrDefault(false)
        if (!ready) {
            val reason = if (process.isAlive) {
                "Local codex app-server did not become ready within ${healthTimeoutMs}ms; stderr: ${stderrLog.absolutePath}"
            } else {
                "Local codex app-server exited before ready; stderr: ${stderrLog.absolutePath}"
            }
            stopLocalProcess()
            fail(reason)
        }

        val info = runCatching {
            appServerBackend.connect(localEndpoint)
        }.getOrElse { throwable ->
            stopLocalProcess()
            fail("Local codex app-server websocket initialize failed: ${throwable.message ?: throwable::class.java.simpleName}")
        }
        val localInfo = info.copy(endpointUrl = localEndpoint)
        _connectionState.value = AppServerConnectionState.Ready(localInfo)
        return localInfo
    }

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement = appServerBackend.request(method, params, timeoutMs)

    override fun notify(
        method: String,
        params: JsonObject?,
    ) {
        appServerBackend.notify(method, params)
    }

    override fun respondSuccess(
        id: String,
        result: JsonElement,
    ) {
        appServerBackend.respondSuccess(id, result)
    }

    override fun respondError(
        id: String,
        code: Int,
        message: String,
    ) {
        appServerBackend.respondError(id, code, message)
    }

    override fun disconnect() {
        stopInteractiveSessions()
        appServerBackend.disconnect()
        stopLocalProcess()
        _connectionState.value = AppServerConnectionState.Disconnected
    }

    override suspend fun openInteractiveTerminal(
        cwd: String?,
        rows: Int,
        cols: Int,
        onEvent: (InteractiveTerminalEvent) -> Unit,
    ): InteractiveTerminalSession {
        workspaceLayout.ensureCreated()
        val timestamp = Instant.now().toString().replace(':', '-')
        val processId = "android-terminal-${UUID.randomUUID()}"
        val stdoutLog = File(workspaceLayout.logsDir, "codex-termux-terminal-$timestamp.stdout.log")
        val stderrLog = File(workspaceLayout.logsDir, "codex-termux-terminal-$timestamp.stderr.log")
        val tmpDir = File(workspaceLayout.runtimeRoot, "tmp").also { it.mkdirs() }
        val shellBinary = File("/system/bin/sh")
        val workingDirectory = File(cwd ?: workspaceLayout.workspacesRoot.absolutePath)
        val session = withContext(Dispatchers.IO) {
            InteractiveProcessTerminalSession.start(
                binaryFile = shellBinary,
                args = listOf("-i"),
                env = mapOf(
                    "CODEX_HOME" to workspaceLayout.codexHome.absolutePath,
                    "HOME" to workspaceLayout.codexHome.absolutePath,
                    "TMPDIR" to tmpDir.absolutePath,
                ),
                cwd = workingDirectory,
                stdoutLog = stdoutLog,
                stderrLog = stderrLog,
                processId = processId,
                displayCwd = workingDirectory.absolutePath,
                rows = rows.coerceAtLeast(1),
                cols = cols.coerceAtLeast(1),
                onEvent = { event ->
                    onEvent(event)
                    if (event is InteractiveTerminalEvent.Exited || event is InteractiveTerminalEvent.Failed) {
                        synchronized(interactiveSessions) {
                            interactiveSessions.removeIf { it.info.processId == processId }
                        }
                    }
                },
            )
        }
        synchronized(interactiveSessions) {
            interactiveSessions += session
        }
        return session
    }

    private fun stopLocalProcess() {
        localProcess?.destroy()
        localProcess = null
    }

    private fun stopInteractiveSessions() {
        val sessions = synchronized(interactiveSessions) {
            interactiveSessions.toList().also { interactiveSessions.clear() }
        }
        sessions.forEach(InteractiveTerminalSession::terminate)
    }

    private fun fail(message: String): Nothing {
        _connectionState.value = AppServerConnectionState.Failed(message)
        throw IllegalStateException(message)
    }
}
