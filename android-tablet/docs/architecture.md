# Codex Android Tablet Architecture

This Android project is a native tablet product line, not a port of the Electron renderer. It follows the latest upstream `openai-codex` app-server protocol and keeps the desktop client untouched.

## Decisions

- UI stack: Kotlin + Jetpack Compose + Material 3 primitives, with a tablet-first three-pane shell.
- Core connection: one business protocol path, `Android UI -> runtime backend -> codex app-server -> codex core`, over websocket JSON-RPC.
- Current product runtime topology: `LinuxUserspace`, with `TermuxLocalBackend` retained as an Android-native fallback and `RemoteAppServerBackend` still available for external app-server workflows.
- Linux runtime topology: `LinuxUserspaceBackend` installs ABI-specific `assets/linux-runtime/<abi>/manifest.properties` and the rootfs archive into app-private storage, prefers native-library proot/loader/libtalloc payloads from `jniLibs/<abi>` when declared, starts `codex-app-server` inside the Linux rootfs, waits for the loopback TCP listener, and hands the repository a resolved `ws://127.0.0.1:PORT` endpoint.
- Browser host: native Android `WebView`, not a React/Electron pane.
- Appearance: app-owned persisted state, applied at the Compose root via a single `CodexAppearanceTheme`.

The runtime still keeps the same websocket JSON-RPC boundary used by desktop. Android now owns the process lifecycle for the local app-server, but repository/UI code continues to talk only to `CodexRuntimeBackend`; this avoids creating a second protocol path.

## Runtime Backend Boundary

The repository now depends on `CodexRuntimeBackend`, not on the raw websocket client:

- `RemoteAppServerBackend` wraps `CodexAppServerClient` and remains available for remote endpoints.
- `LinuxUserspaceBackend` creates the app-private runtime directory layout, provisions the Linux userspace assets, starts the rootfs app-server through proot, captures stdout/stderr logs, checks readiness, and delegates websocket traffic to the same app-server client path.
- `TermuxLocalBackend` remains available as the older Android-native app-server fallback; it is not the full Linux target.
- `RuntimeBackendRouter` owns the active backend choice and lets Settings persistently switch between `LinuxUserspace`, `TermuxLocal`, and `RemoteAppServer` without Compose starting processes or bypassing the backend abstraction.
- `CodexTabletRepository` consumes backend `connectionState`, inbound notifications/server requests, JSON-RPC requests, notifications, and responses through the backend interface.
- Runtime topology, local runtime config summary, and last local runtime health are persisted through `LocalPreferencesRepository` so the Connection/General settings domain can show and switch the active backend state without starting processes from Compose.

The Linux userspace runtime contract is tracked in `D:\github\codex\codex-full\android-tablet\docs\linux-userspace-runtime.md`. The previous Termux/native runtime execution record remains in `D:\github\codex\codex-full\android-tablet\docs\termux-local-backend-plan.md` as fallback history.

## App-Server Wiring

`CodexAppServerClient` owns the websocket and JSON-RPC frame handling inside `RemoteAppServerBackend`:

- `initialize` request with Android client metadata and experimental API capability.
- `initialized` notification without params, matching upstream v2 protocol shape.
- JSON-RPC request/response correlation by id.
- Server notification fan-out.
- Server request fan-out for approval and user-input flows.
- Reconnect/error state surfaced to the repository.

Android network security explicitly permits cleartext traffic because upstream app-server currently exposes a local `ws://` endpoint rather than `wss://`. The default emulator endpoint is `ws://10.0.2.2:8765`, which maps Android emulator traffic to host `127.0.0.1:8765`.

`CodexTabletRepository` is the only high-level state owner that calls protocol methods. UI components do not build JSON-RPC payloads directly.

Implemented request path:

- `thread/list`
- `thread/start`
- `thread/start.dynamicTools` for the Android-owned `embedded_browser` safe browser-host tool subset
- `thread/resume`
- `thread/read`
- `thread/loaded/list`
- `thread/unsubscribe`
- `thread/name/set`
- `turn/start`
- `turn/interrupt`
- `account/read`
- `account/login/start`
- `account/logout`
- `account/rateLimits/read`
- `model/list`
- `config/read`
- `mcpServerStatus/list`
- `skills/list`
- plugin management is intentionally represented as a disabled boundary in Android until the packaged app-server exposes `plugin/list`, `plugin/read`, `plugin/install`, and `plugin/uninstall`; the Android UI does not render marketplace/install controls for this unavailable surface
- `app/list`
- `mcpServer/oauth/login`, `mcpServer/resource/read`, and `config/mcpServer/reload`
- `fs/readFile`, `fs/writeFile`, `fs/readDirectory`, `fs/getMetadata`, `fs/createDirectory`, `fs/remove`, `fs/copy`, `fs/watch`, and `fs/unwatch`
- `fuzzyFileSearch`, `fuzzyFileSearch/sessionStart`, `fuzzyFileSearch/sessionUpdate`, and `fuzzyFileSearch/sessionStop` for repository-owned composer file mention lookup
- `command/exec` for Git status, diff, stage, unstage, restore, and the dedicated repository-owned Terminal right pane
- terminal stdin, resize, and terminate controls are not rendered because this packaged app-server protocol build does not expose `command/exec/write`, `command/exec/resize`, or `command/exec/terminate`
- `thread/shellCommand` and experimental `thread/backgroundTerminals/clean` from the dedicated Terminal right pane controls

Implemented server request path:

- `item/commandExecution/requestApproval`
- `item/fileChange/requestApproval`
- `item/permissions/requestApproval`
- `item/tool/requestUserInput`
- `item/tool/call` for a repository-owned safe allowlist: `embedded_browser` state/navigation/external handoff/control mode, `browser_get_state`, `browser_navigate`, and harmless echo/openExternal helpers. Arbitrary command execution and DOM automation remain disabled.

Implemented notification path:

- `turn/diff/updated`
- `mcpServer/startupStatus/updated`
- `mcpServer/oauthLogin/completed`
- `skills/changed`
- `app/list/updated`
- `fs/changed`
- `fuzzyFileSearch/sessionUpdated` and `fuzzyFileSearch/sessionCompleted`

`account/chatgptAuthTokens/refresh` is treated as `n/a` for Android-owned login because the Android client uses app-server-owned browser/device-code login flows and does not supply external `chatgptAuthTokens`. If a remote app-server unexpectedly sends that server request, the repository returns a recoverable re-login error rather than minting tokens through a second Android auth pipeline.

## State Model

`TabletAppState` is the single renderer state tree for the Android client. It contains:

- connection status and endpoint
- thread list and selected thread
- transcript entries and active turn id
- approvals
- pending `request_user_input`
- account and rate-limit summary
- model/config summary
- workspace layout
- browser pane state
- browser automation capability state
- Git status/diff state
- terminal session state for standalone `command/exec` process id, tty sizing, stdout/stderr stream buffer, exit code, and control errors
- MCP server/tool/resource/auth status
- Skills registry state
- app registry state from `app/list`
- structured composer attachments for upstream `text/image/localImage/skill/mention` input payloads
- settings and Appearance draft/saved state

This intentionally avoids a second renderer-local appearance or session pipeline.

## UI File Boundaries

The Compose UI is split by product surface rather than keeping every host surface inside `CodexTabletScreen.kt`:

- `CodexTabletScreen.kt`: root tablet layout, top-level session/settings switch, and left/main/right pane composition.
- `CodexSidebar.kt`: Windows-like navigation, context pane entries, project list, and thread rows.
- `CodexSession.kt`: session page composition and shared workspace caption helper.
- `CodexSessionToolbar.kt`: host toolbar and runtime status strip.
- `CodexTranscript.kt`: transcript, turn grouping, new-thread landing, suggestion cards, role bubbles, and markdown/code rendering.
- `CodexRuntimeCards.kt`: approval cards and request_user_input cards.
- `CodexComposer.kt`: command composer and composer controls.
- `CodexRightPanes.kt`: browser and Git/diff right panes.
- `CodexSettingsScreen.kt`: full settings page shell, settings navigation rail, and settings domain dispatcher.
- `CodexAppearanceSettings.kt`: Appearance domain, preview, palette, typography, contrast, and translucency controls.
- `CodexSettingsDomains.kt`: General, Connection, Account, Models, Workspace, Git, Skills, MCP, and reserved host-domain surfaces.
- `CodexMarkdown.kt`: Android-native markdown blocks for transcript content, tool trace, fenced code, and diff-like output.
- `CodexPopover.kt`: shared anchored popover primitive used by the composer mode/model/permission controls.
- `CodexIcon.kt`: centralized icon mapping so feature files do not directly scatter icon-set choices.
- `CodexPrimitives.kt`: shared native Compose primitives such as cards, pills, toolbar buttons, settings rows, code blocks, and diff rows.

This split keeps one ViewModel/repository/state pipeline. It does not introduce a second UI protocol path; debug visual fixtures still enter through repository state and are limited to debug builds.

## Persistence

Persistent app preferences live in Android DataStore through `LocalPreferencesRepository`:

- app-server endpoint
- runtime topology
- local runtime config summary
- local runtime last health status
- saved Appearance settings
- selected workspace id

The workspace directory model is app-private and created by `WorkspaceLayout`:

- `files/codex/runtime`
- `files/codex/runtime/codex-home`
- `files/codex/runtime/logs`
- `files/codex/runtime/sqlite`
- `files/codex/runtime/auth`
- `files/codex/runtime/skills`
- `files/codex/runtime/plugins`
- `files/codex/workspaces`

These paths define the local `CODEX_HOME` and runtime root. `TermuxLocalBackend` creates them before starting the bundled app-server and passes them through the process environment.
`LinuxUserspaceBackend` binds `files/codex/runtime/codex-home` into the Linux rootfs at `/codex-home`, binds `files/codex/workspaces` at `/workspaces`, and runs the rootfs app-server from that Linux view.

## Appearance

Appearance state mirrors the desktop product semantics but is native Android state:

- `light`, `dark`, `system`
- light/dark palette
- accent, background, foreground
- UI font family and code font family
- UI font size and code font size
- contrast
- translucent sidebar

`CodexAppearanceTheme` resolves saved Appearance settings at the root and provides `LocalCodexTokens` to the entire Compose tree. The UI is not allowed to create separate page-local theme pipelines.

## Browser Host

The right pane uses Android `WebView` with:

- URL bar
- back/forward navigation
- page title and URL state
- assistant/user control mode
- one native WebView host with active page title and URL state
- an explicit browser automation capability state
- a narrow `embedded_browser` dynamic tool bridge for state, navigation, external URL handoff, and assistant/user control mode

It is intentionally not an embedded web copy of the desktop renderer. Upstream app-server currently does not expose a first-class `browser/*` automation request or notification surface. Android therefore only executes browser operations it owns locally through the registered dynamic tool subset; DOM click/type/snapshot automation is n/a rather than an Android-invented second browser protocol.

## Validation

Expected local validation commands on this workstation:

```powershell
$env:JAVA_HOME='D:\app\Android\jbr'
& 'D:\github\codex\codex-full\android-tablet\gradlew.bat' -p 'D:\github\codex\codex-full\android-tablet' assembleDebug
& 'D:\github\codex\codex-full\android-tablet\gradlew.bat' -p 'D:\github\codex\codex-full\android-tablet' testDebugUnitTest
& 'D:\app\Androiddata\platform-tools\adb.exe' -s emulator-5556 install -r 'D:\github\codex\codex-full\android-tablet\app\build\outputs\apk\debug\app-debug.apk'
& 'D:\app\Androiddata\platform-tools\adb.exe' -s emulator-5556 shell am start -n com.openai.codex.androidtablet/.app.MainActivity
```

For remote app-server smoke on the emulator, run `codex app-server` on Windows at `ws://127.0.0.1:8765` and connect Android to `ws://10.0.2.2:8765`. For product local-runtime smoke, use the default `LinuxUserspace` topology with ABI-specific proot/rootfs assets; the resolved endpoint should be `ws://127.0.0.1:PORT` inside the device. The older `TermuxLocalBackend` smoke remains a fallback check for the Android-native app-server path.

Current emulator smoke status:

- App installs and launches on `emulator-5554` x86_64.
- `LinuxUserspaceBackend` is wired as the default topology. The x86_64 APK now packages `assets/linux-runtime/x86_64/manifest.properties`, a Linux rootfs containing `/usr/local/bin/codex-app-server`, and executable proot/loader/libtalloc payloads in `jniLibs/x86_64`; arm64 runtime assets still need a physical arm64 or arm64-host validation path.
- Previous Android-native fallback smoke starts the bundled local app-server and reaches `Ready` with a device-local endpoint, most recently `ws://127.0.0.1:42233` in the post-install, clear-data smoke rerun on 2026-04-12.
- Device app-server stderr logs show the websocket listener, websocket client connection, `initialized`, and bootstrap requests from `codex-android-tablet`.
- Terminal pane smoke executed `pwd` through local `command/exec`, returned `exit 0`, printed `/data/data/com.openai.codex.androidtablet/files/codex/workspaces`, and stayed `exited` after late output without sending a stale resize request. Fresh evidence is stored at `android-tablet/build/visual-regression/android-current-local-ready.png`, `android-tablet/build/visual-regression/android-current-after-connect.xml`, `android-tablet/build/visual-regression/android-current-terminal-pwd.png`, and `android-tablet/build/visual-regression/android-current-terminal-pwd.xml`; earlier final-install evidence remains at the `android-final-*` files in the same directory.
- Technical-debt closure validation reran `testDebugUnitTest`, `assembleDebug`, and `installDebug` successfully. The post-install launch smoke used device-side screenshots plus UIAutomator dumps and found the expected `Let's build`, local `ready`, and terminal `exit 0` state at `2400x1600`.
- The current visual-regression screenshot set uses `2400x1600` for landscape and `1600x2400` for portrait compact.
- APK packaging contains both `lib/arm64-v8a/libcodex_app_server.so` and `lib/x86_64/libcodex_app_server.so`. NDK `llvm-readelf` confirms the arm64 artifact is AArch64 ELF64 and depends only on Android system libraries.
- arm64 AVD validation was attempted with `Codex_Arm64_API_36_1`, but Android Emulator 36.4.9 on this Windows x86_64 host exits before adb registration because QEMU2 does not support the arm64 AVD CPU architecture on x86_64 hosts. The captured emulator log is `android-tablet/build/runtime-diagnostics/arm64-avd-emulator-stdout.log`.
- adb-based Send button activation remains flaky on the current `Medium_Phone_API_36.1` landscape emulator because the Compose text field focus/IME path is not deterministic under raw `adb shell input`. This is recorded as a QA automation limitation; `turn/start` remains covered by repository/mock-backend tests until the emulator smoke uses a Compose test harness or authenticated interactive flow.

## External Boundaries And QA Follow-up

- Full Linux userspace is now the product runtime target through `LinuxUserspaceBackend`; the x86_64 APK includes ABI-specific proot/rootfs assets under `assets/linux-runtime/x86_64`. The older Termux app-source vendoring route remains rejected because `termux-app` is GPLv3-only and package-name/bootstrap rebuilds are required for forks.
- `rusty_v8` Android release assets remain unavailable for v146.4.0, so rebuilding the packaged Android binaries currently depends on the recorded source-build route.
- arm64 local-runtime packaging exists and the arm64 ELF/dependency checks pass, but runtime smoke now requires a physical arm64 Android device or an arm64 host. This Windows x86_64 host cannot boot the arm64 Android Emulator image under QEMU2.
- Standalone app-server `command/exec` terminal sessions are now verified against the local backend for `pwd` on x86_64. Upstream lacks a distinct app-server v2 `command/exec/exited` notification, so Android correctly uses request completion plus `outputDelta` instead of inventing an exit notification. Interactive stdin, resize, and terminate controls are not shown for the packaged runtime.
- Git panel and diff visualization are wired through app-server `command/exec` for status, unstaged/staged/upstream-branch diff source selection, unified/split rendering, wrap toggling, selected-file state, patch copy, stage, unstage, restore, and commit. There is still no dedicated upstream `git/*` API; Android intentionally keeps Git on the repository-owned `command/exec` path and now provides a right-pane file selector, commit message editor, and confirmation surface before running `git commit -m`.
- MCP server status is wired through `mcpServerStatus/list` and startup/OAuth notifications. OAuth login actions and resource reads have repository-backed UI, resource template parameter entry is available in Settings > MCP, and elicitation forms now preserve enum/oneOf labels, password fields, and array multi-select answers. Richer schema validation error rendering remains a UI fidelity gap, not a missing protocol path.
- Skills status is wired through `skills/list` and `skills/changed`. `skills/config/write` enable/disable and bulk enable/disable are repository-backed, and dependency warnings from `SkillDependencies.tools` are rendered in Settings > Skills.
- App registry state is wired through `app/list` and `app/list/updated` and rendered in the dedicated Apps settings route. Activation review and app trust workflow remain disabled because upstream currently exposes inventory but no app activation request.
- Fuzzy file search is wired through `fuzzyFileSearch` and the experimental session notifications. The composer can add selected regular file matches as structured `mention` attachments and image paths as structured `localImage` attachments; binary/archive and directory matches are disabled before attachment, and the composer now stops active search sessions both when the file popover closes and when the composer leaves composition. A fuller project tree picker remains a UX expansion on top of the repository-backed FS and fuzzy search paths rather than a separate protocol gap.
- Browser host integration is wired for the Android-owned safe subset: the `WebView` host responds to `embedded_browser` dynamic tool calls for state/navigation/external handoff/control mode. `common.rs`/`v2.rs` expose no first-class app-server `browser/*` automation request/notification surface, so DOM click/type/snapshot/selector automation and JS bridge permissions are explicit n/a boundaries rather than Android-local second protocols.
- Realtime microphone capture and an Android automations manager are not wired. The UI presents those as disabled/status boundaries until there is a complete microphone realtime path or a dedicated upstream automations request.
- ChatGPT external token refresh remains intentionally `n/a` for the Android-owned login path. Android uses app-server-owned browser/device-code login and does not manage external `chatgptAuthTokens`; unexpected external-token refresh requests get a recoverable re-login error instead of a second token pipeline.
- Account and rate-limit state use the current v2 `account/read` and `account/rateLimits/read` shapes, including workspace role, owner flag, primary/secondary windows, credits, and `rateLimitsByLimitId` multi-bucket summaries.
- Stable Compose test tags now exist for the app root, settings screen, session shell, sidebar, session pane, and right pane variants. Fine-grained per-control accessibility labels remain a UI QA pass rather than a core protocol/runtime gap.
