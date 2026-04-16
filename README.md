# codex-full

`codex-full` is a multi-client Codex workspace. It contains the Rust backend,
an Electron desktop client, and a native Android tablet client that talks to
`codex app-server` over websocket JSON-RPC.

## Layout

- `core/`: Rust backend source (copied from `openai-codex/codex-rs`)
- `desktop/`: Electron + React (maintainable GUI source)
- `android-tablet/`: Kotlin + Jetpack Compose Android tablet client
- `scripts/`: glue scripts (build core, generate protocol types, run dev)
- `docs/`: cross-product design notes, Android audits, and open-source checklist
- `artifacts/`: build outputs (ignored)

## Open Source Boundary

Use this directory as the GitHub repository root. Do not publish the parent
`D:\github\codex` workspace; it contains local artifacts and unrelated working
copies.

Before the first public push, read `docs/OPEN_SOURCE_CHECKLIST.md`. Large
runtime payloads such as generated backend binaries, Android rootfs archives,
compiled app-server native libraries, packaged desktop apps, and APK/AAB files
should stay outside normal Git history.

## Local Development

1. Build the backend binary:
   - Windows: `powershell -NoProfile -File scripts/build-core.ps1 -Configuration Release`
2. Generate app-server TS protocol types:
   - `powershell -NoProfile -File scripts/gen-protocol.ps1`
3. Start desktop dev:
   - `powershell -NoProfile -File scripts/dev-desktop.ps1`
4. Run Android validation:
   - `cd android-tablet`
   - `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon`

## Desktop Packaging (Win/macOS/Linux)

### Backend binary path strategy

- Packaging pulls backend executable from one of the following (first hit wins):
  - `CODEX_BACKEND_BINARY` (explicit override)
  - `artifacts/bin/<platform>/<arch>/codex(.exe)`
  - `artifacts/bin/<platform>/codex(.exe)`
  - `artifacts/bin/codex(.exe)`
  - `core/target/release/codex(.exe)` / `core/target/debug/codex(.exe)`
- The selected file is staged to `desktop/build-resources/backend/codex(.exe)` and packed into Electron `resources/codex(.exe)`.
- Runtime resolution order in desktop main process:
  - `CODEX_CLI_PATH` / `CUSTOM_CLI_PATH`
  - `process.resourcesPath/codex(.exe)`
  - `process.resourcesPath/bin/<platform>/<arch>/codex(.exe)` (future-compatible fallback)

### Build + package commands

1. Build renderer/main/preload:
   - `corepack pnpm -C desktop build`
2. Smoke package (CI-friendly, allows placeholder backend binary):
   - `corepack pnpm -C desktop package:smoke`
   - includes runtime smoke (`--version`) on the unpacked executable
3. Release package (blocks when signing check is required and missing):
   - `corepack pnpm -C desktop package`

Platform shortcuts:
- Windows: `corepack pnpm -C desktop package:win`
- macOS: `corepack pnpm -C desktop package:mac`
- Linux: `corepack pnpm -C desktop package:linux`

### Signing / notarization preflight (blocking)

- Set `CODEX_REQUIRE_SIGNING=1` to enforce blocking checks.
- Windows requires one of:
  - `WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD`
  - `CSC_LINK` + `CSC_KEY_PASSWORD`
- macOS requires:
  - notarization auth: (`APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`) OR (`APPLE_API_KEY` + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER`)
  - signing cert: (`CSC_LINK` + `CSC_KEY_PASSWORD`) OR (`APPLE_CSC_LINK` + `APPLE_CSC_KEY_PASSWORD`)
- Optional publish check (`CODEX_RELEASE_PUBLISH` set): requires `GH_TOKEN`.

## Visual Regression Gate

- Unit/spec validation:
  - `corepack pnpm -C desktop test:visual:spec`
- Baseline maintenance:
  - collect baseline screenshots: `corepack pnpm -C desktop visual:collect:baseline -- --theme light --page shell-main --limit 6`
  - mark captured baseline rows approved: `corepack pnpm -C desktop visual:approve -- --theme light --page shell-main --limit 6`
- CI gate flow (runs inside `test:visual`):
  - build desktop
  - collect actual screenshots from approved rows
  - compare actual vs approved baseline with masks/thresholds
