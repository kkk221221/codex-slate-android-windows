package com.openai.codex.androidtablet.model

import com.openai.codex.androidtablet.appearance.AppearanceSettings
import kotlinx.serialization.json.JsonPrimitive

private val fixtureWorkspace = WorkspaceLayoutState(
    runtimeRoot = "/data/data/com.openai.codex.androidtablet/files/runtime",
    codexHome = "/data/data/com.openai.codex.androidtablet/files/codex-home",
    logsDir = "/data/data/com.openai.codex.androidtablet/files/runtime/logs",
    sqliteDir = "/data/data/com.openai.codex.androidtablet/files/runtime/sqlite",
    authDir = "/data/data/com.openai.codex.androidtablet/files/codex-home/auth",
    skillsDir = "/data/data/com.openai.codex.androidtablet/files/codex-home/skills",
    pluginsDir = "/data/data/com.openai.codex.androidtablet/files/codex-home/plugins",
    workspacesRoot = "/data/data/com.openai.codex.androidtablet/files/workspaces",
    items = listOf(
        WorkspaceInfo("workspace-main", "codex-full", "/workspaces/codex-full"),
        WorkspaceInfo("workspace-android", "android-tablet", "/workspaces/codex-full/android-tablet"),
        WorkspaceInfo("workspace-core", "openai-codex", "/workspaces/openai-codex"),
    ),
    selectedWorkspaceId = "workspace-android",
)

private val fixtureFileSystem = FileSystemUiState(
    capability = BackendCapabilityState(
        phase = BackendCapabilityPhase.Ready,
        source = "debug fixture: fs/readDirectory + fs/readFile + fs/watch",
    ),
    currentPath = "/workspaces/codex-full/android-tablet",
    selectedPath = "/workspaces/codex-full/android-tablet/app/build.gradle.kts",
    entries = listOf(
        FileSystemEntryUiState("app", "/workspaces/codex-full/android-tablet/app", isDirectory = true, isFile = false),
        FileSystemEntryUiState("docs", "/workspaces/codex-full/android-tablet/docs", isDirectory = true, isFile = false),
        FileSystemEntryUiState("gradlew.bat", "/workspaces/codex-full/android-tablet/gradlew.bat", isDirectory = false, isFile = true),
        FileSystemEntryUiState("settings.gradle.kts", "/workspaces/codex-full/android-tablet/settings.gradle.kts", isDirectory = false, isFile = true),
    ),
    metadata = FileSystemMetadataUiState(
        path = "/workspaces/codex-full/android-tablet/app/build.gradle.kts",
        isDirectory = false,
        isFile = true,
        createdAtMs = 1710000000000,
        modifiedAtMs = 1710003600000,
    ),
    selectedFileText = """
        plugins {
            id("com.android.application")
            id("org.jetbrains.kotlin.android")
            id("org.jetbrains.kotlin.plugin.compose")
        }

        // Visual fixture only; real file IO is repository-backed through fs/*.
    """.trimIndent(),
    watchId = "android-fs-fixture",
    watchedPath = "/workspaces/codex-full/android-tablet",
    changedPaths = listOf(
        "/workspaces/codex-full/android-tablet/app/src/main/java/com/openai/codex/androidtablet/data/CodexTabletRepository.kt",
    ),
)

private val fixtureThreads = listOf(
    ThreadSummary(
        id = "thread-visual",
        name = "Windows parity audit",
        preview = "Tighten Android tablet host UI to match desktop density",
        statusLabel = "running",
        waitingOnApproval = true,
        cwd = "/workspaces/codex-full/android-tablet",
    ),
    ThreadSummary(
        id = "thread-approval",
        name = "Approval card review",
        preview = "Command wants network access and file changes",
        statusLabel = "waiting",
        waitingOnUserInput = true,
        cwd = "/workspaces/codex-full/desktop",
    ),
    ThreadSummary(
        id = "thread-archived",
        name = "Archive menu regression",
        preview = "Verify pin, fork, compact, worktree entry points",
        statusLabel = "idle",
        cwd = "/workspaces/openai-codex",
        ephemeral = true,
    ),
)

private val fixtureModels = listOf(
    ModelSummary("gpt-5.4", "gpt-5.4", "Latest frontier model from app-server config.", isDefault = true),
    ModelSummary("gpt-5.4-mini", "gpt-5.4-mini", "Fast tablet-side default for exploration."),
    ModelSummary("gpt-5.3-codex", "gpt-5.3-codex", "Codex-optimized model entry."),
)

private val fixtureMcp = McpSettingsState(
    capability = BackendCapabilityState(phase = BackendCapabilityPhase.Ready, source = "debug fixture: mcpServerStatus/list shape"),
    servers = listOf(
        McpServerUiState(
            name = "browser-tools",
            authStatus = "authenticated",
            startupStatus = "ready",
            toolCount = 8,
            resourceCount = 2,
            resourceTemplateCount = 1,
            resources = listOf(
                McpResourceUiState(
                    serverName = "browser-tools",
                    name = "active-tab",
                    title = "Active browser tab",
                    uri = "browser://tabs/active",
                    description = "Current WebView tab title, URL, and control mode.",
                    mimeType = "text/markdown",
                ),
                McpResourceUiState(
                    serverName = "browser-tools",
                    name = "latest-screenshot",
                    title = "Latest screenshot",
                    uri = "browser://screenshots/latest",
                    mimeType = "image/png",
                    size = 48213,
                ),
            ),
            resourceTemplates = listOf(
                McpResourceTemplateUiState(
                    serverName = "browser-tools",
                    name = "tab-by-id",
                    uriTemplate = "browser://tabs/{id}",
                    description = "Read a specific browser tab snapshot.",
                    mimeType = "application/json",
                ),
            ),
        ),
        McpServerUiState("github", "needsAuth", startupStatus = "failed", toolCount = 12, error = "OAuth session required"),
    ),
    resourceRead = McpResourceReadUiState(
        capability = BackendCapabilityState(phase = BackendCapabilityPhase.Ready, source = "debug fixture: mcpServer/resource/read shape"),
        serverName = "browser-tools",
        uri = "browser://tabs/active",
        contents = listOf(
            McpResourceContentUiState(
                uri = "browser://tabs/active",
                mimeType = "text/markdown",
                text = "# Active tab\n\nURL: https://example.com\nMode: assistant control",
            ),
        ),
    ),
)

private val fixtureSkills = SkillsSettingsState(
    capability = BackendCapabilityState(phase = BackendCapabilityPhase.Ready, source = "debug fixture: skills/list shape"),
    entries = listOf(
        SkillUiEntry("github:yeet", "Publish to GitHub", "Commit, push, and open draft PR through the GitHub app.", "user", "/codex-home/skills/github/yeet", true),
        SkillUiEntry("test-android-apps:android-emulator-qa", "Android Emulator QA", "ADB-driven launch, UI tree inspection, screenshots, and log capture.", "plugin", "/codex-home/plugins/test-android-apps", true),
        SkillUiEntry("frontend-design", "Frontend Design", "Distinctive UI review and implementation guidance.", "user", "/codex-home/skills/frontend-design", false),
    ),
)

private val fixturePlugins = PluginSettingsState(
    capability = BackendCapabilityState(
        phase = BackendCapabilityPhase.Disabled,
        source = "debug fixture: current app-server protocol has no plugin/* methods",
        reason = "Plugin management is unavailable in this protocol build.",
    ),
    errors = listOf("plugin/list, plugin/read, plugin/install, and plugin/uninstall are disabled."),
)

private val fixtureTranscript = listOf(
    TranscriptEntry(
        id = "turn-1-user",
        kind = TranscriptKind.User,
        turnId = "turn-1",
        body = "Audit the Android tablet frontend and use the Windows prototype as the visual baseline.",
    ),
    TranscriptEntry(
        id = "turn-1-reasoning",
        kind = TranscriptKind.Reasoning,
        turnId = "turn-1",
        title = "Reasoning summary",
        body = "I will compare shell navigation, composer, transcript grouping, runtime cards, right panes, and settings domains before changing code.",
        status = "live",
    ),
    TranscriptEntry(
        id = "turn-1-plan",
        kind = TranscriptKind.Plan,
        turnId = "turn-1",
        title = "Plan",
        body = "1. Audit Windows components\n2. Tokenize Compose primitives\n3. Add fixture states\n4. Validate screenshots",
    ),
    TranscriptEntry(
        id = "turn-1-tool",
        kind = TranscriptKind.Tool,
        turnId = "turn-1",
        title = "PowerShell: testDebugUnitTest",
        body = ".\\gradlew.bat testDebugUnitTest\n\nBUILD SUCCESSFUL in 12s",
        status = "completed",
    ),
    TranscriptEntry(
        id = "turn-1-assistant",
        kind = TranscriptKind.Assistant,
        turnId = "turn-1",
        body = """
            ## Frontend parity target
            The Android app should stay **native Compose**, but it needs Windows-level host density:
            - sidebar project sections
            - a command composer with `Code` / `Plan`
            - typed approvals and request_user_input cards
            - fixture-driven visual regression

            See [prototype notes](codex://prototype) for the shell baseline.

            ```kotlin
            ComposerBar(value = state.composerText, runningTurn = state.runningTurn)
            ```
        """.trimIndent(),
    ),
    TranscriptEntry(
        id = "turn-2-user",
        kind = TranscriptKind.User,
        turnId = "turn-2",
        body = "Review the Git/Diff and Browser right panes again.",
    ),
    TranscriptEntry(
        id = "turn-2-tool",
        kind = TranscriptKind.Tool,
        turnId = "turn-2",
        title = "Read desktop SessionGitPanel.tsx",
        body = """
            source selector: unstaged / staged / branch / turn
            view options: unified / split / wrap / copy patch
            states: loading / empty / non-git / error

            ```diff
            @@ SessionGitPanel.tsx
            - static-only legacy git panel
            + repository-backed git status, diff, stage, restore, and commit state
            ```
        """.trimIndent(),
        status = "completed",
    ),
)

private val fixtureApprovals = listOf(
    ApprovalPrompt(
        requestId = "approval-command",
        method = "item/commandExecution/requestApproval",
        threadId = "thread-visual",
        turnId = "turn-1",
        title = "Command approval",
        body = "Codex wants to run a focused Android build.\n\n.\\gradlew.bat testDebugUnitTest assembleDebug\ncwd: /workspaces/codex-full/android-tablet",
        decisions = listOf(
            ApprovalDecisionOption("Approve once", JsonPrimitive("accept")),
            ApprovalDecisionOption("Approve for session", JsonPrimitive("acceptForSession")),
            ApprovalDecisionOption("Decline", JsonPrimitive("decline")),
            ApprovalDecisionOption("Cancel", JsonPrimitive("cancel")),
        ),
    ),
    ApprovalPrompt(
        requestId = "approval-file",
        method = "item/fileChange/requestApproval",
        threadId = "thread-visual",
        turnId = "turn-1",
        title = "File change approval",
        body = "Codex wants to update Android Compose UI files.\nroot: /workspaces/codex-full/android-tablet",
        decisions = listOf(
            ApprovalDecisionOption("Approve once", JsonPrimitive("accept")),
            ApprovalDecisionOption("Decline", JsonPrimitive("decline")),
        ),
    ),
)

private val fixtureUserInput = listOf(
    UserInputPrompt(
        requestId = "input-visual",
        threadId = "thread-visual",
        turnId = "turn-1",
        itemId = "tool-input-1",
        questions = listOf(
            UserInputQuestion(
                id = "target",
                header = "Target surface",
                question = "Which screen should be used for the next screenshot?",
                options = listOf(
                    UserInputOption("Transcript"),
                    UserInputOption("Approvals"),
                    UserInputOption("Git/Diff"),
                ),
            ),
            UserInputQuestion(
                id = "note",
                header = "Additional note",
                question = "Optional visual regression note. Use Other if the preset options miss the issue.",
                isOther = true,
            ),
            UserInputQuestion(
                id = "secret",
                header = "Token",
                question = "Secret input field fixture; value should be hidden.",
                isSecret = true,
            ),
        ),
    ),
)

private val fixtureGit = GitUiState(
    phase = GitPanelPhase.Ready,
    backend = BackendCapabilityState(phase = BackendCapabilityPhase.Ready, source = "debug fixture: command/exec git status/diff shape"),
    source = GitDiffSource.Unstaged,
    layout = GitDiffLayout.Unified,
    wrap = true,
    repositoryLabel = "android-tablet",
    branchLabel = "code/android-tablet-parity",
    selectedPath = "app/src/main/java/com/openai/codex/androidtablet/ui/CodexTabletScreen.kt",
    files = listOf(
        GitFileChange(
            path = "app/src/main/java/com/openai/codex/androidtablet/ui/CodexTabletScreen.kt",
            changeType = "modified",
            additions = 128,
            deletions = 42,
            lines = listOf(
                GitDiffLine("@@", "private fun TranscriptCard(...)", GitDiffLineTone.Meta),
                GitDiffLine("-", "TranscriptBubble(entry)", GitDiffLineTone.Removed),
                GitDiffLine("+", "TranscriptTurnGroup(turn = turn)", GitDiffLineTone.Added),
                GitDiffLine("+", "ToolTraceCard(entry = entry)", GitDiffLineTone.Added),
                GitDiffLine(" ", "ComposerBar(value = state.composerText)", GitDiffLineTone.Context),
            ),
        ),
        GitFileChange(
            path = "app/src/main/java/com/openai/codex/androidtablet/ui/CodexPrimitives.kt",
            changeType = "added",
            additions = 210,
            deletions = 0,
            lines = listOf(
                GitDiffLine("@@", "new shared primitives", GitDiffLineTone.Meta),
                GitDiffLine("+", "fun CodexCard(...)", GitDiffLineTone.Added),
                GitDiffLine("+", "fun CodexDiffRow(...)", GitDiffLineTone.Added),
            ),
        ),
    ),
)

fun visualFixtureState(name: String, base: TabletAppState = TabletAppState()): TabletAppState {
    val normalizedName = name.trim().lowercase()
    val common = base.copy(
        visualFixtureName = normalizedName,
        visualFixtureVersion = base.visualFixtureVersion + 1,
        connection = base.connection.copy(phase = ConnectionPhase.Ready, platformFamily = "android", platformOs = "tablet-emulator"),
        threads = fixtureThreads,
        selectedThreadId = "thread-visual",
        selectedThreadTitle = "Windows parity audit",
        workspace = fixtureWorkspace,
        fileSystem = fixtureFileSystem,
        account = AccountSummary(
            authMode = "chatgpt",
            accountLabel = "tablet.qa@example.com / Pro",
            requiresOpenAiAuth = false,
            workspaceRole = "owner",
            isWorkspaceOwner = true,
            primaryRateLimit = "GPT-5.4 / 42% / resets 18:00",
            secondaryRateLimit = "Reasoning / 15% / resets 18:00",
            credits = "available",
        ),
        settings = base.settings.copy(
            savedAppearance = AppearanceSettings(),
            draftAppearance = base.settings.draftAppearance,
            availableModels = fixtureModels,
            currentConfigSummary = "model = \"gpt-5.4\"\napproval_policy = \"on-request\"\nsandbox = \"workspace-write\"",
            developerInstructionsSummary = "Use Windows desktop as the product-density reference; keep Android native Compose.",
            mcp = fixtureMcp,
            skills = fixtureSkills,
            plugins = fixturePlugins,
        ),
        composer = base.composer.copy(modelId = "gpt-5.4"),
        composerText = if (normalizedName == "shell") "" else "Continue the Windows parity pass.",
        transcript = emptyList(),
        liveAssistantText = "",
        liveReasoningText = "",
        turnPlanExplanation = null,
        turnPlanSteps = emptyList(),
        runningTurn = false,
        pendingApprovals = emptyList(),
        pendingUserInput = emptyList(),
        notices = emptyList(),
        rightPane = RightPane.None,
    )

    return when (normalizedName) {
        "transcript" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.None,
            transcript = fixtureTranscript,
            runningTurn = true,
            liveAssistantText = "Streaming answer: transcript grouping is now visible in debug regression state.",
            liveReasoningText = "Checking tool trace and markdown density.",
            turnPlanExplanation = "Make the Android transcript look like a host surface, not a chat log.",
            turnPlanSteps = listOf("Group by turn", "Differentiate roles", "Render code/tool traces"),
        )

        "runtime" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.None,
            transcript = fixtureTranscript.take(3),
            runningTurn = true,
            pendingApprovals = fixtureApprovals,
            pendingUserInput = fixtureUserInput,
            notices = listOf(
                UiNotice("notice-reroute", "Model rerouted from gpt-5.4-mini to gpt-5.4 because the requested effort requires a frontier model."),
                UiNotice("notice-browser", "Open external URL requires explicit user control."),
            ),
        )

        "approval" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.None,
            transcript = fixtureTranscript.take(1),
            runningTurn = true,
            pendingApprovals = fixtureApprovals,
        )

        "input" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.None,
            transcript = fixtureTranscript.take(1),
            runningTurn = true,
            pendingUserInput = fixtureUserInput,
        )

        "browser" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.Browser,
            browser = BrowserUiState(
                visible = true,
                currentUrl = "https://platform.openai.com/docs",
                title = "OpenAI Docs",
                tabs = listOf(
                    BrowserTabUiState("docs", "OpenAI Docs", "https://platform.openai.com/docs", true),
                    BrowserTabUiState("app", "Codex app-server", "http://127.0.0.1:1455", false),
                ),
                canGoBack = true,
                canGoForward = false,
                assistantControl = true,
            ),
        )

        "git" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.Git,
            git = fixtureGit,
        )

        "terminal" -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.Terminal,
            terminal = TerminalSessionState(
                capability = BackendCapabilityState(phase = BackendCapabilityPhase.Ready, source = "debug fixture: command/exec"),
                processId = "android-terminal-fixture",
                commandText = "pnpm test",
                argv = listOf("sh", "-lc", "pnpm test"),
                cwd = "/workspaces/codex-full/android-tablet",
                phase = TerminalSessionPhase.Running,
                running = true,
                stdout = "app:testDebugUnitTest\nBUILD SUCCESSFUL\n",
                buffer = TerminalBuffer(
                    events = listOf(
                        TerminalEvent("terminal-fixture-1", TerminalStream.System, "started command/exec pnpm test\n"),
                        TerminalEvent("terminal-fixture-2", TerminalStream.Stdout, "app:testDebugUnitTest\n"),
                        TerminalEvent("terminal-fixture-3", TerminalStream.Stdout, "BUILD SUCCESSFUL\n"),
                    ),
                ),
            ),
        )

        "appearance" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Appearance),
        )

        "settings" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Models),
        )

        "models" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Models),
        )

        "account" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Account),
        )

        "connection" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(
                section = SettingsSection.Connection,
                runtimeTopology = RuntimeTopology.LinuxUserspace,
                localRuntimeConfigSummary = "LinuxUserspace launches codex app-server inside a bundled proot Linux rootfs and reports explicit asset, rootfs, process, port, or health failures.",
                localRuntimeLastHealth = "fixture: ws://127.0.0.1:39839 ready",
                localRuntimeDisabledReason = null,
            ),
        )

        "mcp" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Mcp),
        )

        "skills" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Skills),
        )

        "workspace" -> common.copy(
            page = AppPage.Settings,
            rightPane = RightPane.None,
            settings = common.settings.copy(section = SettingsSection.Workspace),
        )

        else -> common.copy(
            page = AppPage.Session,
            rightPane = RightPane.None,
            selectedThreadId = null,
            selectedThreadTitle = null,
            transcript = emptyList(),
        )
    }
}
