package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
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
class CodexTabletRepositoryTurnLifecycleTest {
    @Test
    fun newThreadTurnStartCarriesWorkspacePolicyDynamicToolsAndStructuredInput() = runTest {
        val root = createTempDirectory("codex-repository-new-turn-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::turnLifecycleResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.updateComposerModel("gpt-5.4")
            repository.updateComposerPermissionMode(ComposerPermissionMode.FullAccess)
            repository.updateComposerText("inspect")
            repository.addComposerAttachment(
                ComposerInputItem.LocalImage(
                    id = "image-1",
                    label = "screen.png",
                    path = "C:\\workspace\\screen.png",
                ),
            )

            repository.sendMessage()
            advanceUntilIdle()

            val start = backend.requests.single { it.method == "thread/start" }
            assertEquals("gpt-5.4", start.params["model"]?.jsonPrimitive?.content)
            assertEquals("never", start.params["approvalPolicy"]?.jsonPrimitive?.content)
            assertEquals("dangerFullAccess", start.params["sandboxPolicy"]!!.jsonObject["type"]?.jsonPrimitive?.content)
            assertTrue(start.params["dynamicTools"] is JsonArray)
            assertEquals(true, start.params["persistExtendedHistory"]?.jsonPrimitive?.content?.toBoolean())

            val turn = backend.requests.single { it.method == "turn/start" }
            val input = turn.params["input"]!!.jsonArray
            assertEquals("thread-created", turn.params["threadId"]?.jsonPrimitive?.content)
            assertEquals("text", input[0].jsonObject["type"]?.jsonPrimitive?.content)
            assertEquals("localImage", input[1].jsonObject["type"]?.jsonPrimitive?.content)
            assertEquals("C:\\workspace\\screen.png", input[1].jsonObject["path"]?.jsonPrimitive?.content)
            assertTrue(repository.state.value.composer.attachments.isEmpty())
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun runningTurnSteerPreservesStructuredAttachments() = runTest {
        val root = createTempDirectory("codex-repository-turn-lifecycle-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::turnLifecycleResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readThread("thread-1")
            advanceUntilIdle()

            backend.emitNotification(
                "turn/started",
                buildJsonObject {
                    put("turn", buildJsonObject {
                        put("id", "turn-1")
                    })
                },
            )
            advanceUntilIdle()

            repository.updateComposerText("check this file")
            repository.addComposerAttachment(
                ComposerInputItem.Mention(
                    id = "mention-1",
                    name = "App.kt",
                    path = "C:\\workspace\\App.kt",
                ),
            )

            repository.sendMessage()
            advanceUntilIdle()

            val steer = backend.requests.single { it.method == "turn/steer" }
            val input = steer.params["input"]!!.jsonArray
            assertEquals("text", input[0].jsonObject["type"]?.jsonPrimitive?.content)
            assertEquals("mention", input[1].jsonObject["type"]?.jsonPrimitive?.content)
            assertEquals("C:\\workspace\\App.kt", input[1].jsonObject["path"]?.jsonPrimitive?.content)
            assertTrue(repository.state.value.composer.attachments.isEmpty())
            assertEquals("", repository.state.value.composerText)
            assertTrue(repository.state.value.transcript.any { it.body.contains("mention: C:\\workspace\\App.kt") })
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun turnLifecycleResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "thread/start" -> buildJsonObject {
            put("thread", buildJsonObject {
                put("id", "thread-created")
                put("name", "Created thread")
                put("preview", "Created thread")
                put("cwd", "C:\\workspace")
                put("createdAt", 1L)
                put("updatedAt", 2L)
                put("status", buildJsonObject { put("type", "idle") })
            })
            put("model", "gpt-5.4")
            put("modelProvider", "openai")
            put("cwd", "C:\\workspace")
        }

        "thread/read" -> buildJsonObject {
            put("thread", buildJsonObject {
                put("id", "thread-1")
                put("name", "Read thread")
                put("preview", "Read thread")
                put("cwd", "C:\\workspace")
                put("createdAt", 1L)
                put("updatedAt", 2L)
                put("status", buildJsonObject { put("type", "idle") })
                put("turns", JsonArray(emptyList()))
            })
        }

        "turn/steer" -> buildJsonObject {
            put("turnId", "turn-1")
        }

        "turn/start" -> buildJsonObject {
            put("turn", buildJsonObject { put("id", "turn-created") })
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", buildJsonArray {})
        }

        else -> buildJsonObject {}
    }
