package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.appserver.CodexAppServerClient
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

internal interface CodexRuntimeBackend {
    val topology: RuntimeTopology
    val connectionState: StateFlow<AppServerConnectionState>
    val inbound: SharedFlow<AppServerInbound>
    val disabledReason: String?
    val interactiveTerminalDisabledReason: String?
        get() = "Persistent interactive terminal is unavailable in the active runtime."

    suspend fun connect(endpointUrl: String): AppServerConnectionInfo

    suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long = 30_000,
    ): JsonElement

    fun notify(
        method: String,
        params: JsonObject? = null,
    )

    fun respondSuccess(
        id: String,
        result: JsonElement,
    )

    fun respondError(
        id: String,
        code: Int,
        message: String,
    )

    suspend fun openInteractiveTerminal(
        cwd: String? = null,
        rows: Int = 24,
        cols: Int = 80,
        onEvent: (InteractiveTerminalEvent) -> Unit,
    ): InteractiveTerminalSession = error(interactiveTerminalDisabledReason ?: "Persistent interactive terminal is unavailable.")

    fun disconnect()
}

internal interface RuntimeBackendSelector {
    fun selectTopology(topology: RuntimeTopology)
}

internal class RemoteAppServerBackend(
    private val client: CodexAppServerClient = CodexAppServerClient(),
) : CodexRuntimeBackend {
    override val topology: RuntimeTopology = RuntimeTopology.RemoteAppServer
    override val connectionState: StateFlow<AppServerConnectionState> = client.connectionState
    override val inbound: SharedFlow<AppServerInbound> = client.inbound
    override val disabledReason: String? = null
    override val interactiveTerminalDisabledReason: String? =
        "Persistent interactive terminal is unavailable in the remote app-server runtime."

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo = client.connect(endpointUrl)

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement = client.request(method, params, timeoutMs)

    override fun notify(
        method: String,
        params: JsonObject?,
    ) = client.notify(method, params)

    override fun respondSuccess(
        id: String,
        result: JsonElement,
    ) = client.respondSuccess(id, result)

    override fun respondError(
        id: String,
        code: Int,
        message: String,
    ) = client.respondError(id, code, message)

    override fun disconnect() = client.disconnect()
}
