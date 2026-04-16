package com.openai.codex.androidtablet.appserver

import com.openai.codex.androidtablet.appserver.protocol.buildInitializeParams
import com.openai.codex.androidtablet.appserver.protocol.obj
import com.openai.codex.androidtablet.appserver.protocol.string
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class AppServerConnectionInfo(
    val endpointUrl: String,
    val serverUserAgent: String? = null,
    val platformFamily: String? = null,
    val platformOs: String? = null,
    val codexHome: String? = null,
)

sealed interface AppServerConnectionState {
    data object Disconnected : AppServerConnectionState
    data object Connecting : AppServerConnectionState
    data class Ready(val info: AppServerConnectionInfo) : AppServerConnectionState
    data class Failed(val message: String) : AppServerConnectionState
}

sealed interface AppServerInbound {
    data class Notification(
        val method: String,
        val params: JsonObject,
    ) : AppServerInbound

    data class ServerRequest(
        val id: String,
        val method: String,
        val params: JsonObject,
    ) : AppServerInbound
}

class JsonRpcException(
    val code: Int,
    override val message: String,
) : IOException(message)

class CodexAppServerClient(
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .retryOnConnectionFailure(true)
        .build(),
    private val json: Json = Json {
        ignoreUnknownKeys = true
    },
) {
    private val requestCounter = AtomicLong(0)
    private val pendingRequests = ConcurrentHashMap<String, CompletableDeferred<JsonElement>>()
    private val _connectionState = MutableStateFlow<AppServerConnectionState>(AppServerConnectionState.Disconnected)
    private val _inbound = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 64)

    val connectionState: StateFlow<AppServerConnectionState> = _connectionState.asStateFlow()
    val inbound: SharedFlow<AppServerInbound> = _inbound.asSharedFlow()

    @Volatile
    private var webSocket: WebSocket? = null

    @Volatile
    private var currentEndpoint: String? = null

    suspend fun connect(
        endpointUrl: String,
        bearerToken: String? = null,
    ): AppServerConnectionInfo {
        disconnect()
        _connectionState.value = AppServerConnectionState.Connecting

        val requestBuilder = Request.Builder().url(endpointUrl)
        if (!bearerToken.isNullOrBlank()) {
            requestBuilder.header("Authorization", "Bearer $bearerToken")
        }

        suspendCancellableCoroutine<Unit> { continuation ->
            val socket = httpClient.newWebSocket(requestBuilder.build(), object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    this@CodexAppServerClient.webSocket = webSocket
                    currentEndpoint = endpointUrl
                    if (continuation.isActive) {
                        continuation.resume(Unit)
                    }
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    handleIncomingMessage(text)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    failPending(JsonRpcException(code, reason.ifBlank { "Connection closed" }))
                    this@CodexAppServerClient.webSocket = null
                    if (_connectionState.value !is AppServerConnectionState.Failed) {
                        _connectionState.value = AppServerConnectionState.Disconnected
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    val message = t.message ?: "WebSocket failure"
                    failPending(t)
                    this@CodexAppServerClient.webSocket = null
                    _connectionState.value = AppServerConnectionState.Failed(message)
                    if (continuation.isActive) {
                        continuation.resumeWithException(t)
                    }
                }
            })
            continuation.invokeOnCancellation {
                socket.cancel()
            }
        }

        val initializeResult = request(
            method = "initialize",
            params = buildInitializeParams(
                clientName = "codex-android-tablet",
                clientTitle = "Codex Android Tablet",
                version = "0.1.0",
            ),
        )
        notify("initialized")

        val info = parseInitializeInfo(endpointUrl, initializeResult)
        _connectionState.value = AppServerConnectionState.Ready(info)
        return info
    }

    suspend fun request(
        method: String,
        params: JsonObject,
        timeoutMs: Long = 30_000,
    ): JsonElement {
        val id = requestCounter.incrementAndGet().toString()
        val deferred = CompletableDeferred<JsonElement>()
        pendingRequests[id] = deferred
        sendJsonRpcMessage(
            buildJsonObject {
                put("jsonrpc", JsonPrimitive("2.0"))
                put("id", JsonPrimitive(id))
                put("method", JsonPrimitive(method))
                put("params", params)
            },
        )
        return try {
            withTimeout(timeoutMs) { deferred.await() }
        } catch (t: Throwable) {
            pendingRequests.remove(id)
            throw t
        }
    }

    fun notify(
        method: String,
        params: JsonObject? = null,
    ) {
        sendJsonRpcMessage(
            buildJsonObject {
                put("jsonrpc", JsonPrimitive("2.0"))
                put("method", JsonPrimitive(method))
                if (params != null) {
                    put("params", params)
                }
            },
        )
    }

    fun respondSuccess(id: String, result: JsonElement) {
        sendJsonRpcMessage(
            buildJsonObject {
                put("jsonrpc", JsonPrimitive("2.0"))
                put("id", JsonPrimitive(id))
                put("result", result)
            },
        )
    }

    fun respondError(id: String, code: Int, message: String) {
        sendJsonRpcMessage(
            buildJsonObject {
                put("jsonrpc", JsonPrimitive("2.0"))
                put("id", JsonPrimitive(id))
                put("error", buildJsonObject {
                    put("code", JsonPrimitive(code))
                    put("message", JsonPrimitive(message))
                })
            },
        )
    }

    fun disconnect() {
        val socket = webSocket
        webSocket = null
        currentEndpoint = null
        socket?.close(1000, "Client disconnect")
        failPending(CancellationException("Disconnected"))
        _connectionState.value = AppServerConnectionState.Disconnected
    }

    private fun parseInitializeInfo(
        endpointUrl: String,
        initializeResult: JsonElement,
    ): AppServerConnectionInfo {
        val obj = initializeResult.jsonObject
        return AppServerConnectionInfo(
            endpointUrl = endpointUrl,
            serverUserAgent = obj.string("userAgent") ?: obj.string("serverUserAgent"),
            platformFamily = obj.string("platformFamily") ?: obj.obj("platform")?.string("family"),
            platformOs = obj.string("platformOs") ?: obj.obj("platform")?.string("os"),
            codexHome = obj.string("codexHome"),
        )
    }

    private fun sendJsonRpcMessage(message: JsonObject) {
        val socket = webSocket ?: throw IOException("WebSocket is not connected")
        val payload = json.encodeToString(JsonObject.serializer(), message)
        val sent = socket.send(payload)
        if (!sent) {
            throw IOException("Failed to send websocket message")
        }
    }

    private fun handleIncomingMessage(text: String) {
        val payload = runCatching { json.parseToJsonElement(text).jsonObject }.getOrElse { return }
        val idElement = payload["id"]
        val method = payload.string("method")
        when {
            idElement != null && method != null -> {
                val id = idElement.jsonPrimitive.content
                _inbound.tryEmit(
                    AppServerInbound.ServerRequest(
                        id = id,
                        method = method,
                        params = payload.obj("params") ?: buildJsonObject {},
                    ),
                )
            }

            method != null -> {
                _inbound.tryEmit(
                    AppServerInbound.Notification(
                        method = method,
                        params = payload.obj("params") ?: buildJsonObject {},
                    ),
                )
            }

            idElement != null -> {
                val id = idElement.jsonPrimitive.content
                val pending = pendingRequests.remove(id) ?: return
                val error = payload.obj("error")
                if (error != null) {
                    pending.completeExceptionally(
                        JsonRpcException(
                            code = error["code"]?.jsonPrimitive?.intOrNull ?: -32000,
                            message = error["message"]?.jsonPrimitive?.contentOrNull ?: "Unknown JSON-RPC error",
                        ),
                    )
                } else {
                    pending.complete(payload["result"] ?: JsonPrimitive("ok"))
                }
            }
        }
    }

    private fun failPending(throwable: Throwable) {
        val iterator = pendingRequests.entries.iterator()
        while (iterator.hasNext()) {
            val entry = iterator.next()
            iterator.remove()
            entry.value.completeExceptionally(throwable)
        }
    }
}
