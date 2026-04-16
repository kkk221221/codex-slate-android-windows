package com.openai.codex.androidtablet.runtime

import java.io.File

internal interface LocalRuntimeProcess {
    val isAlive: Boolean

    fun destroy()
}

internal interface LocalRuntimeProcessFactory {
    fun start(
        binaryFile: File,
        args: List<String>,
        env: Map<String, String>,
        cwd: File,
        stdoutLog: File,
        stderrLog: File,
    ): LocalRuntimeProcess
}

internal class ProcessBuilderLocalRuntimeProcessFactory : LocalRuntimeProcessFactory {
    override fun start(
        binaryFile: File,
        args: List<String>,
        env: Map<String, String>,
        cwd: File,
        stdoutLog: File,
        stderrLog: File,
    ): LocalRuntimeProcess {
        stdoutLog.parentFile?.mkdirs()
        stderrLog.parentFile?.mkdirs()
        val process = ProcessBuilder(listOf(binaryFile.absolutePath) + args)
            .directory(cwd)
            .redirectOutput(ProcessBuilder.Redirect.appendTo(stdoutLog))
            .redirectError(ProcessBuilder.Redirect.appendTo(stderrLog))
            .also { builder ->
                builder.environment().putAll(env)
            }
            .start()
        return ProcessLocalRuntimeProcess(process)
    }
}

private class ProcessLocalRuntimeProcess(
    private val process: Process,
) : LocalRuntimeProcess {
    override val isAlive: Boolean
        get() = process.isAlive

    override fun destroy() {
        process.destroy()
        if (process.isAlive) {
            process.destroyForcibly()
        }
    }
}
