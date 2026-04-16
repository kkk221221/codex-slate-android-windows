package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.UiNoticeKind
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryConfigTest {
    @Test
    fun refreshConfigReadsConfigAndManagedRequirements() = runTest {
        val root = createTempDirectory("codex-repository-config-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::configResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshConfig()
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val settings = repository.state.value.settings

            assertTrue(methods.contains("config/read"))
            assertTrue(methods.contains("configRequirements/read"))
            assertTrue(settings.currentConfigSummary.orEmpty().contains("gpt-5.4"))
            assertTrue(settings.configRequirementsSummary.orEmpty().contains("allowedApprovalPolicies"))
            assertTrue(settings.configRequirementsSummary.orEmpty().contains("onRequest"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun configWritesUseRuntimeBackendAndRefreshConfig() = runTest {
        val root = createTempDirectory("codex-repository-config-write-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::configResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.updateComposerModel("gpt-5.4")
            repository.writeSelectedModelConfig()
            advanceUntilIdle()

            repository.batchWriteComposerDefaultsConfig()
            advanceUntilIdle()

            val valueWrite = backend.requests.single { it.method == "config/value/write" }
            val batchWrite = backend.requests.single { it.method == "config/batchWrite" }
            val edits = batchWrite.params["edits"]!!.jsonArray
            val settings = repository.state.value.settings

            assertTrue(valueWrite.params["keyPath"].toString().contains("model"))
            assertTrue(valueWrite.params["value"].toString().contains("gpt-5.4"))
            assertTrue(edits.any { it.jsonObject["keyPath"].toString().contains("model") })
            assertTrue(edits.any { it.jsonObject["keyPath"].toString().contains("model_reasoning_effort") })
            assertTrue(batchWrite.params["reloadUserConfig"].toString().contains("true"))
            assertTrue(settings.configWriteStatus.orEmpty().contains("config/batchWrite"))
            assertTrue(backend.requests.count { it.method == "config/read" } >= 2)
            assertTrue(backend.requests.count { it.method == "configRequirements/read" } >= 2)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun customModelProviderWriteRegistersProviderAndSelectsModel() = runTest {
        val root = createTempDirectory("codex-repository-config-provider-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::configResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.writeCustomModelProviderConfig(
                providerId = " openai-compatible ",
                providerName = " Custom Gateway ",
                baseUrl = " https://api.example.com/v1 ",
                modelId = " gpt-custom ",
                apiKey = " sk-test ",
                wireApi = "responses",
            )
            advanceUntilIdle()

            val batchWrite = backend.requests.single { it.method == "config/batchWrite" }
            val edits = batchWrite.params["edits"]!!.jsonArray.map { it.jsonObject }
            val providerEdit = edits.single { it["keyPath"].toString().contains("model_providers.openai-compatible") }
            val providerValue = providerEdit["value"]!!.jsonObject

            assertEquals(JsonPrimitive("Custom Gateway"), providerValue["name"])
            assertEquals(JsonPrimitive("https://api.example.com/v1"), providerValue["base_url"])
            assertEquals(JsonPrimitive("responses"), providerValue["wire_api"])
            assertEquals(JsonPrimitive(false), providerValue["requires_openai_auth"])
            assertEquals(JsonPrimitive("sk-test"), providerValue["experimental_bearer_token"])
            assertTrue(edits.any { it["keyPath"] == JsonPrimitive("model_provider") && it["value"] == JsonPrimitive("openai-compatible") })
            assertTrue(edits.any { it["keyPath"] == JsonPrimitive("model") && it["value"] == JsonPrimitive("gpt-custom") })
            assertEquals(JsonPrimitive(true), batchWrite.params["reloadUserConfig"])
            assertEquals("gpt-custom", repository.state.value.composer.modelId)
            assertTrue(repository.state.value.settings.configWriteStatus.orEmpty().contains("model provider"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun runtimeWarningsRenderTypedNotices() = runTest {
        val root = createTempDirectory("codex-repository-runtime-notice-test").toFile()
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
                "error",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("willRetry", true)
                    put("error", buildJsonObject {
                        put("message", "temporary outage")
                        put("additionalDetails", "retrying")
                    })
                },
            )
            backend.emitNotification(
                "configWarning",
                buildJsonObject {
                    put("summary", "Invalid sandbox mode")
                    put("details", "Use workspace-write.")
                    put("path", "C:\\codex\\config.toml")
                    put("range", buildJsonObject {
                        put("start", buildJsonObject {
                            put("line", 4)
                            put("column", 2)
                        })
                        put("end", buildJsonObject {
                            put("line", 4)
                            put("column", 16)
                        })
                    })
                },
            )
            backend.emitNotification(
                "model/rerouted",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("fromModel", "gpt-5.4-mini")
                    put("toModel", "gpt-5.4")
                    put("reason", "requested_reasoning_effort")
                },
            )
            backend.emitNotification(
                "deprecationNotice",
                buildJsonObject {
                    put("summary", "Legacy config key")
                    put("details", "Use the new approval setting.")
                },
            )
            advanceUntilIdle()

            val notices = repository.state.value.notices
            val byKind = notices.associateBy { it.kind }

            assertEquals("temporary outage", repository.state.value.lastError)
            assertEquals("Transient app-server error", byKind.getValue(UiNoticeKind.Error).title)
            assertEquals("retrying", byKind.getValue(UiNoticeKind.Error).details)
            assertEquals("Invalid sandbox mode", byKind.getValue(UiNoticeKind.ConfigWarning).message)
            assertEquals("C:\\codex\\config.toml", byKind.getValue(UiNoticeKind.ConfigWarning).path)
            assertEquals("4:2-4:16", byKind.getValue(UiNoticeKind.ConfigWarning).rangeLabel)
            assertEquals("gpt-5.4-mini -> gpt-5.4", byKind.getValue(UiNoticeKind.ModelReroute).message)
            assertTrue(byKind.getValue(UiNoticeKind.ModelReroute).details.orEmpty().contains("requested_reasoning_effort"))
            assertEquals("Legacy config key", byKind.getValue(UiNoticeKind.Deprecation).message)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun tokenUsageNotificationUpdatesTypedState() = runTest {
        val root = createTempDirectory("codex-repository-token-usage-test").toFile()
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
                "thread/tokenUsage/updated",
                buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("tokenUsage", buildJsonObject {
                        put("modelContextWindow", 128000)
                        put("total", buildJsonObject {
                            put("totalTokens", 8400)
                            put("inputTokens", 6200)
                            put("cachedInputTokens", 1200)
                            put("outputTokens", 1700)
                            put("reasoningOutputTokens", 500)
                        })
                        put("last", buildJsonObject {
                            put("totalTokens", 1200)
                            put("inputTokens", 900)
                            put("cachedInputTokens", 300)
                            put("outputTokens", 220)
                            put("reasoningOutputTokens", 80)
                        })
                    })
                },
            )
            advanceUntilIdle()

            val usage = repository.state.value.tokenUsage
            val notice = repository.state.value.notices.last()
            assertEquals("thread-1", usage.threadId)
            assertEquals("turn-1", usage.turnId)
            assertEquals(8400L, usage.total.totalTokens)
            assertEquals(1200L, usage.total.cachedInputTokens)
            assertEquals(80L, usage.last.reasoningOutputTokens)
            assertEquals(128000L, usage.modelContextWindow)
            assertEquals(UiNoticeKind.TokenUsage, notice.kind)
            assertTrue(notice.message.contains("8400 tokens"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun configResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "config/read" -> buildJsonObject {
            put("config", buildJsonObject {
                put("model", "gpt-5.4")
                put("approvalPolicy", "onRequest")
            })
        }

        "configRequirements/read" -> buildJsonObject {
            put("requirements", buildJsonObject {
                put("allowedApprovalPolicies", buildJsonArray {
                    add(JsonPrimitive("onRequest"))
                    add(JsonPrimitive("never"))
                })
                put("allowedSandboxModes", buildJsonArray {
                    add(JsonPrimitive("workspaceWrite"))
                })
            })
        }

        "config/value/write",
        "config/batchWrite",
        -> buildJsonObject {
            put("status", "ok")
            put("version", "v2")
            put("filePath", "C:\\codex\\config.toml")
        }

        else -> buildJsonObject {}
    }
