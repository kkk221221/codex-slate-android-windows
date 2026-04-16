package com.openai.codex.androidtablet.runtime

import android.content.res.AssetManager
import android.os.Build
import android.system.Os
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.InputStream
import java.util.Properties
import java.util.zip.GZIPInputStream

internal data class LinuxUserspaceRuntime(
    val prootFile: File,
    val args: List<String>,
    val terminalBaseArgs: List<String> = emptyList(),
    val env: Map<String, String>,
    val cwd: File,
    val defaultWorkingDirectory: String = "/workspaces",
    val summary: String,
)

internal interface LinuxUserspaceRuntimeProvisioner {
    val disabledReason: String?

    suspend fun prepare(
        workspaceLayout: WorkspaceLayout,
        localEndpoint: String,
    ): LinuxUserspaceRuntime
}

internal class AndroidAssetLinuxUserspaceRuntimeProvisioner(
    private val assetManager: AssetManager,
    private val nativeLibraryDir: File? = null,
    private val abi: String = Build.SUPPORTED_ABIS.firstOrNull().orEmpty(),
) : LinuxUserspaceRuntimeProvisioner {
    override val disabledReason: String?
        get() = if (assetExists("linux-runtime/$abi/manifest.properties")) {
            null
        } else {
            "Requires bundled assets at assets/linux-runtime/$abi/manifest.properties with proot, proot loader dependencies, and rootfs.tar.gz."
        }

    override suspend fun prepare(
        workspaceLayout: WorkspaceLayout,
        localEndpoint: String,
    ): LinuxUserspaceRuntime = withContext(Dispatchers.IO) {
        if (abi.isBlank()) {
            error("Android did not report a supported ABI for Linux userspace runtime.")
        }
        val assetRoot = "linux-runtime/$abi"
        val manifest = loadManifest(assetRoot)
        val version = manifest.getProperty("version")?.trim().orEmpty().ifBlank {
            error("$assetRoot/manifest.properties must define version.")
        }
        val rootfsAsset = manifest.getProperty("rootfs")?.trim().orEmpty().ifBlank {
            error("$assetRoot/manifest.properties must define rootfs.")
        }
        val prootAsset = manifest.getProperty("proot")?.trim().orEmpty().ifBlank {
            error("$assetRoot/manifest.properties must define proot.")
        }
        val prootNativeLibrary = manifest.getProperty("prootNativeLibrary")?.trim().orEmpty().ifBlank { null }
        val prootLoaderAsset = manifest.getProperty("prootLoader")?.trim().orEmpty().ifBlank { null }
        val prootLoaderNativeLibrary = manifest.getProperty("prootLoaderNativeLibrary")?.trim().orEmpty().ifBlank { null }
        val prootLoader32Asset = manifest.getProperty("prootLoader32")?.trim().orEmpty().ifBlank { null }
        val prootLoader32NativeLibrary = manifest.getProperty("prootLoader32NativeLibrary")?.trim().orEmpty().ifBlank { null }
        val prootLibraryAssets = manifest.getProperty("prootLibraries")
            ?.split(',')
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
            .orEmpty()
        val prootNativeLibraryAssets = manifest.getProperty("prootLibrariesNative")
            ?.split(',')
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
            .orEmpty()
        val appServerPath = manifest.getProperty("appServerPath")?.trim().orEmpty().ifBlank {
            "/usr/local/bin/codex-app-server"
        }

        val installRoot = File(workspaceLayout.runtimeRoot, "linux-userspace/$abi")
        val nativeProotFile = prootNativeLibrary?.let { nativeRuntimeFile(it, "proot") }
        val nativeProotLoaderFile = prootLoaderNativeLibrary?.let { nativeRuntimeFile(it, "proot loader") }
        val nativeProotLoader32File = prootLoader32NativeLibrary?.let { nativeRuntimeFile(it, "32-bit proot loader") }
        val nativeProotLibraryFiles = prootNativeLibraryAssets.map { nativeRuntimeFile(it, "proot library") }
        val versionFile = File(installRoot, ".version")
        val rootfsDir = File(installRoot, "rootfs")
        val prootFile = File(installRoot, "bin/proot")
        val prootLibDir = File(installRoot, "lib")
        val prootLibExecDir = File(installRoot, "libexec/proot")
        val prootLoaderFile = prootLoaderAsset?.let { File(prootLibExecDir, it.substringAfterLast('/')) }
        val prootLoader32File = prootLoader32Asset?.let { File(prootLibExecDir, it.substringAfterLast('/')) }
        val prootLibraryFiles = prootLibraryAssets.map { File(prootLibDir, it.substringAfterLast('/')) }
        val appServerFile = File(rootfsDir, appServerPath.trimStart('/'))
        val shouldCopyProot = nativeProotFile == null
        val shouldCopyProotLoader = prootLoaderFile != null && nativeProotLoaderFile == null
        val shouldCopyProotLoader32 = prootLoader32File != null && nativeProotLoader32File == null
        val shouldCopyProotLibraries = nativeProotLibraryFiles.isEmpty()
        val installComplete = versionFile.readTextIfExists() == version &&
            rootfsDir.isDirectory &&
            (!shouldCopyProot || prootFile.isFile) &&
            (!shouldCopyProotLoader || prootLoaderFile.isFile) &&
            (!shouldCopyProotLoader32 || prootLoader32File.isFile) &&
            (!shouldCopyProotLibraries || prootLibraryFiles.all { it.isFile }) &&
            appServerFile.isFile
        if (!installComplete) {
            installRoot.deleteRecursively()
            installRoot.mkdirs()
            extractRootfs(
                assetPath = "$assetRoot/$rootfsAsset",
                destination = rootfsDir,
            )
            if (shouldCopyProot) {
                copyExecutableAsset(
                    assetPath = "$assetRoot/$prootAsset",
                    destination = prootFile,
                )
            }
            if (shouldCopyProotLoader) {
                prootLoaderAsset?.let { asset ->
                    copyExecutableAsset(
                        assetPath = "$assetRoot/$asset",
                        destination = requireNotNull(prootLoaderFile),
                    )
                }
            }
            if (shouldCopyProotLoader32) {
                prootLoader32Asset?.let { asset ->
                    copyExecutableAsset(
                        assetPath = "$assetRoot/$asset",
                        destination = requireNotNull(prootLoader32File),
                    )
                }
            }
            if (shouldCopyProotLibraries) {
                prootLibraryAssets.zip(prootLibraryFiles).forEach { (asset, destination) ->
                    copyAsset(
                        assetPath = "$assetRoot/$asset",
                        destination = destination,
                    )
                }
            }
            versionFile.writeText(version)
        }

        if (!rootfsDir.isDirectory) {
            error("Linux userspace rootfs is not installed: ${rootfsDir.absolutePath}")
        }
        val runtimeProotFile = nativeProotFile ?: prootFile
        val runtimeProotLoaderFile = nativeProotLoaderFile ?: prootLoaderFile
        val runtimeProotLoader32File = nativeProotLoader32File ?: prootLoader32File
        val runtimeProotLibraryFiles = nativeProotLibraryFiles.ifEmpty { prootLibraryFiles }
        if (!runtimeProotFile.canExecute() && !runtimeProotFile.setExecutable(true)) {
            error("Linux userspace proot is not executable: ${runtimeProotFile.absolutePath}")
        }
        if (!appServerFile.exists()) {
            error("Linux userspace codex app-server is missing inside rootfs: $appServerPath")
        }
        if (!appServerFile.canExecute()) {
            appServerFile.setExecutable(true)
        }

        workspaceLayout.codexHome.mkdirs()
        File(workspaceLayout.codexHome, "config.toml").apply {
            if (!exists()) writeText("")
        }
        File(rootfsDir, "etc/codex").also { it.mkdirs() }.let { codexEtcDir ->
            listOf("config.toml", "requirements.toml", "managed_config.toml").forEach { name ->
                File(codexEtcDir, name).apply {
                    if (!exists()) writeText("")
                }
            }
        }
        val tmpDir = File(workspaceLayout.runtimeRoot, "linux-tmp").also { it.mkdirs() }
        val runtimeEnv = buildMap {
            put("CODEX_HOME", "/codex-home")
            put("HOME", "/root")
            put("PWD", "/workspaces")
            put("TMPDIR", "/tmp")
            put("RUST_LOG", "info")
            put("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin")
            put("CODEX_ANDROID_PROOT_STD_PROCESS", "1")
            put("PROOT_TMP_DIR", tmpDir.absolutePath)
            put("PROOT_NO_SECCOMP", "1")
            val libraryDirs = runtimeProotLibraryFiles
                .mapNotNull { it.parentFile?.absolutePath }
                .distinct()
            if (libraryDirs.isNotEmpty()) {
                put("LD_LIBRARY_PATH", libraryDirs.joinToString(":"))
            }
            runtimeProotLoaderFile?.let { put("PROOT_LOADER", it.absolutePath) }
            runtimeProotLoader32File?.let { put("PROOT_LOADER_32", it.absolutePath) }
        }
        LinuxUserspaceRuntime(
            prootFile = runtimeProotFile,
            terminalBaseArgs = buildList {
                add("-0")
                add("-r")
                add(rootfsDir.absolutePath)
                add("-b")
                add("${workspaceLayout.workspacesRoot.absolutePath}:/workspaces")
                add("-b")
                add("${workspaceLayout.codexHome.absolutePath}:/codex-home")
                add("-b")
                add("${tmpDir.absolutePath}:/tmp")
                add("-b")
                add("/proc:/proc")
                add("-b")
                add("/dev:/dev")
            },
            args = buildList {
                addAll(
                    buildList {
                        add("-0")
                        add("-r")
                        add(rootfsDir.absolutePath)
                        add("-b")
                        add("${workspaceLayout.workspacesRoot.absolutePath}:/workspaces")
                        add("-b")
                        add("${workspaceLayout.codexHome.absolutePath}:/codex-home")
                        add("-b")
                        add("${tmpDir.absolutePath}:/tmp")
                        add("-b")
                        add("/proc:/proc")
                        add("-b")
                        add("/dev:/dev")
                    },
                )
                add("-w")
                add("/workspaces")
                add(appServerPath)
                add("--listen")
                add(localEndpoint)
            },
            env = runtimeEnv,
            cwd = workspaceLayout.workspacesRoot,
            defaultWorkingDirectory = "/workspaces",
            summary = "Codex app-server is running inside proot Linux userspace ($abi, version $version).",
        )
    }

    private fun loadManifest(assetRoot: String): Properties {
        val properties = Properties()
        openAsset("$assetRoot/manifest.properties").use { input ->
            properties.load(input)
        }
        return properties
    }

    private fun nativeRuntimeFile(
        fileName: String,
        label: String,
    ): File {
        val directory = nativeLibraryDir ?: error("Linux userspace manifest declares native $label $fileName but no native library directory is available.")
        val file = File(directory, fileName)
        if (!file.isFile) {
            error("Linux userspace native $label is missing: ${file.absolutePath}")
        }
        return file
    }

    private fun copyExecutableAsset(assetPath: String, destination: File) {
        copyAsset(assetPath, destination)
        if (!destination.setExecutable(true)) {
            error("Failed to mark executable asset as executable: ${destination.absolutePath}")
        }
    }

    private fun copyAsset(assetPath: String, destination: File) {
        destination.parentFile?.mkdirs()
        openAsset(assetPath).use { input ->
            destination.outputStream().use { output -> input.copyTo(output) }
        }
    }

    private fun extractRootfs(assetPath: String, destination: File) {
        destination.mkdirs()
        GZIPInputStream(openAsset(assetPath).buffered()).use { input ->
            TarArchive(input).extractTo(destination)
        }
    }

    private fun openAsset(path: String): InputStream =
        runCatching { assetManager.open(path) }.getOrElse {
            error("Missing Linux userspace asset: $path")
        }

    private fun assetExists(path: String): Boolean =
        runCatching {
            assetManager.open(path).use { }
        }.isSuccess
}

private class TarArchive(
    private val input: InputStream,
) {
    fun extractTo(destination: File) {
        val header = ByteArray(TAR_BLOCK_SIZE)
        while (true) {
            readFullyOrEnd(header) ?: return
            if (header.all { it == 0.toByte() }) return
            val name = header.string(0, 100)
            if (name.isBlank()) return
            val prefix = header.string(345, 155)
            val relativePath = listOf(prefix, name).filter { it.isNotBlank() }.joinToString("/")
            val size = header.octalLong(124, 12)
            val type = header[156].toInt().toChar()
            val target = safeTarTarget(destination, relativePath)

            when (type) {
                '5' -> target.mkdirs()
                '0', '\u0000' -> {
                    target.parentFile?.mkdirs()
                    target.outputStream().use { output -> copyEntryTo(output, size) }
                    val mode = header.octalLong(100, 8)
                    if ((mode and 0b001_001_001L) != 0L) {
                        target.setExecutable(true)
                    }
                }
                '2' -> {
                    val linkName = header.string(157, 100)
                    target.parentFile?.mkdirs()
                    if (target.exists()) {
                        target.delete()
                    }
                    Os.symlink(linkName, target.absolutePath)
                    skipEntry(size)
                }
                '1' -> {
                    val linkName = header.string(157, 100)
                    val linkTarget = safeTarTarget(destination, linkName)
                    target.parentFile?.mkdirs()
                    if (target.exists()) {
                        target.delete()
                    }
                    runCatching {
                        Os.link(linkTarget.absolutePath, target.absolutePath)
                    }.getOrElse {
                        copyHardLinkTarget(linkTarget, target, relativePath)
                    }
                    skipEntry(size)
                }
                else -> skipEntry(size)
            }
            skipPadding(size)
        }
    }

    private fun readFullyOrEnd(buffer: ByteArray): Boolean? {
        var offset = 0
        while (offset < buffer.size) {
            val read = input.read(buffer, offset, buffer.size - offset)
            if (read < 0) {
                return if (offset == 0) null else error("Truncated tar archive header.")
            }
            offset += read
        }
        return true
    }

    private fun copyEntryTo(output: java.io.OutputStream, size: Long) {
        var remaining = size
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (remaining > 0) {
            val read = input.read(buffer, 0, minOf(buffer.size.toLong(), remaining).toInt())
            if (read < 0) error("Truncated tar archive entry.")
            output.write(buffer, 0, read)
            remaining -= read
        }
    }

    private fun skipEntry(size: Long) {
        var remaining = size
        while (remaining > 0) {
            val skipped = input.skip(remaining)
            if (skipped <= 0) {
                if (input.read() < 0) error("Truncated tar archive entry.")
                remaining -= 1
            } else {
                remaining -= skipped
            }
        }
    }

    private fun copyHardLinkTarget(
        linkTarget: File,
        target: File,
        relativePath: String,
    ) {
        if (!linkTarget.isFile) {
            error("Unsafe or missing tar hardlink target for $relativePath: ${linkTarget.absolutePath}")
        }
        linkTarget.inputStream().use { input ->
            target.outputStream().use { output -> input.copyTo(output) }
        }
        if (linkTarget.canExecute()) {
            target.setExecutable(true)
        }
    }

    private fun skipPadding(size: Long) {
        val padding = (TAR_BLOCK_SIZE - (size % TAR_BLOCK_SIZE)) % TAR_BLOCK_SIZE
        if (padding > 0) {
            skipEntry(padding)
        }
    }

    private fun ByteArray.string(offset: Int, length: Int): String =
        copyOfRange(offset, offset + length)
            .takeWhile { it != 0.toByte() }
            .toByteArray()
            .toString(Charsets.UTF_8)
            .trim()

    private fun ByteArray.octalLong(offset: Int, length: Int): Long =
        string(offset, length).trim().ifBlank { "0" }.toLong(radix = 8)

    private fun safeTarTarget(destination: File, relativePath: String): File {
        val target = File(destination, relativePath).canonicalFile
        val root = destination.canonicalFile
        if (target == root || target.path.startsWith(root.path + File.separator)) {
            return target
        }
        error("Unsafe tar entry escapes Linux userspace rootfs: $relativePath")
    }

    private companion object {
        const val TAR_BLOCK_SIZE = 512
    }
}

private fun File.readTextIfExists(): String? =
    if (isFile) readText() else null
