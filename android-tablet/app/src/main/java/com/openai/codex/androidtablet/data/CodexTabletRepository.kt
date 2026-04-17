package com.openai.codex.androidtablet.data

import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.appearance.normalizeAppearanceSettings
import com.openai.codex.androidtablet.appserver.AppServerConnectionInfo
import com.openai.codex.androidtablet.appserver.AppServerConnectionState
import com.openai.codex.androidtablet.appserver.AppServerInbound
import com.openai.codex.androidtablet.appserver.protocol.array
import com.openai.codex.androidtablet.appserver.protocol.bool
import com.openai.codex.androidtablet.appserver.protocol.int
import com.openai.codex.androidtablet.appserver.protocol.jsonPretty
import com.openai.codex.androidtablet.appserver.protocol.long
import com.openai.codex.androidtablet.appserver.protocol.obj
import com.openai.codex.androidtablet.appserver.protocol.string
import com.openai.codex.androidtablet.model.AppExternalAction
import com.openai.codex.androidtablet.model.AppPage
import com.openai.codex.androidtablet.model.ApprovalDecisionOption
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.BackendCapabilityPhase
import com.openai.codex.androidtablet.model.BackendCapabilityState
import com.openai.codex.androidtablet.model.BrowserUiState
import com.openai.codex.androidtablet.model.BrowserTabUiState
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.ComposerUiState
import com.openai.codex.androidtablet.model.ConnectionPhase
import com.openai.codex.androidtablet.model.FileSystemUiState
import com.openai.codex.androidtablet.model.FuzzyFileSearchPhase
import com.openai.codex.androidtablet.model.FuzzyFileSearchState
import com.openai.codex.androidtablet.model.GitDiffLine
import com.openai.codex.androidtablet.model.GitDiffLineTone
import com.openai.codex.androidtablet.model.GitDiffLayout
import com.openai.codex.androidtablet.model.GitDiffSource
import com.openai.codex.androidtablet.model.GitFileChange
import com.openai.codex.androidtablet.model.GitPanelPhase
import com.openai.codex.androidtablet.model.ModelSummary
import com.openai.codex.androidtablet.model.McpResourceTemplateUiState
import com.openai.codex.androidtablet.model.McpResourceUiState
import com.openai.codex.androidtablet.model.McpProgressUiState
import com.openai.codex.androidtablet.model.McpServerUiState
import com.openai.codex.androidtablet.model.SkillDependencyUiEntry
import com.openai.codex.androidtablet.model.SkillUiEntry
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.TabletAppState
import com.openai.codex.androidtablet.model.TerminalBuffer
import com.openai.codex.androidtablet.model.TerminalEvent
import com.openai.codex.androidtablet.model.TerminalSessionPhase
import com.openai.codex.androidtablet.model.TerminalSessionState
import com.openai.codex.androidtablet.model.TerminalStream
import com.openai.codex.androidtablet.model.ThreadGitInfo
import com.openai.codex.androidtablet.model.ThreadSummary
import com.openai.codex.androidtablet.model.TokenUsageBreakdownUiState
import com.openai.codex.androidtablet.model.TokenUsageUiState
import com.openai.codex.androidtablet.model.TranscriptEntry
import com.openai.codex.androidtablet.model.TranscriptKind
import com.openai.codex.androidtablet.model.UiNotice
import com.openai.codex.androidtablet.model.UiNoticeKind
import com.openai.codex.androidtablet.model.UserInputPrompt
import com.openai.codex.androidtablet.model.UserInputPromptKind
import com.openai.codex.androidtablet.model.UserInputQuestion
import com.openai.codex.androidtablet.model.UserInputOption
import com.openai.codex.androidtablet.model.WorkspaceLayoutState
import com.openai.codex.androidtablet.model.visualFixtureState
import com.openai.codex.androidtablet.runtime.CodexRuntimeBackend
import com.openai.codex.androidtablet.runtime.InteractiveTerminalEvent
import com.openai.codex.androidtablet.runtime.InteractiveTerminalSession
import com.openai.codex.androidtablet.runtime.RuntimeBackendSelector
import com.openai.codex.androidtablet.runtime.WorkspaceLayout
import java.net.URI
import java.util.ArrayDeque
import java.util.UUID
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.floatOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

private const val PLUGIN_PROTOCOL_UNAVAILABLE_REASON =
    "Plugin management is disabled because the current app-server protocol does not expose plugin/list, plugin/read, plugin/install, or plugin/uninstall."
private const val FILE_SYSTEM_PROTOCOL_UNAVAILABLE_REASON =
    "Filesystem RPC is disabled because the current app-server protocol does not expose fs/readDirectory, fs/readFile, fs/writeFile, fs/remove, fs/copy, or fs/watch."

internal class CodexTabletRepository(
    private val preferencesRepository: PreferencesDataSource,
    private val workspaceLayout: WorkspaceLayout,
    private val client: CodexRuntimeBackend,
    private val fileSystemRpcEnabled: Boolean = true,
    private val autoConnectOnStartup: Boolean = false,
    dispatcher: CoroutineDispatcher = Dispatchers.Main.immediate,
) {
    private val scope = CoroutineScope(SupervisorJob() + dispatcher)
    private val json = Json {
        prettyPrint = true
        ignoreUnknownKeys = true
    }

    private val _state = MutableStateFlow(
        TabletAppState(
            workspace = buildWorkspaceState(null),
        ),
    )
    private val _externalActions = MutableSharedFlow<AppExternalAction>(extraBufferCapacity = 8)

    val state: StateFlow<TabletAppState> = _state.asStateFlow()
    val externalActions: SharedFlow<AppExternalAction> = _externalActions.asSharedFlow()

    private var desiredConnection = false
    private var startupConnectAttempted = false
    private var reconnectJob: Job? = null
    private var interactiveTerminalSession: InteractiveTerminalSession? = null
    private val ignoredTerminalProcessIds = ArrayDeque<String>()

    private data class CommandExecResult(
        val exitCode: Int,
        val stdout: String,
        val stderr: String,
    )

    init {
        workspaceLayout.ensureCreated()
        scope.launch {
            preferencesRepository.snapshots.collectLatest { snapshot ->
                _state.update { current ->
                    val dirty = current.settings.appearanceDirty
                    val requestedTopology = snapshot.runtimeTopology
                    (client as? RuntimeBackendSelector)?.selectTopology(requestedTopology)
                    val activeTopology = client.topology
                    val runtimeDisabledReason = when {
                        requestedTopology == activeTopology -> client.disabledReason
                        else -> "Persisted runtime topology ${requestedTopology.name} is not active in this build; injected backend is ${activeTopology.name}."
                    }
                    val endpointUrl = when {
                        activeTopology.isDeviceLocalRuntime() &&
                            current.connection.phase == ConnectionPhase.Ready &&
                            current.connection.endpointUrl.startsWith("ws://127.0.0.1:") -> current.connection.endpointUrl
                        else -> snapshot.endpointUrl
                    }
                    current.copy(
                        connection = current.connection.copy(endpointUrl = endpointUrl),
                        settings = current.settings.copy(
                            savedAppearance = snapshot.appearanceSettings,
                            draftAppearance = if (dirty) current.settings.draftAppearance else snapshot.appearanceSettings,
                            appearanceDirty = dirty,
                            runtimeTopology = activeTopology,
                            localRuntimeConfigSummary = snapshot.localRuntimeConfigSummary,
                            localRuntimeLastHealth = snapshot.localRuntimeLastHealth,
                            localRuntimeDisabledReason = runtimeDisabledReason,
                        ),
                        workspace = buildWorkspaceState(snapshot.selectedWorkspaceId),
                    )
                }
                startInitialConnectionIfNeeded()
            }
        }
        scope.launch {
            client.connectionState.collectLatest(::handleConnectionState)
        }
        scope.launch {
            client.inbound.collectLatest(::handleInbound)
        }
    }

    fun close() {
        reconnectJob?.cancel()
        closeInteractiveTerminal(resetState = false)
        client.disconnect()
        scope.coroutineContext[Job]?.cancel()
    }

    fun connect() {
        desiredConnection = true
        reconnectJob?.cancel()
        reconnectJob = null
        scope.launch {
            performConnect(forceReconnect = false)
        }
    }

    fun disconnect() {
        desiredConnection = false
        reconnectJob?.cancel()
        reconnectJob = null
        closeInteractiveTerminal(resetState = true)
        client.disconnect()
    }

    fun reconnect() {
        desiredConnection = true
        reconnectJob?.cancel()
        reconnectJob = null
        closeInteractiveTerminal(resetState = true)
        client.disconnect()
        scope.launch {
            performConnect(forceReconnect = true)
        }
    }

    fun updateEndpoint(url: String) {
        _state.update { it.copy(connection = it.connection.copy(endpointUrl = url.trim())) }
        scope.launch {
            preferencesRepository.saveEndpoint(url.trim())
        }
    }

    private fun startInitialConnectionIfNeeded() {
        if (!autoConnectOnStartup || startupConnectAttempted) {
            return
        }
        startupConnectAttempted = true
        desiredConnection = true
        reconnectJob?.cancel()
        reconnectJob = null
        scope.launch {
            performConnect(forceReconnect = false)
        }
    }

    fun selectRuntimeTopology(topology: RuntimeTopology) {
        closeInteractiveTerminal(resetState = true)
        scope.launch {
            preferencesRepository.saveRuntimeTopology(topology)
        }
    }

    fun updateComposerText(text: String) {
        _state.update { it.copy(composerText = text) }
    }

    fun prepareComposerPrompt(text: String) {
        _state.update {
            it.copy(
                page = AppPage.Session,
                rightPane = RightPane.None,
                composerText = text,
            )
        }
    }

    fun addComposerAttachment(item: ComposerInputItem) {
        _state.update { current ->
            val nextAttachments = (current.composer.attachments + item).distinctBy { it.id }
            current.copy(composer = current.composer.copy(attachments = nextAttachments))
        }
    }

    fun removeComposerAttachment(id: String) {
        _state.update { current ->
            current.copy(
                composer = current.composer.copy(
                    attachments = current.composer.attachments.filterNot { it.id == id },
                ),
            )
        }
    }

    fun clearComposerAttachments() {
        _state.update { current ->
            current.copy(composer = current.composer.copy(attachments = emptyList()))
        }
    }

    fun startNewThread() {
        _state.update {
            it.copy(
                page = AppPage.Session,
                rightPane = RightPane.None,
                selectedThreadId = null,
                selectedThreadTitle = null,
                activeTurnId = null,
                transcript = emptyList(),
                liveAssistantText = "",
                liveReasoningText = "",
                turnPlanExplanation = null,
                turnPlanSteps = emptyList(),
                runningTurn = false,
                pendingApprovals = emptyList(),
                pendingUserInput = emptyList(),
                browser = it.browser.copy(visible = false),
                composerText = "",
                composer = it.composer.copy(attachments = emptyList()),
                lastError = null,
            )
        }
    }

    fun updateComposerMode(mode: ComposerMode) {
        _state.update { it.copy(composer = it.composer.copy(mode = mode)) }
    }

    fun updateComposerModel(modelId: String?) {
        _state.update { it.copy(composer = it.composer.copy(modelId = modelId)) }
    }

    fun updateComposerEffort(effort: ComposerEffort) {
        _state.update { it.copy(composer = it.composer.copy(effort = effort)) }
    }

    fun updateComposerPermissionMode(mode: ComposerPermissionMode) {
        _state.update { it.copy(composer = it.composer.copy(permissionMode = mode)) }
    }

    fun selectRightPane(rightPane: RightPane) {
        _state.update {
            it.copy(
                page = AppPage.Session,
                rightPane = rightPane,
                browser = it.browser.copy(visible = rightPane == RightPane.Browser),
            )
        }
        if (rightPane == RightPane.Git) {
            refreshGitStatus()
        }
    }

    fun openSettings() {
        _state.update {
            it.copy(
                page = AppPage.Settings,
                rightPane = RightPane.None,
                browser = it.browser.copy(visible = false),
            )
        }
    }

    fun backToSession() {
        _state.update { it.copy(page = AppPage.Session) }
    }

    fun updateBrowserUrl(url: String) {
        _state.update { it.copy(browser = it.browser.copy(currentUrl = url)) }
    }

    fun updateBrowserState(
        title: String?,
        url: String,
        canGoBack: Boolean,
        canGoForward: Boolean,
    ) {
        _state.update {
            it.copy(
                browser = BrowserUiState(
                    visible = it.rightPane == RightPane.Browser,
                    currentUrl = url,
                    title = title,
                    tabs = listOf(
                        BrowserTabUiState(
                            id = "active",
                            title = title ?: "Active tab",
                            url = url,
                            active = true,
                        ),
                    ),
                    canGoBack = canGoBack,
                    canGoForward = canGoForward,
                    assistantControl = it.browser.assistantControl,
                    automation = it.browser.automation,
                ),
            )
        }
    }

    private fun openBuiltInBrowser(url: String, title: String) {
        _state.update { current ->
            current.copy(
                page = AppPage.Session,
                rightPane = RightPane.Browser,
                browser = BrowserUiState(
                    visible = true,
                    currentUrl = url,
                    title = title,
                    tabs = listOf(
                        BrowserTabUiState(
                            id = "active",
                            title = title,
                            url = url,
                            active = true,
                        ),
                    ),
                    canGoBack = false,
                    canGoForward = false,
                    assistantControl = current.browser.assistantControl,
                    automation = current.browser.automation,
                ),
            )
        }
    }

    fun updateBrowserAssistantControl(enabled: Boolean) {
        _state.update { it.copy(browser = it.browser.copy(assistantControl = enabled)) }
    }

    fun selectSettingsSection(section: SettingsSection) {
        _state.update {
            it.copy(
                page = AppPage.Settings,
                rightPane = RightPane.None,
                browser = it.browser.copy(visible = false),
                settings = it.settings.copy(section = section),
            )
        }
    }

    fun updateAppearanceDraft(transform: (AppearanceSettings) -> AppearanceSettings) {
        _state.update { current ->
            val updated = normalizeAppearanceSettings(transform(current.settings.draftAppearance))
            current.copy(
                settings = current.settings.copy(
                    draftAppearance = updated,
                    appearanceDirty = updated != current.settings.savedAppearance,
                ),
            )
        }
    }

    fun saveAppearance() {
        val settings = normalizeAppearanceSettings(_state.value.settings.draftAppearance)
        _state.update {
            it.copy(
                settings = it.settings.copy(
                    savedAppearance = settings,
                    draftAppearance = settings,
                    appearanceDirty = false,
                ),
            )
        }
        scope.launch {
            preferencesRepository.saveAppearance(settings)
        }
    }

    fun resetAppearance() {
        _state.update {
            it.copy(
                settings = it.settings.copy(
                    draftAppearance = it.settings.savedAppearance,
                    appearanceDirty = false,
                ),
            )
        }
    }

    fun createWorkspace(name: String) {
        if (name.isBlank()) {
            return
        }
        val workspace = workspaceLayout.createWorkspace(name)
        _state.update {
            it.copy(
                workspace = buildWorkspaceState(workspace.id),
                fileSystem = FileSystemUiState(currentPath = workspace.absolutePath),
            )
        }
        scope.launch {
            preferencesRepository.saveSelectedWorkspace(workspace.id)
        }
        refreshFileSystem(workspace.absolutePath)
    }

    fun selectWorkspace(workspaceId: String?) {
        val nextWorkspace = buildWorkspaceState(workspaceId)
        val nextPath = nextWorkspace.items.firstOrNull { it.id == nextWorkspace.selectedWorkspaceId }?.absolutePath
        _state.update {
            it.copy(
                workspace = nextWorkspace,
                fileSystem = FileSystemUiState(currentPath = nextPath),
            )
        }
        scope.launch {
            preferencesRepository.saveSelectedWorkspace(workspaceId)
        }
        refreshFileSystem(nextPath)
    }

    fun showVisualFixture(name: String) {
        _state.update { current -> visualFixtureState(name, current) }
    }

    fun refreshThreads() {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/list",
                    params = buildJsonObject {
                        put("limit", JsonPrimitive(100))
                        put("archived", JsonPrimitive(false))
                    },
                ) as JsonObject
            }.onSuccess { applyThreadList(it, archived = false) }
                .onFailure(::pushError)
        }
    }

    fun refreshArchivedThreads() {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/list",
                    params = buildJsonObject {
                        put("limit", JsonPrimitive(100))
                        put("archived", JsonPrimitive(true))
                    },
                ) as JsonObject
            }.onSuccess { applyThreadList(it, archived = true) }
                .onFailure(::pushError)
        }
    }

    fun refreshAccount() {
        scope.launch {
            runCatching {
                client.request(
                    method = "account/read",
                    params = buildJsonObject {
                        put("refreshToken", JsonPrimitive(false))
                    },
                ) as JsonObject
            }.onSuccess(::applyAccountRead)
                .onFailure(::pushError)

            runCatching {
                client.request(
                    method = "account/rateLimits/read",
                    params = buildJsonObject {},
                ) as JsonObject
            }.onSuccess(::applyRateLimits)
                .onFailure(::applyRateLimitsReadFailure)
        }
    }

    fun refreshModels() {
        scope.launch {
            runCatching {
                client.request(
                    method = "model/list",
                    params = buildJsonObject {
                        put("limit", JsonPrimitive(100))
                        put("includeHidden", JsonPrimitive(false))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val models = (result["data"] as? JsonArray).orEmpty().mapNotNull(::parseModelSummary)
                _state.update { current ->
                    val preferredModel = current.composer.modelId
                        ?: models.firstOrNull { it.isDefault }?.id
                        ?: models.firstOrNull()?.id
                    current.copy(
                        settings = current.settings.copy(availableModels = models),
                        composer = current.composer.copy(modelId = preferredModel),
                    )
                }
            }.onFailure(::pushError)
        }
    }

    fun refreshConfig() {
        scope.launch {
            runCatching {
                client.request(
                    method = "config/read",
                    params = buildJsonObject {
                        put("includeLayers", JsonPrimitive(true))
                        selectedServerWorkspacePath()?.let { cwd ->
                            put("cwd", JsonPrimitive(cwd))
                        }
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val configText = result["config"]?.let(::jsonPretty) ?: jsonPretty(result)
                _state.update {
                    it.copy(settings = it.settings.copy(currentConfigSummary = configText))
                }
            }.onFailure(::pushError)

            runCatching {
                client.request(
                    method = "configRequirements/read",
                    params = buildJsonObject {},
                ) as JsonObject
            }.onSuccess { result ->
                val summary = result["requirements"]?.let(::jsonPretty) ?: "No managed config requirements returned."
                _state.update {
                    it.copy(settings = it.settings.copy(configRequirementsSummary = summary))
                }
            }.onFailure(::pushError)
        }
    }

    fun writeSelectedModelConfig() {
        val modelId = resolveComposerModelId(_state.value)
        if (modelId.isNullOrBlank()) {
            pushErrorMessage("Select a model before saving it to config.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "config/value/write",
                    params = buildJsonObject {
                        put("keyPath", JsonPrimitive("model"))
                        put("value", JsonPrimitive(modelId))
                        put("mergeStrategy", JsonPrimitive("replace"))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                applyConfigWriteStatus("config/value/write", result)
                refreshConfig()
            }.onFailure(::pushError)
        }
    }

    fun batchWriteComposerDefaultsConfig() {
        val snapshot = _state.value
        val modelId = resolveComposerModelId(snapshot)
        if (modelId.isNullOrBlank()) {
            pushErrorMessage("Select a model before saving composer defaults to config.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "config/batchWrite",
                    params = buildJsonObject {
                        put("edits", buildJsonArray {
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("model"))
                                put("value", JsonPrimitive(modelId))
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("model_reasoning_effort"))
                                put("value", JsonPrimitive(snapshot.composer.effort.wireValue))
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                        })
                        put("reloadUserConfig", JsonPrimitive(true))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                applyConfigWriteStatus("config/batchWrite", result)
                refreshConfig()
            }.onFailure(::pushError)
        }
    }

    fun writeCustomModelProviderConfig(
        providerId: String,
        providerName: String,
        baseUrl: String,
        modelId: String,
        apiKey: String,
        wireApi: String,
    ) {
        val normalizedProviderId = providerId.trim()
        val normalizedProviderName = providerName.trim().ifBlank { normalizedProviderId }
        val normalizedBaseUrl = baseUrl.trim()
        val normalizedModelId = modelId.trim()
        val normalizedWireApi = wireApi.trim().ifBlank { "responses" }

        if (normalizedProviderId.isBlank()) {
            pushErrorMessage("Enter a provider id before saving a BYOK provider.")
            return
        }
        if (normalizedBaseUrl.isBlank()) {
            pushErrorMessage("Enter a provider base URL before saving a BYOK provider.")
            return
        }
        if (normalizedModelId.isBlank()) {
            pushErrorMessage("Enter a model id before saving a BYOK provider.")
            return
        }

        scope.launch {
            runCatching {
                client.request(
                    method = "config/batchWrite",
                    params = buildJsonObject {
                        put("edits", buildJsonArray {
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("model_providers.$normalizedProviderId"))
                                put("value", buildJsonObject {
                                    put("name", JsonPrimitive(normalizedProviderName))
                                    put("base_url", JsonPrimitive(normalizedBaseUrl))
                                    put("wire_api", JsonPrimitive(normalizedWireApi))
                                    put("requires_openai_auth", JsonPrimitive(false))
                                    if (apiKey.isNotBlank()) {
                                        put("experimental_bearer_token", JsonPrimitive(apiKey.trim()))
                                    }
                                })
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("model_provider"))
                                put("value", JsonPrimitive(normalizedProviderId))
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("model"))
                                put("value", JsonPrimitive(normalizedModelId))
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                        })
                        put("reloadUserConfig", JsonPrimitive(true))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                _state.update { current ->
                    current.copy(composer = current.composer.copy(modelId = normalizedModelId))
                }
                applyConfigWriteStatus("config/batchWrite model provider", result)
                refreshConfig()
                pushNotice("Saved model provider '$normalizedProviderId'.")
            }.onFailure(::pushError)
        }
    }

    fun refreshMcpServers() {
        scope.launch {
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        mcp = current.settings.mcp.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Loading,
                                source = "mcpServerStatus/list",
                            ),
                            error = null,
                        ),
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "mcpServerStatus/list",
                    params = buildJsonObject {
                        put("limit", JsonPrimitive(100))
                        put("detail", JsonPrimitive("full"))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val servers = (result["data"] as? JsonArray).orEmpty().mapNotNull(::parseMcpServer)
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "mcpServerStatus/list",
                                ),
                                servers = servers,
                                error = null,
                            ),
                        ),
                    )
                }
            }.onFailure { throwable ->
                val message = throwable.message ?: throwable::class.java.simpleName
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Error,
                                    reason = message,
                                    source = "mcpServerStatus/list",
                                ),
                                error = message,
                            ),
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun refreshSkills(forceReload: Boolean = false) {
        scope.launch {
            val cwd = selectedServerWorkspacePath()
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        skills = current.settings.skills.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Loading,
                                source = "skills/list",
                            ),
                        ),
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "skills/list",
                    params = buildJsonObject {
                        if (cwd != null) {
                            put("cwds", buildJsonArray { add(JsonPrimitive(cwd)) })
                        }
                        put("forceReload", JsonPrimitive(forceReload))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val parsed = parseSkillsList(result)
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            skills = current.settings.skills.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "skills/list",
                                ),
                                entries = parsed.first,
                                errors = parsed.second,
                            ),
                        ),
                    )
                }
            }.onFailure { throwable ->
                val message = throwable.message ?: throwable::class.java.simpleName
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            skills = current.settings.skills.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Error,
                                    reason = message,
                                    source = "skills/list",
                                ),
                                errors = listOf(message),
                            ),
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun refreshPlugins(forceRemoteSync: Boolean = false) {
        scope.launch {
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        plugins = current.settings.plugins.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Disabled,
                                reason = PLUGIN_PROTOCOL_UNAVAILABLE_REASON,
                                source = "app-server protocol",
                            ),
                            errors = listOf(PLUGIN_PROTOCOL_UNAVAILABLE_REASON),
                        ),
                    ),
                )
            }
        }
    }

    fun refreshApps(forceRefetch: Boolean = false) {
        scope.launch {
            val threadId = _state.value.selectedThreadId
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        apps = current.settings.apps.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Loading,
                                source = "app/list",
                            ),
                            error = null,
                        ),
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "app/list",
                    params = buildAppsListParams(
                        threadId = threadId,
                        forceRefetch = forceRefetch,
                    ),
                ) as JsonObject
            }.onSuccess { result ->
                val (apps, nextCursor) = parseAppsListResponse(result)
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            apps = current.settings.apps.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "app/list",
                                ),
                                entries = apps,
                                nextCursor = nextCursor,
                                error = null,
                            ),
                        ),
                    )
                }
            }.onFailure { throwable ->
                val message = throwable.message ?: throwable::class.java.simpleName
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            apps = current.settings.apps.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Error,
                                    reason = message,
                                    source = "app/list",
                                ),
                                error = message,
                            ),
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun reloadMcpServers() {
        scope.launch {
            runCatching {
                client.request(
                    method = "config/mcpServer/reload",
                    params = buildJsonObject {},
                )
            }.onSuccess {
                pushNotice("MCP server configuration reload requested.")
                refreshMcpServers()
            }.onFailure(::pushError)
        }
    }

    fun startMcpOAuthLogin(serverName: String, scopes: List<String> = emptyList()) {
        if (serverName.isBlank()) return
        scope.launch {
            val requestedScopes = scopes.map { it.trim() }.filter { it.isNotBlank() }
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        mcp = current.settings.mcp.copy(
                            oauth = current.settings.mcp.oauth.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Loading,
                                    source = "mcpServer/oauth/login",
                                ),
                                serverName = serverName,
                                requestedScopes = requestedScopes,
                                authorizationUrl = null,
                                completed = false,
                                success = null,
                                error = null,
                            ),
                        ),
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "mcpServer/oauth/login",
                    params = buildJsonObject {
                        put("name", JsonPrimitive(serverName))
                        if (requestedScopes.isNotEmpty()) {
                            put("scopes", buildJsonArray {
                                requestedScopes.forEach { scope -> add(JsonPrimitive(scope)) }
                            })
                        }
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val authorizationUrl = result.string("authorizationUrl")
                if (authorizationUrl == null) {
                    _state.update { current ->
                        current.copy(
                            settings = current.settings.copy(
                                mcp = current.settings.mcp.copy(
                                    oauth = current.settings.mcp.oauth.copy(
                                        capability = BackendCapabilityState(
                                            phase = BackendCapabilityPhase.Error,
                                            reason = "mcpServer/oauth/login did not return authorizationUrl.",
                                            source = "mcpServer/oauth/login",
                                        ),
                                        error = "Missing authorizationUrl",
                                    ),
                                ),
                            ),
                        )
                    }
                    pushNotice("MCP OAuth login for '$serverName' did not return an authorization URL.")
                } else {
                    _state.update { current ->
                        current.copy(
                            settings = current.settings.copy(
                                mcp = current.settings.mcp.copy(
                                    oauth = current.settings.mcp.oauth.copy(
                                        capability = BackendCapabilityState(
                                            phase = BackendCapabilityPhase.Ready,
                                            source = "mcpServer/oauth/login",
                                        ),
                                        authorizationUrl = authorizationUrl,
                                        error = null,
                                    ),
                                ),
                            ),
                        )
                    }
                    _externalActions.tryEmit(AppExternalAction.OpenUrl(authorizationUrl))
                    pushNotice("Opened MCP OAuth login for '$serverName'.")
                }
            }.onFailure { throwable ->
                val message = throwable.message ?: throwable::class.java.simpleName
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                oauth = current.settings.mcp.oauth.copy(
                                    capability = BackendCapabilityState(
                                        phase = BackendCapabilityPhase.Error,
                                        reason = message,
                                        source = "mcpServer/oauth/login",
                                    ),
                                    error = message,
                                ),
                            ),
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun readMcpResource(resource: McpResourceUiState) {
        val threadId = _state.value.selectedThreadId
        if (threadId == null) {
            val message = "mcpServer/resource/read requires a selected threadId; select or start a thread before reading '${resource.uri}'."
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        mcp = current.settings.mcp.copy(
                            resourceRead = current.settings.mcp.resourceRead.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Disabled,
                                    reason = message,
                                    source = "mcpServer/resource/read",
                                ),
                                serverName = resource.serverName,
                                uri = resource.uri,
                                contents = emptyList(),
                                error = message,
                            ),
                        ),
                    ),
                )
            }
            pushNotice(message)
            return
        }
        scope.launch {
            _state.update { current ->
                current.copy(
                    settings = current.settings.copy(
                        mcp = current.settings.mcp.copy(
                            resourceRead = current.settings.mcp.resourceRead.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Loading,
                                    source = "mcpServer/resource/read",
                                ),
                                serverName = resource.serverName,
                                uri = resource.uri,
                                contents = emptyList(),
                                error = null,
                            ),
                        ),
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "mcpServer/resource/read",
                    params = buildMcpResourceReadParams(
                        threadId = threadId,
                        server = resource.serverName,
                        uri = resource.uri,
                    ),
                ) as JsonObject
            }.onSuccess { result ->
                val contents = parseMcpResourceReadResponse(result)
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                resourceRead = current.settings.mcp.resourceRead.copy(
                                    capability = BackendCapabilityState(
                                        phase = BackendCapabilityPhase.Ready,
                                        source = "mcpServer/resource/read",
                                    ),
                                    serverName = resource.serverName,
                                    uri = resource.uri,
                                    contents = contents,
                                    error = null,
                                ),
                            ),
                        ),
                    )
                }
                pushNotice("Read MCP resource '${resource.uri}' from '${resource.serverName}'.")
            }.onFailure { throwable ->
                val message = throwable.message ?: throwable::class.java.simpleName
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                resourceRead = current.settings.mcp.resourceRead.copy(
                                    capability = BackendCapabilityState(
                                        phase = BackendCapabilityPhase.Error,
                                        reason = message,
                                        source = "mcpServer/resource/read",
                                    ),
                                    serverName = resource.serverName,
                                    uri = resource.uri,
                                    contents = emptyList(),
                                    error = message,
                                ),
                            ),
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun setSkillEnabled(skill: SkillUiEntry, enabled: Boolean) {
        scope.launch {
            runCatching {
                client.request(
                    method = "skills/config/write",
                    params = buildJsonObject {
                        if (skill.path.isNotBlank()) {
                            put("path", JsonPrimitive(skill.path))
                        } else {
                            put("name", JsonPrimitive(skill.name))
                        }
                        put("enabled", JsonPrimitive(enabled))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val effectiveEnabled = result.bool("effectiveEnabled") ?: enabled
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            skills = current.settings.skills.copy(
                                entries = current.settings.skills.entries.map { entry ->
                                    if (entry.path == skill.path && entry.name == skill.name) {
                                        entry.copy(enabled = effectiveEnabled)
                                    } else {
                                        entry
                                    }
                                },
                            ),
                        ),
                    )
                }
                pushNotice("Skill '${skill.displayName}' is now ${if (effectiveEnabled) "enabled" else "disabled"}.")
            }.onFailure(::pushError)
        }
    }

    fun writeLocalMcpServerConfig(
        serverName: String,
        command: String,
        args: String,
        cwd: String,
    ) {
        val normalizedName = serverName.trim()
        val normalizedCommand = command.trim()
        val parsedArgs = args.trim().takeIf { it.isNotBlank() }?.split(Regex("\\s+")).orEmpty()
        val normalizedCwd = cwd.trim()

        if (!normalizedName.matches(Regex("[A-Za-z0-9_-]+"))) {
            pushErrorMessage("MCP server name must use only letters, numbers, '_' or '-'.")
            return
        }
        if (normalizedCommand.isBlank()) {
            pushErrorMessage("Enter a local MCP executable command before saving.")
            return
        }

        scope.launch {
            runCatching {
                client.request(
                    method = "config/batchWrite",
                    params = buildJsonObject {
                        put("edits", buildJsonArray {
                            add(buildJsonObject {
                                put("keyPath", JsonPrimitive("mcp_servers.$normalizedName"))
                                put("value", buildJsonObject {
                                    put("command", JsonPrimitive(normalizedCommand))
                                    if (parsedArgs.isNotEmpty()) {
                                        put("args", buildJsonArray {
                                            parsedArgs.forEach { arg -> add(JsonPrimitive(arg)) }
                                        })
                                    }
                                    if (normalizedCwd.isNotBlank()) {
                                        put("cwd", JsonPrimitive(normalizedCwd))
                                    }
                                    put("enabled", JsonPrimitive(true))
                                })
                                put("mergeStrategy", JsonPrimitive("replace"))
                            })
                        })
                        put("reloadUserConfig", JsonPrimitive(true))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                applyConfigWriteStatus("config/batchWrite local MCP server", result)
                pushNotice("Saved local MCP server '$normalizedName'. Reloading MCP configuration.")
                reloadMcpServers()
            }.onFailure(::pushError)
        }
    }

    fun setAllSkillsEnabled(enabled: Boolean) {
        val skills = _state.value.settings.skills.entries
        if (skills.isEmpty()) {
            pushNotice("No skills are loaded to ${if (enabled) "enable" else "disable"}.")
            return
        }
        skills.forEach { skill ->
            setSkillEnabled(skill, enabled)
        }
    }

    fun refreshFileSystem(path: String? = null) {
        scope.launch {
            val targetPath = path ?: _state.value.fileSystem.currentPath ?: selectedServerWorkspacePath()
            if (!fileSystemRpcEnabled) {
                markFileSystemProtocolUnavailable(targetPath)
                return@launch
            }
            if (targetPath == null) {
                _state.update { current ->
                    current.copy(
                        fileSystem = current.fileSystem.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Disabled,
                                reason = "No selected app-server workspace path is available for fs/readDirectory.",
                                source = "selected thread cwd / Android workspace",
                            ),
                            error = "Select or resume a workspace-backed thread before reading files.",
                        ),
                    )
                }
                return@launch
            }
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fs/readDirectory + fs/getMetadata",
                        ),
                        currentPath = targetPath,
                        error = null,
                    ),
                )
            }
            val directoryResult = runCatching {
                client.request(
                    method = "fs/readDirectory",
                    params = buildFsReadDirectoryParams(targetPath),
                ) as JsonObject
            }.getOrElse { throwable ->
                applyFileSystemFailure(throwable, "fs/readDirectory")
                return@launch
            }
            val metadata = runCatching {
                client.request(
                    method = "fs/getMetadata",
                    params = buildFsGetMetadataParams(targetPath),
                ) as JsonObject
            }.map { parseFsMetadataResponse(targetPath, it) }.getOrNull()
            val entries = parseFsReadDirectoryResponse(targetPath, directoryResult)
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Ready,
                            source = "fs/readDirectory",
                        ),
                        currentPath = targetPath,
                        entries = entries,
                        selectedPath = current.fileSystem.selectedPath,
                        metadata = metadata,
                        error = null,
                    ),
                )
            }
        }
    }

    fun openFileSystemPath(path: String, isDirectory: Boolean) {
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        if (isDirectory) {
            refreshFileSystem(path)
        } else {
            readFileSystemFile(path)
        }
    }

    fun inspectFileSystemMetadata(path: String) {
        if (path.isBlank()) return
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        scope.launch {
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fs/getMetadata",
                        ),
                            selectedPath = path,
                            selectedFileText = null,
                            selectedFileReadDisabledReason = null,
                            selectedFileDirty = false,
                            error = null,
                    ),
                )
            }
            val metadata = runCatching {
                client.request(
                    method = "fs/getMetadata",
                    params = buildFsGetMetadataParams(path),
                ) as JsonObject
            }.map { parseFsMetadataResponse(path, it) }.getOrElse { throwable ->
                applyFileSystemFailure(throwable, "fs/getMetadata")
                return@launch
            }
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Ready,
                            source = "fs/getMetadata",
                        ),
                        metadata = metadata,
                        error = null,
                    ),
                )
            }
        }
    }

    fun readFileSystemFile(path: String) {
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        scope.launch {
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fs/readFile",
                        ),
                        selectedPath = path,
                        selectedFileText = null,
                        selectedFileReadDisabledReason = null,
                        selectedFileDirty = false,
                        error = null,
                    ),
                )
            }
            val fileContent = runCatching {
                val response = client.request(
                    method = "fs/readFile",
                    params = buildFsReadFileParams(path),
                ) as JsonObject
                parseFsReadFileResponse(response)
            }.getOrElse { throwable ->
                applyFileSystemFailure(throwable, "fs/readFile")
                return@launch
            }
            val metadata = runCatching {
                client.request(
                    method = "fs/getMetadata",
                    params = buildFsGetMetadataParams(path),
                ) as JsonObject
            }.map { parseFsMetadataResponse(path, it) }.getOrNull()
            _state.update { current ->
                current.copy(
                    fileSystem = current.fileSystem.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Ready,
                            source = "fs/readFile",
                        ),
                        selectedPath = path,
                        selectedFileText = fileContent.text,
                        selectedFileReadDisabledReason = fileContent.disabledReason,
                        selectedFileDirty = false,
                        metadata = metadata,
                        error = null,
                    ),
                )
            }
        }
    }

    fun writeFileSystemFile(path: String, text: String) {
        if (path.isBlank()) return
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "fs/writeFile",
                    params = buildFsWriteFileParams(path, text),
                )
            }.onSuccess {
                pushNotice("Wrote file through fs/writeFile: $path")
                readFileSystemFile(path)
                refreshFileSystem(parentFsPath(path))
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/writeFile")
            }
        }
    }

    fun createFileSystemDirectory(path: String) {
        if (path.isBlank()) return
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "fs/createDirectory",
                    params = buildFsCreateDirectoryParams(path),
                )
            }.onSuccess {
                pushNotice("Created directory through fs/createDirectory: $path")
                refreshFileSystem(parentFsPath(path))
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/createDirectory")
            }
        }
    }

    fun removeFileSystemPath(path: String) {
        if (path.isBlank()) return
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(path)
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "fs/remove",
                    params = buildFsRemoveParams(path),
                )
            }.onSuccess {
                pushNotice("Removed path through fs/remove: $path")
                _state.update { current ->
                    current.copy(
                        fileSystem = current.fileSystem.copy(
                            selectedPath = current.fileSystem.selectedPath?.takeIf { it != path },
                            selectedFileText = current.fileSystem.selectedFileText.takeIf { current.fileSystem.selectedPath != path },
                            selectedFileReadDisabledReason = current.fileSystem.selectedFileReadDisabledReason.takeIf { current.fileSystem.selectedPath != path },
                            selectedFileDirty = current.fileSystem.selectedFileDirty && current.fileSystem.selectedPath != path,
                        ),
                    )
                }
                refreshFileSystem(parentFsPath(path))
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/remove")
            }
        }
    }

    fun copyFileSystemPath(sourcePath: String, destinationPath: String, recursive: Boolean = true) {
        if (sourcePath.isBlank() || destinationPath.isBlank()) return
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable(sourcePath)
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "fs/copy",
                    params = buildFsCopyParams(sourcePath, destinationPath, recursive),
                )
            }.onSuccess {
                pushNotice("Copied path through fs/copy: $sourcePath -> $destinationPath")
                refreshFileSystem(parentFsPath(destinationPath))
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/copy")
            }
        }
    }

    fun watchFileSystemPath(path: String? = null) {
        scope.launch {
            val targetPath = path ?: _state.value.fileSystem.currentPath ?: selectedServerWorkspacePath()
            if (!fileSystemRpcEnabled) {
                markFileSystemProtocolUnavailable(targetPath)
                return@launch
            }
            if (targetPath == null) {
                pushNotice("No filesystem path is available for fs/watch.")
                return@launch
            }
            val watchId = "android-fs-${UUID.randomUUID()}"
            runCatching {
                client.request(
                    method = "fs/watch",
                    params = buildFsWatchParams(watchId, targetPath),
                ) as JsonObject
            }.onSuccess { response ->
                _state.update { current ->
                    current.copy(
                        fileSystem = current.fileSystem.copy(
                            watchId = watchId,
                            watchedPath = response.string("path") ?: targetPath,
                            changedPaths = emptyList(),
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Ready,
                                source = "fs/watch",
                            ),
                            error = null,
                        ),
                    )
                }
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/watch")
            }
        }
    }

    fun unwatchFileSystemPath() {
        if (!fileSystemRpcEnabled) {
            markFileSystemProtocolUnavailable()
            return
        }
        val watchId = _state.value.fileSystem.watchId ?: return
        scope.launch {
            runCatching {
                client.request(
                    method = "fs/unwatch",
                    params = buildFsUnwatchParams(watchId),
                )
            }.onSuccess {
                _state.update { current ->
                    current.copy(
                        fileSystem = current.fileSystem.copy(
                            watchId = null,
                            watchedPath = null,
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Ready,
                                source = "fs/unwatch",
                            ),
                        ),
                    )
                }
            }.onFailure { throwable ->
                applyFileSystemFailure(throwable, "fs/unwatch")
            }
        }
    }

    private fun markFileSystemProtocolUnavailable(path: String? = null) {
        _state.update { current ->
            current.copy(
                fileSystem = current.fileSystem.copy(
                    currentPath = path ?: current.fileSystem.currentPath ?: selectedServerWorkspacePath(),
                    watchId = null,
                    watchedPath = null,
                    capability = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Disabled,
                        reason = FILE_SYSTEM_PROTOCOL_UNAVAILABLE_REASON,
                        source = "app-server command/exec only",
                    ),
                    error = null,
                ),
            )
        }
    }

    fun searchFilesForComposer(query: String) {
        val trimmed = query.trim()
        if (trimmed.isBlank()) {
            _state.update { current ->
                current.copy(
                    fuzzyFileSearch = FuzzyFileSearchState(
                        roots = current.fuzzyFileSearch.roots,
                    ),
                )
            }
            return
        }
        scope.launch {
            val root = selectedServerWorkspacePath()
            if (root == null) {
                applyFuzzyFileSearchFailure(
                    message = "No selected app-server workspace path is available for fuzzyFileSearch.",
                    source = "selected thread cwd / Android workspace",
                )
                return@launch
            }
            val token = "android-fuzzy-${UUID.randomUUID()}"
            _state.update { current ->
                current.copy(
                    fuzzyFileSearch = current.fuzzyFileSearch.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fuzzyFileSearch",
                        ),
                        query = trimmed,
                        roots = listOf(root),
                        matches = emptyList(),
                        phase = FuzzyFileSearchPhase.Searching,
                        error = null,
                    ),
                )
            }
            val matches = runCatching {
                val response = client.request(
                    method = "fuzzyFileSearch",
                    params = buildFuzzyFileSearchParams(
                        query = trimmed,
                        roots = listOf(root),
                        cancellationToken = token,
                    ),
                ) as JsonObject
                parseFuzzyFileSearchResponse(response)
            }.getOrElse { throwable ->
                applyFuzzyFileSearchFailure(throwable.message ?: throwable::class.java.simpleName, "fuzzyFileSearch")
                return@launch
            }
            _state.update { current ->
                current.copy(
                    fuzzyFileSearch = current.fuzzyFileSearch.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Ready,
                            source = "fuzzyFileSearch",
                        ),
                        query = trimmed,
                        roots = listOf(root),
                        matches = matches,
                        phase = FuzzyFileSearchPhase.Ready,
                        error = null,
                    ),
                )
            }
        }
    }

    fun startFuzzyFileSearchSession(query: String = "") {
        scope.launch {
            val root = selectedServerWorkspacePath()
            if (root == null) {
                applyFuzzyFileSearchFailure(
                    message = "No selected app-server workspace path is available for fuzzyFileSearch/sessionStart.",
                    source = "selected thread cwd / Android workspace",
                )
                return@launch
            }
            val sessionId = "android-fuzzy-session-${UUID.randomUUID()}"
            _state.update { current ->
                current.copy(
                    fuzzyFileSearch = current.fuzzyFileSearch.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fuzzyFileSearch/sessionStart",
                        ),
                        sessionId = sessionId,
                        query = query,
                        roots = listOf(root),
                        matches = emptyList(),
                        phase = FuzzyFileSearchPhase.Starting,
                        error = null,
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "fuzzyFileSearch/sessionStart",
                    params = buildFuzzyFileSearchSessionStartParams(sessionId, listOf(root)),
                )
            }.onSuccess {
                if (query.isNotBlank()) {
                    updateFuzzyFileSearchSession(query)
                } else {
                    _state.update { current ->
                        current.copy(
                            fuzzyFileSearch = current.fuzzyFileSearch.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "fuzzyFileSearch/sessionStart",
                                ),
                                phase = FuzzyFileSearchPhase.Ready,
                            ),
                        )
                    }
                }
            }.onFailure { throwable ->
                applyFuzzyFileSearchFailure(throwable.message ?: throwable::class.java.simpleName, "fuzzyFileSearch/sessionStart")
            }
        }
    }

    fun updateFuzzyFileSearchSession(query: String) {
        val sessionId = _state.value.fuzzyFileSearch.sessionId
        if (sessionId == null) {
            startFuzzyFileSearchSession(query)
            return
        }
        scope.launch {
            val trimmed = query.trim()
            _state.update { current ->
                current.copy(
                    fuzzyFileSearch = current.fuzzyFileSearch.copy(
                        capability = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "fuzzyFileSearch/sessionUpdate",
                        ),
                        query = trimmed,
                        phase = FuzzyFileSearchPhase.Searching,
                        error = null,
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "fuzzyFileSearch/sessionUpdate",
                    params = buildFuzzyFileSearchSessionUpdateParams(sessionId, trimmed),
                )
            }.onFailure { throwable ->
                applyFuzzyFileSearchFailure(throwable.message ?: throwable::class.java.simpleName, "fuzzyFileSearch/sessionUpdate")
            }
        }
    }

    fun stopFuzzyFileSearchSession() {
        val sessionId = _state.value.fuzzyFileSearch.sessionId ?: return
        scope.launch {
            runCatching {
                client.request(
                    method = "fuzzyFileSearch/sessionStop",
                    params = buildFuzzyFileSearchSessionStopParams(sessionId),
                )
            }.onSuccess {
                _state.update { current ->
                    current.copy(fuzzyFileSearch = FuzzyFileSearchState())
                }
            }.onFailure { throwable ->
                applyFuzzyFileSearchFailure(throwable.message ?: throwable::class.java.simpleName, "fuzzyFileSearch/sessionStop")
            }
        }
    }

    fun attachFuzzyFileSearchResult(path: String) {
        if (path.isBlank()) return
        val match = _state.value.fuzzyFileSearch.matches.firstOrNull { it.path == path }
        if (match?.disabledReason != null) {
            pushErrorMessage(match.disabledReason)
            return
        }
        val name = path.substringAfterLast('/').substringAfterLast('\\')
        addComposerAttachment(
            if (path.isLocalImagePath()) {
                ComposerInputItem.LocalImage(
                    id = "local-image-$path",
                    path = path,
                    label = name,
                )
            } else {
                ComposerInputItem.Mention(
                    id = "file-$path",
                    name = name,
                    path = path,
                )
            },
        )
    }

    fun attachSkillToComposer(name: String, path: String) {
        if (name.isBlank()) return
        addComposerAttachment(
            ComposerInputItem.Skill(
                id = "skill-$name-$path",
                name = name,
                path = path,
                label = name,
            ),
        )
    }

    fun attachImageUrlToComposer(url: String) {
        val normalizedUrl = normalizeDynamicToolHttpUrl(url)
        if (normalizedUrl == null) {
            pushErrorMessage("Image URL attachment requires a valid http(s) URL.")
            return
        }
        addComposerAttachment(
            ComposerInputItem.Image(
                id = "image-$normalizedUrl",
                url = normalizedUrl,
                label = normalizedUrl,
            ),
        )
    }

    fun startTerminalSession(
        rows: Int = 24,
        cols: Int = 80,
    ) {
        val disabledReason = client.interactiveTerminalDisabledReason
        if (disabledReason != null) {
            pushErrorMessage(disabledReason)
            return
        }
        if (_state.value.connection.phase != ConnectionPhase.Ready) {
            pushErrorMessage("Connect to the runtime before starting an interactive terminal.")
            return
        }
        closeInteractiveTerminal(resetState = false)
        val cwd = selectedServerWorkspacePath() ?: serverWorkspacePathFor(workspaceLayout.workspacesRoot.absolutePath)
        _state.update { current ->
            current.copy(
                terminal = freshTerminalState().copy(
                    capability = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Loading,
                        source = "interactive/local-shell",
                    ),
                    cwd = cwd,
                    tty = false,
                    rows = rows.coerceAtLeast(1),
                    cols = cols.coerceAtLeast(1),
                    phase = TerminalSessionPhase.Starting,
                    running = true,
                ),
            )
        }
        scope.launch {
            runCatching {
                client.openInteractiveTerminal(
                    cwd = cwd,
                    rows = rows,
                    cols = cols,
                    onEvent = ::handleInteractiveTerminalEvent,
                )
            }.onSuccess { session ->
                interactiveTerminalSession = session
                _state.update { current ->
                    val terminal = current.terminal
                    current.copy(
                        terminal = terminal.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Ready,
                                source = session.info.source,
                            ),
                            processId = session.info.processId,
                            cwd = session.info.cwd ?: cwd,
                            tty = session.info.tty,
                            rows = session.info.rows,
                            cols = session.info.cols,
                            phase = TerminalSessionPhase.Running,
                            running = true,
                            lastError = null,
                        ),
                    )
                }
            }.onFailure { throwable ->
                interactiveTerminalSession = null
                _state.update { current ->
                    current.copy(
                        terminal = current.terminal.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Error,
                                reason = throwable.message ?: throwable::class.java.simpleName,
                                source = "interactive/local-shell",
                            ),
                            phase = TerminalSessionPhase.Error,
                            running = false,
                            lastError = throwable.message ?: throwable::class.java.simpleName,
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun sendTerminalInput(
        inputText: String,
        appendNewline: Boolean = true,
    ) {
        val session = interactiveTerminalSession
        if (session == null || !_state.value.terminal.running) {
            pushErrorMessage("Start the interactive terminal before sending input.")
            return
        }
        val payload = if (appendNewline && !inputText.endsWith("\n")) "$inputText\n" else inputText
        if (payload.isEmpty()) {
            return
        }
        appendTerminalInputEcho(session.info.processId, payload)
        scope.launch {
            runCatching {
                session.write(payload)
            }.onFailure { throwable ->
                _state.update { current ->
                    current.copy(
                        terminal = current.terminal.copy(
                            capability = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Error,
                                reason = throwable.message ?: throwable::class.java.simpleName,
                                source = session.info.source,
                            ),
                            phase = TerminalSessionPhase.Error,
                            running = false,
                            lastError = throwable.message ?: throwable::class.java.simpleName,
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun stopTerminalSession() {
        val session = interactiveTerminalSession ?: return
        appendSystemTerminalEvent(session.info.processId, "Terminating shell...\n")
        interactiveTerminalSession = null
        session.terminate()
    }

    fun clearTerminal() {
        closeInteractiveTerminal(resetState = true)
        _state.update { current ->
            current.copy(terminal = freshTerminalState())
        }
    }

    fun runThreadShellCommand(commandText: String) {
        val trimmed = commandText.trim()
        if (trimmed.isBlank()) {
            pushErrorMessage("Thread shell command cannot be blank.")
            return
        }
        val threadId = _state.value.selectedThreadId
        if (threadId == null) {
            pushErrorMessage("Select a thread before using thread/shellCommand.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/shellCommand",
                    params = buildThreadShellCommandParams(threadId, trimmed),
                    timeoutMs = 10_000,
                )
            }.onSuccess {
                pushNotice("thread/shellCommand dispatched for $threadId")
            }.onFailure(::pushError)
        }
    }

    fun cleanBackgroundTerminals() {
        val threadId = _state.value.selectedThreadId
        if (threadId == null) {
            pushErrorMessage("Select a thread before cleaning background terminals.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/backgroundTerminals/clean",
                    params = buildThreadBackgroundTerminalsCleanParams(threadId),
                    timeoutMs = 10_000,
                )
            }.onSuccess {
                pushNotice("Background terminals cleaned for $threadId")
            }.onFailure(::pushError)
        }
    }

    fun refreshGitStatus() {
        scope.launch {
            val cwd = selectedServerWorkspacePath()
            if (cwd == null) {
                _state.update {
                    it.copy(
                        git = it.git.copy(
                            phase = GitPanelPhase.NonGit,
                            backend = BackendCapabilityState(
                                phase = BackendCapabilityPhase.Disabled,
                                reason = "No selected workspace path is available for command/exec.",
                                source = "selected Android workspace",
                            ),
                            files = emptyList(),
                            error = "Select or create a workspace before reading Git state.",
                        ),
                    )
                }
                return@launch
            }
            val source = _state.value.git.source.takeUnless { it == GitDiffSource.Turn } ?: GitDiffSource.Unstaged
            val diffCommand = gitDiffCommandForSource(source)
            val diffLabel = diffCommand.joinToString(" ")
            _state.update {
                it.copy(
                    git = it.git.copy(
                        phase = GitPanelPhase.Loading,
                        backend = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Loading,
                            source = "command/exec git status --short --branch + $diffLabel",
                        ),
                        error = null,
                        lastCommand = "git status --short --branch && $diffLabel",
                    ),
                )
            }
            val statusResult = runCatching {
                runCommandExec(
                    cwd = cwd,
                    command = listOf("git", "status", "--short", "--branch"),
                )
            }.getOrElse { throwable ->
                applyGitCommandFailure(throwable, "git status --short --branch")
                return@launch
            }
            if (statusResult.exitCode != 0) {
                applyGitCommandFailureMessage(statusResult.stderr.ifBlank { statusResult.stdout }, "git status --short --branch")
                return@launch
            }
            val diffResult = runCatching {
                runCommandExec(
                    cwd = cwd,
                    command = diffCommand,
                )
            }.getOrElse { throwable ->
                applyGitCommandFailure(throwable, diffLabel)
                return@launch
            }
            if (diffResult.exitCode != 0) {
                applyGitCommandFailureMessage(diffResult.stderr.ifBlank { diffResult.stdout }, diffLabel)
                return@launch
            }
            val statusFiles = parseGitStatus(statusResult.stdout)
            val diffFiles = parseUnifiedDiff(diffResult.stdout)
            val merged = mergeGitFiles(statusFiles, diffFiles)
            val branchLabel = parseGitBranchLabel(statusResult.stdout)
            val headSha = runCatching {
                runCommandExec(cwd = cwd, command = listOf("git", "rev-parse", "HEAD"))
            }.getOrNull()?.takeIf { it.exitCode == 0 }?.stdout?.trim()?.ifBlank { null }
            val originUrl = runCatching {
                runCommandExec(cwd = cwd, command = listOf("git", "remote", "get-url", "origin"))
            }.getOrNull()?.takeIf { it.exitCode == 0 }?.stdout?.trim()?.ifBlank { null }
            _state.update { current ->
                current.copy(
                    git = current.git.copy(
                        phase = if (merged.isEmpty()) GitPanelPhase.Empty else GitPanelPhase.Ready,
                        backend = BackendCapabilityState(
                            phase = BackendCapabilityPhase.Ready,
                            source = "command/exec",
                        ),
                        repositoryLabel = cwd.substringAfterLast('/').substringAfterLast('\\'),
                        branchLabel = branchLabel,
                        headSha = headSha,
                        originUrl = originUrl,
                        source = source,
                        selectedPath = current.git.selectedPath?.takeIf { selected -> merged.any { it.path == selected } }
                            ?: merged.firstOrNull()?.path,
                        files = merged,
                        error = null,
                    ),
                )
            }
        }
    }

    fun syncSelectedThreadGitMetadata() {
        val snapshot = _state.value
        val threadId = snapshot.selectedThreadId
        if (threadId == null) {
            pushErrorMessage("Select a thread before syncing Git metadata.")
            return
        }
        val branch = snapshot.git.branchLabel
        val sha = snapshot.git.headSha
        val originUrl = snapshot.git.originUrl
        if (branch == null && sha == null && originUrl == null) {
            pushErrorMessage("Refresh Git status before syncing thread metadata.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/metadata/update",
                    params = buildThreadMetadataUpdateParams(
                        threadId = threadId,
                        sha = sha,
                        branch = branch,
                        originUrl = originUrl,
                    ),
                ) as JsonObject
            }.onSuccess { response ->
                val summary = parseThreadSummary(response.obj("thread"))
                _state.update { current ->
                    current.copy(
                        threads = if (summary != null) upsertThreadSummary(current.threads, summary) else current.threads,
                        selectedThreadTitle = if (summary != null && current.selectedThreadId == summary.id) {
                            summary.name ?: summary.preview
                        } else {
                            current.selectedThreadTitle
                        },
                        lastError = null,
                    )
                }
                pushNotice("Synced thread Git metadata.")
            }.onFailure(::pushError)
        }
    }

    fun stageGitPath(path: String) {
        runGitAction(listOf("git", "add", "--", path), "stage $path")
    }

    fun selectGitPath(path: String) {
        _state.update { current ->
            if (current.git.files.none { it.path == path }) {
                current
            } else {
                current.copy(git = current.git.copy(selectedPath = path))
            }
        }
    }

    fun setGitDiffSource(source: GitDiffSource) {
        if (source == GitDiffSource.Turn) {
            _state.update { current -> current.copy(git = current.git.copy(source = source)) }
            return
        }
        _state.update { current -> current.copy(git = current.git.copy(source = source)) }
        refreshGitStatus()
    }

    fun setGitDiffLayout(layout: GitDiffLayout) {
        _state.update { current -> current.copy(git = current.git.copy(layout = layout)) }
    }

    fun setGitDiffWrap(wrap: Boolean) {
        _state.update { current -> current.copy(git = current.git.copy(wrap = wrap)) }
    }

    fun unstageGitPath(path: String) {
        runGitAction(listOf("git", "restore", "--staged", "--", path), "unstage $path")
    }

    fun restoreGitPath(path: String) {
        runGitAction(listOf("git", "restore", "--", path), "restore $path")
    }

    fun updateGitCommitMessage(message: String) {
        _state.update { current ->
            current.copy(git = current.git.copy(commitMessage = message))
        }
    }

    fun commitGit(message: String = _state.value.git.commitMessage) {
        val trimmed = message.trim()
        if (trimmed.isBlank()) {
            pushErrorMessage("Enter a commit message before committing.")
            return
        }
        runGitAction(
            command = listOf("git", "commit", "-m", trimmed),
            label = "commit",
            onSuccessState = { current -> current.copy(git = current.git.copy(commitMessage = "")) },
        )
    }

    fun selectThread(threadId: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/resume",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("persistExtendedHistory", JsonPrimitive(true))
                        selectedServerWorkspacePath()?.let { cwd ->
                            put("cwd", JsonPrimitive(cwd))
                        }
                    },
                ) as JsonObject
            }.onSuccess { result ->
                val thread = result.obj("thread") ?: result
                val transcript = parseTranscript(thread)
                val summary = parseThreadSummary(thread) ?: return@onSuccess
                _state.update { current ->
                    current.copy(
                        page = AppPage.Session,
                        threads = upsertThreadSummary(current.threads, summary),
                        selectedThreadId = summary.id,
                        selectedThreadTitle = summary.name ?: summary.preview,
                        transcript = transcript,
                        liveAssistantText = "",
                        liveReasoningText = "",
                        turnPlanExplanation = null,
                        turnPlanSteps = emptyList(),
                        fileSystem = if (summary.cwd != null) current.fileSystem.copy(currentPath = summary.cwd) else current.fileSystem,
                        pendingApprovals = current.pendingApprovals.filterNot { it.threadId == threadId },
                        pendingUserInput = current.pendingUserInput.filterNot { it.threadId == threadId },
                        lastError = null,
                    )
                }
                summary.cwd?.let { refreshFileSystem(it) }
            }.onFailure(::pushError)
        }
    }

    fun readThread(threadId: String, includeTurns: Boolean = true) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/read",
                    params = buildThreadReadParams(threadId, includeTurns),
                ) as JsonObject
            }.onSuccess { result ->
                val thread = result.obj("thread") ?: result
                val summary = parseThreadSummary(thread) ?: return@onSuccess
                val transcript = if (includeTurns) parseTranscript(thread) else _state.value.transcript
                _state.update { current ->
                    current.copy(
                        threads = upsertThreadSummary(current.threads, summary),
                        selectedThreadId = summary.id,
                        selectedThreadTitle = summary.name ?: summary.preview,
                        transcript = transcript,
                        fileSystem = if (summary.cwd != null) current.fileSystem.copy(currentPath = summary.cwd) else current.fileSystem,
                        lastError = null,
                    )
                }
                summary.cwd?.let { refreshFileSystem(it) }
            }.onFailure(::pushError)
        }
    }

    fun refreshLoadedThreads() {
        scope.launch {
            runCatching {
                fetchAllLoadedThreadIds()
            }.onSuccess { result ->
                _state.update { current ->
                    current.copy(loadedThreadIds = result)
                }
            }.onFailure(::pushError)
        }
    }

    private suspend fun fetchAllLoadedThreadIds(): List<String> {
        val ids = mutableListOf<String>()
        var cursor: String? = null
        var pageCount = 0
        do {
            val response = client.request(
                method = "thread/loaded/list",
                params = buildThreadLoadedListParams(cursor),
            ) as JsonObject
            val (threadIds, nextCursor) = parseThreadLoadedListResponse(response)
            ids += threadIds
            cursor = nextCursor
            pageCount += 1
            check(pageCount <= 100) { "thread/loaded/list pagination exceeded 100 pages." }
        } while (cursor != null)
        return ids.distinct()
    }

    fun unsubscribeThread(threadId: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/unsubscribe",
                    params = buildThreadUnsubscribeParams(threadId),
                ) as JsonObject
            }.onSuccess { result ->
                val status = result.string("status") ?: "unknown"
                _state.update { current ->
                    current.copy(
                        loadedThreadIds = current.loadedThreadIds.filterNot { it == threadId },
                    )
                }
                pushNotice("Thread $threadId unsubscribe status: $status")
            }.onFailure(::pushError)
        }
    }

    fun sendMessage() {
        val text = _state.value.composerText.trim()
        val currentAttachments = _state.value.composer.attachments
        if (text.isEmpty() && currentAttachments.isEmpty()) {
            return
        }
        scope.launch {
            val snapshot = _state.value
            val composer = snapshot.composer
            val modelId = resolveComposerModelId(snapshot)
            val threadId = snapshot.selectedThreadId ?: createThreadForCurrentWorkspace(composer, modelId)
            if (threadId == null) {
                return@launch
            }
            val activeTurnId = snapshot.activeTurnId
            if (snapshot.runningTurn && activeTurnId != null) {
                steerTurn(threadId, activeTurnId, text, composer.attachments)
                return@launch
            }
            runCatching {
                client.request(
                    method = "turn/start",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("input", buildTurnInputPayload(text, composer.attachments))
                        selectedServerWorkspacePath()?.let { cwd ->
                            put("cwd", JsonPrimitive(cwd))
                        }
                        modelId?.let { put("model", JsonPrimitive(it)) }
                        put("effort", JsonPrimitive(composer.effort.wireValue))
                        buildCollaborationMode(composer, modelId)?.let { put("collaborationMode", it) }
                        if (composer.permissionMode == ComposerPermissionMode.FullAccess) {
                            put("approvalPolicy", JsonPrimitive("never"))
                            put("sandboxPolicy", buildJsonObject {
                                put("type", JsonPrimitive("dangerFullAccess"))
                            })
                        }
                    },
                ) as JsonObject
            }.onSuccess { response ->
                val turnId = response.obj("turn")?.string("id")
                _state.update {
                    it.copy(
                        composerText = "",
                        composer = it.composer.copy(attachments = emptyList()),
                        activeTurnId = turnId,
                        runningTurn = true,
                        liveAssistantText = "",
                        liveReasoningText = "",
                        lastError = null,
                    )
                }
            }.onFailure(::pushError)
        }
    }

    fun startReviewUncommittedChanges() {
        startReview(
            target = buildJsonObject {
                put("type", JsonPrimitive("uncommittedChanges"))
            },
            label = "uncommitted changes",
            delivery = "inline",
        )
    }

    fun startReviewBaseBranch(branch: String, detached: Boolean = false) {
        val trimmed = branch.trim()
        if (trimmed.isEmpty()) {
            pushErrorMessage("Enter a base branch before starting review.")
            return
        }
        startReview(
            target = buildJsonObject {
                put("type", JsonPrimitive("baseBranch"))
                put("branch", JsonPrimitive(trimmed))
            },
            label = "base branch $trimmed",
            delivery = if (detached) "detached" else "inline",
        )
    }

    fun startReviewCommit(sha: String, detached: Boolean = false) {
        val trimmed = sha.trim()
        if (trimmed.isEmpty()) {
            pushErrorMessage("Enter a commit SHA before starting review.")
            return
        }
        startReview(
            target = buildJsonObject {
                put("type", JsonPrimitive("commit"))
                put("sha", JsonPrimitive(trimmed))
                put("title", JsonPrimitive("Android review target $trimmed"))
            },
            label = "commit $trimmed",
            delivery = if (detached) "detached" else "inline",
        )
    }

    fun startReviewCustom(instructions: String, detached: Boolean = false) {
        val trimmed = instructions.trim()
        if (trimmed.isEmpty()) {
            pushErrorMessage("Enter review instructions before starting custom review.")
            return
        }
        startReview(
            target = buildJsonObject {
                put("type", JsonPrimitive("custom"))
                put("instructions", JsonPrimitive(trimmed))
            },
            label = "custom instructions",
            delivery = if (detached) "detached" else "inline",
        )
    }

    private fun startReview(target: JsonObject, label: String, delivery: String) {
        val threadId = _state.value.selectedThreadId
        if (threadId == null) {
            pushErrorMessage("Select a thread before starting review.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "review/start",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("delivery", JsonPrimitive(delivery))
                        put("target", target)
                    },
                ) as JsonObject
            }.onSuccess { response ->
                val turnId = response.obj("turn")?.string("id")
                val reviewThreadId = response.string("reviewThreadId") ?: threadId
                _state.update { current ->
                    current.copy(
                        page = AppPage.Session,
                        rightPane = RightPane.Git,
                        selectedThreadId = reviewThreadId,
                        activeTurnId = turnId,
                        runningTurn = true,
                        liveAssistantText = "",
                        liveReasoningText = "",
                        lastError = null,
                    )
                }
                pushNotice("Review started for $label ($delivery).")
            }.onFailure(::pushError)
        }
    }

    private suspend fun steerTurn(
        threadId: String,
        expectedTurnId: String,
        text: String,
        attachments: List<ComposerInputItem>,
    ) {
        runCatching {
            client.request(
                method = "turn/steer",
                params = buildJsonObject {
                    put("threadId", JsonPrimitive(threadId))
                    put("expectedTurnId", JsonPrimitive(expectedTurnId))
                    put("input", buildTurnInputPayload(text, attachments))
                },
            ) as JsonObject
        }.onSuccess { response ->
            _state.update {
                it.copy(
                    composerText = "",
                    composer = it.composer.copy(attachments = emptyList()),
                    activeTurnId = response.string("turnId") ?: expectedTurnId,
                    runningTurn = true,
                    lastError = null,
                )
            }
            appendTranscriptDelta(
                id = "${expectedTurnId}-steer-${UUID.randomUUID()}",
                kind = TranscriptKind.User,
                turnId = expectedTurnId,
                title = "Steer",
                delta = describeComposerSubmission(text, attachments),
            )
        }.onFailure(::pushError)
    }

    private fun describeComposerSubmission(text: String, attachments: List<ComposerInputItem>): String =
        buildList {
            text.trim().takeIf { it.isNotEmpty() }?.let(::add)
            attachments.forEach { item ->
                add(
                    when (item) {
                        is ComposerInputItem.Image -> "image: ${item.url}"
                        is ComposerInputItem.LocalImage -> "localImage: ${item.path}"
                        is ComposerInputItem.Skill -> "skill: ${item.name}"
                        is ComposerInputItem.Mention -> "mention: ${item.path}"
                    },
                )
            }
        }.joinToString("\n")

    fun archiveThread(threadId: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/archive",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                    },
                )
            }.onSuccess {
                _state.update { current ->
                    current.copy(
                        threads = current.threads.filterNot { it.id == threadId },
                        selectedThreadId = if (current.selectedThreadId == threadId) null else current.selectedThreadId,
                        selectedThreadTitle = if (current.selectedThreadId == threadId) null else current.selectedThreadTitle,
                        transcript = if (current.selectedThreadId == threadId) emptyList() else current.transcript,
                        activeTurnId = if (current.selectedThreadId == threadId) null else current.activeTurnId,
                        runningTurn = if (current.selectedThreadId == threadId) false else current.runningTurn,
                    )
                }
                refreshArchivedThreads()
            }.onFailure(::pushError)
        }
    }

    fun renameThread(
        threadId: String,
        name: String,
    ) {
        val trimmedName = name.trim()
        if (trimmedName.isBlank()) {
            pushErrorMessage("Thread name cannot be blank.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/name/set",
                    params = buildThreadSetNameParams(threadId, trimmedName),
                )
            }.onSuccess {
                _state.update { current ->
                    current.copy(
                        threads = current.threads.map { thread ->
                            if (thread.id == threadId) thread.copy(name = trimmedName) else thread
                        },
                        selectedThreadTitle = if (current.selectedThreadId == threadId) trimmedName else current.selectedThreadTitle,
                        lastError = null,
                    )
                }
            }.onFailure(::pushError)
        }
    }

    fun unarchiveThread(threadId: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/unarchive",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                    },
                ) as JsonObject
            }.onSuccess { response ->
                val thread = response.obj("thread")
                val summary = parseThreadSummary(thread)
                _state.update { current ->
                    current.copy(
                        threads = if (summary != null) upsertThreadSummary(current.threads, summary) else current.threads,
                        archivedThreads = current.archivedThreads.filterNot { it.id == threadId },
                    )
                }
                refreshArchivedThreads()
            }.onFailure(::pushError)
        }
    }

    fun forkThread(threadId: String) {
        scope.launch {
            val snapshot = _state.value
            runCatching {
                client.request(
                    method = "thread/fork",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("persistExtendedHistory", JsonPrimitive(true))
                        selectedServerWorkspacePath()?.let { cwd -> put("cwd", JsonPrimitive(cwd)) }
                        resolveComposerModelId(snapshot)?.let { put("model", JsonPrimitive(it)) }
                    },
                ) as JsonObject
            }.onSuccess { response ->
                val thread = response.obj("thread") ?: return@onSuccess
                val summary = parseThreadSummary(thread) ?: return@onSuccess
                _state.update { current ->
                    current.copy(
                        page = AppPage.Session,
                        threads = upsertThreadSummary(current.threads, summary),
                        selectedThreadId = summary.id,
                        selectedThreadTitle = summary.name ?: summary.preview,
                        transcript = parseTranscript(thread),
                        activeTurnId = null,
                        runningTurn = false,
                        lastError = null,
                    )
                }
            }.onFailure(::pushError)
        }
    }

    fun compactThread(threadId: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/compact/start",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                    },
                )
            }.onSuccess {
                pushNotice("Compaction started for thread $threadId.")
            }.onFailure(::pushError)
        }
    }

    fun rollbackThread(threadId: String, numTurns: Int = 1) {
        scope.launch {
            runCatching {
                client.request(
                    method = "thread/rollback",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("numTurns", JsonPrimitive(numTurns.coerceAtLeast(1)))
                    },
                ) as JsonObject
            }.onSuccess { response ->
                val thread = response.obj("thread") ?: return@onSuccess
                val summary = parseThreadSummary(thread) ?: return@onSuccess
                _state.update { current ->
                    current.copy(
                        threads = upsertThreadSummary(current.threads, summary),
                        selectedThreadId = summary.id,
                        selectedThreadTitle = summary.name ?: summary.preview,
                        transcript = parseTranscript(thread),
                        activeTurnId = null,
                        runningTurn = false,
                        pendingApprovals = current.pendingApprovals.filterNot { it.threadId == threadId },
                        pendingUserInput = current.pendingUserInput.filterNot { it.threadId == threadId },
                        lastError = null,
                    )
                }
            }.onFailure(::pushError)
        }
    }

    fun interruptTurn() {
        val threadId = _state.value.selectedThreadId ?: return
        val turnId = _state.value.activeTurnId ?: return
        scope.launch {
            runCatching {
                client.request(
                    method = "turn/interrupt",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                        put("turnId", JsonPrimitive(turnId))
                    },
                )
            }.onFailure(::pushError)
        }
    }

    fun startLogin(mode: String) {
        scope.launch {
            runCatching {
                client.request(
                    method = "account/login/start",
                    params = buildJsonObject {
                        put("type", JsonPrimitive(mode))
                    },
                ) as JsonObject
            }.onSuccess(::applyLoginStart)
                .onFailure(::pushError)
        }
    }

    fun startApiKeyLogin(apiKey: String) {
        val trimmedApiKey = apiKey.trim()
        if (trimmedApiKey.isBlank()) {
            pushErrorMessage("Enter an OpenAI API key before saving API key login.")
            return
        }
        scope.launch {
            runCatching {
                client.request(
                    method = "account/login/start",
                    params = buildJsonObject {
                        put("type", JsonPrimitive("apiKey"))
                        put("apiKey", JsonPrimitive(trimmedApiKey))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                applyLoginStart(result)
                pushNotice("Saved OpenAI API key login.")
            }.onFailure(::pushError)
        }
    }

    fun cancelLogin() {
        val loginId = _state.value.account.pendingLoginId ?: return
        scope.launch {
            runCatching {
                client.request(
                    method = "account/login/cancel",
                    params = buildJsonObject {
                        put("loginId", JsonPrimitive(loginId))
                    },
                ) as JsonObject
            }.onSuccess { result ->
                _state.update { current ->
                    current.copy(
                        account = current.account.copy(
                            pendingLoginId = null,
                            verificationUrl = null,
                            deviceCode = null,
                            loginStatus = result.string("status") ?: "canceled",
                        ),
                    )
                }
                pushNotice("Login $loginId cancel status: ${result.string("status") ?: "unknown"}.")
            }.onFailure(::pushError)
        }
    }

    fun logout() {
        scope.launch {
            runCatching {
                client.request(
                    method = "account/logout",
                    params = buildJsonObject {},
                )
            }.onSuccess {
                refreshAccount()
            }.onFailure(::pushError)
        }
    }

    fun sendAddCreditsNudgeEmail() {
        val threadId = _state.value.selectedThreadId
        if (threadId == null) {
            pushErrorMessage("Select a thread before requesting an add-credits nudge email.")
            return
        }
        scope.launch {
            _state.update { current ->
                current.copy(
                    account = current.account.copy(
                        addCreditsNudgeThreadId = threadId,
                        addCreditsNudgeStatus = "requesting",
                    ),
                )
            }
            runCatching {
                client.request(
                    method = "thread/addCreditsNudgeEmail",
                    params = buildJsonObject {
                        put("threadId", JsonPrimitive(threadId))
                    },
                )
            }.onSuccess {
                _state.update { current ->
                    current.copy(
                        account = current.account.copy(
                            addCreditsNudgeThreadId = threadId,
                            addCreditsNudgeStatus = "requested",
                        ),
                    )
                }
                pushNotice("Requested add-credits nudge email for thread $threadId.")
            }.onFailure { throwable ->
                _state.update { current ->
                    current.copy(
                        account = current.account.copy(
                            addCreditsNudgeThreadId = threadId,
                            addCreditsNudgeStatus = "failed: ${throwable.message ?: throwable::class.java.simpleName}",
                        ),
                    )
                }
                pushError(throwable)
            }
        }
    }

    fun respondToApproval(prompt: ApprovalPrompt, decision: JsonElement) {
        scope.launch {
            runCatching {
                when (prompt.method) {
                    "item/permissions/requestApproval" -> {
                        val marker = decision.jsonPrimitive.content
                        val scopeValue = if (marker == "__grant_session__") "session" else "turn"
                        val permissions = if (marker.startsWith("__grant_")) {
                            prompt.permissionsPayload ?: buildJsonObject {}
                        } else {
                            buildJsonObject {}
                        }
                        client.respondSuccess(
                            prompt.requestId,
                            buildJsonObject {
                                put("scope", JsonPrimitive(scopeValue))
                                put("permissions", permissions)
                            },
                        )
                    }

                    else -> client.respondSuccess(
                        prompt.requestId,
                        buildJsonObject {
                            put("decision", decision)
                        },
                    )
                }
            }.onSuccess {
                _state.update {
                    it.copy(pendingApprovals = it.pendingApprovals.filterNot { candidate -> candidate.requestId == prompt.requestId })
                }
            }.onFailure(::pushError)
        }
    }

    fun respondToUserInput(prompt: UserInputPrompt, answers: Map<String, List<String>>) {
        scope.launch {
            runCatching {
                if (prompt.kind == UserInputPromptKind.McpElicitationUrl &&
                    answers.values.flatten().any { it.equals("open", ignoreCase = true) || it.equals("accept", ignoreCase = true) }
                ) {
                    prompt.description?.let { url -> _externalActions.tryEmit(AppExternalAction.OpenUrl(url)) }
                }
                client.respondSuccess(prompt.requestId, buildUserInputResponsePayload(prompt, answers))
            }.onSuccess {
                _state.update {
                    it.copy(pendingUserInput = it.pendingUserInput.filterNot { candidate -> candidate.requestId == prompt.requestId })
                }
            }.onFailure(::pushError)
        }
    }

    private suspend fun performConnect(forceReconnect: Boolean) {
        _state.update {
            it.copy(
                connection = it.connection.copy(
                    phase = if (forceReconnect) ConnectionPhase.Reconnecting else ConnectionPhase.Connecting,
                    error = null,
                ),
            )
        }
        runCatching {
            client.connect(_state.value.connection.endpointUrl)
        }.onSuccess { info ->
            applyConnectionInfo(info)
            loadBootstrapData()
        }.onFailure {
            pushError(it)
            scheduleReconnect()
        }
    }

    private suspend fun loadBootstrapData() {
        refreshThreads()
        refreshArchivedThreads()
        refreshLoadedThreads()
        refreshAccount()
        refreshModels()
        refreshConfig()
        refreshMcpServers()
        refreshSkills()
        refreshPlugins()
        refreshApps()
        refreshFileSystem()
        refreshGitStatus()
    }

    private fun scheduleReconnect() {
        if (!desiredConnection || reconnectJob != null) {
            return
        }
        reconnectJob = scope.launch {
            _state.update {
                it.copy(connection = it.connection.copy(phase = ConnectionPhase.Reconnecting))
            }
            delay(1_500)
            reconnectJob = null
            if (desiredConnection) {
                performConnect(forceReconnect = true)
            }
        }
    }

    private fun handleConnectionState(connectionState: AppServerConnectionState) {
        when (connectionState) {
            AppServerConnectionState.Connecting -> _state.update {
                it.copy(connection = it.connection.copy(phase = ConnectionPhase.Connecting, error = null))
            }

            AppServerConnectionState.Disconnected -> {
                val phase = _state.value.connection.phase
                if (desiredConnection && phase != ConnectionPhase.Ready && phase != ConnectionPhase.Failed) {
                    return
                }
                closeInteractiveTerminal(resetState = false)
                _state.update {
                    it.copy(
                        connection = it.connection.copy(phase = ConnectionPhase.Disconnected),
                        terminal = freshTerminalState(connectionPhase = ConnectionPhase.Disconnected),
                    )
                }
                if (desiredConnection) {
                    scheduleReconnect()
                }
            }

            is AppServerConnectionState.Failed -> {
                closeInteractiveTerminal(resetState = false)
                _state.update {
                    it.copy(
                        connection = it.connection.copy(phase = ConnectionPhase.Failed, error = connectionState.message),
                        terminal = freshTerminalState(connectionPhase = ConnectionPhase.Failed),
                    )
                }
                scheduleReconnect()
            }

            is AppServerConnectionState.Ready -> applyConnectionInfo(connectionState.info)
        }
    }

    private suspend fun handleInbound(inbound: AppServerInbound) {
        when (inbound) {
            is AppServerInbound.Notification -> handleNotification(inbound.method, inbound.params)
            is AppServerInbound.ServerRequest -> handleServerRequest(inbound)
        }
    }

    private fun handleNotification(method: String, params: JsonObject) {
        when (method) {
            "error" -> {
                pushErrorNotice(params)
            }

            "thread/started" -> {
                val thread = params.obj("thread") ?: return
                val summary = parseThreadSummary(thread) ?: return
                _state.update { it.copy(threads = upsertThreadSummary(it.threads, summary)) }
            }

            "thread/status/changed" -> {
                val threadId = params.string("threadId") ?: return
                val status = params.obj("status")
                _state.update { current ->
                    current.copy(
                        threads = current.threads.map { thread ->
                            if (thread.id == threadId) thread.copy(
                                statusLabel = parseStatusLabel(status),
                                waitingOnApproval = parseWaitingOnApproval(status),
                                waitingOnUserInput = parseWaitingOnUserInput(status),
                            ) else thread
                        },
                    )
                }
            }

            "thread/name/updated" -> {
                val threadId = params.string("threadId") ?: return
                val name = params.string("threadName") ?: params.string("name")
                _state.update { current ->
                    current.copy(
                        threads = current.threads.map { thread ->
                            if (thread.id == threadId) thread.copy(name = name) else thread
                        },
                        selectedThreadTitle = if (current.selectedThreadId == threadId) name else current.selectedThreadTitle,
                    )
                }
            }

            "thread/archived" -> {
                val threadId = params.string("threadId") ?: return
                _state.update { current -> current.copy(threads = current.threads.filterNot { it.id == threadId }) }
                refreshArchivedThreads()
            }

            "thread/unarchived" -> {
                refreshThreads()
                refreshArchivedThreads()
            }

            "thread/closed" -> {
                val threadId = params.string("threadId") ?: return
                _state.update { current ->
                    current.copy(
                        loadedThreadIds = current.loadedThreadIds.filterNot { it == threadId },
                        threads = current.threads.map { thread ->
                            if (thread.id == threadId) thread.copy(statusLabel = "closed") else thread
                        },
                    )
                }
            }

            "thread/tokenUsage/updated" -> handleTokenUsageUpdated(params)

            "turn/started" -> {
                val turn = params.obj("turn") ?: return
                _state.update {
                    it.copy(
                        activeTurnId = turn.string("id"),
                        runningTurn = true,
                        liveAssistantText = "",
                        liveReasoningText = "",
                    )
                }
            }

            "turn/completed" -> {
                val turnId = params.obj("turn")?.string("id")
                flushLiveBuffersIntoTranscript(turnId)
                _state.update {
                    it.copy(
                        activeTurnId = null,
                        runningTurn = false,
                        pendingApprovals = it.pendingApprovals.filterNot { prompt -> prompt.turnId == turnId },
                        pendingUserInput = it.pendingUserInput.filterNot { prompt -> prompt.turnId == turnId },
                    )
                }
            }

            "turn/plan/updated" -> {
                val steps = (params.array("steps")).orEmpty().mapNotNull { element ->
                    (element as? JsonObject)?.string("title") ?: (element as? JsonObject)?.string("step")
                }
                _state.update {
                    it.copy(
                        turnPlanExplanation = params.string("explanation"),
                        turnPlanSteps = steps,
                    )
                }
            }

            "item/started",
            "item/completed",
            -> {
                val item = params.obj("item") ?: return
                val entry = parseTranscriptEntry(item) ?: return
                _state.update {
                    it.copy(transcript = upsertTranscript(it.transcript, entry))
                }
            }

            "item/agentMessage/delta" -> {
                val delta = params.string("delta") ?: params.obj("delta")?.string("text") ?: return
                _state.update {
                    it.copy(liveAssistantText = it.liveAssistantText + delta)
                }
            }

            "item/plan/delta" -> {
                appendTranscriptDelta(
                    id = params.string("itemId") ?: return,
                    kind = TranscriptKind.Plan,
                    turnId = params.string("turnId"),
                    title = "Plan",
                    delta = params.string("delta").orEmpty(),
                )
            }

            "item/reasoning/summaryTextDelta" -> {
                val itemId = params.string("itemId") ?: "reasoning"
                val summaryIndex = params.long("summaryIndex") ?: 0
                val delta = params.string("delta") ?: params.obj("delta")?.string("text") ?: return
                appendTranscriptDelta(
                    id = "$itemId-summary-$summaryIndex",
                    kind = TranscriptKind.Reasoning,
                    turnId = params.string("turnId"),
                    title = "Reasoning summary",
                    delta = delta,
                )
            }

            "item/reasoning/textDelta" -> {
                val delta = params.string("delta") ?: params.obj("delta")?.string("text") ?: return
                _state.update {
                    it.copy(liveReasoningText = it.liveReasoningText + delta)
                }
            }

            "item/reasoning/summaryPartAdded" -> {
                val itemId = params.string("itemId") ?: "reasoning"
                val summaryIndex = params.long("summaryIndex") ?: 0
                appendTranscriptDelta(
                    id = "$itemId-summary-$summaryIndex",
                    kind = TranscriptKind.Reasoning,
                    turnId = params.string("turnId"),
                    title = "Reasoning summary",
                    delta = "Summary part $summaryIndex started.",
                )
            }

            "item/commandExecution/outputDelta" -> {
                val itemId = params.string("itemId") ?: return
                val delta = params.string("delta") ?: params.string("output") ?: return
                val event = TerminalEvent(
                    id = "$itemId-output-${UUID.randomUUID()}",
                    stream = TerminalStream.Stdout,
                    text = delta,
                )
                appendTranscriptDelta(
                    id = itemId,
                    kind = TranscriptKind.Tool,
                    turnId = params.string("turnId"),
                    title = "Command output",
                    delta = delta,
                    status = "streaming",
                    terminalEvent = event,
                )
            }

            "item/fileChange/outputDelta" -> {
                val itemId = params.string("itemId") ?: return
                val delta = params.string("delta") ?: params.string("output") ?: return
                appendTranscriptDelta(
                    id = itemId,
                    kind = TranscriptKind.Tool,
                    turnId = params.string("turnId"),
                    title = "File change",
                    delta = delta,
                    status = "diff",
                    diffLines = parseTranscriptDiffLines(delta),
                )
            }

            "item/commandExecution/terminalInteraction" -> {
                val itemId = params.string("itemId") ?: return
                val processId = params.string("processId")
                val stdin = params.string("stdin").orEmpty()
                processId?.let { appendTurnTerminalInteraction(it, stdin) }
                val event = TerminalEvent(
                    id = "$itemId-stdin-${UUID.randomUUID()}",
                    stream = TerminalStream.System,
                    text = buildString {
                        append("stdin")
                        processId?.let { append(" [$it]") }
                        append(": ")
                        append(stdin)
                    },
                )
                appendTranscriptDelta(
                    id = itemId,
                    kind = TranscriptKind.Tool,
                    turnId = params.string("turnId"),
                    title = "Terminal interaction",
                    delta = event.text,
                    terminalEvent = event,
                )
            }

            "command/exec/outputDelta" -> {
                val output = parseCommandExecOutputDelta(params) ?: return
                appendTerminalOutput(output)
                appendTranscriptDelta(
                    id = "command-exec-${output.processId}-${output.stream}",
                    kind = TranscriptKind.Tool,
                    title = "command/exec ${output.stream}",
                    delta = output.text,
                    status = if (output.capReached) "truncated" else null,
                )
            }

            "rawResponseItem/completed" -> {
                val item = params.obj("item") ?: return
                appendTranscriptDelta(
                    id = "raw-${rawResponseItemId(item)}",
                    kind = rawResponseItemKind(item),
                    turnId = params.string("turnId"),
                    title = rawResponseItemTitle(item),
                    delta = renderRawResponseItemBody(item),
                    status = item.string("status"),
                )
            }

            "item/mcpToolCall/progress" -> {
                val itemId = params.string("itemId") ?: return
                val message = params.string("message").orEmpty()
                upsertMcpProgress(
                    itemId = itemId,
                    threadId = params.string("threadId").orEmpty(),
                    turnId = params.string("turnId").orEmpty(),
                    message = message,
                )
                appendTranscriptDelta(
                    id = itemId,
                    kind = TranscriptKind.Tool,
                    turnId = params.string("turnId"),
                    title = "MCP tool progress",
                    delta = message,
                    status = "progress",
                )
            }

            "turn/diff/updated" -> applyTurnDiffUpdated(params)

            "serverRequest/resolved" -> {
                val requestId = params.string("requestId") ?: return
                _state.update {
                    it.copy(
                        pendingApprovals = it.pendingApprovals.filterNot { prompt -> prompt.requestId == requestId },
                        pendingUserInput = it.pendingUserInput.filterNot { prompt -> prompt.requestId == requestId },
                    )
                }
            }

            "account/updated" -> {
                _state.update {
                    it.copy(account = it.account.copy(
                        authMode = params.string("authMode") ?: it.account.authMode,
                        workspaceRole = params.string("workspaceRole") ?: it.account.workspaceRole,
                        isWorkspaceOwner = params.bool("isWorkspaceOwner") ?: it.account.isWorkspaceOwner,
                    ))
                }
                refreshAccount()
            }

            "account/rateLimits/updated" -> applyRateLimits(params)

            "account/addCreditsNudgeEmail/completed" -> {
                val result = params.obj("result")
                val status = result?.string("status") ?: "unknown"
                val message = result?.string("message")
                val statusText = if (message == null) status else "$status: $message"
                _state.update { current ->
                    current.copy(
                        account = current.account.copy(
                            addCreditsNudgeThreadId = params.string("threadId") ?: current.account.addCreditsNudgeThreadId,
                            addCreditsNudgeStatus = statusText,
                        ),
                    )
                }
                pushNotice("Add-credits nudge email: $statusText")
            }

            "account/login/completed" -> {
                applyLoginCompleted(params.bool("success") == true, params.string("error"))
            }

            "loginChatGptComplete" -> {
                applyLoginCompleted(params.bool("success") == true, params.string("error"))
            }

            "authStatusChange" -> {
                _state.update { current ->
                    current.copy(
                        account = current.account.copy(
                            authMode = params.string("authMethod") ?: current.account.authMode,
                        ),
                    )
                }
                refreshAccount()
            }

            "mcpServer/oauthLogin/completed" -> {
                val serverName = params.string("name") ?: "server"
                val success = params.bool("success") == true
                val error = params.string("error")
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                oauth = current.settings.mcp.oauth.copy(
                                    capability = BackendCapabilityState(
                                        phase = if (success) BackendCapabilityPhase.Ready else BackendCapabilityPhase.Error,
                                        reason = if (success) null else error ?: "MCP OAuth failed.",
                                        source = "mcpServer/oauthLogin/completed",
                                    ),
                                    serverName = serverName,
                                    completed = true,
                                    success = success,
                                    error = if (success) null else error ?: "MCP OAuth failed.",
                                ),
                            ),
                        ),
                    )
                }
                pushNotice("MCP OAuth $serverName: ${if (success) "completed" else error ?: "failed"}")
                refreshMcpServers()
            }

            "mcpServer/startupStatus/updated" -> {
                val name = params.string("name") ?: return
                val status = params.string("status") ?: "unknown"
                val error = params.string("error")
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            mcp = current.settings.mcp.copy(
                                servers = current.settings.mcp.servers.map { server ->
                                    if (server.name == name) server.copy(startupStatus = status, error = error) else server
                                },
                            ),
                        ),
                    )
                }
                refreshMcpServers()
            }

            "skills/changed" -> refreshSkills(forceReload = true)

            "app/list/updated" -> {
                val (apps, nextCursor) = parseAppsListResponse(params)
                _state.update { current ->
                    current.copy(
                        settings = current.settings.copy(
                            apps = current.settings.apps.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "app/list/updated",
                                ),
                                entries = apps,
                                nextCursor = nextCursor,
                                error = null,
                            ),
                        ),
                    )
                }
            }

            "fs/changed" -> {
                val (watchId, changedPaths) = parseFsChangedPaths(params)
                _state.update { current ->
                    if (watchId != null && current.fileSystem.watchId != null && watchId != current.fileSystem.watchId) {
                        current
                    } else {
                        val selectedFileChanged = current.fileSystem.selectedPath
                            ?.let { selected -> changedPaths.any { path -> path == selected } } == true
                        current.copy(
                            fileSystem = current.fileSystem.copy(
                                changedPaths = (changedPaths + current.fileSystem.changedPaths)
                                    .distinct()
                                    .take(20),
                                selectedFileDirty = current.fileSystem.selectedFileDirty || selectedFileChanged,
                                capability = current.fileSystem.capability.copy(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "fs/changed",
                                ),
                            ),
                        )
                    }
                }
                if (changedPaths.isNotEmpty()) {
                    pushNotice("Filesystem changed: ${changedPaths.take(3).joinToString(", ")}")
                }
            }

            "fuzzyFileSearch/sessionUpdated" -> {
                val update = parseFuzzyFileSearchSessionUpdated(params) ?: return
                _state.update { current ->
                    if (current.fuzzyFileSearch.sessionId != null && current.fuzzyFileSearch.sessionId != update.sessionId) {
                        current
                    } else {
                        current.copy(
                            fuzzyFileSearch = current.fuzzyFileSearch.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "fuzzyFileSearch/sessionUpdated",
                                ),
                                sessionId = update.sessionId,
                                query = update.query,
                                matches = update.files,
                                phase = FuzzyFileSearchPhase.Ready,
                                error = null,
                            ),
                        )
                    }
                }
            }

            "fuzzyFileSearch/sessionCompleted" -> {
                val sessionId = parseFuzzyFileSearchSessionCompleted(params) ?: return
                _state.update { current ->
                    if (current.fuzzyFileSearch.sessionId != null && current.fuzzyFileSearch.sessionId != sessionId) {
                        current
                    } else {
                        current.copy(
                            fuzzyFileSearch = current.fuzzyFileSearch.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "fuzzyFileSearch/sessionCompleted",
                                ),
                                sessionId = sessionId,
                                phase = FuzzyFileSearchPhase.Completed,
                                error = null,
                            ),
                        )
                    }
                }
            }

            "configWarning" -> pushConfigWarningNotice(params)
            "model/rerouted" -> pushModelReroutedNotice(params)
            "deprecationNotice" -> pushDeprecationNotice(params)
        }
    }

    private fun handleServerRequest(request: AppServerInbound.ServerRequest) {
        when (request.method) {
            "item/commandExecution/requestApproval",
            "item/fileChange/requestApproval",
            "item/permissions/requestApproval",
            -> {
                val prompt = parseApprovalPrompt(request) ?: return
                _state.update { it.copy(pendingApprovals = it.pendingApprovals + prompt) }
            }

            "item/tool/requestUserInput" -> {
                val prompt = parseUserInputPrompt(request) ?: return
                _state.update { it.copy(pendingUserInput = it.pendingUserInput + prompt) }
            }

            "mcpServer/elicitation/request" -> {
                val prompt = parseMcpElicitationPrompt(request.id, request.params) ?: return client.respondError(
                    request.id,
                    -32602,
                    "Unsupported MCP elicitation payload: ${jsonPretty(request.params)}",
                )
                _state.update { it.copy(pendingUserInput = it.pendingUserInput + prompt) }
            }

            "item/tool/call" -> {
                respondToDynamicToolCall(request)
            }

            "account/chatgptAuthTokens/refresh" -> {
                client.respondError(request.id, -32603, "Android client does not manage ChatGPT auth tokens yet; re-login required.")
            }

            else -> client.respondError(request.id, -32601, "Unsupported server request: ${request.method}")
        }
    }

    private suspend fun runCommandExec(
        cwd: String,
        command: List<String>,
    ): CommandExecResult {
        val result = client.request(
            method = "command/exec",
            params = buildCommandExecParams(
                command = command,
                cwd = cwd,
                timeoutMs = 15_000,
                sandboxDangerFullAccess = true,
            ),
            timeoutMs = 20_000,
        ) as JsonObject
        val parsed = parseCommandExecResponse(result)
        return CommandExecResult(parsed.exitCode, parsed.stdout, parsed.stderr)
    }

    private fun runGitAction(
        command: List<String>,
        label: String,
        onSuccessState: (TabletAppState) -> TabletAppState = { it },
    ) {
        scope.launch {
            val cwd = selectedServerWorkspacePath()
            if (cwd == null) {
                applyGitCommandFailureMessage("No selected workspace path is available for command/exec.", label)
                return@launch
            }
            _state.update {
                it.copy(
                    git = it.git.copy(
                        phase = GitPanelPhase.Loading,
                        backend = BackendCapabilityState(BackendCapabilityPhase.Loading, source = "command/exec $label"),
                        lastCommand = command.joinToString(" "),
                    ),
                )
            }
            val result = runCatching { runCommandExec(cwd, command) }.getOrElse { throwable ->
                applyGitCommandFailure(throwable, label)
                return@launch
            }
            if (result.exitCode == 0) {
                _state.update(onSuccessState)
                pushNotice("Git action completed: $label")
                refreshGitStatus()
            } else {
                applyGitCommandFailureMessage(result.stderr.ifBlank { result.stdout }, label)
            }
        }
    }

    private fun gitDiffCommandForSource(source: GitDiffSource): List<String> = when (source) {
        GitDiffSource.Unstaged -> listOf("git", "diff", "--no-ext-diff", "--unified=80")
        GitDiffSource.Staged -> listOf("git", "diff", "--cached", "--no-ext-diff", "--unified=80")
        GitDiffSource.Branch -> listOf("git", "diff", "--no-ext-diff", "--unified=80", "--merge-base", "@{upstream}")
        GitDiffSource.Turn -> listOf("git", "diff", "--no-ext-diff", "--unified=80")
    }

    private fun applyGitCommandFailure(throwable: Throwable, command: String) {
        applyGitCommandFailureMessage(throwable.message ?: throwable::class.java.simpleName, command)
        pushError(throwable)
    }

    private fun applyGitCommandFailureMessage(message: String, command: String) {
        val normalized = message.ifBlank { "Git command failed." }
        val phase = if (normalized.contains("not a git repository", ignoreCase = true)) GitPanelPhase.NonGit else GitPanelPhase.Error
        _state.update {
            it.copy(
                git = it.git.copy(
                    phase = phase,
                    backend = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Error,
                        reason = normalized,
                        source = "command/exec $command",
                    ),
                    files = emptyList(),
                    selectedPath = null,
                    error = normalized,
                    lastCommand = command,
                ),
            )
        }
    }

    private fun applyTurnDiffUpdated(params: JsonObject) {
        val diff = params.string("diff").orEmpty()
        val files = parseUnifiedDiff(diff)
        _state.update { current ->
            current.copy(
                git = current.git.copy(
                    phase = if (files.isEmpty()) current.git.phase else GitPanelPhase.Ready,
                    backend = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Ready,
                        source = "turn/diff/updated",
                    ),
                    source = GitDiffSource.Turn,
                    selectedPath = files.firstOrNull()?.path ?: current.git.selectedPath,
                    files = if (files.isEmpty()) current.git.files else files,
                    error = null,
                ),
            )
        }
    }

    private fun parseMcpServer(element: JsonElement): McpServerUiState? {
        val obj = element as? JsonObject ?: return null
        val tools = obj.obj("tools")
        val name = obj.string("name") ?: return null
        val resources = obj.array("resources").orEmpty().mapNotNull { parseMcpResource(name, it) }
        val templates = (obj.array("resourceTemplates") ?: obj.array("resource_templates")).orEmpty()
            .mapNotNull { parseMcpResourceTemplate(name, it) }
        val authStatus = obj["authStatus"] ?: obj["auth_status"]
        return McpServerUiState(
            name = name,
            authStatus = authStatus?.let(::jsonPretty)?.trim('"') ?: "unknown",
            toolCount = tools?.size ?: 0,
            resourceCount = resources.size,
            resourceTemplateCount = templates.size,
            resources = resources,
            resourceTemplates = templates,
        )
    }

    private fun parseMcpResource(serverName: String, element: JsonElement): McpResourceUiState? {
        val obj = element as? JsonObject ?: return null
        return McpResourceUiState(
            serverName = serverName,
            name = obj.string("name") ?: obj.string("title") ?: obj.string("uri") ?: return null,
            uri = obj.string("uri") ?: return null,
            title = obj.string("title"),
            description = obj.string("description"),
            mimeType = obj.string("mimeType") ?: obj.string("mime_type"),
            size = obj.long("size"),
        )
    }

    private fun parseMcpResourceTemplate(serverName: String, element: JsonElement): McpResourceTemplateUiState? {
        val obj = element as? JsonObject ?: return null
        return McpResourceTemplateUiState(
            serverName = serverName,
            name = obj.string("name") ?: obj.string("title") ?: obj.string("uriTemplate") ?: return null,
            uriTemplate = obj.string("uriTemplate") ?: obj.string("uri_template") ?: return null,
            title = obj.string("title"),
            description = obj.string("description"),
            mimeType = obj.string("mimeType") ?: obj.string("mime_type"),
        )
    }

    private fun parseSkillsList(result: JsonObject): Pair<List<SkillUiEntry>, List<String>> {
        val entries = mutableListOf<SkillUiEntry>()
        val errors = mutableListOf<String>()
        (result["data"] as? JsonArray).orEmpty().forEach { cwdEntry ->
            val cwdObj = cwdEntry as? JsonObject ?: return@forEach
            val cwd = cwdObj.string("cwd").orEmpty()
            (cwdObj.array("errors")).orEmpty().forEach { errorElement ->
                val err = errorElement as? JsonObject ?: return@forEach
                errors += listOfNotNull(err.string("path"), err.string("message")).joinToString(": ").ifBlank { jsonPretty(err) }
            }
            (cwdObj.array("skills")).orEmpty().forEach { skillElement ->
                val skill = skillElement as? JsonObject ?: return@forEach
                val iface = skill.obj("interface")
                val name = skill.string("name") ?: return@forEach
                val displayName = iface?.string("displayName") ?: name
                val description = iface?.string("shortDescription")
                    ?: skill.string("shortDescription")
                    ?: skill.string("description")
                    ?: "No description"
                entries += SkillUiEntry(
                    name = name,
                    displayName = displayName,
                    description = description,
                    scope = skill.string("scope") ?: cwd.ifBlank { "unknown" },
                    path = skill.string("path") ?: cwd,
                    enabled = skill.bool("enabled") ?: false,
                    dependencies = skill.obj("dependencies")
                        ?.array("tools")
                        .orEmpty()
                        .mapNotNull { parseSkillDependency(it as? JsonObject) },
                )
            }
        }
        return entries.sortedWith(compareBy<SkillUiEntry> { !it.enabled }.thenBy { it.displayName.lowercase() }) to errors
    }

    private fun parseSkillDependency(dependency: JsonObject?): SkillDependencyUiEntry? {
        dependency ?: return null
        val type = dependency.string("type") ?: return null
        val value = dependency.string("value") ?: return null
        return SkillDependencyUiEntry(
            type = type,
            value = value,
            description = dependency.string("description"),
            transport = dependency.string("transport"),
            command = dependency.string("command"),
            url = dependency.string("url"),
        )
    }

    private fun parseGitBranchLabel(status: String): String? =
        status.lineSequence()
            .firstOrNull { it.startsWith("## ") }
            ?.removePrefix("## ")
            ?.substringBefore("...")
            ?.trim()
            ?.ifBlank { null }

    private fun parseGitStatus(status: String): List<GitFileChange> =
        status.lineSequence()
            .filter { it.isNotBlank() && !it.startsWith("## ") }
            .mapNotNull { line ->
                val path = line.drop(3).trim().substringAfter(" -> ")
                if (path.isBlank()) return@mapNotNull null
                GitFileChange(
                    path = path,
                    changeType = describeGitStatus(line.take(2)),
                )
            }
            .toList()

    private fun describeGitStatus(status: String): String = when {
        status.contains("A") -> "added"
        status.contains("D") -> "deleted"
        status.contains("R") -> "renamed"
        status.contains("C") -> "copied"
        status.contains("?") -> "untracked"
        status.contains("M") -> "modified"
        else -> status.trim().ifBlank { "changed" }
    }

    private fun parseUnifiedDiff(diff: String): List<GitFileChange> {
        if (diff.isBlank()) return emptyList()
        val files = mutableListOf<GitFileChange>()
        var path: String? = null
        var additions = 0
        var deletions = 0
        val lines = mutableListOf<GitDiffLine>()

        fun flush() {
            val currentPath = path ?: return
            files += GitFileChange(
                path = currentPath,
                changeType = "modified",
                additions = additions,
                deletions = deletions,
                lines = lines.toList(),
            )
            path = null
            additions = 0
            deletions = 0
            lines.clear()
        }

        diff.lineSequence().forEach { raw ->
            if (raw.startsWith("diff --git ")) {
                flush()
                path = raw.substringAfter(" b/", missingDelimiterValue = raw)
            }
            val tone = when {
                raw.startsWith("@@") || raw.startsWith("diff --git") || raw.startsWith("index ") || raw.startsWith("+++ ") || raw.startsWith("--- ") -> GitDiffLineTone.Meta
                raw.startsWith("+") -> GitDiffLineTone.Added
                raw.startsWith("-") -> GitDiffLineTone.Removed
                else -> GitDiffLineTone.Context
            }
            if (tone == GitDiffLineTone.Added && !raw.startsWith("+++ ")) additions += 1
            if (tone == GitDiffLineTone.Removed && !raw.startsWith("--- ")) deletions += 1
            val prefix = when (tone) {
                GitDiffLineTone.Added -> "+"
                GitDiffLineTone.Removed -> "-"
                GitDiffLineTone.Meta -> "@@"
                GitDiffLineTone.Context -> " "
            }
            lines += GitDiffLine(prefix = prefix, content = raw.removePrefix("+").removePrefix("-"), tone = tone)
        }
        flush()
        return files
    }

    private fun parseFileChangeDiffLines(item: JsonObject): List<GitDiffLine> =
        item.array("changes").orEmpty().flatMap { change ->
            val changeObject = change as? JsonObject ?: return@flatMap emptyList()
            parseTranscriptDiffLines(changeObject.string("diff").orEmpty())
        }

    private fun parseTranscriptDiffLines(diff: String): List<GitDiffLine> =
        diff.lineSequence()
            .filter { it.isNotBlank() }
            .map { raw ->
                val tone = when {
                    raw.startsWith("@@") ||
                        raw.startsWith("diff --git") ||
                        raw.startsWith("index ") ||
                        raw.startsWith("+++ ") ||
                        raw.startsWith("--- ") -> GitDiffLineTone.Meta
                    raw.startsWith("+") -> GitDiffLineTone.Added
                    raw.startsWith("-") -> GitDiffLineTone.Removed
                    else -> GitDiffLineTone.Context
                }
                val prefix = when (tone) {
                    GitDiffLineTone.Added -> "+"
                    GitDiffLineTone.Removed -> "-"
                    GitDiffLineTone.Meta -> "@@"
                    GitDiffLineTone.Context -> " "
                }
                GitDiffLine(
                    prefix = prefix,
                    content = raw.removePrefix("+").removePrefix("-"),
                    tone = tone,
                )
            }
            .toList()

    private fun mergeGitFiles(
        statusFiles: List<GitFileChange>,
        diffFiles: List<GitFileChange>,
    ): List<GitFileChange> {
        val byPath = diffFiles.associateBy { it.path }.toMutableMap()
        statusFiles.forEach { status ->
            val diff = byPath[status.path]
            byPath[status.path] = diff?.copy(changeType = status.changeType)
                ?: status.copy(lines = emptyList())
        }
        return byPath.values.sortedBy { it.path }
    }

    private fun applyConnectionInfo(info: AppServerConnectionInfo) {
        val localRuntimeHealth = if (client.topology.isDeviceLocalRuntime()) {
            "ready: ${info.endpointUrl}"
        } else {
            null
        }
        val localRuntimeSummary = when (client.topology) {
            RuntimeTopology.LinuxUserspace -> "Codex app-server is running inside the bundled Linux userspace backend."
            RuntimeTopology.TermuxLocal -> "Bundled native codex app-server is running through TermuxLocalBackend."
            RuntimeTopology.RemoteAppServer -> null
        }
        _state.update {
            it.copy(
                connection = it.connection.copy(
                    endpointUrl = info.endpointUrl,
                    phase = ConnectionPhase.Ready,
                    platformFamily = info.platformFamily,
                    platformOs = info.platformOs,
                    codexHome = info.codexHome,
                    serverUserAgent = info.serverUserAgent,
                    error = null,
                ),
                settings = it.settings.copy(
                    runtimeTopology = client.topology,
                    localRuntimeConfigSummary = localRuntimeSummary ?: it.settings.localRuntimeConfigSummary,
                    localRuntimeLastHealth = localRuntimeHealth ?: it.settings.localRuntimeLastHealth,
                    localRuntimeDisabledReason = client.disabledReason,
                ),
                terminal = if (it.terminal.running) it.terminal else freshTerminalState(connectionPhase = ConnectionPhase.Ready),
            )
        }
        if (client.topology.isDeviceLocalRuntime()) {
            scope.launch {
                preferencesRepository.saveRuntimeTopology(client.topology)
                preferencesRepository.saveLocalRuntimeConfigSummary(localRuntimeSummary)
                preferencesRepository.saveLocalRuntimeLastHealth(localRuntimeHealth)
            }
        }
    }

    private fun applyThreadList(result: JsonObject, archived: Boolean) {
        val threads = (result["data"] as? JsonArray).orEmpty().mapNotNull { parseThreadSummary(it as? JsonObject) }
        _state.update {
            if (archived) {
                it.copy(archivedThreads = threads)
            } else {
                it.copy(threads = threads)
            }
        }
    }

    private fun applyAccountRead(result: JsonObject) {
        val accountObj = result.obj("account")
        val authMode = accountObj?.string("type") ?: result.string("authMode")
        val accountLabel = when (authMode) {
            "apiKey" -> "OpenAI API key"
            "chatgpt" -> {
                val email = accountObj?.string("email")
                val plan = accountObj?.string("planType")
                listOfNotNull(email, plan).joinToString(" / ").ifBlank { "ChatGPT account" }
            }
            else -> "Not signed in"
        }
        _state.update { current ->
            current.copy(
                account = current.account.copy(
                    authMode = authMode,
                    accountLabel = accountLabel,
                    requiresOpenAiAuth = result.bool("requiresOpenaiAuth") ?: result.bool("requiresOpenAiAuth") ?: current.account.requiresOpenAiAuth,
                    workspaceRole = result.string("workspaceRole"),
                    isWorkspaceOwner = result.bool("isWorkspaceOwner") ?: false,
                ),
            )
        }
    }

    private fun applyRateLimits(result: JsonObject) {
        val legacySnapshots = (result["rateLimits"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
        val modernSnapshot = result.obj("rateLimits")
        val snapshotsByLimitId = result.obj("rateLimitsByLimitId")?.entries.orEmpty()
            .mapNotNull { (limitId, element) ->
                (element as? JsonObject)?.let { snapshot ->
                    limitId to snapshot
                }
            }
            .sortedBy { it.first }
        val primary = when {
            modernSnapshot != null -> describeRateLimit(modernSnapshot)
            legacySnapshots.isNotEmpty() -> legacySnapshots.firstOrNull()?.let(::describeRateLimit)
            else -> null
        }
        val secondary = when {
            snapshotsByLimitId.isNotEmpty() -> snapshotsByLimitId.joinToString("\n") { (limitId, snapshot) ->
                val described = describeRateLimit(snapshot)
                if (described.startsWith(limitId)) described else "$limitId: $described"
            }
            legacySnapshots.size > 1 -> legacySnapshots.drop(1).joinToString("\n", transform = ::describeRateLimit)
            else -> null
        }
        val credits = modernSnapshot?.obj("credits")?.let(::describeCredits)
            ?: snapshotsByLimitId.asSequence().mapNotNull { it.second.obj("credits")?.let(::describeCredits) }.firstOrNull()
            ?: legacySnapshots.asSequence().mapNotNull { it.obj("credits")?.let(::describeCredits) }.firstOrNull()
        _state.update {
            it.copy(account = it.account.copy(primaryRateLimit = primary, secondaryRateLimit = secondary, credits = credits))
        }
    }

    private fun applyRateLimitsReadFailure(throwable: Throwable) {
        val message = throwable.message.orEmpty()
        if (
            message.contains("authentication required", ignoreCase = true) ||
            message.contains("requires OpenAI auth", ignoreCase = true)
        ) {
            _state.update { current ->
                current.copy(
                    account = current.account.copy(
                        primaryRateLimit = "Sign in to read rate limits.",
                        secondaryRateLimit = null,
                        credits = null,
                    ),
                )
            }
            return
        }
        pushError(throwable)
    }

    private fun applyLoginCompleted(success: Boolean, error: String?) {
        _state.update {
            it.copy(
                account = it.account.copy(
                    loginStatus = if (success) "completed" else error ?: "failed",
                    pendingLoginId = null,
                    verificationUrl = if (success) null else it.account.verificationUrl,
                    deviceCode = if (success) null else it.account.deviceCode,
                ),
            )
        }
        refreshAccount()
    }

    private fun applyConfigWriteStatus(source: String, result: JsonObject) {
        val status = result.string("status") ?: "ok"
        val version = result.string("version")
        val filePath = result.string("filePath")
        val summary = listOfNotNull(status, version?.let { "version $it" }, filePath).joinToString(" / ")
        _state.update { current ->
            current.copy(settings = current.settings.copy(configWriteStatus = "$source: $summary"))
        }
        pushNotice("$source completed: $summary")
    }

    private fun applyLoginStart(result: JsonObject) {
        when (result.string("type")) {
            "chatgpt" -> {
                val authUrl = result.string("authUrl")
                _state.update {
                    it.copy(account = it.account.copy(
                        pendingLoginId = result.string("loginId"),
                        loginStatus = "browser",
                    ))
                }
                authUrl?.let { url -> openBuiltInBrowser(url, "ChatGPT login") }
            }

            "chatgptDeviceCode" -> {
                val verificationUrl = result.string("verificationUrl")
                _state.update {
                    it.copy(account = it.account.copy(
                        pendingLoginId = result.string("loginId"),
                        verificationUrl = verificationUrl,
                        deviceCode = result.string("userCode"),
                        loginStatus = "device-code",
                    ))
                }
                verificationUrl?.let { url -> openBuiltInBrowser(url, "Device code login") }
            }

            "apiKey" -> refreshAccount()
        }
    }

    private suspend fun createThreadForCurrentWorkspace(
        composer: ComposerUiState = _state.value.composer,
        modelId: String? = resolveComposerModelId(_state.value),
    ): String? {
        val response = runCatching {
            client.request(
                method = "thread/start",
                params = buildJsonObject {
                    put("experimentalRawEvents", JsonPrimitive(false))
                    put("persistExtendedHistory", JsonPrimitive(true))
                    selectedServerWorkspacePath()?.let { cwd ->
                        put("cwd", JsonPrimitive(cwd))
                    }
                    modelId?.let { put("model", JsonPrimitive(it)) }
                    if (composer.permissionMode == ComposerPermissionMode.FullAccess) {
                        put("approvalPolicy", JsonPrimitive("never"))
                        put("sandboxPolicy", buildJsonObject {
                            put("type", JsonPrimitive("dangerFullAccess"))
                        })
                    }
                    put("dynamicTools", buildAndroidDynamicToolSpecs())
                },
            ) as JsonObject
        }.getOrElse {
            pushError(it)
            return null
        }
        val thread = response.obj("thread") ?: return null
        val summary = parseThreadSummary(thread) ?: return null
        _state.update {
            it.copy(
                threads = upsertThreadSummary(it.threads, summary),
                selectedThreadId = summary.id,
                selectedThreadTitle = summary.name ?: summary.preview,
                transcript = emptyList(),
            )
        }
        return summary.id
    }

    private fun resolveComposerModelId(state: TabletAppState): String? =
        state.composer.modelId
            ?: state.settings.availableModels.firstOrNull { it.isDefault }?.id
            ?: state.settings.availableModels.firstOrNull()?.id

    private fun buildCollaborationMode(
        composer: ComposerUiState,
        modelId: String?,
    ): JsonObject? {
        if (composer.mode != ComposerMode.Plan || modelId == null) {
            return null
        }
        return buildJsonObject {
            put("mode", JsonPrimitive("plan"))
            put("settings", buildJsonObject {
                put("model", JsonPrimitive(modelId))
                put("reasoning_effort", JsonPrimitive(composer.effort.wireValue))
                put("developer_instructions", JsonNull)
            })
        }
    }

    private fun parseThreadSummary(element: JsonObject?): ThreadSummary? {
        element ?: return null
        val id = element.string("id") ?: return null
        val status = element.obj("status")
        return ThreadSummary(
            id = id,
            preview = element.string("preview") ?: element.string("name") ?: id,
            name = element.string("name"),
            createdAtSeconds = element["createdAt"]?.jsonPrimitive?.longOrNull,
            updatedAtSeconds = element["updatedAt"]?.jsonPrimitive?.longOrNull,
            statusLabel = parseStatusLabel(status),
            waitingOnApproval = parseWaitingOnApproval(status),
            waitingOnUserInput = parseWaitingOnUserInput(status),
            cwd = element.string("cwd"),
            ephemeral = element.bool("ephemeral") ?: false,
            gitInfo = parseThreadGitInfo(element.obj("gitInfo")),
        )
    }

    private fun parseThreadGitInfo(element: JsonObject?): ThreadGitInfo? {
        element ?: return null
        val info = ThreadGitInfo(
            sha = element.string("sha"),
            branch = element.string("branch"),
            originUrl = element.string("originUrl"),
        )
        return info.takeIf { it.sha != null || it.branch != null || it.originUrl != null }
    }

    private fun parseStatusLabel(status: JsonObject?): String {
        val type = status?.string("type") ?: "idle"
        val flags = (status?.array("activeFlags")).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
        return when {
            type != "active" -> type
            flags.isNotEmpty() -> flags.joinToString(", ")
            else -> type
        }
    }

    private fun parseWaitingOnApproval(status: JsonObject?): Boolean =
        (status?.array("activeFlags")).orEmpty().any { (it as? JsonPrimitive)?.content == "waitingOnApproval" }

    private fun parseWaitingOnUserInput(status: JsonObject?): Boolean =
        (status?.array("activeFlags")).orEmpty().any { (it as? JsonPrimitive)?.content == "waitingOnUserInput" }

    private fun parseTranscript(thread: JsonObject): List<TranscriptEntry> =
        (thread.array("turns")).orEmpty().flatMap { turnElement ->
            val turn = turnElement as? JsonObject ?: return@flatMap emptyList()
            val turnId = turn.string("id")
            (turn.array("items")).orEmpty().mapNotNull { parseTranscriptEntry(it as? JsonObject, turnId) }
        }

    private fun parseTranscriptEntry(item: JsonObject?, fallbackTurnId: String? = null): TranscriptEntry? {
        item ?: return null
        val id = item.string("id") ?: UUID.randomUUID().toString()
        val turnId = item.string("turnId") ?: fallbackTurnId
        return when (item.string("type")) {
            "userMessage" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.User,
                turnId = turnId,
                body = renderUserContent(item.array("content")),
            )

            "hookPrompt" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.System,
                turnId = turnId,
                title = "Hook prompt",
                body = renderHookPromptBody(item),
            )

            "agentMessage" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Assistant,
                turnId = turnId,
                body = item.string("text").orEmpty(),
                status = item.string("phase"),
            )

            "reasoning" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Reasoning,
                turnId = turnId,
                body = listOf(
                    (item.array("summary")).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.joinToString("\n"),
                    (item.array("content")).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.joinToString("\n"),
                ).filter { it.isNotBlank() }.joinToString("\n\n"),
            )

            "plan" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Plan,
                turnId = turnId,
                title = "Plan",
                body = item.string("text").orEmpty(),
            )

            "commandExecution" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = item.string("command") ?: "Command execution",
                body = renderCommandExecutionBody(item),
                status = item.string("status"),
            )

            "fileChange" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = "File change",
                body = renderFileChangeBody(item),
                status = item.string("status"),
                diffLines = parseFileChangeDiffLines(item),
            )

            "mcpToolCall" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = listOfNotNull(item.string("server"), item.string("tool")).joinToString(".").ifBlank { "MCP tool" },
                body = renderMcpToolCallBody(item),
                status = item.string("status"),
            )

            "dynamicToolCall" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = item.string("tool")?.let { "Dynamic tool: $it" } ?: "Dynamic tool",
                body = renderDynamicToolCallBody(item),
                status = item.string("status"),
            )

            "collabAgentToolCall" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = item.string("tool")?.let { "Collab: $it" } ?: "Collab agent",
                status = item.string("status"),
                body = renderCollabAgentToolCallBody(item),
            )

            "webSearch" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = "Web search",
                body = renderWebSearchBody(item),
                status = item.string("status"),
            )

            "imageView" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = "Image view",
                body = item.string("path")?.let { "Path: $it" } ?: jsonPretty(item),
                status = item.string("status"),
            )

            "imageGeneration" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.Tool,
                turnId = turnId,
                title = "Image generation",
                body = renderImageGenerationBody(item),
                status = item.string("status"),
            )

            "enteredReviewMode",
            "exitedReviewMode",
            -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.System,
                turnId = turnId,
                title = if (item.string("type") == "enteredReviewMode") "Review mode entered" else "Review mode exited",
                body = item.string("review") ?: jsonPretty(item),
                status = item.string("status"),
            )

            "contextCompaction" -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.System,
                turnId = turnId,
                title = "Context compaction",
                body = "Context was compacted for this turn.",
                status = item.string("status"),
            )

            else -> TranscriptEntry(
                id = id,
                kind = TranscriptKind.System,
                turnId = turnId,
                title = item.string("type") ?: "System",
                body = jsonPretty(item),
            )
        }
    }

    private fun renderMcpToolCallBody(item: JsonObject): String = buildString {
        item["arguments"]?.let { arguments ->
            appendLine("Arguments")
            appendLine()
            appendLine("```json")
            appendLine(jsonPretty(arguments))
            appendLine("```")
        }
        item["result"]?.let { result ->
            if (isNotBlank()) appendLine()
            appendLine("Result")
            appendLine()
            appendLine("```json")
            appendLine(jsonPretty(result))
            appendLine("```")
        }
        item["error"]?.let { error ->
            if (isNotBlank()) appendLine()
            appendLine("Error")
            appendLine()
            appendLine("```json")
            appendLine(jsonPretty(error))
            appendLine("```")
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderDynamicToolCallBody(item: JsonObject): String = buildString {
        item["arguments"]?.let { arguments ->
            appendLine("Arguments")
            appendLine()
            appendLine("```json")
            appendLine(jsonPretty(arguments))
            appendLine("```")
        }
        item["contentItems"]?.let { contentItems ->
            if (isNotBlank()) appendLine()
            appendLine("Output")
            appendLine()
            appendLine("```json")
            appendLine(jsonPretty(contentItems))
            appendLine("```")
        }
        item.bool("success")?.let { success ->
            if (isNotBlank()) appendLine()
            append("Success: ")
            append(success)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderHookPromptBody(item: JsonObject): String = buildString {
        item.array("fragments")?.forEachIndexed { index, fragment ->
            val fragmentObject = fragment as? JsonObject ?: return@forEachIndexed
            if (isNotBlank()) appendLine()
            appendLine("Fragment ${index + 1}")
            appendTranscriptField("Hook run", fragmentObject.string("hookRunId"))
            fragmentObject.string("text")?.let { text ->
                if (isNotBlank()) appendLine()
                appendLine(text)
            }
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderCommandExecutionBody(item: JsonObject): String = buildString {
        appendTranscriptField("cwd", item.string("cwd"))
        appendTranscriptField("source", item.string("source"))
        appendTranscriptField("process", item.string("processId"))
        appendTranscriptField("exit", item["exitCode"]?.jsonPrimitive?.contentOrNull)
        appendTranscriptField("duration", item["durationMs"]?.jsonPrimitive?.contentOrNull?.let { "$it ms" })
        item["commandActions"]?.let { commandActions ->
            appendTranscriptJsonSection("Command actions", commandActions)
        }
        item.string("aggregatedOutput")?.takeIf { it.isNotBlank() }?.let { output ->
            if (isNotBlank()) appendLine()
            appendLine("Output")
            appendLine()
            appendLine("```text")
            appendLine(output)
            appendLine("```")
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderFileChangeBody(item: JsonObject): String = buildString {
        val changes = item.array("changes").orEmpty()
        changes.forEachIndexed { index, change ->
            val changeObject = change as? JsonObject ?: return@forEachIndexed
            if (isNotBlank()) appendLine()
            appendTranscriptField("File ${index + 1}", changeObject.string("path"))
            changeObject.obj("kind")?.let { kind ->
                appendTranscriptField("Kind", kind.string("type") ?: jsonPretty(kind))
                appendTranscriptField("Move path", kind.string("movePath"))
            }
            changeObject.string("diff")?.takeIf { it.isNotBlank() }?.let { diff ->
                if (isNotBlank()) appendLine()
                appendLine("```diff")
                appendLine(diff)
                appendLine("```")
            }
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderCollabAgentToolCallBody(item: JsonObject): String = buildString {
        appendTranscriptField("Sender thread", item.string("senderThreadId"))
        item.array("receiverThreadIds")?.takeIf { it.isNotEmpty() }?.let { receivers ->
            appendTranscriptField("Receiver threads", receivers.joinToString(", ") { receiver -> receiver.jsonPrimitive.content })
        }
        appendTranscriptField("Model", item.string("model"))
        appendTranscriptField("Reasoning effort", item.string("reasoningEffort"))
        appendTranscriptField("Prompt", item.string("prompt"))
        item["agentsStates"]?.let { agentsStates ->
            appendTranscriptJsonSection("Agent states", agentsStates)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderWebSearchBody(item: JsonObject): String = buildString {
        appendTranscriptField("Query", item.string("query"))
        item.obj("action")?.let { action ->
            appendTranscriptField("Action", action.string("type"))
            appendTranscriptField("Action query", action.string("query"))
            action.array("queries")?.takeIf { it.isNotEmpty() }?.let { queries ->
                appendTranscriptField("Action queries", queries.joinToString(", ") { query -> query.jsonPrimitive.content })
            }
            appendTranscriptField("URL", action.string("url"))
            appendTranscriptField("Pattern", action.string("pattern"))
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderImageGenerationBody(item: JsonObject): String = buildString {
        appendTranscriptField("Status", item.string("status"))
        appendTranscriptField("Revised prompt", item.string("revisedPrompt"))
        appendTranscriptField("Result", item.string("result"))
        appendTranscriptField("Saved path", item.string("savedPath"))
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun rawResponseItemId(item: JsonObject): String =
        item.string("id")
            ?: item.string("call_id")
            ?: item.string("callId")
            ?: UUID.randomUUID().toString()

    private fun rawResponseItemKind(item: JsonObject): TranscriptKind =
        when (item.string("type")) {
            "message" -> when (item.string("role")) {
                "assistant" -> TranscriptKind.Assistant
                "user" -> TranscriptKind.User
                else -> TranscriptKind.System
            }
            "reasoning" -> TranscriptKind.Reasoning
            "local_shell_call",
            "function_call",
            "function_call_output",
            "tool_search_call",
            "tool_search_output",
            "custom_tool_call",
            "custom_tool_call_output",
            "web_search_call",
            "image_generation_call",
            -> TranscriptKind.Tool
            else -> TranscriptKind.System
        }

    private fun rawResponseItemTitle(item: JsonObject): String =
        when (item.string("type")) {
            "message" -> item.string("role")?.let { "Raw message: $it" } ?: "Raw message"
            "reasoning" -> "Raw reasoning"
            "local_shell_call" -> "Raw local shell"
            "function_call" -> item.string("name")?.let { "Raw function call: $it" } ?: "Raw function call"
            "function_call_output" -> "Raw function output"
            "tool_search_call" -> "Raw tool search"
            "tool_search_output" -> "Raw tool search output"
            "custom_tool_call" -> item.string("name")?.let { "Raw custom tool: $it" } ?: "Raw custom tool"
            "custom_tool_call_output" -> item.string("name")?.let { "Raw custom tool output: $it" } ?: "Raw custom tool output"
            "web_search_call" -> "Raw web search"
            "image_generation_call" -> "Raw image generation"
            "ghost_snapshot" -> "Raw ghost snapshot"
            "compaction" -> "Raw compaction"
            else -> item.string("type")?.let { "Raw response item: $it" } ?: "Raw response item"
        }

    private fun renderRawResponseItemBody(item: JsonObject): String =
        when (item.string("type")) {
            "message" -> renderRawResponseMessageBody(item)
            "reasoning" -> renderRawResponseReasoningBody(item)
            "local_shell_call" -> renderRawResponseLocalShellBody(item)
            "function_call",
            "tool_search_call",
            "custom_tool_call",
            -> renderRawResponseToolCallBody(item)
            "function_call_output",
            "tool_search_output",
            "custom_tool_call_output",
            -> renderRawResponseToolOutputBody(item)
            "web_search_call" -> renderRawResponseWebSearchBody(item)
            "image_generation_call" -> renderRawResponseImageGenerationBody(item)
            "compaction" -> "Compaction content is encrypted in the raw Responses API item."
            else -> jsonPretty(item)
        }

    private fun renderRawResponseMessageBody(item: JsonObject): String = buildString {
        appendTranscriptField("role", item.string("role"))
        appendTranscriptField("phase", item.string("phase"))
        appendTranscriptField("end turn", item["end_turn"]?.jsonPrimitive?.contentOrNull)
        val content = renderRawContentItems(item.array("content"))
        if (content.isNotBlank()) {
            if (isNotBlank()) appendLine()
            append(content)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseReasoningBody(item: JsonObject): String = buildString {
        appendRawReasoningItems("Summary", item.array("summary"))
        appendRawReasoningItems("Content", item.array("content"))
        item.string("encrypted_content")?.let {
            if (isNotBlank()) appendLine()
            append("Encrypted content: present")
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseLocalShellBody(item: JsonObject): String = buildString {
        appendTranscriptField("call", item.string("call_id"))
        appendTranscriptField("status", item.string("status"))
        item["action"]?.let { action ->
            appendTranscriptJsonSection("Action", action)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseToolCallBody(item: JsonObject): String = buildString {
        appendTranscriptField("call", item.string("call_id"))
        appendTranscriptField("name", item.string("name"))
        appendTranscriptField("namespace", item.string("namespace"))
        appendTranscriptField("status", item.string("status"))
        appendTranscriptField("execution", item.string("execution"))
        appendTranscriptField("input", item.string("input"))
        item.string("arguments")?.let { arguments ->
            if (isNotBlank()) appendLine()
            appendLine("Arguments")
            appendLine()
            appendLine("```json")
            appendLine(arguments)
            appendLine("```")
        }
        item["tools"]?.let { tools ->
            appendTranscriptJsonSection("Tools", tools)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseToolOutputBody(item: JsonObject): String = buildString {
        appendTranscriptField("call", item.string("call_id"))
        appendTranscriptField("name", item.string("name"))
        appendTranscriptField("status", item.string("status"))
        appendTranscriptField("execution", item.string("execution"))
        item["output"]?.let { output ->
            if (output is JsonPrimitive && output.isString) {
                appendTranscriptField("Output", output.content)
            } else {
                appendTranscriptJsonSection("Output", output)
            }
        }
        item["tools"]?.let { tools ->
            appendTranscriptJsonSection("Tools", tools)
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseWebSearchBody(item: JsonObject): String = buildString {
        appendTranscriptField("status", item.string("status"))
        item.obj("action")?.let { action ->
            appendTranscriptField("Action", action.string("type"))
            appendTranscriptField("Query", action.string("query"))
            action.array("queries")?.takeIf { it.isNotEmpty() }?.let { queries ->
                appendTranscriptField("Queries", queries.joinToString(", ") { query -> query.jsonPrimitive.content })
            }
            appendTranscriptField("URL", action.string("url"))
            appendTranscriptField("Pattern", action.string("pattern"))
        }
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun renderRawResponseImageGenerationBody(item: JsonObject): String = buildString {
        appendTranscriptField("status", item.string("status"))
        appendTranscriptField("revised prompt", item.string("revised_prompt"))
        appendTranscriptField("result", item.string("result"))
        if (isBlank()) {
            append(jsonPretty(item))
        }
    }.trim()

    private fun StringBuilder.appendRawReasoningItems(label: String, items: List<JsonElement>?) {
        val text = items.orEmpty().mapNotNull { element ->
            val obj = element as? JsonObject ?: return@mapNotNull null
            obj.string("text")
        }.joinToString("\n")
        if (text.isBlank()) return
        if (isNotBlank()) appendLine()
        appendLine(label)
        appendLine()
        append(text)
    }

    private fun renderRawContentItems(content: List<JsonElement>?): String =
        content.orEmpty().mapNotNull { element ->
            val obj = element as? JsonObject ?: return@mapNotNull null
            when (obj.string("type")) {
                "input_text",
                "output_text",
                -> obj.string("text")
                "input_image" -> obj.string("image_url")?.let { "image: $it" }
                else -> jsonPretty(obj)
            }
        }.joinToString("\n\n")

    private fun StringBuilder.appendTranscriptField(label: String, value: String?) {
        if (value.isNullOrBlank()) return
        if (isNotBlank()) appendLine()
        append(label)
        append(": ")
        append(value)
    }

    private fun StringBuilder.appendTranscriptJsonSection(label: String, value: JsonElement) {
        if (isNotBlank()) appendLine()
        appendLine(label)
        appendLine()
        appendLine("```json")
        appendLine(jsonPretty(value))
        appendLine("```")
    }

    private fun parseModelSummary(element: JsonElement): ModelSummary? {
        val obj = element as? JsonObject ?: return null
        val id = obj.string("id") ?: obj.string("model") ?: return null
        return ModelSummary(
            id = id,
            displayName = obj.string("displayName") ?: id,
            description = obj.string("description"),
            isDefault = obj.bool("isDefault") ?: false,
        )
    }

    private fun parseApprovalPrompt(request: AppServerInbound.ServerRequest): ApprovalPrompt? {
        val params = request.params
        val decisions = when (request.method) {
            "item/commandExecution/requestApproval" -> {
                val explicit = (params.array("availableDecisions")).orEmpty().mapNotNull { option ->
                    val label = describeDecision(option) ?: return@mapNotNull null
                    ApprovalDecisionOption(label = label, payload = option)
                }
                if (explicit.isNotEmpty()) {
                    explicit
                } else {
                    listOf("accept", "acceptForSession", "decline", "cancel").map { value ->
                        ApprovalDecisionOption(label = describeDecision(JsonPrimitive(value)) ?: value, payload = JsonPrimitive(value))
                    }
                }
            }

            "item/fileChange/requestApproval" -> listOf("accept", "acceptForSession", "decline", "cancel").map { value ->
                ApprovalDecisionOption(label = describeDecision(JsonPrimitive(value)) ?: value, payload = JsonPrimitive(value))
            }

            "item/permissions/requestApproval" -> listOf(
                ApprovalDecisionOption("Allow once", JsonPrimitive("__grant_turn__")),
                ApprovalDecisionOption("Allow for session", JsonPrimitive("__grant_session__")),
                ApprovalDecisionOption("Decline", JsonPrimitive("__decline__")),
            )

            else -> emptyList()
        }
        return ApprovalPrompt(
            requestId = request.id,
            method = request.method,
            threadId = params.string("threadId"),
            turnId = params.string("turnId"),
            title = when (request.method) {
                "item/commandExecution/requestApproval" -> "Command approval"
                "item/fileChange/requestApproval" -> "File change approval"
                "item/permissions/requestApproval" -> "Permission request"
                else -> "Approval"
            },
            body = buildApprovalBody(request.method, params),
            decisions = decisions,
            permissionsPayload = params["permissions"],
        )
    }

    private fun parseUserInputPrompt(request: AppServerInbound.ServerRequest): UserInputPrompt? {
        val questions = (request.params.array("questions")).orEmpty().mapNotNull { entry ->
            val obj = entry as? JsonObject ?: return@mapNotNull null
            UserInputQuestion(
                id = obj.string("id") ?: return@mapNotNull null,
                header = obj.string("header") ?: "Question",
                question = obj.string("question") ?: "",
                options = (obj.array("options")).orEmpty().mapNotNull { option ->
                    val optionObject = option as? JsonObject ?: return@mapNotNull null
                    val label = optionObject.string("label") ?: return@mapNotNull null
                    UserInputOption(
                        label = label,
                        value = optionObject.string("value") ?: label,
                        description = optionObject.string("description"),
                    )
                },
                isOther = obj.bool("isOther") ?: false,
                isSecret = obj.bool("isSecret") ?: false,
            )
        }
        if (questions.isEmpty()) return null
        return UserInputPrompt(
            requestId = request.id,
            threadId = request.params.string("threadId"),
            turnId = request.params.string("turnId"),
            itemId = request.params.string("itemId"),
            questions = questions,
        )
    }

    private fun respondToDynamicToolCall(request: AppServerInbound.ServerRequest) {
        val call = parseDynamicToolCallParams(request.params)
        if (call == null) {
            client.respondError(
                request.id,
                -32602,
                "Invalid item/tool/call params: ${jsonPretty(request.params)}",
            )
            return
        }
        scope.launch {
            val result = executeAndroidDynamicToolCall(request.id, call)
            client.respondSuccess(request.id, result)
        }
    }

    private suspend fun executeAndroidDynamicToolCall(
        requestId: String,
        call: DynamicToolCallWire,
    ): JsonObject {
        val result = when (call.tool) {
            "desktop.echo",
            "android.echo",
            -> executeEchoDynamicTool(call)

            "desktop.openExternal",
            "android.openExternal",
            -> executeOpenExternalDynamicTool(call)

            ANDROID_EMBEDDED_BROWSER_TOOL_NAME -> executeEmbeddedBrowserDynamicTool(call)
            "browser_get_state" -> dynamicToolBrowserStateResult()
            "browser_navigate" -> executeBrowserNavigateTool(call, dynamicToolArgumentsObject(call.arguments).string("url"))
            "android.fs.readFile" -> executeFsReadFileDynamicTool(call)
            "android.fs.readDirectory" -> executeFsReadDirectoryDynamicTool(call)
            else -> buildUnsupportedDynamicToolCallResult(requestId, buildJsonObject {
                put("tool", JsonPrimitive(call.tool))
                put("callId", JsonPrimitive(call.callId))
            })
        }
        appendTranscriptDelta(
            id = "dynamic-${call.callId}",
            kind = TranscriptKind.Tool,
            turnId = call.turnId,
            title = "Dynamic tool: ${call.tool}",
            delta = dynamicToolResultText(result),
            status = if (result.bool("success") == true) "completed" else "failed",
        )
        return result
    }

    private fun executeEchoDynamicTool(call: DynamicToolCallWire): JsonObject {
        val text = dynamicToolArgumentsObject(call.arguments).string("text")
        return if (text.isNullOrBlank()) {
            buildDynamicToolTextResult("${call.tool} requires a non-empty string argument: text", success = false)
        } else {
            buildDynamicToolTextResult(text, success = true)
        }
    }

    private fun executeOpenExternalDynamicTool(call: DynamicToolCallWire): JsonObject {
        val rawUrl = dynamicToolArgumentsObject(call.arguments).string("url")
        val url = normalizeDynamicToolHttpUrl(rawUrl)
        return if (url == null) {
            buildDynamicToolTextResult("${call.tool} requires an http(s) URL argument: url", success = false)
        } else {
            _externalActions.tryEmit(AppExternalAction.OpenUrl(url))
            buildDynamicToolTextResult("Opened external URL: $url", success = true)
        }
    }

    private suspend fun executeFsReadFileDynamicTool(call: DynamicToolCallWire): JsonObject {
        val path = dynamicToolWorkspacePath(dynamicToolArgumentsObject(call.arguments).string("path"))
            ?: return buildDynamicToolTextResult("${call.tool} requires a path inside the selected workspace.", success = false)
        return runCatching {
            val response = client.request("fs/readFile", buildFsReadFileParams(path)) as JsonObject
            val content = parseFsReadFileResponse(response)
            buildDynamicToolTextResult(
                text = content.text ?: content.disabledReason ?: "No readable text returned for $path.",
                success = content.disabledReason == null,
            )
        }.getOrElse { throwable ->
            buildDynamicToolTextResult("${call.tool} failed for $path: ${throwable.message ?: throwable::class.java.simpleName}", success = false)
        }
    }

    private suspend fun executeFsReadDirectoryDynamicTool(call: DynamicToolCallWire): JsonObject {
        val path = dynamicToolWorkspacePath(dynamicToolArgumentsObject(call.arguments).string("path"))
            ?: return buildDynamicToolTextResult("${call.tool} requires a path inside the selected workspace.", success = false)
        return runCatching {
            val response = client.request("fs/readDirectory", buildFsReadDirectoryParams(path)) as JsonObject
            val entries = parseFsReadDirectoryResponse(path, response)
            buildDynamicToolTextResult(
                text = entries.joinToString("\n") { entry ->
                    val type = if (entry.isDirectory) "dir" else "file"
                    "$type\t${entry.path}"
                }.ifBlank { "Directory is empty: $path" },
                success = true,
            )
        }.getOrElse { throwable ->
            buildDynamicToolTextResult("${call.tool} failed for $path: ${throwable.message ?: throwable::class.java.simpleName}", success = false)
        }
    }

    private fun dynamicToolWorkspacePath(rawPath: String?): String? {
        val value = rawPath?.trim().orEmpty()
        if (value.isBlank()) return null
        val root = selectedServerWorkspacePath()?.trimEnd('/', '\\') ?: return null
        val normalizedRoot = root.replace('\\', '/')
        val candidate = if (Regex("^[A-Za-z]:[\\\\/].*").matches(value) || value.startsWith("/") || value.startsWith("\\")) {
            value
        } else {
            "$root/${value.trimStart('/', '\\')}"
        }
        val normalizedCandidate = candidate.replace('\\', '/')
        return if (normalizedCandidate == normalizedRoot || normalizedCandidate.startsWith("$normalizedRoot/")) {
            candidate
        } else {
            null
        }
    }

    private fun executeEmbeddedBrowserDynamicTool(call: DynamicToolCallWire): JsonObject {
        val args = dynamicToolArgumentsObject(call.arguments)
        return when (val action = args.string("action")) {
            "get_state" -> dynamicToolBrowserStateResult()
            "navigate" -> executeBrowserNavigateTool(call, args.string("url"))
            "open_external" -> executeOpenExternalDynamicTool(
                call.copy(
                    tool = "${ANDROID_EMBEDDED_BROWSER_TOOL_NAME}.open_external",
                    arguments = buildJsonObject { args.string("url")?.let { put("url", JsonPrimitive(it)) } },
                ),
            )

            "set_control_mode" -> {
                when (args.string("mode")) {
                    "assistant" -> {
                        updateBrowserAssistantControl(true)
                        buildDynamicToolTextResult("Browser control mode set to assistant.", success = true)
                    }

                    "user" -> {
                        updateBrowserAssistantControl(false)
                        buildDynamicToolTextResult("Browser control mode set to user.", success = true)
                    }

                    else -> buildDynamicToolTextResult("embedded_browser set_control_mode requires mode: assistant or user.", success = false)
                }
            }

            else -> buildDynamicToolTextResult(
                "Unsupported embedded_browser action: ${action ?: "<missing>"}. Android currently allows get_state, navigate, open_external, and set_control_mode.",
                success = false,
            )
        }
    }

    private fun executeBrowserNavigateTool(
        call: DynamicToolCallWire,
        rawUrl: String?,
    ): JsonObject {
        val url = normalizeDynamicToolHttpUrl(rawUrl)
        if (url == null) {
            return buildDynamicToolTextResult("${call.tool} requires an http(s) URL argument: url", success = false)
        }
        _state.update { current ->
            val title = dynamicToolUrlTitle(url)
            current.copy(
                page = AppPage.Session,
                rightPane = RightPane.Browser,
                browser = current.browser.copy(
                    visible = true,
                    currentUrl = url,
                    title = title,
                    tabs = listOf(
                        BrowserTabUiState(
                            id = "active",
                            title = title,
                            url = url,
                            active = true,
                        ),
                    ),
                    automation = current.browser.automation.copy(
                        pendingAction = "${call.tool}: navigate",
                        planSteps = listOf("Navigate active Android WebView tab to $url"),
                    ),
                ),
            )
        }
        return buildDynamicToolTextResult("Navigated Android browser host to $url", success = true)
    }

    private fun dynamicToolBrowserStateResult(): JsonObject {
        val browser = _state.value.browser
        return buildDynamicToolTextResult(
            text = jsonPretty(buildJsonObject {
                put("visible", JsonPrimitive(browser.visible))
                put("currentUrl", JsonPrimitive(browser.currentUrl))
                browser.title?.let { put("title", JsonPrimitive(it)) }
                put("assistantControl", JsonPrimitive(browser.assistantControl))
                put("canGoBack", JsonPrimitive(browser.canGoBack))
                put("canGoForward", JsonPrimitive(browser.canGoForward))
                put("tabs", buildJsonArray {
                    browser.tabs.forEach { tab ->
                        add(buildJsonObject {
                            put("id", JsonPrimitive(tab.id))
                            put("title", JsonPrimitive(tab.title))
                            put("url", JsonPrimitive(tab.url))
                            put("active", JsonPrimitive(tab.active))
                        })
                    }
                })
            }),
            success = true,
        )
    }

    private fun normalizeDynamicToolHttpUrl(rawUrl: String?): String? {
        val trimmed = rawUrl?.trim().orEmpty()
        if (trimmed.isBlank()) return null
        val candidate = if ("://" in trimmed) trimmed else "https://$trimmed"
        val uri = runCatching { URI(candidate) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase()
        if (scheme != "http" && scheme != "https") return null
        if (uri.host.isNullOrBlank()) return null
        return candidate
    }

    private fun dynamicToolUrlTitle(url: String): String =
        runCatching { URI(url).host?.removePrefix("www.") }.getOrNull()?.ifBlank { null } ?: "Active tab"

    private fun dynamicToolResultText(result: JsonObject): String =
        (result.array("contentItems")).orEmpty()
            .mapNotNull { item ->
                val obj = item as? JsonObject ?: return@mapNotNull null
                when (obj.string("type")) {
                    "inputText" -> obj.string("text")
                    "inputImage" -> obj.string("imageUrl")?.let { "image: $it" }
                    else -> jsonPretty(obj)
                }
            }
            .joinToString("\n\n")
            .ifBlank { jsonPretty(result) }

    private fun buildApprovalBody(method: String, params: JsonObject): String = when (method) {
        "item/commandExecution/requestApproval" -> buildString {
            append(params.string("reason") ?: "Codex wants to run a command.")
            params.string("command")?.let {
                appendLine()
                appendLine()
                append(it)
            }
            params.string("cwd")?.let {
                appendLine()
                append("cwd: ")
                append(it)
            }
            params["additionalPermissions"]?.let {
                appendLine()
                appendLine()
                append(jsonPretty(it))
            }
        }

        "item/fileChange/requestApproval" -> buildString {
            append(params.string("reason") ?: "Codex wants to modify files.")
            params.string("grantRoot")?.let {
                appendLine()
                append("root: ")
                append(it)
            }
        }

        "item/permissions/requestApproval" -> buildString {
            append(params.string("reason") ?: "Codex is requesting additional permissions.")
            params["permissions"]?.let {
                appendLine()
                appendLine()
                append(jsonPretty(it))
            }
        }

        else -> jsonPretty(params)
    }

    private fun renderUserContent(content: JsonArray?): String =
        content.orEmpty().joinToString("\n") { entry ->
            val item = entry as? JsonObject
            when (item?.string("type")) {
                "text" -> item.string("text").orEmpty()
                "image" -> item.string("url").orEmpty()
                "localImage" -> item.string("path").orEmpty()
                "skill" -> item.string("name") ?: item.string("path").orEmpty()
                "mention" -> item.string("name") ?: item.string("path").orEmpty()
                else -> entry.toString()
            }
        }

    private fun describeDecision(decision: JsonElement): String? {
        val primitive = decision as? JsonPrimitive
        if (primitive != null && primitive.isString) {
            return when (primitive.content) {
                "accept" -> "Approve"
                "acceptForSession" -> "Approve for session"
                "decline" -> "Decline"
                "cancel" -> "Cancel"
                else -> primitive.content
            }
        }
        val obj = decision as? JsonObject ?: return null
        return when {
            "acceptWithExecpolicyAmendment" in obj -> "Approve and amend exec policy"
            "applyNetworkPolicyAmendment" in obj -> "Apply network policy"
            else -> jsonPretty(obj)
        }
    }

    private fun describeRateLimit(snapshot: JsonObject): String {
        val name = snapshot.string("limitName") ?: snapshot.string("limitId") ?: "Limit"
        val primary = snapshot.obj("primary")?.let(::describeRateLimitWindow)
        val secondary = snapshot.obj("secondary")?.let(::describeRateLimitWindow)
        val planType = snapshot.string("planType")?.let { "plan $it" }
        val spendControl = snapshot.obj("spendControl")?.bool("reached")?.let { reached ->
            if (reached) "spend control reached" else "spend control ok"
        }
        return listOfNotNull(name, planType, primary, secondary, spendControl).joinToString(" / ")
    }

    private fun describeRateLimitWindow(window: JsonObject): String {
        val percent = window["usedPercent"]?.jsonPrimitive?.floatOrNull?.let { "${it.toInt()}% used" }
        val duration = window.long("windowDurationMins")?.let { "${it}m window" }
        val resetsAt = window.string("resetsAt") ?: window.long("resetsAt")?.let { "resets @$it" }
        return listOfNotNull(percent, duration, resetsAt).joinToString(" / ")
    }

    private fun describeCredits(credits: JsonObject): String {
        val state = when {
            credits.bool("unlimited") == true -> "unlimited credits"
            credits.bool("hasCredits") == true -> "credits available"
            credits.bool("hasCredits") == false -> "no credits"
            else -> "credits unknown"
        }
        return listOfNotNull(state, credits.string("balance")?.let { "balance $it" }).joinToString(" / ")
    }

    private fun buildWorkspaceState(selectedWorkspaceId: String?): WorkspaceLayoutState {
        workspaceLayout.ensureCreated()
        val items = workspaceLayout.listWorkspaces()
        val actualSelected = items.firstOrNull { it.id == selectedWorkspaceId }?.id ?: items.firstOrNull()?.id
        return WorkspaceLayoutState(
            runtimeRoot = workspaceLayout.runtimeRoot.absolutePath,
            codexHome = workspaceLayout.codexHome.absolutePath,
            logsDir = workspaceLayout.logsDir.absolutePath,
            sqliteDir = workspaceLayout.sqliteDir.absolutePath,
            authDir = workspaceLayout.authDir.absolutePath,
            skillsDir = workspaceLayout.skillsDir.absolutePath,
            pluginsDir = workspaceLayout.pluginsDir.absolutePath,
            workspacesRoot = workspaceLayout.workspacesRoot.absolutePath,
            items = items,
            selectedWorkspaceId = actualSelected,
        )
    }

    private fun selectedWorkspacePath(): String? {
        val workspaceId = _state.value.workspace.selectedWorkspaceId ?: return null
        return _state.value.workspace.items.firstOrNull { it.id == workspaceId }?.absolutePath
    }

    private fun selectedServerWorkspacePath(): String? {
        val snapshot = _state.value
        val selectedThreadId = snapshot.selectedThreadId
        val threadCwd = snapshot.threads.firstOrNull { it.id == selectedThreadId }?.cwd
        return (threadCwd ?: selectedWorkspacePath())?.let(::serverWorkspacePathFor)
    }

    private fun serverWorkspacePathFor(path: String): String {
        if (client.topology != RuntimeTopology.LinuxUserspace) {
            return path
        }
        val root = workspaceLayout.workspacesRoot.absolutePath.trimEnd('/', '\\')
        val normalized = path.trimEnd('/', '\\')
        if (normalized == root || normalized == "/workspaces") {
            return "/workspaces"
        }
        val slashPrefix = "$root/"
        val backslashPrefix = "$root\\"
        val relative = when {
            normalized.startsWith(slashPrefix) -> normalized.removePrefix(slashPrefix)
            normalized.startsWith(backslashPrefix) -> normalized.removePrefix(backslashPrefix)
            else -> return path
        }.replace('\\', '/')
        return "/workspaces/$relative"
    }

    private fun parentFsPath(path: String): String {
        val trimmed = path.trimEnd('/', '\\')
        val slash = trimmed.lastIndexOf('/')
        val backslash = trimmed.lastIndexOf('\\')
        val index = maxOf(slash, backslash)
        return if (index > 0) trimmed.substring(0, index) else trimmed
    }

    private fun applyFileSystemFailure(throwable: Throwable, source: String) {
        val message = throwable.message ?: throwable::class.java.simpleName
        _state.update { current ->
            current.copy(
                fileSystem = current.fileSystem.copy(
                    capability = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Error,
                        reason = message,
                        source = source,
                    ),
                    error = message,
                ),
            )
        }
        pushError(throwable)
    }

    private fun applyFuzzyFileSearchFailure(message: String, source: String) {
        _state.update { current ->
            current.copy(
                fuzzyFileSearch = current.fuzzyFileSearch.copy(
                    capability = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Error,
                        reason = message,
                        source = source,
                    ),
                    phase = FuzzyFileSearchPhase.Error,
                    error = message,
                ),
            )
        }
        pushErrorMessage("$source failed: $message")
    }

    private fun flushLiveBuffersIntoTranscript(turnId: String?) {
        val current = _state.value
        val appended = buildList {
            if (current.liveReasoningText.isNotBlank()) {
                add(TranscriptEntry(id = "${turnId ?: "turn"}-reasoning-live", kind = TranscriptKind.Reasoning, turnId = turnId, body = current.liveReasoningText))
            }
            if (current.liveAssistantText.isNotBlank()) {
                add(TranscriptEntry(id = "${turnId ?: "turn"}-assistant-live", kind = TranscriptKind.Assistant, turnId = turnId, body = current.liveAssistantText))
            }
        }
        if (appended.isEmpty()) return
        _state.update {
            it.copy(
                transcript = appended.fold(it.transcript) { acc, entry -> upsertTranscript(acc, entry) },
                liveReasoningText = "",
                liveAssistantText = "",
            )
        }
    }

    private fun upsertThreadSummary(existing: List<ThreadSummary>, summary: ThreadSummary): List<ThreadSummary> =
        (existing.filterNot { it.id == summary.id } + summary).sortedByDescending { it.updatedAtSeconds ?: it.createdAtSeconds ?: 0L }

    private fun shellArgvForServer(commandText: String): List<String> {
        val platform = listOfNotNull(
            _state.value.connection.platformFamily,
            _state.value.connection.platformOs,
        ).joinToString(" ").lowercase()
        return if ("windows" in platform) {
            listOf("powershell.exe", "-NoProfile", "-Command", commandText)
        } else {
            listOf("sh", "-lc", commandText)
        }
    }

    private fun handleInteractiveTerminalEvent(event: InteractiveTerminalEvent) {
        if (ignoredTerminalProcessIds.contains(event.processId)) {
            return
        }
        when (event) {
            is InteractiveTerminalEvent.Output -> {
                _state.update { current ->
                    val terminal = current.terminal
                    if (terminal.processId != null && terminal.processId != event.processId) {
                        current
                    } else {
                        val nextBuffer = terminal.buffer.copy(
                            events = (terminal.buffer.events + TerminalEvent(
                                id = "${event.processId}-${event.stream}-${UUID.randomUUID()}",
                                stream = event.stream,
                                text = event.text,
                            )).takeLast(500),
                        )
                        current.copy(
                            terminal = terminal.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "interactive/local-shell",
                                ),
                                processId = event.processId,
                                phase = TerminalSessionPhase.Running,
                                running = true,
                                stdout = if (event.stream == TerminalStream.Stdout) terminal.stdout + event.text else terminal.stdout,
                                stderr = if (event.stream == TerminalStream.Stderr) terminal.stderr + event.text else terminal.stderr,
                                buffer = nextBuffer,
                            ),
                        )
                    }
                }
            }

            is InteractiveTerminalEvent.Exited -> {
                if (interactiveTerminalSession?.info?.processId == event.processId) {
                    interactiveTerminalSession = null
                }
                _state.update { current ->
                    val terminal = current.terminal
                    if (terminal.processId != null && terminal.processId != event.processId) {
                        current
                    } else {
                        current.copy(
                            terminal = terminal.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Ready,
                                    source = "interactive/local-shell",
                                ),
                                processId = event.processId,
                                phase = TerminalSessionPhase.Exited,
                                running = false,
                                exitCode = event.exitCode,
                                lastError = null,
                            ),
                        )
                    }
                }
            }

            is InteractiveTerminalEvent.Failed -> {
                if (interactiveTerminalSession?.info?.processId == event.processId) {
                    interactiveTerminalSession = null
                }
                _state.update { current ->
                    val terminal = current.terminal
                    if (terminal.processId != null && terminal.processId != event.processId) {
                        current
                    } else {
                        current.copy(
                            terminal = terminal.copy(
                                capability = BackendCapabilityState(
                                    phase = BackendCapabilityPhase.Error,
                                    reason = event.message,
                                    source = "interactive/local-shell",
                                ),
                                processId = event.processId,
                                phase = TerminalSessionPhase.Error,
                                running = false,
                                lastError = event.message,
                            ),
                        )
                    }
                }
            }
        }
    }

    private fun appendTerminalInputEcho(
        processId: String,
        input: String,
    ) {
        val sanitized = input.replace("\r\n", "\n")
        _state.update { current ->
            val terminal = current.terminal
            current.copy(
                terminal = terminal.copy(
                    buffer = terminal.buffer.copy(
                        events = (terminal.buffer.events + TerminalEvent(
                            id = "$processId-stdin-${UUID.randomUUID()}",
                            stream = TerminalStream.System,
                            text = "> $sanitized",
                        )).takeLast(500),
                    ),
                ),
            )
        }
    }

    private fun appendSystemTerminalEvent(
        processId: String,
        text: String,
    ) {
        _state.update { current ->
            val terminal = current.terminal
            current.copy(
                terminal = terminal.copy(
                    buffer = terminal.buffer.copy(
                        events = (terminal.buffer.events + TerminalEvent(
                            id = "$processId-system-${UUID.randomUUID()}",
                            stream = TerminalStream.System,
                            text = text,
                        )).takeLast(500),
                    ),
                ),
            )
        }
    }

    private fun freshTerminalState(
        connectionPhase: ConnectionPhase = _state.value.connection.phase,
    ): TerminalSessionState {
        val disabledReason = client.interactiveTerminalDisabledReason
        val capability = when {
            disabledReason != null -> BackendCapabilityState(
                phase = BackendCapabilityPhase.Disabled,
                reason = disabledReason,
                source = "interactive/local-shell",
            )
            connectionPhase != ConnectionPhase.Ready -> BackendCapabilityState(
                phase = BackendCapabilityPhase.Disabled,
                reason = "Connect to the runtime before starting an interactive shell.",
                source = "interactive/local-shell",
            )
            else -> BackendCapabilityState(
                phase = BackendCapabilityPhase.Ready,
                reason = "Interactive shell is ready to start.",
                source = "interactive/local-shell",
            )
        }
        return TerminalSessionState(
            capability = capability,
            cwd = selectedServerWorkspacePath() ?: serverWorkspacePathFor(workspaceLayout.workspacesRoot.absolutePath),
        )
    }

    private fun closeInteractiveTerminal(resetState: Boolean) {
        interactiveTerminalSession?.info?.processId?.let(::ignoreTerminalProcessId)
        interactiveTerminalSession?.terminate()
        interactiveTerminalSession = null
        if (resetState) {
            _state.update { current ->
                current.copy(terminal = freshTerminalState())
            }
        }
    }

    private fun ignoreTerminalProcessId(processId: String) {
        if (processId.isBlank()) {
            return
        }
        if (ignoredTerminalProcessIds.contains(processId)) {
            ignoredTerminalProcessIds.remove(processId)
        }
        ignoredTerminalProcessIds.addLast(processId)
        while (ignoredTerminalProcessIds.size > 16) {
            ignoredTerminalProcessIds.removeFirst()
        }
    }

    private fun appendTerminalOutput(output: CommandExecOutputDeltaWire) {
        val stream = when (output.stream.lowercase()) {
            "stderr" -> TerminalStream.Stderr
            "stdout" -> TerminalStream.Stdout
            else -> TerminalStream.System
        }
        _state.update { current ->
            val terminal = current.terminal
            val outputMatchesTerminal = terminal.processId == null || terminal.processId == output.processId
            val terminalCanStillRun = terminal.phase != TerminalSessionPhase.Exited && terminal.phase != TerminalSessionPhase.Error
            val nextBuffer = terminal.buffer.copy(
                events = (terminal.buffer.events + TerminalEvent(
                    id = "${output.processId}-${output.stream}-${UUID.randomUUID()}",
                    stream = stream,
                    text = output.text,
                    capReached = output.capReached,
                )).takeLast(500),
                decodeErrors = output.decodeError?.let { (terminal.buffer.decodeErrors + it).takeLast(20) }
                    ?: terminal.buffer.decodeErrors,
            )
            val nextTerminal = terminal.copy(
                capability = BackendCapabilityState(
                    phase = BackendCapabilityPhase.Ready,
                    source = "command/exec/outputDelta",
                ),
                processId = terminal.processId ?: output.processId,
                phase = if (terminal.phase == TerminalSessionPhase.Idle || terminal.phase == TerminalSessionPhase.Starting) {
                    TerminalSessionPhase.Running
                } else {
                    terminal.phase
                },
                running = terminalCanStillRun && (terminal.running || outputMatchesTerminal),
                stdout = if (stream == TerminalStream.Stdout) terminal.stdout + output.text else terminal.stdout,
                stderr = if (stream == TerminalStream.Stderr) terminal.stderr + output.text else terminal.stderr,
                buffer = nextBuffer,
            )
            current.copy(terminal = nextTerminal)
        }
    }

    private fun appendTurnTerminalInteraction(processId: String, stdin: String) {
        _state.update { current ->
            val terminal = current.terminal
            current.copy(
                terminal = terminal.copy(
                    capability = BackendCapabilityState(
                        phase = BackendCapabilityPhase.Ready,
                        source = "item/commandExecution/terminalInteraction",
                    ),
                    processId = terminal.processId ?: processId,
                    phase = if (terminal.phase == TerminalSessionPhase.Idle) {
                        TerminalSessionPhase.Running
                    } else {
                        terminal.phase
                    },
                    running = terminal.running || terminal.processId == null || terminal.processId == processId,
                    buffer = terminal.buffer.copy(
                        events = (terminal.buffer.events + TerminalEvent(
                            id = "$processId-stdin-${UUID.randomUUID()}",
                            stream = TerminalStream.System,
                            text = "stdin: $stdin",
                        )).takeLast(500),
                    ),
                ),
            )
        }
    }

    private fun upsertMcpProgress(
        itemId: String,
        threadId: String,
        turnId: String,
        message: String,
    ) {
        if (message.isBlank()) return
        _state.update { current ->
            val existing = current.settings.mcp.progress.firstOrNull { it.itemId == itemId }
            val updatedProgress = if (existing == null) {
                McpProgressUiState(
                    itemId = itemId,
                    threadId = threadId,
                    turnId = turnId,
                    latestMessage = message,
                )
            } else {
                existing.copy(
                    threadId = threadId.ifBlank { existing.threadId },
                    turnId = turnId.ifBlank { existing.turnId },
                    latestMessage = message,
                    messages = (existing.messages + message).takeLast(20),
                )
            }
            val nextProgress = current.settings.mcp.progress
                .filterNot { it.itemId == itemId } + updatedProgress
            current.copy(
                settings = current.settings.copy(
                    mcp = current.settings.mcp.copy(progress = nextProgress.takeLast(12)),
                ),
            )
        }
    }

    private fun appendTranscriptDelta(
        id: String,
        kind: TranscriptKind,
        turnId: String? = null,
        title: String? = null,
        delta: String,
        status: String? = null,
        diffLines: List<GitDiffLine> = emptyList(),
        terminalEvent: TerminalEvent? = null,
    ) {
        if (delta.isBlank()) return
        _state.update { current ->
            val existing = current.transcript.firstOrNull { it.id == id }
            val entry = if (existing == null) {
                TranscriptEntry(
                    id = id,
                    kind = kind,
                    turnId = turnId,
                    title = title,
                    body = delta,
                    status = status,
                    diffLines = diffLines,
                    terminalEvents = listOfNotNull(terminalEvent),
                )
            } else {
                existing.copy(
                    body = buildString {
                        append(existing.body)
                        if (existing.body.isNotBlank()) appendLine()
                        append(delta)
                    },
                    status = status ?: existing.status,
                    diffLines = existing.diffLines + diffLines,
                    terminalEvents = (existing.terminalEvents + listOfNotNull(terminalEvent)).takeLast(120),
                )
            }
            current.copy(transcript = upsertTranscript(current.transcript, entry))
        }
    }

    private fun upsertTranscript(existing: List<TranscriptEntry>, entry: TranscriptEntry): List<TranscriptEntry> =
        existing.filterNot { it.id == entry.id } + entry

    private fun handleTokenUsageUpdated(params: JsonObject) {
        val usage = parseTokenUsage(params)
        val notice = UiNotice(
            id = UUID.randomUUID().toString(),
            kind = UiNoticeKind.TokenUsage,
            title = "Token usage updated",
            message = usage?.let { parsed ->
                val total = parsed.total.totalTokens
                val context = parsed.modelContextWindow?.let { window -> " / $window context" }.orEmpty()
                "Total $total tokens$context."
            } ?: "Token usage updated for ${params.string("threadId") ?: "thread"}.",
            threadId = params.string("threadId"),
            turnId = params.string("turnId"),
            details = jsonPretty(params),
        )
        _state.update { current ->
            current.copy(
                tokenUsage = usage ?: current.tokenUsage,
                notices = (current.notices + notice).takeLast(6),
            )
        }
    }

    private fun parseTokenUsage(params: JsonObject): TokenUsageUiState? {
        val tokenUsage = params.obj("tokenUsage") ?: params.obj("token_usage") ?: return null
        return TokenUsageUiState(
            threadId = params.string("threadId"),
            turnId = params.string("turnId"),
            total = parseTokenUsageBreakdown(tokenUsage.obj("total")),
            last = parseTokenUsageBreakdown(tokenUsage.obj("last")),
            modelContextWindow = tokenUsage.long("modelContextWindow") ?: tokenUsage.long("model_context_window"),
        )
    }

    private fun parseTokenUsageBreakdown(obj: JsonObject?): TokenUsageBreakdownUiState =
        TokenUsageBreakdownUiState(
            totalTokens = obj?.long("totalTokens") ?: obj?.long("total_tokens") ?: 0,
            inputTokens = obj?.long("inputTokens") ?: obj?.long("input_tokens") ?: 0,
            cachedInputTokens = obj?.long("cachedInputTokens") ?: obj?.long("cached_input_tokens") ?: 0,
            outputTokens = obj?.long("outputTokens") ?: obj?.long("output_tokens") ?: 0,
            reasoningOutputTokens = obj?.long("reasoningOutputTokens") ?: obj?.long("reasoning_output_tokens") ?: 0,
        )

    private fun pushError(throwable: Throwable) {
        val message = throwable.message ?: throwable::class.java.simpleName
        pushErrorMessage(message)
    }

    private fun pushErrorMessage(message: String) {
        _state.update {
            it.copy(
                lastError = message,
                notices = (
                    it.notices + UiNotice(
                        id = UUID.randomUUID().toString(),
                        message = message,
                        kind = UiNoticeKind.Error,
                        title = "Error",
                    )
                    ).takeLast(6),
            )
        }
    }

    private fun pushNotice(message: String) {
        pushNotice(UiNotice(UUID.randomUUID().toString(), message))
    }

    private fun pushNotice(notice: UiNotice) {
        _state.update {
            it.copy(notices = (it.notices + notice).takeLast(6))
        }
    }

    private fun pushErrorNotice(params: JsonObject) {
        val error = params.obj("error")
        val message = error?.string("message")
            ?: error?.string("reason")
            ?: jsonPretty(params)
        val details = listOfNotNull(
            error?.string("additionalDetails"),
            error?.obj("codexErrorInfo")?.let { jsonPretty(it) },
        ).joinToString("\n\n").ifBlank { null }
        val willRetry = params.bool("willRetry") == true
        pushNotice(
            UiNotice(
                id = UUID.randomUUID().toString(),
                kind = UiNoticeKind.Error,
                title = if (willRetry) "Transient app-server error" else "App-server error",
                message = message,
                threadId = params.string("threadId"),
                turnId = params.string("turnId"),
                details = details,
            ),
        )
        _state.update { it.copy(lastError = message) }
    }

    private fun pushConfigWarningNotice(params: JsonObject) {
        pushNotice(
            UiNotice(
                id = UUID.randomUUID().toString(),
                kind = UiNoticeKind.ConfigWarning,
                title = "Config warning",
                message = params.string("summary")
                    ?: params.string("message")
                    ?: "Configuration warning",
                details = params.string("details"),
                path = params.string("path"),
                rangeLabel = params.obj("range")?.let { renderTextRange(it) },
            ),
        )
    }

    private fun pushModelReroutedNotice(params: JsonObject) {
        val fromModel = params.string("fromModel") ?: params.string("from_model") ?: "requested model"
        val toModel = params.string("toModel") ?: params.string("to_model") ?: "selected model"
        val reason = params.string("reason")
        pushNotice(
            UiNotice(
                id = UUID.randomUUID().toString(),
                kind = UiNoticeKind.ModelReroute,
                title = "Model rerouted",
                message = "$fromModel -> $toModel",
                threadId = params.string("threadId"),
                turnId = params.string("turnId"),
                details = reason?.let { "Reason: $it" },
            ),
        )
    }

    private fun pushDeprecationNotice(params: JsonObject) {
        pushNotice(
            UiNotice(
                id = UUID.randomUUID().toString(),
                kind = UiNoticeKind.Deprecation,
                title = "Deprecation notice",
                message = params.string("summary")
                    ?: params.string("message")
                    ?: "A deprecated Codex capability was used.",
                details = params.string("details"),
            ),
        )
    }

    private fun renderTextRange(range: JsonObject): String? {
        val start = range.obj("start") ?: return null
        val end = range.obj("end") ?: return null
        val startLine = start.long("line") ?: return null
        val startColumn = start.long("column") ?: return null
        val endLine = end.long("line") ?: return null
        val endColumn = end.long("column") ?: return null
        return "$startLine:$startColumn-$endLine:$endColumn"
    }
}

private fun String.isLocalImagePath(): Boolean =
    substringAfterLast('.', missingDelimiterValue = "")
        .lowercase()
        .let { extension ->
            extension in setOf("png", "jpg", "jpeg", "webp", "gif", "bmp")
        }

private fun RuntimeTopology.isDeviceLocalRuntime(): Boolean =
    this == RuntimeTopology.LinuxUserspace || this == RuntimeTopology.TermuxLocal
