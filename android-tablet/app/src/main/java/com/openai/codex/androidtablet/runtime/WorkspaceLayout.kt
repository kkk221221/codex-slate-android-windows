package com.openai.codex.androidtablet.runtime

import android.content.Context
import com.openai.codex.androidtablet.appearance.sanitizeWorkspaceName
import com.openai.codex.androidtablet.model.WorkspaceInfo
import java.io.File

data class WorkspaceLayout(
    val runtimeRoot: File,
    val codexHome: File,
    val logsDir: File,
    val sqliteDir: File,
    val authDir: File,
    val skillsDir: File,
    val pluginsDir: File,
    val workspacesRoot: File,
) {
    fun ensureCreated() {
        listOf(
            runtimeRoot,
            codexHome,
            logsDir,
            sqliteDir,
            authDir,
            skillsDir,
            pluginsDir,
            workspacesRoot,
        ).forEach { file ->
            if (!file.exists()) {
                file.mkdirs()
            }
        }
    }

    fun listWorkspaces(): List<WorkspaceInfo> = workspacesRoot.listFiles()
        .orEmpty()
        .filter { it.isDirectory }
        .sortedBy { it.name.lowercase() }
        .map { dir ->
            WorkspaceInfo(
                id = dir.name,
                name = dir.name,
                absolutePath = dir.absolutePath,
            )
        }

    fun createWorkspace(name: String): WorkspaceInfo {
        ensureCreated()
        val baseName = sanitizeWorkspaceName(name)
        var candidate = File(workspacesRoot, baseName)
        var suffix = 2
        while (candidate.exists()) {
            candidate = File(workspacesRoot, "$baseName-$suffix")
            suffix += 1
        }
        candidate.mkdirs()
        return WorkspaceInfo(
            id = candidate.name,
            name = candidate.name,
            absolutePath = candidate.absolutePath,
        )
    }

    companion object {
        fun from(context: Context): WorkspaceLayout {
            val runtimeRoot = File(context.filesDir, "codex/runtime")
            return WorkspaceLayout(
                runtimeRoot = runtimeRoot,
                codexHome = File(runtimeRoot, "codex-home"),
                logsDir = File(runtimeRoot, "logs"),
                sqliteDir = File(runtimeRoot, "sqlite"),
                authDir = File(runtimeRoot, "auth"),
                skillsDir = File(runtimeRoot, "skills"),
                pluginsDir = File(runtimeRoot, "plugins"),
                workspacesRoot = File(context.filesDir, "codex/workspaces"),
            )
        }
    }
}
