# Codex Android Tablet

Native Android tablet client for Codex, implemented with Kotlin + Jetpack Compose.

Local toolchain assumptions on this workstation:
- Android Studio: `D:\app\Android`
- JBR: `D:\app\Android\jbr`
- Android SDK: `D:\app\Androiddata`

Architecture notes:
- See `docs/architecture.md` for the runtime boundary, storage layout, app-server protocol wiring, Appearance persistence model, WebView host boundary, and remaining technical debt.
- The current product runtime target is `LinuxUserspace`: Android starts `codex app-server` inside a bundled proot Linux rootfs, then talks to it over websocket JSON-RPC. `TermuxLocal` remains an Android-native app-server fallback and `RemoteAppServer` remains available for external endpoints.
- The project keeps Android as an independent native product line. It does not reuse the Electron renderer as its UI shell.

Implemented first product-line slice:
- Compose tablet shell with sidebar, session workspace, and right pane.
- Websocket initialize/request/notification/server-request chain.
- Main workflow: thread list, transcript, composer, `thread/start`, `thread/resume`, `turn/start`, `turn/interrupt`.
- Approval prompts and `request_user_input`.
- Account, model/config, workspace, connection, and Appearance settings.
- App-private workspace directory model.
- Android-native WebView right pane.

Known remaining work:
- x86_64 Linux runtime assets are bundled under `assets/linux-runtime/x86_64` plus native-library executable payloads in `jniLibs/x86_64`: `manifest.properties`, proot/loader/libtalloc, and a Debian rootfs archive containing Linux `codex-app-server`. arm64 runtime assets still require an arm64 build/smoke path.
- Browser DOM automation remains an upstream/protocol boundary; the Android WebView host only advertises its safe dynamic-tool subset.
- Realtime microphone and Android automations manager remain disabled until there is a complete upstream runtime path.
