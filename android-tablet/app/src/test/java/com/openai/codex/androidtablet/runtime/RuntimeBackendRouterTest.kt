package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.RuntimeTopology
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RuntimeBackendRouterTest {
    @Test
    fun selectTopologyRoutesRequestsToActiveBackendAndDisconnectsPreviousBackend() = runTest {
        val remote = FakeBackend(RuntimeTopology.RemoteAppServer, "ws://remote")
        val local = FakeBackend(RuntimeTopology.TermuxLocal, "ws://127.0.0.1:39876")
        val linux = FakeBackend(RuntimeTopology.LinuxUserspace, "ws://127.0.0.1:39877")
        val router = RuntimeBackendRouter(
            initialTopology = RuntimeTopology.LinuxUserspace,
            backends = mapOf(
                RuntimeTopology.RemoteAppServer to remote,
                RuntimeTopology.LinuxUserspace to linux,
                RuntimeTopology.TermuxLocal to local,
            ),
            scope = backgroundScope,
        )

        assertEquals(RuntimeTopology.LinuxUserspace, router.topology)
        assertEquals("ws://127.0.0.1:39877", router.connect("ws://ignored").endpointUrl)
        router.request("thread/list", buildJsonObject {})
        assertEquals(listOf("thread/list"), linux.requests)

        router.selectTopology(RuntimeTopology.TermuxLocal)
        assertTrue(linux.disconnected)
        assertEquals(RuntimeTopology.TermuxLocal, router.topology)
        assertEquals("ws://127.0.0.1:39876", router.connect("ws://ignored").endpointUrl)
        router.request("thread/archive", buildJsonObject {})
        assertEquals(listOf("thread/archive"), local.requests)

        router.selectTopology(RuntimeTopology.RemoteAppServer)
        assertTrue(local.disconnected)
        assertEquals(RuntimeTopology.RemoteAppServer, router.topology)
        assertEquals("ws://remote", router.connect("ws://10.0.2.2:8765").endpointUrl)
        router.request("account/read", buildJsonObject {})
        assertEquals(listOf("account/read"), remote.requests)
    }

    private class FakeBackend(
        override val topology: RuntimeTopology,
        private val resolvedEndpoint: String,
    ) : CodexRuntimeBackend {
        private val connection = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
        private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 16)

        val requests = mutableListOf<String>()
        var disconnected = false

        override val connectionState: StateFlow<AppServerConnectionState> = connection
        override val inbound: SharedFlow<AppServerInbound> = inboundFlow
        override val disabledReason: String? = null

        override suspend fun connect(endpointUrl: String): AppServerConnectionInfo {
            disconnected = false
            val info = AppServerConnectionInfo(endpointUrl = resolvedEndpoint)
            connection.value = AppServerConnectionState.Ready(info)
            return info
        }

        override suspend fun request(
            method: String,
            params: JsonObject,
            timeoutMs: Long,
        ): JsonElement {
            requests += method
            return buildJsonObject {}
        }

        override fun notify(method: String, params: JsonObject?) = Unit
        override fun respondSuccess(id: String, result: JsonElement) = Unit
        override fun respondError(id: String, code: Int, message: String) = Unit
        override fun disconnect() {
            disconnected = true
            connection.value = AppServerConnectionState.Disconnected
        }
    }
}
