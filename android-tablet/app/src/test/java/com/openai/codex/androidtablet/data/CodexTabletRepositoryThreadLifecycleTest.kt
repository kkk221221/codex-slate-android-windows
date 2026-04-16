package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.model.GitDiffSource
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
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryThreadLifecycleTest {
    @Test
    fun threadLifecycleRequestsUseRuntimeBackendAndUpdateState() = runTest {
        val root = createTempDirectory("codex-repository-thread-lifecycle-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        var unarchivedThread3 = false
        val backend = RecordingRuntimeBackend { method, params ->
            threadLifecycleResponse(method, params, unarchivedThread3).also {
                if (method == "thread/unarchive") {
                    unarchivedThread3 = true
                }
            }
        }
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readThread("thread-1")
            advanceUntilIdle()

            repository.refreshLoadedThreads()
            advanceUntilIdle()

            repository.refreshArchivedThreads()
            advanceUntilIdle()

            repository.unsubscribeThread("thread-2")
            advanceUntilIdle()

            repository.renameThread("thread-1", "Renamed thread")
            advanceUntilIdle()

            repository.runThreadShellCommand("echo hi")
            advanceUntilIdle()

            repository.cleanBackgroundTerminals()
            advanceUntilIdle()

            repository.unarchiveThread("thread-3")
            advanceUntilIdle()

            repository.forkThread("thread-1")
            advanceUntilIdle()

            repository.compactThread("thread-1")
            advanceUntilIdle()

            repository.rollbackThread("thread-1", numTurns = 3)
            advanceUntilIdle()

            repository.startReviewUncommittedChanges()
            advanceUntilIdle()

            repository.startReviewBaseBranch("main", detached = true)
            advanceUntilIdle()

            repository.startReviewCommit("abc123", detached = false)
            advanceUntilIdle()

            repository.startReviewCustom("Focus on Android host boundaries", detached = true)
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val state = repository.state.value

            assertTrue(methods.contains("thread/read"))
            assertTrue(methods.contains("thread/loaded/list"))
            assertTrue(methods.contains("thread/list"))
            assertTrue(methods.contains("thread/unsubscribe"))
            assertTrue(methods.contains("thread/name/set"))
            assertTrue(methods.contains("thread/shellCommand"))
            assertTrue(methods.contains("thread/backgroundTerminals/clean"))
            assertTrue(methods.contains("thread/unarchive"))
            assertTrue(methods.contains("thread/fork"))
            assertTrue(methods.contains("thread/compact/start"))
            assertTrue(methods.contains("thread/rollback"))
            assertTrue(methods.contains("review/start"))
            assertEquals("thread-1", state.selectedThreadId)
            assertEquals("Rolled back thread", state.selectedThreadTitle)
            assertEquals("review-turn-1", state.activeTurnId)
            assertTrue(state.runningTurn)
            assertFalse(state.loadedThreadIds.contains("thread-2"))
            assertTrue(backend.requests.any { it.method == "thread/list" && it.params["archived"]?.jsonPrimitive?.content == "true" })
            assertTrue(state.threads.any { it.id == "thread-3" && it.name == "Unarchived thread" })
            assertTrue(state.archivedThreads.none { it.id == "thread-3" })
            assertTrue(state.threads.any { it.id == "thread-fork" && it.name == "Forked thread" })
            assertEquals(3, backend.requests.last { it.method == "thread/rollback" }.params["numTurns"]?.jsonPrimitive?.content?.toInt())
            assertEquals("Renamed thread", backend.requests.last { it.method == "thread/name/set" }.params["name"]?.jsonPrimitive?.content)
            assertEquals("echo hi", backend.requests.last { it.method == "thread/shellCommand" }.params["command"]?.jsonPrimitive?.content)
            val reviews = backend.requests.filter { it.method == "review/start" }
            assertEquals(listOf("uncommittedChanges", "baseBranch", "commit", "custom"), reviews.map { it.params["target"]!!.jsonObject["type"]?.jsonPrimitive?.content })
            assertEquals("detached", reviews[1].params["delivery"]?.jsonPrimitive?.content)
            assertEquals("main", reviews[1].params["target"]!!.jsonObject["branch"]?.jsonPrimitive?.content)
            assertEquals("abc123", reviews[2].params["target"]!!.jsonObject["sha"]?.jsonPrimitive?.content)
            assertEquals("Focus on Android host boundaries", reviews[3].params["target"]!!.jsonObject["instructions"]?.jsonPrimitive?.content)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun threadClosedNotificationClearsLoadedSurfaceAndShowsClosedState() = runTest {
        val root = createTempDirectory("codex-repository-thread-closed-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadClosedResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readThread("thread-1")
            advanceUntilIdle()

            repository.refreshLoadedThreads()
            advanceUntilIdle()

            assertTrue(repository.state.value.loadedThreadIds.contains("thread-1"))

            backend.emitNotification(
                "thread/closed",
                buildJsonObject {
                    put("threadId", "thread-1")
                },
            )
            advanceUntilIdle()

            val state = repository.state.value
            assertFalse(state.loadedThreadIds.contains("thread-1"))
            assertEquals("closed", state.threads.first { it.id == "thread-1" }.statusLabel)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun loadedThreadsRefreshFollowsPaginationUntilExhausted() = runTest {
        val root = createTempDirectory("codex-repository-loaded-pagination-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadLoadedPaginationResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshLoadedThreads()
            advanceUntilIdle()

            val loadedRequests = backend.requests.filter { it.method == "thread/loaded/list" }
            assertEquals(2, loadedRequests.size)
            assertEquals("page-2", loadedRequests.last().params["cursor"]?.jsonPrimitive?.content)
            assertEquals(listOf("thread-1", "thread-2", "thread-3"), repository.state.value.loadedThreadIds)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun syncThreadGitMetadataUsesCommandExecGitStateAndMetadataUpdate() = runTest {
        val root = createTempDirectory("codex-repository-thread-metadata-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadGitMetadataResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readThread("thread-1")
            advanceUntilIdle()

            repository.refreshGitStatus()
            advanceUntilIdle()

            repository.syncSelectedThreadGitMetadata()
            advanceUntilIdle()

            val update = backend.requests.last { it.method == "thread/metadata/update" }
            val gitInfo = update.params["gitInfo"]!!.jsonObject
            assertEquals("thread-1", update.params["threadId"]?.jsonPrimitive?.content)
            assertEquals("abc123", gitInfo["sha"]?.jsonPrimitive?.content)
            assertEquals("main", gitInfo["branch"]?.jsonPrimitive?.content)
            assertEquals("https://github.com/openai/codex.git", gitInfo["originUrl"]?.jsonPrimitive?.content)
            assertEquals("Metadata thread", repository.state.value.selectedThreadTitle)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun gitFileSelectionDrivesFileActions() = runTest {
        val root = createTempDirectory("codex-repository-git-selection-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadGitSelectionResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshGitStatus()
            advanceUntilIdle()

            assertEquals("README.md", repository.state.value.git.selectedPath)

            repository.selectGitPath("app/src/Main.kt")
            repository.stageGitPath(repository.state.value.git.selectedPath!!)
            advanceUntilIdle()

            assertEquals("app/src/Main.kt", repository.state.value.git.selectedPath)
            val stage = backend.requests.last { request ->
                request.method == "command/exec" &&
                    request.params["command"]!!.jsonArray.map { it.jsonPrimitive.content }.take(2) == listOf("git", "add")
            }
            assertEquals(
                listOf("git", "add", "--", "app/src/Main.kt"),
                stage.params["command"]!!.jsonArray.map { it.jsonPrimitive.content },
            )
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun gitDiffSourceSelectionRefreshesMatchingDiffCommand() = runTest {
        val root = createTempDirectory("codex-repository-git-source-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadGitSourceResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.setGitDiffSource(GitDiffSource.Staged)
            advanceUntilIdle()

            repository.setGitDiffSource(GitDiffSource.Branch)
            advanceUntilIdle()

            val commands = backend.requests
                .filter { it.method == "command/exec" }
                .map { request -> request.params["command"]!!.jsonArray.map { it.jsonPrimitive.content } }
            assertTrue(commands.contains(listOf("git", "diff", "--cached", "--no-ext-diff", "--unified=80")))
            assertTrue(commands.contains(listOf("git", "diff", "--no-ext-diff", "--unified=80", "--merge-base", "@{upstream}")))
            assertEquals(GitDiffSource.Branch, repository.state.value.git.source)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun gitCommitUsesCommandExecAndClearsCommitMessage() = runTest {
        val root = createTempDirectory("codex-repository-git-commit-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::threadGitMetadataResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.updateGitCommitMessage("ship local runtime")
            repository.commitGit()
            advanceUntilIdle()

            val commit = backend.requests.first { request ->
                request.method == "command/exec" &&
                    request.params["command"]!!.jsonArray.map { it.jsonPrimitive.content } ==
                    listOf("git", "commit", "-m", "ship local runtime")
            }
            val cwd = commit.params["cwd"]?.jsonPrimitive?.content.orEmpty()
            assertTrue(cwd.endsWith("workspaces/workspace-1") || cwd.endsWith("workspaces\\workspace-1"))
            assertEquals("", repository.state.value.git.commitMessage)
            assertTrue(repository.state.value.notices.any { it.message == "Git action completed: commit" })
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun threadLifecycleResponse(method: String, params: JsonObject, unarchivedThread3: Boolean): JsonElement =
    when (method) {
        "thread/read" -> buildJsonObject {
            put("thread", threadPayload("thread-1", "Read thread", params["threadId"]?.jsonPrimitive?.content))
        }

        "thread/loaded/list" -> buildJsonObject {
            put("data", buildJsonArray {
                add(JsonPrimitive("thread-1"))
                add(JsonPrimitive("thread-2"))
            })
        }

        "thread/unsubscribe" -> buildJsonObject {
            put("status", "ok")
        }

        "thread/list" -> buildJsonObject {
            val archived = params["archived"]?.jsonPrimitive?.content == "true"
            put("data", buildJsonArray {
                if (archived && !unarchivedThread3) {
                    add(threadPayload("thread-3", "Archived thread", "thread-3"))
                }
            })
        }

        "thread/name/set" -> buildJsonObject {
            put("status", "ok")
        }

        "thread/shellCommand" -> buildJsonObject {}

        "thread/backgroundTerminals/clean" -> buildJsonObject {}

        "thread/unarchive" -> buildJsonObject {
            put("thread", threadPayload("thread-3", "Unarchived thread", "thread-3"))
        }

        "thread/fork" -> buildJsonObject {
            put("thread", threadPayload("thread-fork", "Forked thread", "thread-fork"))
        }

        "thread/compact/start" -> buildJsonObject {
            put("status", "started")
        }

        "thread/rollback" -> buildJsonObject {
            put("thread", threadPayload("thread-1", "Rolled back thread", "thread-1"))
        }

        "review/start" -> buildJsonObject {
            put("reviewThreadId", params["threadId"]?.jsonPrimitive?.content ?: "thread-1")
            put("turn", buildJsonObject {
                put("id", "review-turn-1")
                put("status", "inProgress")
                put("items", buildJsonArray {})
                put("error", null as String?)
            })
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        else -> buildJsonObject {}
    }

private fun threadClosedResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "thread/read" -> buildJsonObject {
            put("thread", threadPayload("thread-1", "Read thread", params["threadId"]?.jsonPrimitive?.content))
        }

        "thread/loaded/list" -> buildJsonObject {
            put("data", buildJsonArray {
                add(JsonPrimitive("thread-1"))
            })
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        else -> buildJsonObject {}
    }

private fun threadGitMetadataResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "thread/read" -> buildJsonObject {
            put("thread", threadPayload("thread-1", "Read thread", params["threadId"]?.jsonPrimitive?.content))
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        "command/exec" -> {
            val command = params["command"]!!.jsonArray.map { it.jsonPrimitive.content }
            commandExecResponse(
                stdout = when (command) {
                    listOf("git", "status", "--short", "--branch") -> "## main...origin/main\n M README.md\n"
                    listOf("git", "diff", "--no-ext-diff", "--unified=80") -> "diff --git a/README.md b/README.md\n+hello\n"
                    listOf("git", "rev-parse", "HEAD") -> "abc123\n"
                    listOf("git", "remote", "get-url", "origin") -> "https://github.com/openai/codex.git\n"
                    else -> ""
                },
            )
        }

        "thread/metadata/update" -> buildJsonObject {
            put("thread", threadPayload("thread-1", "Metadata thread", "thread-1"))
        }

        else -> buildJsonObject {}
    }

private fun threadGitSelectionResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        "command/exec" -> {
            val command = params["command"]!!.jsonArray.map { it.jsonPrimitive.content }
            commandExecResponse(
                stdout = when (command) {
                    listOf("git", "status", "--short", "--branch") -> "## main\n M README.md\n M app/src/Main.kt\n"
                    listOf("git", "diff", "--no-ext-diff", "--unified=80") -> """
                        diff --git a/README.md b/README.md
                        --- a/README.md
                        +++ b/README.md
                        @@ -1 +1 @@
                        -old readme
                        +new readme
                        diff --git a/app/src/Main.kt b/app/src/Main.kt
                        --- a/app/src/Main.kt
                        +++ b/app/src/Main.kt
                        @@ -1 +1 @@
                        -old main
                        +new main
                    """.trimIndent()
                    listOf("git", "rev-parse", "HEAD") -> "abc123\n"
                    else -> ""
                },
            )
        }

        else -> buildJsonObject {}
    }

private fun threadGitSourceResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        "command/exec" -> {
            val command = params["command"]!!.jsonArray.map { it.jsonPrimitive.content }
            commandExecResponse(
                stdout = when (command) {
                    listOf("git", "status", "--short", "--branch") -> "## feature...origin/feature\nM  staged.txt\n"
                    listOf("git", "diff", "--cached", "--no-ext-diff", "--unified=80") -> "diff --git a/staged.txt b/staged.txt\n+staged\n"
                    listOf("git", "diff", "--no-ext-diff", "--unified=80", "--merge-base", "@{upstream}") -> "diff --git a/branch.txt b/branch.txt\n+branch\n"
                    listOf("git", "rev-parse", "HEAD") -> "abc123\n"
                    listOf("git", "remote", "get-url", "origin") -> "https://github.com/openai/codex.git\n"
                    else -> ""
                },
            )
        }

        else -> buildJsonObject {}
    }

private fun commandExecResponse(stdout: String): JsonObject =
    buildJsonObject {
        put("exitCode", 0)
        put("stdout", stdout)
        put("stderr", "")
    }

private fun threadLoadedPaginationResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "thread/loaded/list" -> {
            val cursor = params["cursor"]?.jsonPrimitive?.contentOrNull
            buildJsonObject {
                put("data", buildJsonArray {
                    if (cursor == "page-2") {
                        add(JsonPrimitive("thread-3"))
                    } else {
                        add(JsonPrimitive("thread-1"))
                        add(JsonPrimitive("thread-2"))
                    }
                })
                if (cursor == null) {
                    put("nextCursor", "page-2")
                } else {
                    put("nextCursor", null as String?)
                }
            }
        }

        "fs/readDirectory" -> buildJsonObject {
            put("entries", JsonArray(emptyList()))
        }

        else -> buildJsonObject {}
    }

private fun threadPayload(id: String, name: String, preview: String?): JsonObject =
    buildJsonObject {
        put("id", id)
        put("name", name)
        put("preview", preview ?: name)
        put("cwd", "C:\\workspace")
        put("createdAt", 1L)
        put("updatedAt", 2L)
        put("status", buildJsonObject { put("type", "idle") })
        put("turns", JsonArray(emptyList()))
    }
