package com.openai.codex.androidtablet.app

import android.app.Application
import com.openai.codex.androidtablet.data.CodexTabletRepository
import com.openai.codex.androidtablet.data.LocalPreferencesRepository
import com.openai.codex.androidtablet.model.RuntimeTopology
import com.openai.codex.androidtablet.runtime.AndroidAssetLinuxUserspaceRuntimeProvisioner
import com.openai.codex.androidtablet.runtime.LinuxUserspaceBackend
import com.openai.codex.androidtablet.runtime.RemoteAppServerBackend
import com.openai.codex.androidtablet.runtime.RuntimeBackendRouter
import com.openai.codex.androidtablet.runtime.TermuxLocalBackend
import com.openai.codex.androidtablet.runtime.WorkspaceLayout
import java.io.File

class CodexTabletApplication : Application() {
    internal lateinit var repository: CodexTabletRepository
        private set

    override fun onCreate() {
        super.onCreate()
        val workspaceLayout = WorkspaceLayout.from(this)
        repository = CodexTabletRepository(
            preferencesRepository = LocalPreferencesRepository(this),
            workspaceLayout = workspaceLayout,
            client = RuntimeBackendRouter(
                initialTopology = RuntimeTopology.LinuxUserspace,
                backends = mapOf(
                    RuntimeTopology.RemoteAppServer to RemoteAppServerBackend(),
                    RuntimeTopology.LinuxUserspace to LinuxUserspaceBackend(
                        workspaceLayout = workspaceLayout,
                        provisioner = AndroidAssetLinuxUserspaceRuntimeProvisioner(
                            assetManager = assets,
                            nativeLibraryDir = File(applicationInfo.nativeLibraryDir),
                        ),
                    ),
                    RuntimeTopology.TermuxLocal to TermuxLocalBackend(
                        workspaceLayout = workspaceLayout,
                        binaryFile = File(applicationInfo.nativeLibraryDir, "libcodex_app_server.so"),
                    ),
                ),
            ),
            fileSystemRpcEnabled = false,
            autoConnectOnStartup = true,
        )
    }
}
