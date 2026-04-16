package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.BackendCapabilityPhase
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryPluginSkillsTest {
    @Test
    fun skillsAndAppsUseRuntimeBackendWhilePluginManagementIsDisabled() = runTest {
        val root = createTempDirectory("codex-repository-plugin-skills-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::pluginSkillsResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshSkills(forceReload = true)
            repository.refreshPlugins(forceRemoteSync = true)
            repository.refreshApps(forceRefetch = true)
            advanceUntilIdle()

            val skill = repository.state.value.settings.skills.entries.single()

            repository.setSkillEnabled(skill, enabled = true)
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val settings = repository.state.value.settings

            assertTrue(methods.contains("skills/list"))
            assertTrue(methods.contains("skills/config/write"))
            assertTrue(methods.contains("app/list"))
            assertFalse(methods.contains("plugin/list"))
            assertFalse(methods.contains("plugin/read"))
            assertFalse(methods.contains("plugin/install"))
            assertFalse(methods.contains("plugin/uninstall"))
            assertEquals(BackendCapabilityPhase.Ready, settings.skills.capability.phase)
            assertTrue(settings.skills.entries.single().enabled)
            assertEquals("github", settings.skills.entries.single().dependencies.single().value)
            assertEquals(BackendCapabilityPhase.Disabled, settings.plugins.capability.phase)
            assertTrue(settings.plugins.capability.reason.orEmpty().contains("current app-server protocol"))
            assertEquals("demo-app", settings.apps.entries.single().id)
            assertFalse(settings.apps.entries.single().isEnabled)

            backend.emitNotification("app/list/updated", updatedAppsPayload())
            advanceUntilIdle()

            val updatedApps = repository.state.value.settings.apps
            assertEquals(BackendCapabilityPhase.Ready, updatedApps.capability.phase)
            assertEquals("app/list/updated", updatedApps.capability.source)
            assertEquals("updated-app", updatedApps.entries.single().id)
            assertTrue(updatedApps.entries.single().isEnabled)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun bulkSkillEnablementUsesSkillsConfigWriteForLoadedSkills() = runTest {
        val root = createTempDirectory("codex-repository-bulk-skills-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::pluginSkillsResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshSkills(forceReload = true)
            advanceUntilIdle()

            repository.setAllSkillsEnabled(enabled = false)
            advanceUntilIdle()

            val write = backend.requests.last { it.method == "skills/config/write" }
            assertEquals(false, write.params["enabled"]!!.jsonPrimitive.content.toBoolean())
            assertFalse(repository.state.value.settings.skills.entries.single().enabled)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun pluginSkillsResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "skills/list" -> buildJsonObject {
            put("data", buildJsonArray {
                add(buildJsonObject {
                    put("cwd", "C:\\workspace")
                    put("errors", buildJsonArray {})
                    put("skills", buildJsonArray {
                        add(buildJsonObject {
                            put("name", "skill-creator")
                            put("path", "C:\\workspace\\.codex\\skills\\skill-creator\\SKILL.md")
                            put("scope", "workspace")
                            put("enabled", false)
                            put("interface", buildJsonObject {
                                put("displayName", "Skill Creator")
                                put("shortDescription", "Create and update skills.")
                            })
                            put("dependencies", buildJsonObject {
                                put("tools", buildJsonArray {
                                    add(buildJsonObject {
                                        put("type", "mcp")
                                        put("value", "github")
                                        put("description", "Requires GitHub MCP.")
                                        put("transport", "stdio")
                                        put("command", "github-mcp")
                                    })
                                })
                            })
                        })
                    })
                })
            })
        }

        "skills/config/write" -> buildJsonObject {
            put("effectiveEnabled", params["enabled"] ?: JsonPrimitive(true))
        }

        "app/list" -> buildJsonObject {
            put("nextCursor", JsonNull)
            put("data", buildJsonArray {
                add(buildJsonObject {
                    put("id", "demo-app")
                    put("name", "Demo App")
                    put("description", "Native Android host boundary.")
                    put("distributionChannel", "marketplace")
                    put("isAccessible", true)
                    put("isEnabled", false)
                })
            })
        }

        else -> buildJsonObject {}
    }

private fun updatedAppsPayload(): JsonObject =
    buildJsonObject {
        put("nextCursor", JsonNull)
        put("data", buildJsonArray {
            add(buildJsonObject {
                put("id", "updated-app")
                put("name", "Updated App")
                put("description", "Updated by app/list/updated.")
                put("distributionChannel", "workspace")
                put("isAccessible", true)
                put("isEnabled", true)
            })
        })
    }
