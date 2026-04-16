package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.io.File
import java.time.Instant
import java.util.UUID

internal class LinuxUserspaceBackend(
    private val workspaceLayout: WorkspaceLayout,
    private val provisioner: LinuxUserspaceRuntimeProvisioner,
    private val appServerBackend: CodexRuntimeBackend = RemoteAppServerBackend(),
    private val processFactory: LocalRuntimeProcessFactory = ProcessBuilderLocalRuntimeProcessFactory(),
    private val portAllocator: LocalRuntimePortAllocator = LoopbackPortAllocator(),
    private val healthProbe: LocalRuntimeHealthProbe = TcpLocalRuntimeHealthProbe(),
    private val healthTimeoutMs: Long = 30_000,
) : CodexRuntimeBackend {
    private val _connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)

    private var localProcess: LocalRuntimeProcess? = null
    private val interactiveSessions = linkedSetOf<InteractiveTerminalSession>()
    override val topology: RuntimeTopology = RuntimeTopology.LinuxUserspace
    override val connectionState: StateFlow<AppServerConnectionState> = _connectionState.asStateFlow()
    override val inbound: SharedFlow<AppServerInbound> = appServerBackend.inbound
    override val disabledReason: String?
        get() = provisioner.disabledReason
    override val interactiveTerminalDisabledReason: String?
        get() = disabledReason

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo {
        workspaceLayout.ensureCreated()
        disconnect()
        _connectionState.value = AppServerConnectionState.Connecting

        val port = portAllocator.allocate()
        val localEndpoint = "ws://127.0.0.1:$port"
        val runtime = runCatching {
            provisioner.prepare(workspaceLayout, localEndpoint)
        }.getOrElse { throwable ->
            fail("Linux userspace runtime is not ready: ${throwable.message ?: throwable::class.java.simpleName}")
        }
        val timestamp = Instant.now().toString().replace(':', '-')
        val stdoutLog = File(workspaceLayout.logsDir, "codex-linux-userspace-$timestamp.stdout.log")
        val stderrLog = File(workspaceLayout.logsDir, "codex-linux-userspace-$timestamp.stderr.log")

        val process = runCatching {
            withContext(Dispatchers.IO) {
                processFactory.start(
                    binaryFile = runtime.prootFile,
                    args = runtime.args,
                    env = runtime.env,
                    cwd = runtime.cwd,
                    stdoutLog = stdoutLog,
                    stderrLog = stderrLog,
                )
            }
        }.getOrElse { throwable ->
            fail("Failed to start Linux userspace codex app-server: ${throwable.message ?: throwable::class.java.simpleName}")
        }
        localProcess = process

        val ready = runCatching { healthProbe.awaitReady(port, healthTimeoutMs) }.getOrDefault(false)
        if (!ready) {
            val reason = if (process.isAlive) {
                "Linux userspace codex app-server did not become ready within ${healthTimeoutMs}ms; stderr: ${stderrLog.absolutePath}"
            } else {
                "Linux userspace codex app-server exited before ready; stderr: ${stderrLog.absolutePath}"
            }
            stopLocalProcess()
            fail(reason)
        }

        val info = runCatching {
            appServerBackend.connect(localEndpoint)
        }.getOrElse { throwable ->
            stopLocalProcess()
            fail("Linux userspace codex app-server websocket initialize failed: ${throwable.message ?: throwable::class.java.simpleName}")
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
        val runtime = provisioner.prepare(workspaceLayout, "ws://127.0.0.1:0")
        val timestamp = Instant.now().toString().replace(':', '-')
        val processId = "android-terminal-${UUID.randomUUID()}"
        val stdoutLog = File(workspaceLayout.logsDir, "codex-linux-userspace-terminal-$timestamp.stdout.log")
        val stderrLog = File(workspaceLayout.logsDir, "codex-linux-userspace-terminal-$timestamp.stderr.log")
        val workingDirectory = cwd?.takeIf { it.isNotBlank() } ?: runtime.defaultWorkingDirectory
        val session = withContext(Dispatchers.IO) {
            InteractiveProcessTerminalSession.start(
                binaryFile = runtime.prootFile,
                args = runtime.terminalBaseArgs + listOf(
                    "-w",
                    workingDirectory,
                    "/usr/bin/script",
                    "-qefc",
                    "/bin/bash --noprofile --norc -i",
                    "/dev/null",
                ),
                env = runtime.env + mapOf(
                    "TERM" to "xterm-256color",
                    "LINES" to rows.coerceAtLeast(1).toString(),
                    "COLUMNS" to cols.coerceAtLeast(1).toString(),
                ),
                cwd = runtime.cwd,
                stdoutLog = stdoutLog,
                stderrLog = stderrLog,
                processId = processId,
                displayCwd = workingDirectory,
                tty = true,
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
