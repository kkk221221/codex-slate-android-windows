package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.BackendCapabilityPhase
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
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryFileSystemTest {
    @Test
    fun fileSystemOperationsUseRuntimeBackendAndTrackWatchNotifications() = runTest {
        val root = createTempDirectory("codex-repository-fs-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::fileSystemResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshFileSystem("C:\\workspace")
            advanceUntilIdle()

            repository.readFileSystemFile("C:\\workspace\\README.md")
            advanceUntilIdle()

            repository.inspectFileSystemMetadata("C:\\workspace\\src")
            advanceUntilIdle()
            assertEquals("C:\\workspace\\src", repository.state.value.fileSystem.metadata?.path)
            assertEquals("C:\\workspace\\src", backend.requests.last { it.method == "fs/getMetadata" }.params["path"]?.jsonPrimitive?.content)

            repository.writeFileSystemFile("C:\\workspace\\README.md", "updated")
            advanceUntilIdle()

            repository.createFileSystemDirectory("C:\\workspace\\src")
            repository.copyFileSystemPath("C:\\workspace\\README.md", "C:\\workspace\\src\\README.md")
            repository.removeFileSystemPath("C:\\workspace\\src\\README.md")
            advanceUntilIdle()

            repository.watchFileSystemPath("C:\\workspace")
            advanceUntilIdle()
            val watchId = repository.state.value.fileSystem.watchId.orEmpty()
            backend.emitNotification(
                "fs/changed",
                buildJsonObject {
                    put("watchId", watchId)
                    put("changedPaths", buildJsonArray {
                        add(JsonPrimitive("C:\\workspace\\README.md"))
                    })
                },
            )
            advanceUntilIdle()
            assertTrue(repository.state.value.fileSystem.selectedFileDirty)

            repository.readFileSystemFile("C:\\workspace\\README.md")
            advanceUntilIdle()

            repository.unwatchFileSystemPath()
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val fs = repository.state.value.fileSystem

            assertTrue(methods.contains("fs/readDirectory"))
            assertTrue(methods.contains("fs/getMetadata"))
            assertTrue(methods.contains("fs/readFile"))
            assertTrue(methods.contains("fs/writeFile"))
            assertTrue(methods.contains("fs/createDirectory"))
            assertTrue(methods.contains("fs/copy"))
            assertTrue(methods.contains("fs/remove"))
            assertTrue(methods.contains("fs/watch"))
            assertTrue(methods.contains("fs/unwatch"))
            assertEquals("updated\n", fs.selectedFileText)
            assertEquals(listOf("C:\\workspace\\README.md"), fs.changedPaths)
            assertFalse(fs.selectedFileDirty)
            assertNull(fs.watchId)
            assertEquals(BackendCapabilityPhase.Ready, fs.capability.phase)
            assertEquals("C:\\workspace\\README.md", backend.requests.last { it.method == "fs/readFile" }.params["path"]?.jsonPrimitive?.content)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun readFileSystemFileDisablesEditorForBinaryPayloads() = runTest {
        val root = createTempDirectory("codex-repository-fs-binary-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::fileSystemResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readFileSystemFile("C:\\workspace\\image.bin")
            advanceUntilIdle()

            val fileSystem = repository.state.value.fileSystem
            assertNull(fileSystem.selectedFileText)
            assertTrue(fileSystem.selectedFileReadDisabledReason.orEmpty().contains("binary"))
            assertEquals("C:\\workspace\\image.bin", fileSystem.selectedPath)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun fileSystemResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "fs/readDirectory" -> buildJsonObject {
            put("entries", buildJsonArray {
                add(buildJsonObject {
                    put("fileName", "README.md")
                    put("isDirectory", false)
                    put("isFile", true)
                })
                add(buildJsonObject {
                    put("fileName", "src")
                    put("isDirectory", true)
                    put("isFile", false)
                })
            })
        }

        "fs/getMetadata" -> buildJsonObject {
            put("isDirectory", false)
            put("isFile", true)
            put("createdAtMs", 1L)
            put("modifiedAtMs", 2L)
        }

        "fs/readFile" -> buildJsonObject {
            val path = params["path"]?.jsonPrimitive?.content.orEmpty()
            put("dataBase64", if (path.endsWith("image.bin")) "AAE=" else "dXBkYXRlZAo=")
        }

        "fs/watch" -> buildJsonObject {
            put("path", params["path"]?.jsonPrimitive?.content ?: "C:\\workspace")
        }

        else -> buildJsonObject {}
    }
