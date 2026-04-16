package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.BackendCapabilityPhase
import com.openai.codex.androidtablet.model.McpResourceUiState
import com.openai.codex.androidtablet.model.UserInputPromptKind
import com.openai.codex.androidtablet.model.AppExternalAction
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.async
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryMcpTest {
    @Test
    fun mcpReloadAndOAuthUseRuntimeBackendAndExternalActionBoundary() = runTest {
        val root = createTempDirectory("codex-repository-mcp-reload-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::mcpResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.reloadMcpServers()
            advanceUntilIdle()

            val oauthAction = async { repository.externalActions.first() }
            repository.startMcpOAuthLogin("browser", listOf("repo", "profile"))
            advanceUntilIdle()
            backend.emitNotification(
                "mcpServer/oauthLogin/completed",
                buildJsonObject {
                    put("name", "browser")
                    put("success", true)
                },
            )
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val oauthRequest = backend.requests.single { it.method == "mcpServer/oauth/login" }
            val mcpState = repository.state.value.settings.mcp

            assertTrue(methods.contains("config/mcpServer/reload"))
            assertTrue(methods.contains("mcpServerStatus/list"))
            assertEquals("browser", oauthRequest.params["name"]?.jsonPrimitive?.content)
            assertEquals(listOf("repo", "profile"), oauthRequest.params["scopes"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertEquals(BackendCapabilityPhase.Ready, mcpState.capability.phase)
            assertEquals("browser", mcpState.servers.single().name)
            assertEquals(BackendCapabilityPhase.Ready, repository.state.value.settings.mcp.oauth.capability.phase)
            assertEquals("browser", repository.state.value.settings.mcp.oauth.serverName)
            assertEquals(listOf("repo", "profile"), repository.state.value.settings.mcp.oauth.requestedScopes)
            assertEquals(true, repository.state.value.settings.mcp.oauth.success)
            assertEquals(AppExternalAction.OpenUrl("https://example.com/mcp/oauth"), oauthAction.await())
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun mcpResourceReadRequiresSelectedThreadThenUsesRuntimeBackend() = runTest {
        val root = createTempDirectory("codex-repository-mcp-resource-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::mcpResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        val resource = McpResourceUiState(
            serverName = "browser-tools",
            name = "active-tab",
            uri = "browser://tabs/active",
            mimeType = "text/markdown",
        )
        try {
            repository.readMcpResource(resource)
            advanceUntilIdle()

            assertEquals(BackendCapabilityPhase.Disabled, repository.state.value.settings.mcp.resourceRead.capability.phase)
            assertTrue(backend.requests.none { it.method == "mcpServer/resource/read" })

            repository.readThread("thread-1")
            advanceUntilIdle()
            repository.readMcpResource(resource)
            advanceUntilIdle()

            val request = backend.requests.single { it.method == "mcpServer/resource/read" }
            val read = repository.state.value.settings.mcp.resourceRead
            assertEquals("thread-1", request.params["threadId"]?.jsonPrimitive?.content)
            assertEquals("browser-tools", request.params["server"]?.jsonPrimitive?.content)
            assertEquals("browser://tabs/active", request.params["uri"]?.jsonPrimitive?.content)
            assertEquals(BackendCapabilityPhase.Ready, read.capability.phase)
            assertEquals("# Active tab", read.contents.single().text)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun localMcpExecutableWriteUsesConfigBatchWriteThenReloadsServers() = runTest {
        val root = createTempDirectory("codex-repository-mcp-local-executable-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::mcpResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.writeLocalMcpServerConfig(
                serverName = "local-tools",
                command = "node",
                args = "server.js --stdio",
                cwd = "C:\\mcp",
            )
            advanceUntilIdle()

            val batchWrite = backend.requests.single { it.method == "config/batchWrite" }
            val edit = batchWrite.params["edits"]!!.jsonArray.single().jsonObject
            val value = edit["value"]!!.jsonObject
            val methods = backend.requests.map { it.method }

            assertEquals("mcp_servers.local-tools", edit["keyPath"]?.jsonPrimitive?.content)
            assertEquals("node", value["command"]?.jsonPrimitive?.content)
            assertEquals(listOf("server.js", "--stdio"), value["args"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertEquals("C:\\mcp", value["cwd"]?.jsonPrimitive?.content)
            assertTrue(value["enabled"]!!.jsonPrimitive.content.toBoolean())
            assertTrue(methods.contains("config/mcpServer/reload"))
            assertTrue(methods.contains("mcpServerStatus/list"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun mcpElicitationServerRequestParsesAndRespondsThroughBackend() = runTest {
        val root = createTempDirectory("codex-repository-mcp-elicitation-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()
            backend.emitServerRequest("request-1", "mcpServer/elicitation/request", mcpElicitationRequest())
            advanceUntilIdle()

            val prompt = repository.state.value.pendingUserInput.single()
            assertEquals(UserInputPromptKind.McpElicitationForm, prompt.kind)
            assertEquals("assistant", prompt.questions.single { it.id == "mode" }.options.first().value)
            assertTrue(prompt.questions.single { it.id == "targets" }.allowsMultiple)

            repository.respondToUserInput(
                prompt = prompt,
                answers = mapOf(
                    "mode" to listOf("assistant"),
                    "targets" to listOf("transcript", "git"),
                ),
            )
            advanceUntilIdle()

            val response = backend.successResponses.single()
            val content = response.result.jsonObject["content"]!!.jsonObject
            assertEquals("request-1", response.id)
            assertEquals("assistant", content["mode"]?.jsonPrimitive?.content)
            assertEquals(listOf("transcript", "git"), content["targets"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertTrue(repository.state.value.pendingUserInput.isEmpty())
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun mcpToolCallProgressNotificationUpdatesTypedTranscriptCard() = runTest {
        val root = createTempDirectory("codex-repository-mcp-progress-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()
            backend.emitNotification(
                "item/mcpToolCall/progress",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "mcp-call-1")
                    put("message", "Reading browser resource metadata")
                },
            )
            advanceUntilIdle()

            val entry = repository.state.value.transcript.single { it.id == "mcp-call-1" }
            assertEquals("MCP tool progress", entry.title)
            assertEquals("turn-1", entry.turnId)
            assertEquals("Reading browser resource metadata", entry.body)
            assertEquals("progress", entry.status)

            backend.emitNotification(
                "item/mcpToolCall/progress",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "mcp-call-1")
                    put("message", "Reading browser resource body")
                },
            )
            advanceUntilIdle()

            val progress = repository.state.value.settings.mcp.progress.single { it.itemId == "mcp-call-1" }
            assertEquals("thread-1", progress.threadId)
            assertEquals("turn-1", progress.turnId)
            assertEquals("Reading browser resource body", progress.latestMessage)
            assertEquals(
                listOf("Reading browser resource metadata", "Reading browser resource body"),
                progress.messages,
            )
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun mcpToolCallItemCompletionRendersStructuredToolCard() = runTest {
        val root = createTempDirectory("codex-repository-mcp-item-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()
            backend.emitNotification(
                "item/completed",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("item", buildJsonObject {
                        put("type", "mcpToolCall")
                        put("id", "mcp-call-2")
                        put("server", "browser")
                        put("tool", "read_resource")
                        put("status", "completed")
                        put("arguments", buildJsonObject {
                            put("uri", "browser://tabs/active")
                        })
                        put("result", buildJsonObject {
                            put("content", "# Active tab")
                        })
                    })
                },
            )
            advanceUntilIdle()

            val entry = repository.state.value.transcript.single { it.id == "mcp-call-2" }
            assertEquals("browser.read_resource", entry.title)
            assertEquals("completed", entry.status)
            assertTrue(entry.body.contains("Arguments"))
            assertTrue(entry.body.contains("Result"))
            assertTrue(entry.body.contains("browser://tabs/active"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun mcpResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "thread/read" -> buildJsonObject {
            put("thread", mcpThreadPayload(params["threadId"]?.jsonPrimitive?.content ?: "thread-1"))
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", buildJsonArray {})
        }

        "mcpServer/resource/read" -> buildJsonObject {
            put("contents", buildJsonArray {
                add(buildJsonObject {
                    put("uri", "browser://tabs/active")
                    put("mimeType", "text/markdown")
                    put("text", "# Active tab")
                })
            })
        }

        "mcpServerStatus/list" -> buildJsonObject {
            put("data", buildJsonArray {
                add(buildJsonObject {
                    put("name", "browser")
                    put("startupStatus", "ready")
                    put("tools", buildJsonArray {
                        add(buildJsonObject {
                            put("name", "open_url")
                            put("description", "Open a URL in the Android WebView host.")
                        })
                    })
                    put("resources", buildJsonArray {
                        add(buildJsonObject {
                            put("name", "Active tab")
                            put("uri", "browser://tabs/active")
                            put("mimeType", "text/markdown")
                        })
                    })
                })
            })
        }

        "config/mcpServer/reload" -> buildJsonObject {}

        "config/batchWrite" -> buildJsonObject {
            put("version", "test-version")
        }

        "mcpServer/oauth/login" -> buildJsonObject {
            put("authorizationUrl", "https://example.com/mcp/oauth")
        }

        else -> buildJsonObject {}
    }

private fun mcpThreadPayload(id: String): JsonObject =
    buildJsonObject {
        put("id", id)
        put("name", "MCP thread")
        put("preview", "MCP thread")
        put("cwd", "C:\\workspace")
        put("createdAt", 1L)
        put("updatedAt", 2L)
        put("status", buildJsonObject { put("type", "idle") })
        put("turns", buildJsonArray {})
    }

private fun mcpElicitationRequest(): JsonObject =
    buildJsonObject {
        put("serverName", "browser")
        put("mode", "form")
        put("threadId", "thread-1")
        put("turnId", "turn-1")
        put("message", "Choose browser control behavior.")
        put("requestedSchema", buildJsonObject {
            put("required", buildJsonArray { add(JsonPrimitive("mode")) })
            put("properties", buildJsonObject {
                put("mode", buildJsonObject {
                    put("type", "string")
                    put("title", "Control mode")
                    put("oneOf", buildJsonArray {
                        add(buildJsonObject {
                            put("title", "Assistant control")
                            put("const", "assistant")
                        })
                        add(buildJsonObject {
                            put("title", "User control")
                            put("const", "user")
                        })
                    })
                })
                put("targets", buildJsonObject {
                    put("type", "array")
                    put("title", "Targets")
                    put("items", buildJsonObject {
                        put("enum", buildJsonArray {
                            add(JsonPrimitive("transcript"))
                            add(JsonPrimitive("git"))
                        })
                    })
                })
            })
        })
    }
