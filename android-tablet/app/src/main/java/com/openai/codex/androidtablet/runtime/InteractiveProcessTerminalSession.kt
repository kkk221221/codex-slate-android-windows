package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.model.TerminalStream
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal class InteractiveProcessTerminalSession private constructor(
    override val info: InteractiveTerminalInfo,
    private val process: Process,
    private val scope: CoroutineScope,
    private val stdoutLogFile: File,
    private val stderrLogFile: File,
    private val onEvent: (InteractiveTerminalEvent) -> Unit,
) : InteractiveTerminalSession {
    private val closed = AtomicBoolean(false)

    init {
        scope.launch(Dispatchers.IO) {
            pump(
                source = process.inputStream,
                logFile = stdoutLogFile,
                stream = TerminalStream.Stdout,
            )
        }
        scope.launch(Dispatchers.IO) {
            pump(
                source = process.errorStream,
                logFile = stderrLogFile,
                stream = TerminalStream.Stderr,
            )
        }
        scope.launch(Dispatchers.IO) {
            runCatching {
                process.waitFor()
            }.onSuccess { exitCode ->
                onEvent(InteractiveTerminalEvent.Exited(info.processId, exitCode))
                scope.cancel()
            }.onFailure { throwable ->
                if (!closed.get()) {
                    onEvent(
                        InteractiveTerminalEvent.Failed(
                            processId = info.processId,
                            message = throwable.message ?: throwable::class.java.simpleName,
                        ),
                    )
                }
                scope.cancel()
            }
        }
    }

    override suspend fun write(input: String) {
        withContext(Dispatchers.IO) {
            process.outputStream.write(input.toByteArray(StandardCharsets.UTF_8))
            process.outputStream.flush()
        }
    }

    override fun terminate() {
        if (!closed.compareAndSet(false, true)) {
            return
        }
        runCatching { process.outputStream.close() }
        process.destroy()
        if (process.isAlive) {
            process.destroyForcibly()
        }
    }

    private suspend fun pump(
        source: java.io.InputStream,
        logFile: File,
        stream: TerminalStream,
    ) {
        logFile.parentFile?.mkdirs()
        logFile.outputStream().bufferedWriter(StandardCharsets.UTF_8).use { log ->
            source.bufferedReader(StandardCharsets.UTF_8).use { reader ->
                val buffer = CharArray(DEFAULT_BUFFER_SIZE)
                while (true) {
                    val read = reader.read(buffer)
                    if (read < 0) {
                        break
                    }
                    val text = String(buffer, 0, read).stripTerminalControlSequences()
                    if (text.isEmpty()) {
                        continue
                    }
                    log.write(text)
                    log.flush()
                    onEvent(InteractiveTerminalEvent.Output(info.processId, stream, text))
                }
            }
        }
    }

    companion object {
        fun start(
            binaryFile: File,
            args: List<String>,
            env: Map<String, String>,
            cwd: File,
            stdoutLog: File,
            stderrLog: File,
            processId: String = "android-terminal-${UUID.randomUUID()}",
            displayCwd: String? = null,
            tty: Boolean = false,
            rows: Int = 24,
            cols: Int = 80,
            source: String = "interactive/local-shell",
            onEvent: (InteractiveTerminalEvent) -> Unit,
        ): InteractiveProcessTerminalSession {
            val process = ProcessBuilder(listOf(binaryFile.absolutePath) + args)
                .directory(cwd)
                .redirectInput(ProcessBuilder.Redirect.PIPE)
                .redirectOutput(ProcessBuilder.Redirect.PIPE)
                .redirectError(ProcessBuilder.Redirect.PIPE)
                .also { builder ->
                    builder.environment().putAll(env)
                }
                .start()
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
            return InteractiveProcessTerminalSession(
                info = InteractiveTerminalInfo(
                    processId = processId,
                    cwd = displayCwd,
                    tty = tty,
                    rows = rows,
                    cols = cols,
                    source = source,
                ),
                process = process,
                scope = scope,
                stdoutLogFile = stdoutLog,
                stderrLogFile = stderrLog,
                onEvent = onEvent,
            )
        }
    }
}

private fun String.stripTerminalControlSequences(): String =
    replace(ANSI_CSI_SEQUENCE, "")
        .replace(ANSI_OSC_SEQUENCE, "")

private val ANSI_CSI_SEQUENCE = Regex("""\u001B\[[0-?]*[ -/]*[@-~]""")
private val ANSI_OSC_SEQUENCE = Regex("""\u001B\][^\u0007]*(?:\u0007|\u001B\\)""")
