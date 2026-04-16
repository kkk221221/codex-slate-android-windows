package com.openai.codex.androidtablet.appserver

import com.openai.codex.androidtablet.appserver.protocol.textInputPayload
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CodexAppServerClientTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun connect_performsInitializeHandshake_andReceivesInboundMessages() = runBlocking {
        val initializeSeen = CountDownLatch(1)
        val initializedSeen = CountDownLatch(1)
        val responseSent = CountDownLatch(1)
        var serverSocket: WebSocket? = null
        val server = MockWebServer()
        server.enqueue(
            MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                    serverSocket = webSocket
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val message = json.parseToJsonElement(text).jsonObject
                    when (message["method"]?.jsonPrimitive?.content) {
                        "initialize" -> {
                            initializeSeen.countDown()
                            webSocket.send(
                                """
                                {"jsonrpc":"2.0","id":"1","result":{"userAgent":"codex-test","codexHome":"/tmp/codex","platformFamily":"linux","platformOs":"ubuntu"}}
                                """.trimIndent(),
                            )
                        }
                        "initialized" -> {
                            assertTrue(message["params"] == null)
                            initializedSeen.countDown()
                            webSocket.send("""{"jsonrpc":"2.0","method":"thread/started","params":{"thread":{"id":"thr_1","preview":"hello","ephemeral":false,"modelProvider":"openai","createdAt":1,"updatedAt":2,"status":{"type":"idle"},"cwd":"/tmp","name":"Demo","turns":[]}}}""")
                            webSocket.send("""{"jsonrpc":"2.0","id":"req-1","method":"item/tool/requestUserInput","params":{"threadId":"thr_1","turnId":"turn_1","itemId":"item_1","questions":[{"id":"q1","header":"Need input","question":"Which path?","isOther":true,"isSecret":false,"options":[{"label":"A","description":"Option A"}]}]}}""")
                        }
                        else -> {
                            if (message["id"]?.jsonPrimitive?.content == "req-1") {
                                responseSent.countDown()
                            }
                        }
                    }
                }
            }),
        )
        server.start()

        val client = CodexAppServerClient()
        val inboundEvents = mutableListOf<AppServerInbound>()
        val collector = launch {
            client.inbound.collect { inbound ->
                inboundEvents += inbound
                if (inboundEvents.size >= 2) {
                    return@collect
                }
            }
        }

        val info = client.connect(server.url("/").toString().replace("http", "ws"))
        client.respondSuccess(
            "req-1",
            buildJsonObject {
                put("answers", buildJsonObject {
                    put("q1", buildJsonObject {
                        put("answers", kotlinx.serialization.json.buildJsonArray { add(JsonPrimitive("A")) })
                    })
                })
            },
        )

        assertTrue(initializeSeen.await(5, TimeUnit.SECONDS))
        assertTrue(initializedSeen.await(5, TimeUnit.SECONDS))
        assertTrue(responseSent.await(5, TimeUnit.SECONDS))
        withTimeout(5_000) {
            while (inboundEvents.size < 2) {
                delay(25)
            }
        }
        assertEquals("codex-test", info.serverUserAgent)
        assertEquals("linux", info.platformFamily)
        assertEquals(2, inboundEvents.size)

        client.disconnect()
        serverSocket?.close(1000, "done")
        delay(200)
        collector.cancelAndJoin()
        server.shutdown()
    }

    @Test
    fun request_sendsJsonRpcRequest_andReceivesResult() = runBlocking {
        val threadStartSeen = CountDownLatch(1)
        var serverSocket: WebSocket? = null
        val server = MockWebServer()
        server.enqueue(
            MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                    serverSocket = webSocket
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val message = json.parseToJsonElement(text).jsonObject
                    when (message["method"]?.jsonPrimitive?.content) {
                        "initialize" -> webSocket.send("""{"jsonrpc":"2.0","id":"1","result":{"userAgent":"codex-test","codexHome":"/tmp/codex","platformFamily":"linux","platformOs":"ubuntu"}}""")
                        "initialized" -> Unit
                        "thread/start" -> {
                            threadStartSeen.countDown()
                            webSocket.send("""{"jsonrpc":"2.0","id":"2","result":{"thread":{"id":"thr_2","preview":"new","ephemeral":false,"modelProvider":"openai","createdAt":1,"updatedAt":1,"status":{"type":"idle"},"cwd":"/tmp","name":"New","turns":[]}}}""")
                        }
                        "turn/start" -> {
                            webSocket.send("""{"jsonrpc":"2.0","id":"3","result":{"turn":{"id":"turn_2","items":[],"status":{"type":"running"},"error":null}}}""")
                        }
                    }
                }
            }),
        )
        server.start()

        val client = CodexAppServerClient()
        client.connect(server.url("/").toString().replace("http", "ws"))
        val threadResponse = client.request(
            "thread/start",
            buildJsonObject {
                put("experimentalRawEvents", JsonPrimitive(false))
                put("persistExtendedHistory", JsonPrimitive(true))
            },
        ).jsonObject
        val turnResponse = client.request(
            "turn/start",
            buildJsonObject {
                put("threadId", JsonPrimitive("thr_2"))
                put("input", kotlinx.serialization.json.buildJsonArray {
                    add(textInputPayload("hello"))
                })
            },
        ).jsonObject

        assertTrue(threadStartSeen.await(5, TimeUnit.SECONDS))
        assertEquals("thr_2", (threadResponse["thread"] as JsonObject)["id"]?.let { (it as JsonPrimitive).content })
        assertEquals("turn_2", (turnResponse["turn"] as JsonObject)["id"]?.let { (it as JsonPrimitive).content })

        client.disconnect()
        serverSocket?.close(1000, "done")
        delay(200)
        server.shutdown()
    }
}
