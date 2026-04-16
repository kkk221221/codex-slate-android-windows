package com.openai.codex.androidtablet.data

import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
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
class CodexTabletRepositoryApprovalTest {
    @Test
    fun permissionsApprovalRespondsWithGrantedProfileAndScope() = runTest {
        val root = createTempDirectory("codex-repository-approval-test").toFile()
        val backend = RecordingRuntimeBackend()
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource(),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            advanceUntilIdle()
            backend.emitServerRequest(
                id = "approval-1",
                method = "item/permissions/requestApproval",
                params = buildJsonObject {
                    put("threadId", "thread-1")
                    put("turnId", "turn-1")
                    put("itemId", "item-1")
                    put("reason", "Allow network and workspace writes")
                    put("permissions", permissionsProfile())
                },
            )
            advanceUntilIdle()

            val prompt = repository.state.value.pendingApprovals.single()
            val sessionDecision = prompt.decisions.single { it.label == "Allow for session" }
            repository.respondToApproval(prompt, sessionDecision.payload)
            advanceUntilIdle()

            val response = backend.successResponses.single()
            val result = response.result.jsonObject
            val permissions = result["permissions"]!!.jsonObject
            val fileSystem = permissions["fileSystem"]!!.jsonObject

            assertEquals("approval-1", response.id)
            assertEquals("session", result["scope"]?.jsonPrimitive?.content)
            assertEquals(true, permissions["network"]!!.jsonObject["enabled"]?.jsonPrimitive?.content?.toBoolean())
            assertEquals("C:\\workspace\\src", fileSystem["read"]!!.jsonArray.single().jsonPrimitive.content)
            assertEquals("C:\\workspace\\src\\generated", fileSystem["write"]!!.jsonArray.single().jsonPrimitive.content)
            assertTrue(repository.state.value.pendingApprovals.isEmpty())
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    private fun permissionsProfile(): JsonObject =
        buildJsonObject {
            put("network", buildJsonObject { put("enabled", JsonPrimitive(true)) })
            put("fileSystem", buildJsonObject {
                put("read", buildJsonArray { add(JsonPrimitive("C:\\workspace\\src")) })
                put("write", buildJsonArray { add(JsonPrimitive("C:\\workspace\\src\\generated")) })
            })
        }
}
