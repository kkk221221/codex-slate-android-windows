package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.TranscriptKind
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryTranscriptItemTest {
    @Test
    fun nonCoreToolItemsRenderTypedTranscriptCardsInsteadOfJsonDumps() = runTest {
        val root = createTempDirectory("codex-repository-transcript-item-test").toFile()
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

            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "collabAgentToolCall")
                    put("id", "collab-1")
                    put("tool", "spawnAgent")
                    put("status", "completed")
                    put("senderThreadId", "thread-main")
                    put("receiverThreadIds", buildJsonArray { add(JsonPrimitive("thread-worker")) })
                    put("model", "gpt-5.4")
                    put("prompt", "Audit the runtime bridge")
                    put("agentsStates", buildJsonObject {
                        put("thread-worker", buildJsonObject {
                            put("status", "completed")
                            put("message", "done")
                        })
                    })
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "webSearch")
                    put("id", "web-1")
                    put("query", "rusty_v8 android release asset")
                    put("action", buildJsonObject {
                        put("type", "openPage")
                        put("url", "https://github.com/denoland/rusty_v8/releases")
                    })
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "imageGeneration")
                    put("id", "image-gen-1")
                    put("status", "completed")
                    put("revisedPrompt", "A tablet terminal pane")
                    put("result", "image://generated")
                    put("savedPath", "/tmp/tablet.png")
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "enteredReviewMode")
                    put("id", "review-1")
                    put("review", "Reviewing uncommitted changes")
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "contextCompaction")
                    put("id", "compact-1")
                },
            )
            advanceUntilIdle()

            val transcript = repository.state.value.transcript.associateBy { it.id }
            val collab = transcript.getValue("collab-1")
            val webSearch = transcript.getValue("web-1")
            val imageGeneration = transcript.getValue("image-gen-1")
            val review = transcript.getValue("review-1")
            val compaction = transcript.getValue("compact-1")

            assertEquals("Collab: spawnAgent", collab.title)
            assertEquals("completed", collab.status)
            assertTrue(collab.body.contains("Sender thread: thread-main"))
            assertTrue(collab.body.contains("Receiver threads: thread-worker"))
            assertTrue(collab.body.contains("Agent states"))
            assertFalse(collab.body.trimStart().startsWith("{"))

            assertEquals("Web search", webSearch.title)
            assertTrue(webSearch.body.contains("Query: rusty_v8 android release asset"))
            assertTrue(webSearch.body.contains("Action: openPage"))
            assertTrue(webSearch.body.contains("URL: https://github.com/denoland/rusty_v8/releases"))
            assertFalse(webSearch.body.trimStart().startsWith("{"))

            assertEquals("Image generation", imageGeneration.title)
            assertTrue(imageGeneration.body.contains("Saved path: /tmp/tablet.png"))
            assertFalse(imageGeneration.body.trimStart().startsWith("{"))

            assertEquals(TranscriptKind.System, review.kind)
            assertEquals("Review mode entered", review.title)
            assertEquals("Reviewing uncommitted changes", review.body)

            assertEquals(TranscriptKind.System, compaction.kind)
            assertEquals("Context compaction", compaction.title)
            assertTrue(compaction.body.contains("compacted"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun hookCommandAndFileChangeItemsRenderStructuredTranscriptBodies() = runTest {
        val root = createTempDirectory("codex-repository-transcript-core-item-test").toFile()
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

            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "hookPrompt")
                    put("id", "hook-1")
                    put("fragments", buildJsonArray {
                        add(buildJsonObject {
                            put("text", "Follow AGENTS.md for this workspace.")
                            put("hookRunId", "hook-run-1")
                        })
                    })
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "commandExecution")
                    put("id", "cmd-1")
                    put("command", "printf ready")
                    put("cwd", "/data/data/com.openai.codex.androidtablet/files/codex/workspaces/workspace-1")
                    put("source", "userShell")
                    put("processId", "proc-1")
                    put("status", "completed")
                    put("exitCode", 0)
                    put("durationMs", 12)
                    put("aggregatedOutput", "ready")
                },
            )
            emitCompletedItem(
                backend,
                buildJsonObject {
                    put("type", "fileChange")
                    put("id", "file-1")
                    put("status", "completed")
                    put("changes", buildJsonArray {
                        add(buildJsonObject {
                            put("path", "src/Main.kt")
                            put("kind", buildJsonObject {
                                put("type", "update")
                            })
                            put("diff", "@@ -1 +1\n-old\n+new")
                        })
                    })
                },
            )
            advanceUntilIdle()

            val transcript = repository.state.value.transcript.associateBy { it.id }
            val hook = transcript.getValue("hook-1")
            val command = transcript.getValue("cmd-1")
            val fileChange = transcript.getValue("file-1")

            assertEquals(TranscriptKind.System, hook.kind)
            assertEquals("Hook prompt", hook.title)
            assertTrue(hook.body.contains("Hook run: hook-run-1"))
            assertTrue(hook.body.contains("Follow AGENTS.md"))
            assertFalse(hook.body.trimStart().startsWith("{"))

            assertEquals("printf ready", command.title)
            assertEquals("completed", command.status)
            assertTrue(command.body.contains("cwd: /data/data"))
            assertTrue(command.body.contains("process: proc-1"))
            assertTrue(command.body.contains("exit: 0"))
            assertTrue(command.body.contains("```text"))
            assertTrue(command.body.contains("ready"))
            assertFalse(command.body.trimStart().startsWith("{"))

            assertEquals("File change", fileChange.title)
            assertTrue(fileChange.body.contains("File 1: src/Main.kt"))
            assertTrue(fileChange.body.contains("Kind: update"))
            assertTrue(fileChange.body.contains("```diff"))
            assertTrue(fileChange.body.contains("+new"))
            assertEquals(3, fileChange.diffLines.size)
            assertEquals("@@", fileChange.diffLines[0].prefix)
            assertEquals("-", fileChange.diffLines[1].prefix)
            assertEquals("+", fileChange.diffLines[2].prefix)
            assertFalse(fileChange.body.trimStart().startsWith("["))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun rawResponseItemsRenderTypedTranscriptEntriesWhenUnexpectedlyReceived() = runTest {
        val root = createTempDirectory("codex-repository-raw-response-item-test").toFile()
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

            emitRawResponseItem(
                backend,
                buildJsonObject {
                    put("type", "message")
                    put("id", "msg-raw-1")
                    put("role", "assistant")
                    put("phase", "final_answer")
                    put("content", buildJsonArray {
                        add(buildJsonObject {
                            put("type", "output_text")
                            put("text", "Android runtime is ready.")
                        })
                    })
                },
            )
            emitRawResponseItem(
                backend,
                buildJsonObject {
                    put("type", "function_call")
                    put("call_id", "call-raw-1")
                    put("name", "inspect_runtime")
                    put("arguments", "{\"target\":\"termux\"}")
                },
            )
            emitRawResponseItem(
                backend,
                buildJsonObject {
                    put("type", "web_search_call")
                    put("id", "web-raw-1")
                    put("status", "completed")
                    put("action", buildJsonObject {
                        put("type", "search")
                        put("query", "rusty_v8 android")
                    })
                },
            )
            emitRawResponseItem(
                backend,
                buildJsonObject {
                    put("type", "image_generation_call")
                    put("id", "image-raw-1")
                    put("status", "completed")
                    put("revised_prompt", "Codex tablet UI")
                    put("result", "image://raw")
                },
            )
            advanceUntilIdle()

            val transcript = repository.state.value.transcript.associateBy { it.id }
            val message = transcript.getValue("raw-msg-raw-1")
            val functionCall = transcript.getValue("raw-call-raw-1")
            val webSearch = transcript.getValue("raw-web-raw-1")
            val image = transcript.getValue("raw-image-raw-1")

            assertEquals(TranscriptKind.Assistant, message.kind)
            assertEquals("Raw message: assistant", message.title)
            assertTrue(message.body.contains("Android runtime is ready."))
            assertFalse(message.body.trimStart().startsWith("{"))

            assertEquals(TranscriptKind.Tool, functionCall.kind)
            assertEquals("Raw function call: inspect_runtime", functionCall.title)
            assertTrue(functionCall.body.contains("call: call-raw-1"))
            assertTrue(functionCall.body.contains("\"target\":\"termux\""))
            assertFalse(functionCall.body.trimStart().startsWith("{"))

            assertEquals("Raw web search", webSearch.title)
            assertEquals("completed", webSearch.status)
            assertTrue(webSearch.body.contains("Query: rusty_v8 android"))
            assertFalse(webSearch.body.trimStart().startsWith("{"))

            assertEquals("Raw image generation", image.title)
            assertTrue(image.body.contains("revised prompt: Codex tablet UI"))
            assertTrue(image.body.contains("result: image://raw"))
            assertFalse(image.body.trimStart().startsWith("{"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun planAndReasoningDeltasRenderTypedTranscriptEntries() = runTest {
        val root = createTempDirectory("codex-repository-plan-reasoning-delta-test").toFile()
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
                "item/plan/delta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "plan-1")
                    put("delta", "1. Inspect runtime\n")
                },
            )
            backend.emitNotification(
                "item/plan/delta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "plan-1")
                    put("delta", "2. Verify terminal\n")
                },
            )
            backend.emitNotification(
                "item/reasoning/summaryPartAdded",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "reasoning-1")
                    put("summaryIndex", 2)
                },
            )
            backend.emitNotification(
                "item/reasoning/summaryTextDelta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "reasoning-1")
                    put("summaryIndex", 2)
                    put("delta", "Runtime bridge is using the local endpoint.")
                },
            )
            backend.emitNotification(
                "item/reasoning/textDelta",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "reasoning-1")
                    put("delta", "live scratchpad")
                },
            )
            advanceUntilIdle()

            val transcript = repository.state.value.transcript.associateBy { it.id }
            val plan = transcript.getValue("plan-1")
            val summary = transcript.getValue("reasoning-1-summary-2")

            assertEquals(TranscriptKind.Plan, plan.kind)
            assertEquals("Plan", plan.title)
            assertTrue(plan.body.contains("1. Inspect runtime"))
            assertTrue(plan.body.contains("2. Verify terminal"))

            assertEquals(TranscriptKind.Reasoning, summary.kind)
            assertEquals("Reasoning summary", summary.title)
            assertTrue(summary.body.contains("Summary part 2 started."))
            assertTrue(summary.body.contains("Runtime bridge is using the local endpoint."))
            assertEquals("live scratchpad", repository.state.value.liveReasoningText)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    private fun emitCompletedItem(
        backend: RecordingRuntimeBackend,
        item: kotlinx.serialization.json.JsonObject,
    ) {
        backend.emitNotification(
            "item/completed",
            buildJsonObject {
                put("threadId", "thread-1")
                put("turnId", "turn-1")
                put("item", item)
            },
        )
    }

    private fun emitRawResponseItem(
        backend: RecordingRuntimeBackend,
        item: kotlinx.serialization.json.JsonObject,
    ) {
        backend.emitNotification(
            "rawResponseItem/completed",
            buildJsonObject {
                put("threadId", "thread-1")
                put("turnId", "turn-1")
                put("item", item)
            },
        )
    }
}
