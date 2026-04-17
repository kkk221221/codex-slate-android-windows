package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appserver.JsonRpcException
import com.openai.codex.androidtablet.model.RightPane
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CodexTabletRepositoryAccountTest {
    @Test
    fun browserLoginStartOpensBuiltInBrowserAndCompletionRefreshesAccount() = runTest {
        val root = createTempDirectory("codex-repository-account-browser-login-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.startLogin("chatgpt")
            advanceUntilIdle()

            val browser = repository.state.value.browser
            assertEquals("login-1", repository.state.value.account.pendingLoginId)
            assertEquals("browser", repository.state.value.account.loginStatus)
            assertEquals(RightPane.Browser, repository.state.value.rightPane)
            assertTrue(browser.visible)
            assertEquals("https://example.com/browser-login", browser.currentUrl)
            assertEquals("ChatGPT login", browser.title)

            backend.emitNotification(
                "account/login/completed",
                buildJsonObject {
                    put("success", true)
                },
            )
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            assertTrue(methods.contains("account/login/start"))
            assertTrue(methods.contains("account/read"))
            assertTrue(methods.contains("account/rateLimits/read"))
            assertNull(repository.state.value.account.pendingLoginId)
            assertEquals("none", repository.state.value.account.authMode)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun loginCancelUsesRuntimeBackendAndClearsPendingLoginState() = runTest {
        val root = createTempDirectory("codex-repository-account-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.startLogin("chatgptDeviceCode")
            advanceUntilIdle()

            assertEquals("login-1", repository.state.value.account.pendingLoginId)
            assertEquals("device-code", repository.state.value.account.loginStatus)
            assertEquals(RightPane.Browser, repository.state.value.rightPane)
            assertTrue(repository.state.value.browser.visible)
            assertEquals("https://example.com/device", repository.state.value.browser.currentUrl)
            assertEquals("Device code login", repository.state.value.browser.title)

            repository.cancelLogin()
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val cancel = backend.requests.single { it.method == "account/login/cancel" }
            val account = repository.state.value.account

            assertTrue(methods.contains("account/login/start"))
            assertEquals("login-1", cancel.params["loginId"]?.jsonPrimitive?.content)
            assertNull(account.pendingLoginId)
            assertNull(account.deviceCode)
            assertNull(account.verificationUrl)
            assertEquals("canceled", account.loginStatus)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun apiKeyLoginStartUsesApiKeyVariant() = runTest {
        val root = createTempDirectory("codex-repository-account-api-key-login-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.startApiKeyLogin(" sk-openai-test ")
            advanceUntilIdle()

            val loginStart = backend.requests.single { it.method == "account/login/start" }
            val account = repository.state.value.account
            val methods = backend.requests.map { it.method }

            assertEquals("apiKey", loginStart.params["type"]?.jsonPrimitive?.content)
            assertEquals("sk-openai-test", loginStart.params["apiKey"]?.jsonPrimitive?.content)
            assertTrue(methods.contains("account/read"))
            assertTrue(methods.contains("account/rateLimits/read"))
            assertNull(account.pendingLoginId)
            assertNull(account.loginStatus)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun logoutUsesRuntimeBackendAndRefreshesAccountState() = runTest {
        val root = createTempDirectory("codex-repository-account-logout-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.logout()
            advanceUntilIdle()

            val methods = backend.requests.map { it.method }
            val account = repository.state.value.account

            assertTrue(methods.contains("account/logout"))
            assertTrue(methods.contains("account/read"))
            assertTrue(methods.contains("account/rateLimits/read"))
            assertEquals("none", account.authMode)
            assertEquals("Not signed in", account.accountLabel)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun rateLimitsReadParsesModernSnapshotAndLimitMap() = runTest {
        val root = createTempDirectory("codex-repository-account-rate-limit-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshAccount()
            advanceUntilIdle()

            val account = repository.state.value.account

            assertTrue(backend.requests.map { it.method }.contains("account/rateLimits/read"))
            assertTrue(account.primaryRateLimit.orEmpty().contains("Codex"))
            assertTrue(account.primaryRateLimit.orEmpty().contains("23% used"))
            assertTrue(account.primaryRateLimit.orEmpty().contains("60m window"))
            assertTrue(account.secondaryRateLimit.orEmpty().contains("codex: Codex"))
            assertTrue(account.secondaryRateLimit.orEmpty().contains("gpt-5.4: GPT-5.4"))
            assertEquals("credits available / balance 12.50", account.credits)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun rateLimitsAuthFailureUpdatesAccountWithoutGlobalError() = runTest {
        val root = createTempDirectory("codex-repository-account-rate-limit-auth-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend { method, params ->
            if (method == "account/rateLimits/read") {
                throw JsonRpcException(-32000, "codex account authentication required to read rate limits")
            }
            accountResponse(method, params)
        }
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.refreshAccount()
            advanceUntilIdle()

            val account = repository.state.value.account
            assertTrue(backend.requests.map { it.method }.contains("account/rateLimits/read"))
            assertEquals("Sign in to read rate limits.", account.primaryRateLimit)
            assertNull(account.secondaryRateLimit)
            assertNull(account.credits)
            assertNull(repository.state.value.lastError)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun addCreditsNudgeEmailUsesSelectedThreadAndNotificationState() = runTest {
        val root = createTempDirectory("codex-repository-account-nudge-test").toFile()
        File(root, "workspaces/workspace-1").mkdirs()
        val backend = RecordingRuntimeBackend(::accountResponse)
        val repository = CodexTabletRepository(
            preferencesRepository = TestPreferencesDataSource("workspace-1"),
            workspaceLayout = testWorkspaceLayout(root),
            client = backend,
            dispatcher = StandardTestDispatcher(testScheduler),
        )
        try {
            repository.readThread("thread-credits")
            advanceUntilIdle()

            repository.sendAddCreditsNudgeEmail()
            advanceUntilIdle()

            val request = backend.requests.single { it.method == "thread/addCreditsNudgeEmail" }
            assertEquals("thread-credits", request.params["threadId"]?.jsonPrimitive?.content)
            assertEquals("requested", repository.state.value.account.addCreditsNudgeStatus)

            backend.emitNotification(
                "account/addCreditsNudgeEmail/completed",
                buildJsonObject {
                    put("threadId", "thread-credits")
                    put("result", buildJsonObject { put("status", "sent") })
                },
            )
            advanceUntilIdle()

            val account = repository.state.value.account
            assertEquals("thread-credits", account.addCreditsNudgeThreadId)
            assertEquals("sent", account.addCreditsNudgeStatus)
        } finally {
            repository.close()
            root.deleteRecursively()
        }
    }
}

private fun accountResponse(method: String, params: JsonObject): JsonElement =
    when (method) {
        "account/login/start" -> buildJsonObject {
            val type = params["type"]?.jsonPrimitive?.content ?: "chatgptDeviceCode"
            put("type", type)
            put("loginId", "login-1")
            if (type == "chatgpt") {
                put("authUrl", "https://example.com/browser-login")
            } else {
                put("verificationUrl", "https://example.com/device")
                put("userCode", "ABCD-EFGH")
            }
        }

        "account/login/cancel" -> buildJsonObject {
            put("status", "canceled")
        }

        "account/logout" -> buildJsonObject {}

        "account/read" -> buildJsonObject {
            put("authMode", "none")
            put("requiresOpenAiAuth", true)
        }

        "account/rateLimits/read" -> buildJsonObject {
            put("rateLimits", rateLimitSnapshot("codex", "Codex", 23, 60, "pro"))
            put("rateLimitsByLimitId", buildJsonObject {
                put("codex", rateLimitSnapshot("codex", "Codex", 23, 60, "pro"))
                put("gpt-5.4", rateLimitSnapshot("gpt-5.4", "GPT-5.4", 7, 1440, "pro"))
            })
        }

        "thread/read" -> buildJsonObject {
            val threadId = params["threadId"]?.jsonPrimitive?.content ?: "thread-credits"
            put("thread", buildJsonObject {
                put("id", threadId)
                put("name", "Credits thread")
                put("preview", "Usage limit recovery")
                put("cwd", "C:\\workspace")
                put("createdAt", 1L)
                put("updatedAt", 2L)
                put("status", buildJsonObject { put("type", "idle") })
                put("turns", buildJsonArray {})
            })
        }

        "thread/addCreditsNudgeEmail" -> buildJsonObject {
        }

        else -> buildJsonObject {}
    }

private fun rateLimitSnapshot(
    limitId: String,
    limitName: String,
    usedPercent: Int,
    windowDurationMins: Int,
    planType: String,
): JsonObject = buildJsonObject {
    put("limitId", limitId)
    put("limitName", limitName)
    put("planType", planType)
    put("primary", buildJsonObject {
        put("usedPercent", usedPercent)
        put("windowDurationMins", windowDurationMins)
        put("resetsAt", 1_776_000_000L)
    })
    put("credits", buildJsonObject {
        put("hasCredits", true)
        put("unlimited", false)
        put("balance", "12.50")
    })
    put("spendControl", buildJsonObject {
        put("reached", false)
    })
}
