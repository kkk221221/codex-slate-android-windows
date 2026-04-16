package com.openai.codex.androidtablet.runtime

import com.openai.codex.androidtablet.model.TerminalStream

internal data class InteractiveTerminalInfo(
    val processId: String,
    val cwd: String? = null,
    val tty: Boolean = false,
    val rows: Int = 24,
    val cols: Int = 80,
    val source: String = "interactive/local-shell",
)

internal sealed interface InteractiveTerminalEvent {
    val processId: String

    data class Output(
        override val processId: String,
        val stream: TerminalStream,
        val text: String,
    ) : InteractiveTerminalEvent

    data class Exited(
        override val processId: String,
        val exitCode: Int,
    ) : InteractiveTerminalEvent

    data class Failed(
        override val processId: String,
        val message: String,
    ) : InteractiveTerminalEvent
}

internal interface InteractiveTerminalSession {
    val info: InteractiveTerminalInfo

    suspend fun write(input: String)

    suspend fun resize(
        rows: Int,
        cols: Int,
    ) = Unit

    fun terminate()
}
