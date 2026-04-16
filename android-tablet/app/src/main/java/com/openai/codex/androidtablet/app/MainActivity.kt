package com.openai.codex.androidtablet.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.openai.codex.androidtablet.BuildConfig
import com.openai.codex.androidtablet.appearance.CodexAppearanceTheme
import com.openai.codex.androidtablet.model.AppExternalAction
import com.openai.codex.androidtablet.ui.CodexTabletScreen
import com.openai.codex.androidtablet.ui.MainViewModel
import com.openai.codex.androidtablet.ui.MainViewModelFactory

class MainActivity : ComponentActivity() {
    private val viewModel by viewModels<MainViewModel> {
        MainViewModelFactory((application as CodexTabletApplication).repository)
    }
    private var visualFixture by mutableStateOf<String?>(null)
    private var visualFixtureIntentVersion by mutableLongStateOf(0L)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowCompat.getInsetsController(window, window.decorView).let { controller ->
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        visualFixture = readVisualFixture(intent)
        visualFixtureIntentVersion += 1
        setContent {
            val state by viewModel.state.collectAsStateWithLifecycle()
            CodexAppearanceTheme(state.settings.draftAppearance) {
                LaunchedEffect(visualFixture, visualFixtureIntentVersion) {
                    visualFixture?.let(viewModel::showVisualFixture)
                }
                LaunchedEffect(Unit) {
                    viewModel.externalActions.collect { action ->
                        when (action) {
                            is AppExternalAction.OpenUrl -> openExternalUrl(action.url)
                        }
                    }
                }
                CodexTabletScreen(
                    state = state,
                    onConnect = viewModel::connect,
                    onDisconnect = viewModel::disconnect,
                    onReconnect = viewModel::reconnect,
                    onRuntimeTopologySelected = viewModel::selectRuntimeTopology,
                    onThreadSelected = viewModel::selectThread,
                    onThreadRead = viewModel::readThread,
                    onThreadUnsubscribe = viewModel::unsubscribeThread,
                    onThreadArchive = viewModel::archiveThread,
                    onThreadUnarchive = viewModel::unarchiveThread,
                    onThreadRename = viewModel::renameThread,
                    onThreadFork = viewModel::forkThread,
                        onThreadCompact = viewModel::compactThread,
                        onThreadRollback = viewModel::rollbackThread,
                        onStartNewThread = viewModel::startNewThread,
                    onComposerChanged = viewModel::updateComposerText,
                    onComposerModeChanged = viewModel::updateComposerMode,
                    onComposerModelChanged = viewModel::updateComposerModel,
                    onComposerEffortChanged = viewModel::updateComposerEffort,
                    onComposerPermissionChanged = viewModel::updateComposerPermissionMode,
                    onFileSearchStart = viewModel::startFuzzyFileSearchSession,
                    onFileSearchChanged = viewModel::updateFuzzyFileSearchSession,
                    onFileSearchStop = viewModel::stopFuzzyFileSearchSession,
                    onAttachFileSearchResult = viewModel::attachFuzzyFileSearchResult,
                    onAttachSkill = viewModel::attachSkillToComposer,
                    onAttachImageUrl = viewModel::attachImageUrlToComposer,
                    onRemoveComposerAttachment = viewModel::removeComposerAttachment,
                    onSendMessage = viewModel::sendMessage,
                    onInterruptTurn = viewModel::interruptTurn,
                    onOpenSettings = viewModel::openSettings,
                    onBackToSession = viewModel::backToSession,
                    onOpenBrowser = viewModel::openBrowser,
                    onOpenGit = viewModel::openGit,
                    onOpenTerminal = viewModel::openTerminal,
                    onCloseRightPane = viewModel::closeRightPane,
                    onSettingsSectionSelected = viewModel::selectSettingsSection,
                    onAppearanceDraftChanged = viewModel::updateAppearanceDraft,
                    onAppearanceSave = viewModel::saveAppearance,
                    onAppearanceReset = viewModel::resetAppearance,
                    onStartBrowserLogin = { viewModel.startLogin("chatgpt") },
                    onStartDeviceCodeLogin = { viewModel.startLogin("chatgptDeviceCode") },
                    onStartApiKeyLogin = viewModel::startApiKeyLogin,
                    onCancelLogin = viewModel::cancelLogin,
                    onLogout = viewModel::logout,
                    onRefreshAccount = viewModel::refreshAccount,
                    onSendAddCreditsNudgeEmail = viewModel::sendAddCreditsNudgeEmail,
                    onRefreshModels = viewModel::refreshModels,
                    onRefreshConfig = viewModel::refreshConfig,
                    onWriteSelectedModelConfig = viewModel::writeSelectedModelConfig,
                    onBatchWriteComposerDefaultsConfig = viewModel::batchWriteComposerDefaultsConfig,
                    onWriteCustomModelProviderConfig = viewModel::writeCustomModelProviderConfig,
                    onRefreshMcpServers = viewModel::refreshMcpServers,
                    onReloadMcpServers = viewModel::reloadMcpServers,
                    onWriteLocalMcpServerConfig = viewModel::writeLocalMcpServerConfig,
                    onBrowsePluginHub = {
                        viewModel.selectSettingsSection(com.openai.codex.androidtablet.model.SettingsSection.Skills)
                        viewModel.refreshPlugins()
                    },
                    onBuildMcpServerViaChat = {
                        viewModel.prepareComposerPrompt(
                            "Build an MCP server for this workspace. First inspect the project, propose the server tools/resources, then implement the server and register it with Codex MCP config.",
                        )
                    },
                    onStartMcpOAuthLogin = viewModel::startMcpOAuthLogin,
                    onReadMcpResource = viewModel::readMcpResource,
                    onRefreshSkills = viewModel::refreshSkills,
                    onSkillEnabledChanged = viewModel::setSkillEnabled,
                    onAllSkillsEnabledChanged = viewModel::setAllSkillsEnabled,
                    onRefreshFileSystem = viewModel::refreshFileSystem,
                    onOpenFileSystemPath = viewModel::openFileSystemPath,
                    onInspectFileSystemMetadata = viewModel::inspectFileSystemMetadata,
                    onReadFileSystemFile = viewModel::readFileSystemFile,
                    onWriteFileSystemFile = viewModel::writeFileSystemFile,
                    onCreateFileSystemDirectory = viewModel::createFileSystemDirectory,
                    onRemoveFileSystemPath = viewModel::removeFileSystemPath,
                    onCopyFileSystemPath = viewModel::copyFileSystemPath,
                    onWatchFileSystemPath = viewModel::watchFileSystemPath,
                    onUnwatchFileSystemPath = viewModel::unwatchFileSystemPath,
                    onStartTerminalSession = viewModel::startTerminalSession,
                    onSendTerminalInput = viewModel::sendTerminalInput,
                    onStopTerminalSession = viewModel::stopTerminalSession,
                    onClearTerminal = viewModel::clearTerminal,
                    onRunThreadShellCommand = viewModel::runThreadShellCommand,
                    onCleanBackgroundTerminals = viewModel::cleanBackgroundTerminals,
                    onRefreshGitStatus = viewModel::refreshGitStatus,
                    onSyncThreadGitMetadata = viewModel::syncThreadGitMetadata,
                    onGitFileSelected = viewModel::selectGitPath,
                    onGitSourceSelected = viewModel::setGitDiffSource,
                    onGitLayoutSelected = viewModel::setGitDiffLayout,
                    onGitWrapChanged = viewModel::setGitDiffWrap,
                    onGitStage = viewModel::stageGitPath,
                    onGitUnstage = viewModel::unstageGitPath,
                    onGitRestore = viewModel::restoreGitPath,
                    onGitCommitMessageChanged = viewModel::updateGitCommitMessage,
                    onGitCommit = viewModel::commitGit,
                    onStartReviewUncommittedChanges = viewModel::startReviewUncommittedChanges,
                    onStartReviewBaseBranch = viewModel::startReviewBaseBranch,
                    onStartReviewCommit = viewModel::startReviewCommit,
                    onStartReviewCustom = viewModel::startReviewCustom,
                    onWorkspaceCreate = viewModel::createWorkspace,
                    onWorkspaceSelect = viewModel::selectWorkspace,
                    onBrowserUrlChanged = viewModel::updateBrowserUrl,
                    onBrowserStateChanged = viewModel::updateBrowserState,
                    onBrowserAssistantControlChanged = viewModel::updateBrowserAssistantControl,
                    onApprovalDecision = viewModel::respondToApproval,
                    onUserInputSubmit = viewModel::respondToUserInput,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        visualFixture = readVisualFixture(intent)
        visualFixtureIntentVersion += 1
    }

    private fun readVisualFixture(intent: Intent?): String? =
        intent
            ?.getStringExtra("codex.visualFixture")
            ?.takeIf { BuildConfig.DEBUG && it.isNotBlank() }

    private fun openExternalUrl(url: String) {
        startActivity(Intent(Intent.ACTION_VIEW).apply {
            data = android.net.Uri.parse(url)
        })
    }
}
