package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.FuzzyFileSearchPhase
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.runtime.CodexRuntimeBackend
import com.openai.codex.androidtablet.runtime.WorkspaceLayout
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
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
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryFuzzySearchTest {
    @Test
    fun searchFilesForComposerUsesRuntimeBackendAndStoresMatches() = runTest {
        val root = createTempDirectory("codex-repository-fuzzy-test").toFile()
        val workspace = File(root, "workspaces/workspace-1").apply { mkdirs() }
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.searchFilesForComposer("main")
            advanceUntilIdle()

            val request = backend.requests.single()
            val fuzzy = repository.state.value.fuzzyFileSearch
            assertEquals("fuzzyFileSearch", request.method)
            assertEquals("main", request.params["query"]?.jsonPrimitive?.content)
            assertEquals(workspace.absolutePath, request.params["roots"]!!.jsonArray.single().jsonPrimitive.content)
            assertEquals(FuzzyFileSearchPhase.Ready, fuzzy.phase)
            assertEquals("app/src/main.kt", fuzzy.matches.first().path)
            assertTrue(fuzzy.matches.first { it.path == "build/app.zip" }.disabledReason.orEmpty().contains("Binary"))
            assertTrue(fuzzy.matches.first { it.path == "app/src" }.disabledReason.orEmpty().contains("Directories"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun fuzzySessionNotificationsUpdateStateAndSelectionAddsMentionAttachment() = runTest {
        val root = createTempDirectory("codex-repository-fuzzy-session-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.startFuzzyFileSearchSession()
            advanceUntilIdle()
            val sessionId = repository.state.value.fuzzyFileSearch.sessionId.orEmpty()
            backend.emitNotification(
                "fuzzyFileSearch/sessionUpdated",
                buildJsonObject {
                    put("sessionId", sessionId)
                    put("query", "main")
                    put("files", fuzzyFilesPayload())
                },
            )
            backend.emitNotification(
                "fuzzyFileSearch/sessionCompleted",
                buildJsonObject { put("sessionId", sessionId) },
            )
            advanceUntilIdle()
            repository.attachFuzzyFileSearchResult("app/src/main.kt")
            advanceUntilIdle()
            val completedFuzzy = repository.state.value.fuzzyFileSearch
            repository.stopFuzzyFileSearchSession()
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val state = repository.state.value
            val attachment = state.composer.attachments.single() as ComposerInputItem.Mention
            assertTrue(methods.contains("fuzzyFileSearch/sessionStart"))
            assertTrue(methods.contains("fuzzyFileSearch/sessionStop"))
            assertEquals(FuzzyFileSearchPhase.Completed, completedFuzzy.phase)
            assertEquals("main", completedFuzzy.query)
            assertEquals(FuzzyFileSearchPhase.Idle, state.fuzzyFileSearch.phase)
            assertEquals("main.kt", attachment.name)
            assertEquals("app/src/main.kt", attachment.path)
            repository.removeComposerAttachment(attachment.id)
            assertTrue(repository.state.value.composer.attachments.isEmpty())
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun fuzzySelectionRejectsDisabledBinaryMatches() = runTest {
        val root = createTempDirectory("codex-repository-fuzzy-disabled-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = FakeRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.searchFilesForComposer("zip")
            advanceUntilIdle()
            repository.attachFuzzyFileSearchResult("build/app.zip")
            advanceUntilIdle()

            assertTrue(repository.state.value.composer.attachments.isEmpty())
            assertTrue(repository.state.value.lastError.orEmpty().contains("Binary"))
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun fuzzySelectionAddsLocalImageAttachmentForImagePaths() = runTest {
        val root = createTempDirectory("codex-repository-fuzzy-image-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = FakeRuntimeBackend(),
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.attachFuzzyFileSearchResult("assets/screenshot.png")
            advanceUntilIdle()

            val attachment = repository.state.value.composer.attachments.single()
            assertTrue(attachment is ComposerInputItem.LocalImage)
            assertEquals("screenshot.png", attachment.label)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun composerSkillAttachmentUsesRepositoryState() = runTest {
        val root = createTempDirectory("codex-repository-skill-attachment-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = FakeRuntimeBackend(),
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.attachSkillToComposer("android", "/skills/android")
            advanceUntilIdle()

            val attachment = repository.state.value.composer.attachments.single() as ComposerInputItem.Skill
            assertEquals("android", attachment.name)
            assertEquals("/skills/android", attachment.path)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun composerImageUrlAttachmentNormalizesHttpUrl() = runTest {
        val root = createTempDirectory("codex-repository-image-url-attachment-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val repository = CodexTabletRepository(
            preferencesRepository = FakePreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = FakeRuntimeBackend(),
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.attachImageUrlToComposer("example.com/image.png")
            advanceUntilIdle()

            val attachment = repository.state.value.composer.attachments.single() as ComposerInputItem.Image
            assertEquals("https://example.com/image.png", attachment.url)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    private class FakePreferencesDataSource(
        selectedWorkspaceId: String?,
    ) : PreferencesDataSource {
        override val snapshots: Flow<PreferencesSnapshot> = MutableStateFlow(
            PreferencesSnapshot(selectedWorkspaceId = selectedWorkspaceId),
        )

        override suspend fun saveEndpoint(url: String) = Unit
        override suspend fun saveAppearance(settings: com.openai.codex.androidtablet.appearance.AppearanceSettings) = Unit
        override suspend fun saveSelectedWorkspace(workspaceId: String?) = Unit
        override suspend fun saveRuntimeTopology(topology: RuntimeTopology) = Unit
        override suspend fun saveLocalRuntimeConfigSummary(summary: String?) = Unit
        override suspend fun saveLocalRuntimeLastHealth(health: String?) = Unit
    }

    private class FakeRuntimeBackend : CodexRuntimeBackend {
        data class RequestRecord(val method: String, val params: JsonObject)

        override val topology: RuntimeTopology = RuntimeTopology.RemoteAppServer
        override val connectionState: StateFlow<AppServerConnectionState> =
            MutableStateFlow(AppServerConnectionState.Disconnected)
        private val inboundFlow = MutableSharedFlow<AppServerInbound>(extraBufferCapacity = 16)
        override val inbound: SharedFlow<AppServerInbound> = inboundFlow
        override val disabledReason: String? = null
        val requests = mutableListOf<RequestRecord>()

        override suspend fun connect(endpointUrl: String): AppServerConnectionInfo =
            AppServerConnectionInfo(endpointUrl)

        override suspend fun request(method: String, params: JsonObject, timeoutMs: Long): JsonElement {
            requests += RequestRecord(method, params)
            return when (method) {
                "fuzzyFileSearch" -> buildJsonObject { put("files", fuzzyFilesPayload()) }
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

    private fun testWorkspaceLayout(root: File): WorkspaceLayout =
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
}

private fun fuzzyFilesPayload() = buildJsonArray {
    add(buildJsonObject {
        put("root", "/workspace")
        put("path", "app/src/main.kt")
        put("matchType", "file")
        put("fileName", "main.kt")
        put("score", JsonPrimitive(99))
        put("indices", buildJsonArray {
            add(JsonPrimitive(0))
            add(JsonPrimitive(1))
        })
    })
    add(buildJsonObject {
        put("root", "/workspace")
        put("path", "build/app.zip")
        put("matchType", "file")
        put("fileName", "app.zip")
        put("score", JsonPrimitive(80))
    })
    add(buildJsonObject {
        put("root", "/workspace")
        put("path", "app/src")
        put("matchType", "directory")
        put("fileName", "src")
        put("score", JsonPrimitive(70))
    })
}
