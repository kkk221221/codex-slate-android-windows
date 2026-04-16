package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.runtime.CodexRuntimeBackend
import com.openai.codex.androidtablet.runtime.WorkspaceLayout
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject

internal data class RecordedRequest(
    val method: String,
    val params: JsonObject,
)

internal data class RecordedSuccessResponse(
    val id: String,
    val result: JsonElement,
)

internal data class RecordedErrorResponse(
    val id: String,
    val code: Int,
    val message: String,
)

internal class TestPreferencesDataSource(
    selectedWorkspaceId: String? = null,
) : PreferencesDataSource {
    var savedRuntimeTopology: RuntimeTopology? = null
        private set
    var savedLocalRuntimeConfigSummary: String? = null
        private set
    var savedLocalRuntimeLastHealth: String? = null
        private set

    override val snapshots: Flow<PreferencesSnapshot> = MutableStateFlow(
        PreferencesSnapshot(selectedWorkspaceId = selectedWorkspaceId),
    )

    override suspend fun saveEndpoint(url: String) = Unit
    override suspend fun saveAppearance(settings: AppearanceSettings) = Unit
    override suspend fun saveSelectedWorkspace(workspaceId: String?) = Unit
    override suspend fun saveRuntimeTopology(topology: RuntimeTopology) {
        savedRuntimeTopology = topology
    }
    override suspend fun saveLocalRuntimeConfigSummary(summary: String?) {
        savedLocalRuntimeConfigSummary = summary
    }
    override suspend fun saveLocalRuntimeLastHealth(health: String?) {
        savedLocalRuntimeLastHealth = health
    }
}

internal class RecordingRuntimeBackend(
    private val requestHandler: suspend (String, JsonObject) -> JsonElement = { _, _ -> buildJsonObject {} },
) : CodexRuntimeBackend {
    override val topology: RuntimeTopology = RuntimeTopology.RemoteAppServer
    override val connectionState: StateFlow<AppServerConnectionState> =
        MutableStateFlow(AppServerConnectionState.Disconnected)
    private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 32)
    override val inbound: SharedFlow<AppServerInbound> = inboundFlow
    override val disabledReason: String? = null
    val requests = mutableListOf<RecordedRequest>()
    val successResponses = mutableListOf<RecordedSuccessResponse>()
    val errorResponses = mutableListOf<RecordedErrorResponse>()

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo =
        AppServerConnectionInfo(endpointUrl)

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement {
        requests += RecordedRequest(method, params)
        return requestHandler(method, params)
    }

    override fun notify(method: String, params: JsonObject?) = Unit
    override fun respondSuccess(id: String, result: JsonElement) {
        successResponses += RecordedSuccessResponse(id, result)
    }

    override fun respondError(id: String, code: Int, message: String) {
        errorResponses += RecordedErrorResponse(id, code, message)
    }
    override fun disconnect() = Unit

    fun emitNotification(method: String, params: JsonObject) {
        inboundFlow.tryEmit(AppServerInbound.Notification(method, params))
    }

    fun emitServerRequest(id: String, method: String, params: JsonObject) {
        inboundFlow.tryEmit(AppServerInbound.ServerRequest(id, method, params))
    }
}

internal class BlockingCommandRuntimeBackend : CodexRuntimeBackend {
    override val topology: RuntimeTopology = RuntimeTopology.RemoteAppServer
    override val connectionState: StateFlow<AppServerConnectionState> =
        MutableStateFlow(AppServerConnectionState.Disconnected)
    private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 32)
    override val inbound: SharedFlow<AppServerInbound> = inboundFlow
    override val disabledReason: String? = null
    val requests = mutableListOf<RecordedRequest>()
    val commandExecResponse = CompletableDeferred<JsonElement>()

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo =
        AppServerConnectionInfo(endpointUrl)

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement {
        requests += RecordedRequest(method, params)
        return when (method) {
            "command/exec" -> commandExecResponse.await()
            else -> buildJsonObject {}
        }
    }

    override fun notify(method: String, params: JsonObject?) = Unit
    override fun respondSuccess(id: String, result: JsonElement) = Unit
    override fun respondError(id: String, code: Int, message: String) = Unit
    override fun disconnect() = Unit

    fun emitNotification(method: String, params: JsonObject) {
        inboundFlow.tryEmit(AppServerInbound.Notification(method, params))
    }
}

internal fun testWorkspaceLayout(root: File): WorkspaceLayout =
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
