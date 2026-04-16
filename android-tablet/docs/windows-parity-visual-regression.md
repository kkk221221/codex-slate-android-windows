# Windows Visual Parity Regression

This note records the Android tablet frontend pass that uses the Windows desktop frontend as the product-density and navigation reference. Android remains a native Kotlin + Jetpack Compose client. No Electron, React renderer, or Windows CSS was copied into the tablet app.

## Product Baseline

- Windows has two top-level pages: session and settings. Android keeps the same boundary with `AppPage.Session` and `AppPage.Settings`.
- Windows session right panes are contextual host surfaces: browser and Git/diff. Android keeps `RightPane.Browser` and `RightPane.Git` as session docks instead of turning settings into a right pane.
- Windows sidebar is the primary host navigation surface: new thread, automations, skills, settings, context panes, projects, and threads. Android now follows that shape and demotes websocket controls to a compact status card.
- Windows toolbar exposes host actions: open workspace, commit/worktree Git action, activity state, diff stats, browser toggle, Git toggle, and ready/running/disconnected state. Android now mirrors that hierarchy.
- Windows composer is a command deck, not a chat box. Android now exposes prompt, add/file affordance, Code/Plan, model, effort, permission, cwd/status, mic, and send/stop controls in one dense surface.
- Windows transcript is turn grouped and role typed. Android now has debug-visual-regression turn groups plus repository-backed user/assistant/reasoning/plan/tool styling, tool trace cards, terminal blocks, and code-like blocks.
- Windows runtime surfaces are typed: command/file approval and request_user_input are different cards. Android now renders command/file approval cards and a request_user_input card with options, free text, Other, secret marker, cancel, and submit.
- Windows settings are a full product page with domain navigation. Android now aligns the nav rail to Appearance, General, Models, MCP Servers, Skills, Account, then Android-specific Connection, Workspace, Git.

## Implemented In The Second Pass

- Added shared Compose primitives in `CodexPrimitives.kt`: card, pill, toolbar button, pane header, section header, settings row, action row, code block, diff row, and segmented control.
- Added debug-only visual fixture routing through `MainActivity` and `CodexTabletRepository.showVisualFixture` so deep states can be screenshot without inventing a second app-server protocol.
- Added fixture state for transcript, runtime, approval, request_user_input, browser, Git/diff, Appearance, Models, Account, MCP, and Skills.
- Reworked sidebar structure into Windows-style navigation, context panes, projects, and thread sections.
- Reworked toolbar into host-control shape with Open, Commit, Activity, diff stats, Browser, Git, Settings, and Interrupt.
- Reworked new-thread suggestions so tapping a starter writes the prompt into the composer.
- Reworked transcript into turn-grouped cards with typed entries and tool/code rendering.
- Reworked approvals and request_user_input into inline runtime cards instead of generic dialogs.
- Reworked browser right pane with a single native WebView host, active URL/title, assistant/user control, navigation, address bar, and typed automation capability state. Android wires the safe browser dynamic-tool subset and keeps DOM automation as an upstream protocol boundary rather than inventing a local browser protocol.
- Reworked Git/diff right pane with repository-backed unstaged/staged/upstream-branch source selection, unified/split layout, wrap toggling, copy patch, file list, action row, and diff line styling.
- Reworked settings domains so Appearance remains the complete token-backed domain and General, Models, Account, MCP, Skills, Workspace, and Git share the same repository-backed settings surface pattern.

## Visual Regression Screenshots

All screenshots were captured from the installed Android debug build using device-side `screencap` followed by `adb pull`.

- Shell / new thread / composer: `android-tablet/build/visual-regression/54-shell-regression.png`
- Transcript with sample turn, tool trace, code-like output, and composer: `android-tablet/build/visual-regression/52-transcript-regression.png`
- Runtime cards with mixed approvals and input summary: `android-tablet/build/visual-regression/52-runtime-regression.png`
- Typed approval cards: `android-tablet/build/visual-regression/53-approval-regression.png`
- Request user input card: `android-tablet/build/visual-regression/53-input-regression.png`
- Browser right pane: `android-tablet/build/visual-regression/52-browser-regression.png`
- Git/diff right pane: `android-tablet/build/visual-regression/52-git-regression.png`
- Appearance settings: `android-tablet/build/visual-regression/52-appearance-regression.png`
- Models settings: `android-tablet/build/visual-regression/57-settings-models-regression.png`
- Account settings: `android-tablet/build/visual-regression/58-settings-account-regression.png`
- MCP settings: `android-tablet/build/visual-regression/60-settings-mcp-regression.png`
- Skills settings: `android-tablet/build/visual-regression/61-settings-skills-regression.png`
- Narrow degradation transcript: `android-tablet/build/visual-regression/56-narrow-transcript-regression.png`

The emulator stayed at `rotation=1` for every `user-rotation` value. The narrow regression screenshot was captured by setting `wm size 2400x1600`, which produced a verified `1600x2400` UI bound under the emulator's fixed rotation.

## Verification

- `.\gradlew.bat testDebugUnitTest`: passed.
- `.\gradlew.bat assembleDebug`: passed.
- `.\gradlew.bat installDebug`: passed.
- `emulator-5554` was offline and skipped by Gradle install.
- `emulator-5556` installed and launched the debug build successfully.
- Landscape screenshots used `wm size 1600x2400`, density `240`, and verified `2400x1600` UI bounds.
- Narrow screenshot used `wm size 2400x1600`, density `240`, and verified `1600x2400` UI bounds.

## Protocol Boundaries And QA Follow-up

- Thread row actions for archive, unarchive, resume, fork, compact, rollback, rename, read, and unsubscribe are repository-backed where upstream exposes protocol. Pin/worktree-specific actions are n/a until upstream/product state exposes a dedicated surface.
- Browser state is native-hosted and repository-owned for the safe dynamic-tool subset. Multi-tab browsing, DOM automation, click/type/snapshot, and browser event streaming remain upstream protocol boundaries because app-server exposes no first-class `browser/*` request/notification surface.
- Git/diff is repository-backed through app-server `command/exec` for status, diff, stage, unstage, restore, thread Git metadata sync, and commit with a message/confirmation surface. Copy patch remains a UI-only convenience target.
- Transcript rendering uses `CodexMarkdown` for paragraphs, headings, lists, blockquotes, links, emphasis, inline code, fenced code, terminal/tool traces, and diff-like blocks. Tables, task lists, and syntax-token coloring are presentation fidelity extensions, not protocol gaps.
- Approval and request-user-input cards are typed through repository state for upstream command/file/dynamic-tool/MCP/user-input surfaces. Unsupported browser DOM automation and app activation are marked at their backend boundary rather than shown as available actions.
- Settings Account, MCP, Skills, Workspace, Git, and Apps use repository/app-server-owned state and intentionally avoid second local pipelines. Debug visual fixtures remain separate from runtime state.
- Narrow layout is a tablet compact fallback, not a separate phone product. The product target remains landscape-first tablet.
