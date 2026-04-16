# Android Tablet Windows Prototype Parity Gap Matrix

This matrix uses the original Penpot prototype as the visual baseline. Runtime desktop screenshots are treated as secondary evidence only because they can be captured before the Electron renderer reaches the target state.

## Baseline Source

- Prototype file: `D:\github\codex\codex-full\desktop\design\prototype.pen`
- Extracted inventory: `D:\github\codex\codex-full\desktop\design\m0`
- Session root: `P8dIt` / `Session Screen (Prototype)` / `1280x820` / `161` nodes
- Settings root: `BK5vn` / `Settings Screen (Prototype)` / `1280x820` / `76` nodes
- Browser right pane root: `MygLx` / `Session - Running (Right Panel: Browser)` / `1680x820` / `189` nodes
- Approval variants root: `Y1wrM` / `Detached - Approval Variants`
- User-requested component nodes: `hkET9` sidebar, `g4uhY` composer, `n5IM1` execution plan, `BZCWs` mode popover, `NLB0s` model popover, `CJSw3` permissions popover

## Hard Visual Constraints From Prototype

- Session shell: left sidebar is a fixed narrow rail; prototype sidebar width is `320` on a `1280` frame, fill `#F6F6F7`, padding `[16,12,16,12]`, item gap `4`.
- Top toolbar: shell control strip height is `44`, horizontally compact, and uses low-emphasis pills rather than large Material buttons.
- Transcript: completed transcript content is centered and constrained, with `[24,40,24,40]` padding and `16` vertical gap.
- Composer: command-panel shape is centered, width `800`, height around `160` for the composer region, card radius `16`, fill `#FFFFFF`, border `#EAEBF0`, low emphasis secondary controls, and a separate status row.
- Execution plan (`n5IM1`): width `663`, height `87`, radius `12`, translucent white fill `#FFFFFFCC`, and `8` step gap.
- Settings: nav rail width is `300`, fill `#F6F6F7`; domain rows are `13` text, compact padding, selected fill `#E8F0FE`.
- Browser pane (`MygLx`): right pane width is `520`, fill `#FAFAFA`, single-WebView navigation/address chrome is compact, viewport radius is `12`, footer plan/automation boundary uses a small card.
- Token colors: major light tokens include `#F6F6F7`, `#FAFAFA`, `#FFFFFF`, `#EAEBF0`, `#EAEAEA`, `#111111`, `#555555`, `#888888`, accent `#0A6BFF`, warn `#D97706`, success `#10B981`, danger `#EF4444`.

## Current Android Evidence

All current regression captures below were taken from a real emulator after installing `app-debug.apk`. The AVD was normalized to `2400x1600` for landscape screenshots and `1600x2400` for portrait compact screenshots. Screenshots were captured with device-side `screencap` and `adb pull`. The stale fixture bug was fixed at the state root: `MainActivity` uses `singleTop` plus a monotonic visual fixture intent key, and `visualFixtureState` resets page-specific transcript/runtime/right-pane state before applying a new fixture. The current technical-debt screenshots were captured by repeated same-process `am start --es codex.visualFixture ...` without using force-stop as the main path.

- Shell/new thread/composer: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-shell.png`
- Transcript/tool/code: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-transcript.png`
- Runtime/approval/request_user_input: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-runtime.png`
- Browser right pane: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-browser.png`
- Git/diff right pane: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-git.png`
- Settings/Appearance: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-appearance.png`
- Settings/Models: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-models.png`
- Settings/Account: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-account.png`
- Settings/MCP: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-mcp.png`
- Settings/Skills: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-skills.png`
- Portrait degradation: `D:\github\codex\codex-full\android-tablet\build\visual-regression\prototype-final-portrait.png`

Current technical-debt closure captures:

- Shell/new thread/composer: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-shell.png`
- Composer mode popover (`BZCWs`): `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-popover-mode.png`
- Composer model popover (`NLB0s`): `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-popover-model.png`
- Composer permissions popover (`CJSw3`): `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-popover-permissions.png`
- Transcript markdown/code/tool/diff: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-transcript.png`
- Runtime/approval/request_user_input: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-runtime.png`
- Browser right pane: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-browser.png`
- Git/diff right pane: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-git.png`
- Settings/Appearance: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-appearance.png`
- Settings/Account: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-account.png`
- Settings/Models: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-models.png`
- Settings/MCP: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-mcp.png`
- Settings/Skills: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-skills.png`
- Portrait compact layout: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-portrait.png`
- Post-install launch smoke: `D:\github\codex\codex-full\android-tablet\build\visual-regression\techdebt-final-launch-smoke.png`

## Component Matrix

| Component | Prototype baseline | Android current | Status | Boundary |
| --- | --- | --- | --- | --- |
| Sidebar | `hkET9` fixed rail, compact groups, selected row blue tint, project/thread split, icon action density. | Width and fill follow the prototype rail. New thread, Automations, Skills, Settings, workspaces, threads, archived threads, connection footer, selected state, and thread archive/unarchive/read/resume/fork/compact/rollback/rename actions are repository-backed where upstream exposes protocol. | Aligned within Android native constraints. | Pin/worktree-specific thread actions are not exposed because upstream has no dedicated pin/worktree thread-action protocol. Icon rendering routes through `CodexIcon`; Material vector backing is an asset choice, not a second UI pipe. |
| Toolbar | 44px host strip with Open workspace, Commit, Activity, diff stats, Browser/Git toggles, Settings. | Toolbar is compact, full-width, and uses low-emphasis icon pills. Right-pane toggles are in the shell strip. Git status refresh and commit are repository-owned `command/exec` flows, including message/confirmation before `git commit -m`. | Aligned within upstream protocol. | Dedicated `git/*` API does not exist upstream; Android intentionally keeps Git on `command/exec`. |
| New thread | Centered "Let's build", project selector, three suggestions, composer fixed bottom. | Shell screenshot follows the centered hero and bottom command panel. Suggestions are compact and selectable, while the workspace selector uses the app-private workspace model and repository state. | Aligned. | No separate gap. |
| Composer | `g4uhY` command panel: 800 width, 16 radius, border `#EAEBF0`, Code/Plan, model, effort, permission, cwd/status, send/stop. | Composer width, radius, border, bottom position, action row, and status row match the prototype structure. Code/Plan, model, effort, and permissions open anchored popovers. File reference and image/skill attachments are repository-owned through fuzzy file search, remote image URL, enabled-skill attachment, preview, and remove controls. | Aligned for current upstream payload. | OS-level mic and image paste remain device input affordances, not separate app-server protocol items. |
| Transcript | Turn grouping, role labels, reasoning/plan/tool/system, code block, notice and live output surfaces. | Transcript renders typed turn groups, role labels, plan/reasoning/tool/system/notice entries, terminal blocks, file/diff blocks, and Markdown through `CodexMarkdown` for paragraphs, headings, lists, blockquotes, links, emphasis, inline code, fenced code, tool traces, and diff-like blocks. | Aligned for current renderer scope. | Tables, task lists, and syntax-token coloring are presentation fidelity extensions, not core host blockers. |
| Runtime / Approvals / User Input | Detached approval variants, typed command/file/network/patch cards, tool input wizard. | Runtime cards are state-backed for command/file/dynamic-tool/MCP/user-input flows and visual fixtures mirror those repository shapes. Request-user-input supports option chips, free text, secret labeling, cancel, submit, submitted state, and validation messaging. | Wired for upstream approval/input surfaces. | No separate gap. |
| Browser right pane | `MygLx` 520-width dock, header, tabs, assistant/user control, address bar, viewport, footer boundary. | Browser pane is a native single-WebView host with docked right pane, address bar, control-mode pills, navigation state, and a typed automation capability state. Safe browser dynamic tools are repository-owned. | Wired for Android-owned browser host; multi-tab and DOM automation n/a. | Upstream protocol has no first-class `browser/*` automation request/notification, so DOM click/type/snapshot are documented protocol gaps rather than Android-local APIs. |
| Git/diff right pane | Docked Git/diff panel, source selector, file tree, unified/split/wrap/copy, diff add/remove/meta rows. | Git pane is repository-backed through app-server `command/exec` for status, unstaged/staged/upstream-branch diff, unified/split rendering, wrap, copy patch, stage, unstage, restore, metadata sync, review, and commit with message/confirmation. Diff rows use shared token primitives. | Wired through upstream-available command path. | Dedicated `git/*` API is n/a because upstream does not expose one. |
| Settings shell | `BK5vn` full settings page with 300px nav rail, compact rows, white card sections. | Settings screenshots show the 300dp nav rail, selected row tint, compact domain rows, full-page layout, and repository-backed domain panes. | Aligned. | No separate gap. |
| Appearance | Mode selector, preview, color rows, font rows, slider/toggle, save/reset. | Appearance uses root token model, DataStore state, preview, mode selector, palette rows, typography/density rows, save/reset feedback. | Mostly aligned. | Exact slider layout and preview sizing still differ from the Windows settings prototype. |
| Account | Identity, login/logout, device/browser login, rate limits. | Account route has repository-backed identity, browser/device-code login, refresh/logout, rate-limit refresh, rate-limit notifications, and add-credits nudge status. Visual fixtures remain debug-only samples. | Repository-backed for upstream account surfaces. | External `chatgptAuthTokens` refresh is n/a for Android-owned login because Android uses app-server-owned browser/device-code login. |
| Models | Official models, BYOK/config summary, refresh. | Models route has repository-backed `model/list`, `config/read`, selected model config write, and composer defaults write. | Repository-backed for upstream model/config surfaces. | Provider editing remains constrained by upstream config surface and product policy, not a separate Android model pipeline. |
| MCP / Skills | Dedicated settings domains with native host boundary. | MCP reads `mcpServerStatus/list`, `mcpServer/resource/read`, `mcpServer/oauth/login`, OAuth completion, startup status, and MCP tool progress through repository state. Skills reads `skills/list`, refreshes from `skills/changed`, and writes enablement through `skills/config/write`, including dependency warnings and bulk enable/disable. | Wired for upstream surfaces. | App/MCP activation review remains n/a until upstream exposes an activation request. |
| Portrait degradation | Not primary target; should degrade without losing core shell. | Portrait uses a formal compact rail width and right-pane-as-route behavior instead of squeezing all panes at once. | Usable compact layout. | A drawer/top-tab phone UI is outside the landscape-first tablet target. |

## Implementation Notes

- The Android visual pass translates prototype measurements into Compose tokens and primitives; it does not copy CSS or React implementation.
- Root appearance remains token-driven through `CodexAppearanceTheme` and `AppearanceSettings`; no renderer-localStorage or component-local theme pipeline was added.
- Debug visual fixtures are intentionally kept behind `BuildConfig.DEBUG` and enter through `codex.visualFixture`; they are for visual regression only.
- `MainActivity` updates the fixture intent on `onNewIntent`, `singleTop` keeps the same activity instance, and the monotonic fixture key plus state reset in `visualFixtureState` allow repeated same-process `am start --es codex.visualFixture ...` captures without force-stop as the main path.

## Protocol Boundaries And QA Follow-up

- Git/diff is repository-backed through app-server `command/exec` for status, diff, stage, unstage, restore, and commit. Android keeps Git on the command/exec path because upstream still lacks a dedicated `git/*` API.
- MCP is repository-backed through `mcpServerStatus/list`, startup/OAuth notifications, `mcpServer/oauth/login`, MCP progress, and `mcpServer/resource/read`.
- Skills is repository-backed through `skills/list`, `skills/changed`, and `skills/config/write`; UI exposes single-skill and bulk enablement with dependency warnings.
- Browser automation has a real Android `BrowserAutomationState`; upstream app-server currently exposes no first-class `browser/*` automation request/notification surface, so Android keeps native WebView state and does not invent a second DOM automation protocol.
- Feature files route icons through `CodexIcon`; the current map is backed by Compose/Material vector assets rather than checked-in lucide vector assets. This is an asset-parity follow-up, not a second icon pipeline.
- Popovers for mode/model/permissions are implemented with the shared `CodexPopover` primitive and cover prototype nodes `BZCWs`, `NLB0s`, and `CJSw3`.
- Transcript rendering uses a dedicated `CodexMarkdown` component with paragraphs, headings, lists, blockquotes, inline code, fenced code, links, emphasis, tool traces, and diff-like blocks. Remaining markdown debt is tables, nested lists, task lists, and syntax highlighting.
- Cold-start and emulator System UI ANR were observed during AVD restart. The current screenshot set is valid after dismissing the system dialog, but startup performance remains a real risk to investigate.
- This document uses extracted prototype geometry and screenshot evidence. It does not claim pixel-perfect parity.

## Current Pass Notes

- Prototype extraction confirmed `g4uhY` and `n5IM1` are in `Fiuv5.nodes.csv`, while the requested `P8dIt/BK5vn/MygLx/Y1wrM/BZCWs/NLB0s/CJSw3` set contains equivalent session composer nodes (`It0xO`, `0uhk8`) and approval/popover roots. The implementation uses the extracted geometry rather than runtime desktop screenshots.
- Shared primitives now include compact token-driven icon/action controls used by toolbar, settings actions, approval actions, and appearance save/reset.
- Sidebar, toolbar, composer, new-thread suggestions, appearance/settings actions, approval cards, request_user_input fields, and runtime strip were tightened around the extracted prototype dimensions.
- Git, MCP, and Skills use app-server-backed repository calls where upstream provides a surface. Browser DOM automation and provider editing remain explicit upstream/product boundaries and are not represented as Android-local protocols.
