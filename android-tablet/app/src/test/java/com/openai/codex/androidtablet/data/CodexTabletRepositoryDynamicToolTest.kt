package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.RightPane
import java.io.File
import java.util.Base64
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryDynamicToolTest {
    @Test
    fun embeddedBrowserDynamicToolNavigatesBrowserThroughRepositoryState() = runTest {
        val root = createTempDirectory("codex-repository-dynamic-tool-test").toFile()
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
            backend.emitServerRequest(
                id = "tool-request-1",
                method = "item/tool/call",
                params = buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("callId", "call-1")
                    put("tool", "embedded_browser")
                    put("arguments", buildJsonObject {
                        put("action", "navigate")
                        put("url", "https://example.com/docs")
                    })
                },
            )
            advanceUntilIdle()

            val response = backend.successResponses.single()
            val result = response.result.jsonObject
            val state = repository.state.value

            assertEquals("tool-request-1", response.id)
            assertTrue(result["success"]!!.jsonPrimitive.content.toBoolean())
            assertEquals(RightPane.Browser, state.rightPane)
            assertEquals("https://example.com/docs", state.browser.currentUrl)
            assertEquals("example.com", state.browser.title)
            assertTrue(state.browser.automation.pendingAction.orEmpty().contains("navigate"))
            assertTrue(state.transcript.any { it.title == "Dynamic tool: embedded_browser" })
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun unsupportedDynamicToolReturnsTypedNonSuccessResult() = runTest {
        val root = createTempDirectory("codex-repository-dynamic-tool-unsupported-test").toFile()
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
            backend.emitServerRequest(
                id = "tool-request-2",
                method = "item/tool/call",
                params = buildJsonObject {
                    put("callId", "call-2")
                    put("tool", "browser.click")
                    put("arguments", buildJsonObject {})
                },
            )
            advanceUntilIdle()

            val result = backend.successResponses.single().result.jsonObject
            val contentText = result["contentItems"]!!
                .jsonArray
                .single()
                .jsonObject["text"]!!
                .jsonPrimitive
                .content

            assertFalse(result["success"]!!.jsonPrimitive.content.toBoolean())
            assertTrue(contentText.contains("not in the Android dynamic tool allowlist"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun fsDynamicToolsReadThroughRepositoryBackend() = runTest {
        val root = createTempDirectory("codex-repository-dynamic-tool-fs-test").toFile()
        val workspace = File(root, "workspaces/workspace-1").apply { mkdirs() }
        val backend = RecordingRuntimeBackend { method, params ->
            when (method) {
                "fs/readFile" -> {
                    assertEquals(
                        File(workspace, "README.md").absolutePath.replace('\\', '/'),
                        params["path"]!!.jsonPrimitive.content.replace('\\', '/'),
                    )
                    buildJsonObject {
                        put("dataBase64", Base64.getEncoder().encodeToString("hello from fs".toByteArray()))
                    }
                }
                "fs/readDirectory" -> buildJsonObject {
                    put("entries", kotlinx.serialization.json.buildJsonArray {
                        add(buildJsonObject {
                            put("fileName", "README.md")
                            put("isDirectory", false)
                            put("isFile", true)
                        })
                    })
                }
                else -> buildJsonObject {}
            }
        }
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()
            backend.emitServerRequest(
                id = "tool-request-fs-read",
                method = "item/tool/call",
                params = buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("callId", "call-fs-read")
                    put("tool", "android.fs.readFile")
                    put("arguments", buildJsonObject { put("path", "README.md") })
                },
            )
            backend.emitServerRequest(
                id = "tool-request-fs-list",
                method = "item/tool/call",
                params = buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("callId", "call-fs-list")
                    put("tool", "android.fs.readDirectory")
                    put("arguments", buildJsonObject { put("path", ".") })
                },
            )
            advanceUntilIdle()

            val responses = backend.successResponses.associateBy { it.id }
            assertTrue(responses["tool-request-fs-read"]!!.result.jsonObject["success"]!!.jsonPrimitive.content.toBoolean())
            assertTrue(responses["tool-request-fs-list"]!!.result.jsonObject["success"]!!.jsonPrimitive.content.toBoolean())
            assertTrue(backend.requests.any { it.method == "fs/readFile" })
            assertTrue(backend.requests.any { it.method == "fs/readDirectory" })
            assertTrue(repository.state.value.transcript.any { it.title == "Dynamic tool: android.fs.readFile" })
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun dynamicToolCallItemCompletionRendersStructuredToolCard() = runTest {
        val root = createTempDirectory("codex-repository-dynamic-tool-item-test").toFile()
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
                        put("type", "dynamicToolCall")
                        put("id", "dynamic-call-1")
                        put("tool", "embedded_browser")
                        put("status", "completed")
                        put("success", true)
                        put("arguments", buildJsonObject {
                            put("action", "get_state")
                        })
                    })
                },
            )
            advanceUntilIdle()

            val entry = repository.state.value.transcript.single { it.id == "dynamic-call-1" }
            assertEquals("Dynamic tool: embedded_browser", entry.title)
            assertEquals("completed", entry.status)
            assertTrue(entry.body.contains("Arguments"))
            assertTrue(entry.body.contains("Success: true"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}
