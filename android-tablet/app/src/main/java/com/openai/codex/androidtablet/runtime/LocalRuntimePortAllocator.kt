package com.openai.codex.androidtablet.runtime

import java.net.InetAddress
import java.net.ServerSocket

internal interface LocalRuntimePortAllocator {
    fun allocate(): Int
}

internal class LoopbackPortAllocator : LocalRuntimePortAllocator {
    override fun allocate(): Int =
        ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { socket ->
            socket.localPort
        }
}
