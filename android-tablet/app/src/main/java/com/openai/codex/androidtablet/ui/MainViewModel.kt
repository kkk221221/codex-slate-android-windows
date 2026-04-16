package com.openai.codex.androidtablet.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.openai.codex.androidtablet.appearance.AppearanceSettings
import com.openai.codex.androidtablet.data.CodexTabletRepository
import com.openai.codex.androidtablet.model.AppExternalAction
import com.openai.codex.androidtablet.model.ApprovalPrompt
import com.openai.codex.androidtablet.model.ComposerEffort
import com.openai.codex.androidtablet.model.ComposerInputItem
import com.openai.codex.androidtablet.model.ComposerMode
import com.openai.codex.androidtablet.model.ComposerPermissionMode
import com.openai.codex.androidtablet.model.GitDiffLayout
import com.openai.codex.androidtablet.model.GitDiffSource
import com.openai.codex.androidtablet.model.McpResourceUiState
import com.openai.codex.androidtablet.model.RightPane
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.model.SettingsSection
import com.openai.codex.androidtablet.model.SkillUiEntry
import com.openai.codex.androidtablet.model.UserInputPrompt
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonElement

internal class MainViewModel(
    private val repository: CodexTabletRepository,
) : ViewModel() {
    val state: StateFlow<com.openai.codex.androidtablet.model.TabletAppState> = repository.state
    val externalActions: SharedFlow<AppExternalAction> = repository.externalActions

    fun connect() = repository.connect()
    fun disconnect() = repository.disconnect()
    fun reconnect() = repository.reconnect()
    fun updateEndpoint(url: String) = repository.updateEndpoint(url)
    fun selectRuntimeTopology(topology: RuntimeTopology) = repository.selectRuntimeTopology(topology)
    fun selectThread(threadId: String) = repository.selectThread(threadId)
    fun readThread(threadId: String) = repository.readThread(threadId)
    fun refreshLoadedThreads() = repository.refreshLoadedThreads()
    fun unsubscribeThread(threadId: String) = repository.unsubscribeThread(threadId)
    fun archiveThread(threadId: String) = repository.archiveThread(threadId)
    fun unarchiveThread(threadId: String) = repository.unarchiveThread(threadId)
    fun renameThread(threadId: String, name: String) = repository.renameThread(threadId, name)
    fun forkThread(threadId: String) = repository.forkThread(threadId)
    fun compactThread(threadId: String) = repository.compactThread(threadId)
    fun rollbackThread(threadId: String, numTurns: Int = 1) = repository.rollbackThread(threadId, numTurns)
    fun updateComposerText(text: String) = repository.updateComposerText(text)
    fun prepareComposerPrompt(text: String) = repository.prepareComposerPrompt(text)
    fun addComposerAttachment(item: ComposerInputItem) = repository.addComposerAttachment(item)
    fun removeComposerAttachment(id: String) = repository.removeComposerAttachment(id)
    fun clearComposerAttachments() = repository.clearComposerAttachments()
    fun searchFilesForComposer(query: String) = repository.searchFilesForComposer(query)
    fun startFuzzyFileSearchSession(query: String) = repository.startFuzzyFileSearchSession(query)
    fun updateFuzzyFileSearchSession(query: String) = repository.updateFuzzyFileSearchSession(query)
    fun stopFuzzyFileSearchSession() = repository.stopFuzzyFileSearchSession()
    fun attachFuzzyFileSearchResult(path: String) = repository.attachFuzzyFileSearchResult(path)
    fun attachSkillToComposer(name: String, path: String) = repository.attachSkillToComposer(name, path)
    fun attachImageUrlToComposer(url: String) = repository.attachImageUrlToComposer(url)
    fun startNewThread() = repository.startNewThread()
    fun updateComposerMode(mode: ComposerMode) = repository.updateComposerMode(mode)
    fun updateComposerModel(modelId: String?) = repository.updateComposerModel(modelId)
    fun updateComposerEffort(effort: ComposerEffort) = repository.updateComposerEffort(effort)
    fun updateComposerPermissionMode(mode: ComposerPermissionMode) = repository.updateComposerPermissionMode(mode)
    fun sendMessage() = repository.sendMessage()
    fun interruptTurn() = repository.interruptTurn()
    fun startReviewUncommittedChanges() = repository.startReviewUncommittedChanges()
    fun startReviewBaseBranch(branch: String, detached: Boolean) = repository.startReviewBaseBranch(branch, detached)
    fun startReviewCommit(sha: String, detached: Boolean) = repository.startReviewCommit(sha, detached)
    fun startReviewCustom(instructions: String, detached: Boolean) = repository.startReviewCustom(instructions, detached)
    fun openSettings() = repository.openSettings()
    fun backToSession() = repository.backToSession()
    fun openBrowser() = repository.selectRightPane(RightPane.Browser)
    fun openGit() = repository.selectRightPane(RightPane.Git)
    fun openTerminal() = repository.selectRightPane(RightPane.Terminal)
    fun closeRightPane() = repository.selectRightPane(RightPane.None)
    fun selectSettingsSection(section: SettingsSection) = repository.selectSettingsSection(section)
    fun updateAppearanceDraft(transform: (AppearanceSettings) -> AppearanceSettings) = repository.updateAppearanceDraft(transform)
    fun saveAppearance() = repository.saveAppearance()
    fun resetAppearance() = repository.resetAppearance()
    fun startLogin(mode: String) = repository.startLogin(mode)
    fun startApiKeyLogin(apiKey: String) = repository.startApiKeyLogin(apiKey)
    fun cancelLogin() = repository.cancelLogin()
    fun logout() = repository.logout()
    fun refreshAccount() = repository.refreshAccount()
    fun sendAddCreditsNudgeEmail() = repository.sendAddCreditsNudgeEmail()
    fun refreshModels() = repository.refreshModels()
    fun refreshConfig() = repository.refreshConfig()
    fun writeSelectedModelConfig() = repository.writeSelectedModelConfig()
    fun batchWriteComposerDefaultsConfig() = repository.batchWriteComposerDefaultsConfig()
    fun writeCustomModelProviderConfig(
        providerId: String,
        providerName: String,
        baseUrl: String,
        modelId: String,
        apiKey: String,
        wireApi: String,
    ) = repository.writeCustomModelProviderConfig(providerId, providerName, baseUrl, modelId, apiKey, wireApi)
    fun refreshMcpServers() = repository.refreshMcpServers()
    fun reloadMcpServers() = repository.reloadMcpServers()
    fun writeLocalMcpServerConfig(serverName: String, command: String, args: String, cwd: String) =
        repository.writeLocalMcpServerConfig(serverName, command, args, cwd)
    fun startMcpOAuthLogin(serverName: String, scopes: List<String>) = repository.startMcpOAuthLogin(serverName, scopes)
    fun readMcpResource(resource: McpResourceUiState) = repository.readMcpResource(resource)
    fun refreshSkills() = repository.refreshSkills(forceReload = true)
    fun setSkillEnabled(skill: SkillUiEntry, enabled: Boolean) = repository.setSkillEnabled(skill, enabled)
    fun setAllSkillsEnabled(enabled: Boolean) = repository.setAllSkillsEnabled(enabled)
    fun refreshPlugins() = repository.refreshPlugins(forceRemoteSync = true)
    fun refreshApps() = repository.refreshApps(forceRefetch = true)
    fun refreshFileSystem(path: String? = null) = repository.refreshFileSystem(path)
    fun openFileSystemPath(path: String, isDirectory: Boolean) = repository.openFileSystemPath(path, isDirectory)
    fun inspectFileSystemMetadata(path: String) = repository.inspectFileSystemMetadata(path)
    fun readFileSystemFile(path: String) = repository.readFileSystemFile(path)
    fun writeFileSystemFile(path: String, text: String) = repository.writeFileSystemFile(path, text)
    fun createFileSystemDirectory(path: String) = repository.createFileSystemDirectory(path)
    fun removeFileSystemPath(path: String) = repository.removeFileSystemPath(path)
    fun copyFileSystemPath(sourcePath: String, destinationPath: String) = repository.copyFileSystemPath(sourcePath, destinationPath)
    fun watchFileSystemPath(path: String? = null) = repository.watchFileSystemPath(path)
    fun unwatchFileSystemPath() = repository.unwatchFileSystemPath()
    fun startTerminalSession() = repository.startTerminalSession()
    fun sendTerminalInput(inputText: String) = repository.sendTerminalInput(inputText)
    fun stopTerminalSession() = repository.stopTerminalSession()
    fun clearTerminal() = repository.clearTerminal()
    fun runThreadShellCommand(commandText: String) = repository.runThreadShellCommand(commandText)
    fun cleanBackgroundTerminals() = repository.cleanBackgroundTerminals()
    fun refreshGitStatus() = repository.refreshGitStatus()
    fun syncThreadGitMetadata() = repository.syncSelectedThreadGitMetadata()
    fun selectGitPath(path: String) = repository.selectGitPath(path)
    fun setGitDiffSource(source: GitDiffSource) = repository.setGitDiffSource(source)
    fun setGitDiffLayout(layout: GitDiffLayout) = repository.setGitDiffLayout(layout)
    fun setGitDiffWrap(wrap: Boolean) = repository.setGitDiffWrap(wrap)
    fun stageGitPath(path: String) = repository.stageGitPath(path)
    fun unstageGitPath(path: String) = repository.unstageGitPath(path)
    fun restoreGitPath(path: String) = repository.restoreGitPath(path)
    fun updateGitCommitMessage(message: String) = repository.updateGitCommitMessage(message)
    fun commitGit(message: String) = repository.commitGit(message)
    fun createWorkspace(name: String) = repository.createWorkspace(name)
    fun selectWorkspace(id: String?) = repository.selectWorkspace(id)
    fun showVisualFixture(name: String) = repository.showVisualFixture(name)
    fun updateBrowserUrl(url: String) = repository.updateBrowserUrl(url)
    fun updateBrowserState(title: String?, url: String, canGoBack: Boolean, canGoForward: Boolean) =
        repository.updateBrowserState(title, url, canGoBack, canGoForward)
    fun updateBrowserAssistantControl(enabled: Boolean) = repository.updateBrowserAssistantControl(enabled)
    fun respondToApproval(prompt: ApprovalPrompt, decision: JsonElement) = repository.respondToApproval(prompt, decision)
    fun respondToUserInput(prompt: UserInputPrompt, answers: Map<String, List<String>>) = repository.respondToUserInput(prompt, answers)

    override fun onCleared() {
        repository.close()
    }
}

internal class MainViewModelFactory(
    private val repository: CodexTabletRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        return MainViewModel(repository) as T
    }
}
