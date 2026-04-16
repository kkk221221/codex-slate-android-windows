package com.openai.codex.androidtablet.runtime

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.net.InetSocketAddress
import java.net.Socket

internal interface LocalRuntimeHealthProbe {
    suspend fun awaitReady(
        port: Int,
        timeoutMs: Long,
    ): Boolean
}

internal class TcpLocalRuntimeHealthProbe : LocalRuntimeHealthProbe {
    override suspend fun awaitReady(
        port: Int,
        timeoutMs: Long,
    ): Boolean {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (isReady(port)) {
                return true
            }
            delay(150)
        }
        return false
    }

    private suspend fun isReady(port: Int): Boolean = withContext(Dispatchers.IO) {
        val socket = Socket()
        try {
            socket.connect(InetSocketAddress("127.0.0.1", port), 500)
            true
        } catch (_: Exception) {
            false
        } finally {
            socket.close()
        }
    }
}
