# Android Tablet Frontend Reference From Windows Desktop

This document captures the Windows/Electron desktop frontend as the product baseline for improving the Android tablet frontend. It is not a porting plan for React or CSS. The Android app should inherit the product semantics, state boundaries, app-server protocol behavior, and information architecture, while keeping its native Kotlin + Compose implementation.

Source paths audited:

- `desktop/src/renderer/main.tsx`
- `desktop/src/renderer/App.tsx`
- `desktop/src/renderer/components/session/SessionSidebar.tsx`
- `desktop/src/renderer/components/session/SessionToolbar.tsx`
- `desktop/src/renderer/components/session/SessionComposer.tsx`
- `desktop/src/renderer/components/session/SessionTranscript.tsx`
- `desktop/src/renderer/components/session/SessionRuntimeCards.tsx`
- `desktop/src/renderer/components/session/SessionApprovals.tsx`
- `desktop/src/renderer/components/session/SessionToolInputWizard.tsx`
- `desktop/src/renderer/components/session/SessionNewThreadView.tsx`
- `desktop/src/renderer/components/session/SessionRightPanel.tsx`
- `desktop/src/renderer/components/session/SessionGitPanel.tsx`
- `desktop/src/renderer/components/session/SessionSkillsView.tsx`
- `desktop/src/renderer/components/settings/SettingsScreen.tsx`
- `desktop/src/renderer/components/settings/AppearanceSettings.tsx`
- `desktop/src/renderer/components/shared/MarkdownRenderer.tsx`
- `desktop/src/logic/state/appTypes.ts`
- `desktop/src/logic/state/session/sessionModel.ts`
- `desktop/src/logic/state/session/useThreadLifecycle.ts`
- `desktop/src/logic/state/session/useTurnLifecycle.ts`
- `desktop/src/logic/state/session/useApprovalLifecycle.ts`
- `desktop/src/logic/state/settings/useSettingsController.ts`
- `desktop/src/shared/appserver.ts`
- `desktop/src/shared/appearance.ts`

## Executive Summary

The current Android tablet UI is functional but still much closer to a scaffold than to the Windows product. The Windows frontend is a full Codex host surface: workspace/project management, thread lifecycle, rich transcript rendering, runtime activity cards, approval flows, request-user-input wizard, browser host, Git/diff panel, settings domains, account/model/MCP/skills surfaces, and a persisted appearance system.

The Android frontend should not copy the Electron renderer. It should copy these product invariants:

- One root-owned state tree, not page-local protocol state.
- One app-server JSON-RPC bridge, not component-built protocol calls.
- One root-applied appearance/token system, not per-widget theme overrides.
- A tablet-first three-pane shell: navigation/workspaces, session/transcript/composer, contextual right panel.
- Desktop-grade host controls: approvals, browser host, Git/diff, account, settings, and workspace management.

The main Android gap is not just visual polish. It is missing product density, hierarchy, and host affordances that make the Windows frontend feel like a complete IDE companion rather than a chat page.

## Renderer And State Architecture

Windows renderer boot:

- `main.tsx` imports `styles/app.css`, bootstraps root appearance via `bootstrapAppearanceToRoot`, then mounts React.
- Appearance is applied before React render. This avoids a flash of unthemed UI and makes tokens root-driven.
- `App.tsx` owns desktop-specific orchestration: app-server initialization, Windows sandbox fallback, browser host bridge, layout persistence, modals, and high-level page switching.

Core state layout:

- `AppState.page` switches between `session` and `settings`.
- `session.mainView` switches between `chat`, `skills`, and `newThread`.
- `session.panelOpen`, `session.gitPanelOpen`, and `session.panelTab` drive right-side contextual panels.
- `settings` contains config, requirements, MCP, skills, account, rate limits, models BYOK, and appearance.
- Thread, turn, approval, and settings effects are controller-owned in `useThreadLifecycle`, `useTurnLifecycle`, `useApprovalLifecycle`, and `useSettingsController`.

Protocol boundary:

- `desktop/src/shared/appserver.ts` defines the typed bridge and method/result mapping.
- Components never manually build websocket frames.
- Controllers call `window.codex.*` methods, and approval lifecycle resolves or rejects `onServerRequest` entries.
- Android should keep the same layering: UI -> ViewModel/repository -> app-server client -> JSON-RPC.

Styling boundary:

- The desktop style entry is `desktop/src/renderer/styles/app.css`.
- CSS is layered into foundation tokens, surfaces, primitives, session features, settings features, panels, and appearance.
- Android should not port CSS, but it should mirror the semantic token layer in Compose.

## Page Map

### Window Shell

The desktop shell has custom window chrome, a left sidebar, a central content surface, and an optional right panel.

Important behaviors:

- Window controls are separated in `WindowChrome`.
- The left sidebar can collapse and has persisted layout width.
- The right panel has persisted width and can host browser or Git/diff content.
- The main session surface changes between new-thread, chat, and skills modes without replacing the whole app shell.

Android implication:

- Keep a three-pane tablet shell, but replace desktop window chrome with Android app chrome and system insets.
- Support resizable/adaptive pane widths by size class, not Electron localStorage.
- Do not collapse the core navigation to a phone-style bottom nav for the tablet-first product.

### Left Sidebar: Projects, Threads, Navigation

`SessionSidebar.tsx` is more than a thread list.

Primary navigation:

- `New thread`
- `Automations`
- `Skills`
- `Settings`
- Sidebar collapse/expand

Workspace/project structure:

- Threads are grouped into directory/project sections.
- Project title is derived from configured project name or root folder basename.
- Directory sections can be expanded/collapsed.
- Directory actions include rename directory, open directory, and remove directory.
- Empty and loading states exist for both projects and threads.
- The sidebar supports adding directories.

Thread list behavior:

- Pinned threads sort before unpinned threads.
- Threads then sort by updated time.
- Archived threads are hidden unless the archived filter is enabled.
- Thread rows show title and metadata/stats.
- Row states distinguish selected, outlined selected, pinned, archived, and nested rows.
- Inline row actions include pin/unpin, archive/unarchive, create worktree when in running-row mode, and more actions.
- Context menu and explicit more button open the same action surface.

Thread action menu:

- Rename
- Resume
- Fork
- Compact
- Create worktree
- Roll back with numeric input
- Archive or unarchive

Android implication:

- The Android sidebar must move from a simple list to grouped project sections.
- Thread actions need a touch-first contextual sheet/menu.
- Pin, archive filter, directory add/open/rename/remove, resume/fork/compact/rollback/worktree should be first-class, not hidden technical commands.
- Persist Android-only UI preferences with DataStore, but keep workspace/thread semantics server-backed where app-server owns them.

### Top Toolbar

`SessionToolbar.tsx` exposes core host controls above the session.

Toolbar controls:

- Title, usually the active thread/workspace context.
- `Open` workspace action.
- Primary Git action, either commit or create worktree depending repository state.
- Activity panel button with terminal icon.
- Worktree shortcut when available.
- Diff stat button showing `+added` and `-removed`.
- Right panel toggle.

Android implication:

- Android should not leave these controls as sidebar-only or hidden settings.
- A tablet top bar should include workspace, Git/diff, runtime/activity, and panel toggles.
- Diff stats should be visible enough to teach users that Codex made changes.

### New Thread View

`SessionNewThreadView.tsx` provides a distinct landing state, not just an empty chat.

Content:

- Hero state: `Let's build`.
- Project selector pill with anchored project menu.
- Project menu lists projects, duplicate-name root path metadata, selected checkmark, and add new project.
- Starter suggestions:
  - Create a classic snake game.
  - Find and fix bugs in my code.
  - Summarize this app in a PDF.

Android implication:

- Preserve the "choose project before starting" mental model.
- Starter suggestions should be card-like and useful, not generic chips.
- Project selection needs a real menu/sheet with current project and add-project affordance.

### Transcript

`SessionTranscript.tsx` is the densest product surface.

Transcript structure:

- Transcript entries are grouped into turn blocks.
- User messages are rendered separately from assistant segments.
- Assistant live markdown is appended as a synthetic live assistant entry.
- Markdown rendering supports paragraphs, strong/emphasis/delete, inline code, code blocks, headings, blockquotes, lists, tables, images, and external links.
- Local file links are resolved using a base path and rendered without unsafe external navigation.

Welcome state:

- Shows workspace ready status.
- Shows workspace label and path when known.
- Explains `@` file references and `Code` vs `Plan` mode.
- Shows starter suggestions:
  - Audit this workspace for bugs.
  - Explain the architecture.
  - Plan the next refactor.

Tool trace behavior:

- Tool events are grouped by trace id.
- Delta events are merged under primary events.
- File changes can remain inline.
- Other tool traces are collapsed behind a per-response toggle.
- While running, the latest tool trace can show as a compact summary line.
- Tool trace detail sections include labels, mono text, structured content, and images.
- Tool event presentation covers command output, file output, terminal input, plan delta, web search, MCP/dynamic tools, embedded browser actions, and collaboration events.

Plan behavior:

- A proposed plan card can be attached to the latest assistant segment.
- The plan card shows explanation, markdown body, and `Approve and execute`.
- Live plan deltas can synthesize a singleton plan proposal for the active turn.

Collaboration behavior:

- Active subagent/collab state is shown as a Collaboration Hub while a turn is running.
- It groups active, completed, and errored agents.
- Each agent row can show last tool, call status, parent, failures, observers, turn/item, and last prompt.

Android implication:

- Android transcript must graduate from plain text rows to turn-aware rendering.
- Markdown needs richer rendering or a controlled renderer with code/table/image/link support.
- Tool traces must be collapsible and grouped by trace, not appended as raw events.
- Plan proposals and `Approve and execute` must be visually distinct from normal assistant text.
- Collaboration/subagent state should not be ignored if the app-server emits it.

### Composer

`SessionComposer.tsx` is a command surface, not just a text input.

States:

- Default: prompt input enabled.
- Running: placeholder changes to steering mode and stop button appears.
- Pending: input is disabled while the user must answer above.

Prompt behavior:

- Placeholder: `Ask Codex anything, @ to add files, / for commands`.
- Running placeholder: `Type to steer the AI...`.
- Pending placeholder: `Respond above to continue this turn`.
- `@` token insertion button focuses the textarea after insertion.
- Send is disabled until ready and non-empty.
- Stop button appears for running turns.
- Voice input button exists but opens an unavailable/help dialog in the current desktop implementation.

Mode controls:

- `Code`: run tools and make changes.
- `Plan`: clarify and plan before acting.

Model controls:

- Model dropdown lists model display names and wire ids.
- Current selection is shown in the composer status bar.

Reasoning controls:

- Reasoning effort dropdown uses known efforts and details.
- Current effort defaults to medium when unset.

Permission controls:

- `Default permissions`.
- `Full access`.
- Permission mode is shown as a shield pill under the composer.

Android implication:

- Android composer needs a multi-row command surface with mode, model, effort, workspace/cwd, and permissions.
- Do not hide all configuration under Settings.
- Running state must support steer and stop, not only send/interrupt.
- Pending request-user-input should disable freeform prompt until resolved.

### Runtime Cards

`SessionRuntimeCards.tsx` surfaces transient runtime events above or near transcript context.

Visible runtime cards:

- Model rerouted, with stop/continue/dismiss depending active turn.
- ChatGPT auth refresh auto card.
- Dynamic tool in progress card.
- Dynamic tool completed card with text output and images.
- Dangerous open external auto card for `desktop.openExternal` and embedded browser `open_external`.

Filtering:

- Model reroutes are filtered by current thread and limited to the latest two.
- Activity cards are filtered by current thread and limited to the latest five.

Android implication:

- Runtime activity should be a small stack of cards, not buried in logs.
- Dynamic tool image output must be supported.
- Auto-open external events should be explicit and dismissible because they are a trust boundary.

### Approvals

`SessionApprovals.tsx` handles multiple server-request classes.

Approval classes:

- Dynamic tool approval.
- Network approval.
- Additional permissions.
- Exec policy amendment.
- Network policy amendment.
- Subcommand callback.
- Available decisions card.
- Command execution approval.
- File change approval.
- Apply patch approval.
- Exec command approval.
- Session grant root card.
- Submitted approval card.

Decision model:

- Command decisions include cancel, approve once, approve for session, approve plus saved rule, and network policy amendments.
- Buttons show keyboard hints such as `Enter` and `Esc`.
- Cards show metadata rows, code blocks, command text, file paths, reasons, and diff/stat previews when available.
- Submitted approvals remain visible with the selected decision and error state.

Android implication:

- Approval UI must be typed by request kind.
- Do not collapse every approval into one generic yes/no dialog.
- For tablet, approvals should be inline cards or modal bottom sheets with diff/code previews.
- Keyboard hints can become hardware-key hints but should not be the only affordance.

### Request User Input Wizard

`SessionToolInputWizard.tsx` handles `item/tool/requestUserInput`.

Behavior:

- Supports one-question compact card and multi-question wizard.
- Supports options as listbox/radio-like choices.
- Supports free text input.
- Supports secret input with reveal in the one-question card.
- Supports `Other` with additional detail.
- Client-side validation requires an answer before next/submit.
- Cancel sends an empty answers payload.
- Submitted state shows the JSON answers payload.

Android implication:

- Request-user-input is not a normal chat message.
- It needs a typed form state, validation, cancel, submit, secret input, and submitted state.
- This should map to Compose form cards or a large modal sheet, not a toast/dialog.

### Right Panel: Browser Host

`SessionRightPanel.tsx` is the desktop browser host shell.

Browser host controls:

- Assistant/user control mode pill.
- Take control and return control actions.
- Tabs with favicon/title/url, active state, close button, and new tab.
- Back, forward, reload.
- Address bar with URL sync and submit navigation.
- Open external.
- Browser viewport slot published to Electron main using viewport bounds.
- Placeholder when no active tab exists.
- Steps footer showing up to four plan steps.

Keyboard shortcuts:

- Ctrl/Cmd+L focuses address bar.
- Ctrl/Cmd+T creates a new tab.
- Ctrl/Cmd+W closes the active tab.
- F5 or Ctrl/Cmd+R reloads.
- Alt+Left and Alt+Right navigate back/forward.
- Escape returns control to assistant when user controls the browser.

Android implication:

- Android WebView pane should match the browser host feature model: tabs, address bar, nav, open external, control mode, and plan-step footer.
- Electron viewport publication does not apply, but WebView automation bridge later needs an equivalent host boundary.
- Touch controls should replace desktop keyboard shortcuts, but hardware keyboard shortcuts can be added later.

### Git And Diff Panel

`SessionGitPanel.tsx` is a full right-panel diff surface.

Data modes:

- Unstaged changes.
- Staged changes.
- Branch changes.
- Turn changes.

Header controls:

- Refresh changes.
- Source selector with counts.
- View options menu.

View options:

- Show/hide file tree.
- Unified diff vs split diff.
- Enable/disable line wrapping.
- Collapse/expand all diffs.
- Copy patch.

Content behavior:

- Handles no workspace selected.
- Handles unknown repository status.
- Handles non-Git repository with initialize prompt text.
- Handles loading, errors, and action errors.
- Renders summary counts.
- Supports file tree navigation.
- Supports file cards and hunk cards.
- Supports collapsed files/hunks.
- Supports split and unified rows with line numbers, prefixes, add/remove/meta styling.
- Supports raw diff fallback.
- Action bar supports restore, stage, and unstage based on active mode.

Android implication:

- Git/diff is a major missing surface in Android.
- Tablet should use right pane for Git/diff with file tree + diff body, or a two-column modal if screen width is constrained.
- Stage/unstage/restore must be intentional and previewable.
- Copy patch and line wrap/split view are high-value power-user controls.

### Skills View

Skills appears in two places:

- Sidebar primary navigation opens `SessionSkillsView` inline in the session shell.
- Settings has a dedicated Skills domain using the same body component.

Skills behavior:

- Skills are discovered per workspace.
- Scan targets include current cwd and extra user roots.
- Force rescan and reload are available.
- Skill rows toggle by exact skill path.
- CWD groups show number of skills and errors.
- Extra roots can be expanded for inspection.

Android implication:

- Skills should be a first-class workspace panel, not only buried in settings.
- Toggling by exact path is important because names can collide.
- Extra roots and scan errors must be visible.

## Settings Domains

Settings navigation domains:

- Appearance
- General
- Models
- MCP Servers
- Skills
- Account

Settings shell:

- Dedicated left settings nav.
- Header with title, status note, and reload action.
- Deprecation and config warning cards show globally within settings.
- Domain data is lazily loaded only when needed and when app-server is ready.

### Appearance

`AppearanceSettings.tsx` is the most productized settings domain.

Capabilities:

- Light, dark, system mode.
- Separate light and dark palette editing.
- Accent, background, and foreground colors.
- UI font family and code font family.
- UI font size and code font size.
- Contrast slider.
- Translucent sidebar toggle.
- Preview card showing live token effects.
- Reset palette.
- Reset all.
- Reload saved.
- Save appearance.

Persistence:

- `APPEARANCE_GLOBAL_STATE_KEY` is `appearance`.
- Desktop settings are read via `window.codex.readAppearanceSettings`.
- Desktop settings are written via `window.codex.writeAppearanceSettings`.
- Renderer updates preview immediately, then saves to desktop-owned state.

Android implication:

- Android already has a matching Appearance data model, but the UI needs to become a real product panel: preview, grouped rows, color field ergonomics, font/slider controls, save/reload/reset feedback.
- The root Compose theme must remain the only applied theme path.

### General

General settings center on developer instructions.

Content:

- Hero card explains developer instructions.
- Metadata pills show config origin and version.
- Tips: keep it operational, avoid prompt noise.
- Instruction editor textarea.
- Character count/no-instructions note.
- Save and reload actions.
- Error state.

Persistence:

- Reads config and config requirements.
- Saves `developer_instructions` through `writeConfigEdits` with expected version.

Android implication:

- Android needs a developer instructions editor, not just model/account settings.
- Config version conflict should be handled because desktop uses expected version.

### Models

Models settings covers both official identity and BYOK.

Official Codex services:

- OpenAI identity card.
- Account summary.
- Rate limit snapshot and windows.
- Sign in via browser or sign out.

BYOK:

- Local environment file selector.
- Save file.
- Apply active file.
- Selected/active file summary.
- Provider rows with vendor logos, default model, wire API, configured status, primary credential summary, provider facts, edit and verify actions.
- Advanced raw `.env` editor for cases not covered by provider cards.
- Provider edit modal for API key, base URL, and version.

Persistence:

- Reads local environment files.
- Writes selected local environment file.
- Applies active local environment.
- Verifies provider via app-server.

Android implication:

- Current Android model settings are too summarized.
- Android needs provider cards and environment-file lifecycle if BYOK is a product requirement on tablet.
- Secret entry must use Android secure input behavior.

### MCP Servers

MCP settings manages tool-server availability and auth state.

Content:

- MCP server cards show name, enabled toggle, auth status, tool/resource/template counts, and auth detail.
- Embedded browser tool is treated as a configurable MCP-like server in this UI.
- OAuth pending and completed cards are surfaced.
- Help block links to plugin hub, build via chat, and add local executable.
- Add local executable modal collects server name, executable command, arguments, and cwd.

Persistence:

- Server status is loaded with pagination.
- Server enable/disable writes config.
- OAuth login calls app-server.
- Local executable writes config and reloads server state.

Android implication:

- Android settings currently need a true MCP domain.
- Local executable is Android-sensitive: it depends on whether Termux/local runtime exists. Keep the UI contract, but gate execution support by runtime topology.
- Embedded browser tool should appear here once the Android browser automation bridge exists.

### Skills

See the Skills View section. Settings version includes the same body with settings header controls.

Android implication:

- Reuse one Compose skills surface for both workspace and settings contexts.

### Account

Account settings exposes identity and rate limits.

Content:

- Auth mode.
- Account summary.
- Requires OpenAI auth flag.
- Refresh.
- Sign in via browser or sign out.
- Rate limit cards from current and historical limit snapshots.
- Refresh limits.
- Login/account/rate-limit errors.

Android implication:

- Android should expose auth mode and requires-auth state, not just email.
- Device-code login may be Android-specific, but browser login remains part of upstream semantics.

## Modals And Dialog Patterns

Desktop modals are used for:

- Stop running turn confirmation.
- Commit changes dialog.
- Automation chat handoff.
- Voice input unavailable/help.
- MCP local executable add.
- BYOK provider edit.

Commit dialog details:

- Shows branch and change stats.
- Has include-unstaged toggle.
- Has commit message field.
- Supports next-step choice: commit, commit and push, commit and create PR.
- Shows recovery/error state.

Android implication:

- High-risk actions should use typed dialogs or sheets, not generic alert text.
- Commit flow is a major Android missing area tied to Git panel work.

## Product Semantics To Reuse On Android

Reuse these semantics:

- Project/directory grouping for workspaces.
- Thread lifecycle: start, read/resume, fork, compact, rollback, rename, archive/unarchive, pin.
- Turn lifecycle: start, steer, interrupt, active turn id, live assistant markdown, plan deltas.
- Approval lifecycle: typed approvals, typed decisions, submitted/error state.
- Request-user-input lifecycle: typed questions, required validation, answer payload.
- Runtime cards: model reroute, dynamic tool in-progress/completed, external open, auth refresh.
- Browser host: native host, tabs, control mode, address bar, nav state, automation bridge boundary.
- Git/diff: working tree/staged/branch/turn modes, file tree, diff render, stage/unstage/restore.
- Settings domains: Appearance, General, Models, MCP, Skills, Account.
- Appearance tokens: mode, palette, accent, background, foreground, fonts, font sizes, contrast, translucent sidebar.

Do not reuse these implementation details:

- Electron window chrome.
- DOM anchored menus.
- CSS class names and CSS layout.
- Renderer localStorage-specific layout keys.
- Electron BrowserView viewport publication.
- Windows sandbox fallback UI as-is.

## Android Frontend Gap Analysis

Current Android app has a native shell, connection card, thread list, transcript/composer, settings pane, Appearance controls, workspace basics, and WebView pane. Compared with Windows, it is still missing these visible product details:

- Sidebar lacks project/directory sections, collapse behavior, archived filter, pinning, row metadata, and full thread action menu.
- New-thread state lacks project picker polish and desktop-grade starter cards.
- Toolbar lacks visible `Open`, Git primary action, activity panel, diff stats, worktree shortcut, and right-panel state affordances.
- Composer lacks the full mode/model/effort/permission command surface and pending/running visual states.
- Transcript lacks full turn grouping, markdown fidelity, collapsible tool traces, plan proposal cards, inline file-change traces, and collaboration hub.
- Runtime cards are not yet a complete card stack with image output and model-reroute controls.
- Approvals are not yet visually differentiated by request type with diff/code previews.
- Request-user-input needs a more deliberate wizard/card treatment.
- Browser pane lacks tabs, assistant/user control mode, plan-step footer, and automation boundary UI.
- Git/diff panel is absent.
- Skills and MCP domains are placeholders or incomplete compared with desktop.
- Models/BYOK lacks provider cards, active environment file flow, edit modal, and verify flow.
- General settings lacks developer-instructions editor and config warning/deprecation handling.
- Account settings is summarized and lacks full rate-limit card fidelity.
- Modals/dialogs are not yet a coherent product system.
- Accessibility/test ids need a dedicated pass for emulator automation and hardware keyboard use.

## Android Implementation Priority

Priority 1: make the shell feel like the product.

- Add project-grouped sidebar with thread row actions.
- Add top toolbar with workspace, Git/diff stats, activity, and right-panel controls.
- Replace simple composer with command composer: Code/Plan, model, effort, permissions, send/stop/steer.
- Upgrade new-thread landing and project picker.

Priority 2: make transcript and runtime readable.

- Implement turn grouping and richer markdown.
- Add collapsible tool traces grouped by trace id.
- Add plan proposal cards and approve/execute action.
- Add runtime cards for dynamic tools, model reroute, external open, and auth refresh.

Priority 3: make host powers visible.

- Implement typed approval cards.
- Implement request-user-input wizard.
- Implement browser tabs/control mode/navigation.
- Implement Git/diff panel with file tree and actions.

Priority 4: complete settings.

- Add developer instructions.
- Add MCP server list and auth state.
- Add skills surface with scan targets and exact-path toggles.
- Add BYOK provider cards and environment-file flow.
- Expand account and rate-limit display.

Priority 5: polish and validation.

- Establish reusable Compose primitives that match desktop semantics: card, menu/sheet, toggle, pill, toolbar button, diff row, approval action row, code block.
- Add screenshot/emulator regression coverage for shell, transcript, approvals, browser, settings, and Git once implemented.

## Design Direction For Android

The Windows frontend is calm, dense, card-based, and host-oriented. The Android tablet UI should follow the same direction:

- Use three-pane layout by default in landscape.
- Use lower-saturation surfaces and clear elevation layers.
- Keep controls close to the work they affect.
- Prefer card stacks for runtime/approval/plan events.
- Use readable code and diff typography.
- Avoid generic Material defaults when they erase product hierarchy.
- Preserve token-driven appearance rather than hand-coloring individual cards.

The goal is not to make Android look identical to Windows. The goal is to make Android expose the same Codex host capabilities with native tablet ergonomics.
