# TermuxLocalBackend Plan

Date: 2026-04-11

This document defines the boundary for embedding a local Codex runtime on Android. It is deliberately strict: the Android app must not claim a local core runtime unless an Android ABI Codex binary, process lifecycle, health check, endpoint handoff, and terminal path are present and validated.

## Current Decision

- `RemoteAppServerBackend` remains available for external app-server connections.
- `RuntimeBackendRouter` selects the active backend from persisted Settings topology; `LinuxUserspaceBackend` is now the default product runtime backend, and `TermuxLocalBackend` remains the Android-native fallback.
- `CodexTabletRepository` depends on the runtime backend abstraction rather than `CodexAppServerClient`.
- This document records the older minimal runtime adapter path: package Android ABI `codex-app-server` native binaries and manage them with Android `ProcessBuilder`. It is not the complete Linux userspace target; see `linux-userspace-runtime.md` for the product runtime contract.
- Local runtime startup allocates a loopback port, starts the bundled app-server, waits for the loopback TCP listener, then hands the repository the resolved `ws://127.0.0.1:PORT` endpoint.

## Source Evidence

- `D:\github\codex\openai-codex\codex-rs\app-server\README.md:27` states websocket transport is experimental/unsupported.
- `D:\github\codex\openai-codex\codex-rs\app-server\README.md:32` documents `GET /readyz`.
- `D:\github\codex\openai-codex\codex-rs\app-server\README.md:33` documents `GET /healthz`.
- `D:\github\codex\openai-codex\codex-rs\app-server\README.md:40` says loopback websocket listeners such as `ws://127.0.0.1:PORT` are appropriate for localhost workflows.
- `D:\github\codex\openai-codex\codex-rs\exec-server\README.md:75` through `:125` documents `command/exec`, caller-chosen `processId`, PTY mode, async `command/exec/outputDelta`, and `command/exec/exited`.
- `D:\github\codex\openai-codex\codex-rs\exec-server\README.md:127` through `:164` documents `command/exec/write` and `command/exec/terminate`.
- `D:\github\codex\openai-codex\codex-rs\utils\pty\README.md:7` through `:18` documents Rust-side PTY spawning, stdin writer, resize, exit code, and termination APIs.
- A workspace scan found a `third_party/termux-app` source copy in the cleanup backup, but direct vendoring is rejected for the product runtime path: `termux-app/LICENSE.md` is GPLv3-only, README bootstrap notes require a rebuilt package-name-specific bootstrap if the app is forked, and the documented APK/bootstrap footprint is roughly 120-180 MB. The selected route avoids copying Termux app source into the UI module and instead treats the local runtime as a managed native app-server process.
- `cargo tree -p codex-app-server -i v8 --target aarch64-linux-android` traces `v8` through `codex-code-mode -> codex-core/codex-tools -> codex-app-server`, so feature-gating it out would fork core capability and was not used.
- `rusty_v8` v146.4.0 has no Android release asset for `librusty_v8_release_aarch64-linux-android.a.gz`; source builds were used for Android runtime artifacts.
- Built and packaged Android ABI artifacts:
  - `app/src/main/jniLibs/arm64-v8a/libcodex_app_server.so`, source-build SHA256 `8741e73c0625eccb9e76febf26600a8cf674c865aef47ddebaddd67bc8692328`, size `97319040`.
  - `app/src/main/jniLibs/x86_64/libcodex_app_server.so`, source-build SHA256 `035e7c0ab5b3e665bcd018a083da7b9ac2cbe04863d634bba16b56ee8f1f46bd`, size `109053336`.
- APK packaging check: `app/build/outputs/apk/debug/app-debug.apk` contains both `lib/arm64-v8a/libcodex_app_server.so` and `lib/x86_64/libcodex_app_server.so`.
- NDK `llvm-readelf` confirms the arm64 artifact is an `ELF64` `AArch64` shared-object executable entrypoint and only depends on Android system libraries `libz.so`, `libdl.so`, `liblog.so`, `libm.so`, and `libc.so`.
- Emulator smoke on x86_64 launched the bundled app-server from the native library directory, exposed a loopback websocket listener, accepted the Android websocket client, completed `initialize`, and served `command/exec`. The 2026-04-12 post-install, clear-data smoke reached `ws://127.0.0.1:42233` and executed terminal `pwd` with `exit 0`.
- arm64 AVD smoke was attempted with `system-images;android-36.1;google_apis_playstore;arm64-v8a` and `Codex_Arm64_API_36_1`; Android Emulator 36.4.9 on this Windows x86_64 host exits before adb registration with `FATAL | Avd's CPU Architecture 'arm64' is not supported by the QEMU2 emulator on x86_64 host. System image must match the host architecture.` The captured log is `build/runtime-diagnostics/arm64-avd-emulator-stdout.log`.

## App-Private Directory Mapping

`WorkspaceLayout` owns the local runtime directories:

- `files/codex/runtime`
- `files/codex/runtime/codex-home`
- `files/codex/runtime/logs`
- `files/codex/runtime/sqlite`
- `files/codex/runtime/auth`
- `files/codex/runtime/skills`
- `files/codex/runtime/plugins`
- `files/codex/workspaces`

The local `CODEX_HOME` points at `files/codex/runtime/codex-home`. User workspaces stay under `files/codex/workspaces` unless an explicit import/export flow grants another location.

## Implemented Local Runtime Path

1. Integration route: minimal native runtime adapter, not full Termux app source vendoring.
2. Binary packaging: `codex-app-server` is bundled under `app/src/main/jniLibs/<abi>/libcodex_app_server.so` for `arm64-v8a` and `x86_64`. Gradle uses legacy JNI packaging so Android extracts the binary to an executable native library directory.
3. Environment setup: `TermuxLocalBackend` exports `CODEX_HOME`, `HOME`, `TMPDIR`, `RUST_LOG`, cwd, workspace root, logs, sqlite, auth, skills, and plugins directories from `WorkspaceLayout`.
4. Process lifecycle: `TermuxLocalBackend` allocates a loopback port, starts the local process, captures stdout/stderr logs, handles duplicate starts, timeout/health failures, disconnect, and process cleanup.
5. Health checks: `TcpLocalRuntimeHealthProbe` opens a loopback socket to `127.0.0.1:PORT`; app-server transport remains websocket-only.
6. Endpoint handoff: after health succeeds, the backend delegates websocket traffic to `RemoteAppServerBackend` using `ws://127.0.0.1:PORT`; repository visible state now records and persists this resolved local health endpoint.
7. PTY/terminal path: the dedicated Terminal pane exercises repository-owned `command/exec` against the local app-server. Emulator smoke executed `pwd`, returned `exit 0`, printed `/data/data/com.openai.codex.androidtablet/files/codex/workspaces`, and kept the session `exited` when late output arrived so the UI did not send stale resize/write requests. Current evidence is `build/visual-regression/android-current-local-ready.png`, `build/visual-regression/android-current-after-connect.xml`, `build/visual-regression/android-current-terminal-pwd.png`, and `build/visual-regression/android-current-terminal-pwd.xml`; prior final-install evidence remains in the `android-final-*` files.
8. Tests: `TermuxLocalBackendTest` covers missing binary, successful local endpoint handoff, and health failure cleanup. `CodexTabletRepositoryConnectionTest` verifies repository UI state and local-health persistence use the backend-resolved endpoint instead of the persisted remote endpoint. `RuntimeBackendRouterTest` verifies backend selection keeps Remote and TermuxLocal on one runtime abstraction.

## External Runtime Boundaries And Rebuild Risks

- Full Termux source/bootstrap vendoring is intentionally out of scope for the current product runtime path. The available Termux source copy is GPLv3-only, package-name/bootstrap rebuilds are required for a fork, and the native app-server adapter already satisfies the app-private local Codex runtime requirement without pulling Termux UI/service code into the Compose module.
- `rusty_v8` Android release assets remain unavailable for v146.4.0, so rebuilding the bundled binaries depends on the documented source-build route rather than a simple crate asset download.
- `command/exec` uses app-server's response and `outputDelta` path; upstream app-server v2 still has no separate `command/exec/exited` notification, so Android infers exit from command responses.
- Emulator smoke covered x86_64 local startup and terminal `pwd`; arm64 packaging and ELF dependency checks are complete, but runtime smoke now requires a physical arm64 Android device or an arm64 host capable of running an arm64 Android Emulator image. The current Windows x86_64 host cannot boot an arm64 AVD under QEMU2.
