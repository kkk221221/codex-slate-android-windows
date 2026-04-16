package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

internal class RuntimeBackendRouter(
    private val backends: Map<RuntimeTopology, CodexRuntimeBackend>,
    initialTopology: RuntimeTopology,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
) : CodexRuntimeBackend, RuntimeBackendSelector {
    private val _connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
    private val _inbound = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 64)

    private var activeBackend: CodexRuntimeBackend = backends.getValue(initialTopology)

    init {
        backends.values.forEach { backend ->
            scope.launch {
                backend.connectionState.collect { state ->
                    if (backend == activeBackend) {
                        _connectionState.value = state
                    }
                }
            }
            scope.launch {
                backend.inbound.collect { inbound ->
                    if (backend == activeBackend) {
                        _inbound.emit(inbound)
                    }
                }
            }
        }
    }

    override val topology: RuntimeTopology
        get() = activeBackend.topology
    override val connectionState: StateFlow<AppServerConnectionState> = _connectionState
    override val inbound: SharedFlow<AppServerInbound> = _inbound
    override val disabledReason: String?
        get() = activeBackend.disabledReason
    override val interactiveTerminalDisabledReason: String?
        get() = activeBackend.interactiveTerminalDisabledReason

    override fun selectTopology(topology: RuntimeTopology) {
        val nextBackend = backends.getValue(topology)
        if (nextBackend == activeBackend) {
            return
        }
        activeBackend.disconnect()
        activeBackend = nextBackend
        _connectionState.value = AppServerConnectionState.Disconnected
    }

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo = activeBackend.connect(endpointUrl)

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement = activeBackend.request(method, params, timeoutMs)

    override fun notify(
        method: String,
        params: JsonObject?,
    ) = activeBackend.notify(method, params)

    override fun respondSuccess(
        id: String,
        result: JsonElement,
    ) = activeBackend.respondSuccess(id, result)

    override fun respondError(
        id: String,
        code: Int,
        message: String,
    ) = activeBackend.respondError(id, code, message)

    override fun disconnect() = activeBackend.disconnect()

    override suspend fun openInteractiveTerminal(
        cwd: String?,
        rows: Int,
        cols: Int,
        onEvent: (InteractiveTerminalEvent) -> Unit,
    ): InteractiveTerminalSession = activeBackend.openInteractiveTerminal(
        cwd = cwd,
        rows = rows,
        cols = cols,
        onEvent = onEvent,
    )
}
