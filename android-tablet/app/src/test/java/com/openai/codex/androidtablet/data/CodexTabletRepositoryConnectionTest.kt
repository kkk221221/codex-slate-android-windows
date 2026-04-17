package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.runtime.CodexRuntimeBackend
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryConnectionTest {
    @Test
    fun startupAutoConnectUsesRestoredPreferences() = runTest {
        val root = createTempDirectory("codex-repository-startup-connection-test").toFile()
        val backend = ResolvedEndpointBackend("ws://127.0.0.1:39875")
        val preferences = EmittingPreferencesDataSource(
            PreferencesSnapshot(endpointUrl = "ws://192.0.2.10:9000"),
        )
        val repository = CodexTabletRepository(
            preferencesRepository = preferences,
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            autoConnectOnStartup = true,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()

            val connection = repository.state.value.connection
            assertEquals(ConnectionPhase.Ready, connection.phase)
            assertEquals("ws://192.0.2.10:9000", backend.requestedEndpoint)
            assertEquals("ws://127.0.0.1:39875", connection.endpointUrl)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun connectDisplaysBackendResolvedEndpoint() = runTest {
        val root = createTempDirectory("codex-repository-connection-test").toFile()
        val backend = ResolvedEndpointBackend("ws://127.0.0.1:39876")
        val preferences = TestPreferencesDataSource("workspace-1")
        val repository = CodexTabletRepository(
            preferencesRepository = preferences,
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.connect()
            advanceUntilIdle()

            val connection = repository.state.value.connection
            assertEquals(ConnectionPhase.Ready, connection.phase)
            assertEquals("ws://10.0.2.2:8765", backend.requestedEndpoint)
            assertEquals("ws://127.0.0.1:39876", connection.endpointUrl)
            assertEquals(RuntimeTopology.LinuxUserspace, preferences.savedRuntimeTopology)
            assertEquals(
                "Codex app-server is running inside the bundled Linux userspace backend.",
                preferences.savedLocalRuntimeConfigSummary,
            )
            assertEquals("ready: ws://127.0.0.1:39876", preferences.savedLocalRuntimeLastHealth)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun preferenceRefreshDoesNotClobberLocalResolvedEndpoint() = runTest {
        val root = createTempDirectory("codex-repository-connection-test").toFile()
        val backend = ResolvedEndpointBackend("ws://127.0.0.1:39877")
        val preferences = EmittingPreferencesDataSource()
        val repository = CodexTabletRepository(
            preferencesRepository = preferences,
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.connect()
            advanceUntilIdle()

            val connection = repository.state.value.connection
            assertEquals(ConnectionPhase.Ready, connection.phase)
            assertEquals("ws://127.0.0.1:39877", connection.endpointUrl)
            assertEquals("ws://10.0.2.2:8765", preferences.current.endpointUrl)
            assertEquals("ready: ws://127.0.0.1:39877", preferences.current.localRuntimeLastHealth)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private class EmittingPreferencesDataSource(
    initial: PreferencesSnapshot = PreferencesSnapshot(),
) : PreferencesDataSource {
    private val flow = MutableStateFlow(initial)

    val current: PreferencesSnapshot
        get() = flow.value

    override val snapshots: Flow<PreferencesSnapshot> = flow

    override suspend fun saveEndpoint(url: String) {
        flow.value = flow.value.copy(endpointUrl = url)
    }

    override suspend fun saveAppearance(settings: AppearanceSettings) {
        flow.value = flow.value.copy(appearanceSettings = settings)
    }

    override suspend fun saveSelectedWorkspace(workspaceId: String?) {
        flow.value = flow.value.copy(selectedWorkspaceId = workspaceId)
    }

    override suspend fun saveRuntimeTopology(topology: RuntimeTopology) {
        flow.value = flow.value.copy(runtimeTopology = topology)
    }

    override suspend fun saveLocalRuntimeConfigSummary(summary: String?) {
        flow.value = flow.value.copy(localRuntimeConfigSummary = summary)
    }

    override suspend fun saveLocalRuntimeLastHealth(health: String?) {
        flow.value = flow.value.copy(localRuntimeLastHealth = health)
    }
}

private class ResolvedEndpointBackend(
    private val resolvedEndpoint: String,
) : CodexRuntimeBackend {
    private val connection = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
    private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 16)

    var requestedEndpoint: String? = null
        private set

    override val topology: RuntimeTopology = RuntimeTopology.LinuxUserspace
    override val connectionState: StateFlow<AppServerConnectionState> = connection
    override val inbound: SharedFlow<AppServerInbound> = inboundFlow
    override val disabledReason: String? = null

    override suspend fun connect(endpointUrl: String): AppServerConnectionInfo {
        requestedEndpoint = endpointUrl
        val info = AppServerConnectionInfo(
            endpointUrl = resolvedEndpoint,
            serverUserAgent = "test-local-runtime",
            platformFamily = "android",
        )
        connection.value = AppServerConnectionState.Ready(info)
        return info
    }

    override suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long,
    ): JsonElement = buildJsonObject {}

    override fun notify(method: String, params: JsonObject?) = Unit
    override fun respondSuccess(id: String, result: JsonElement) = Unit
    override fun respondError(id: String, code: Int, message: String) = Unit
    override fun disconnect() {
        connection.value = AppServerConnectionState.Disconnected
    }
}
