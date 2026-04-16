# Windows Parity Navigation Baseline

This document records the Windows desktop navigation semantics that the Android tablet UI follows. It is intentionally product-level, not a copy of the Electron/React implementation.

## Windows Route Model

- Top-level pages are `session` and `settings`.
- `settings` is a full page with its own shell, navigation rail, surface, and back action. It is not a session right panel.
- Session main content is controlled by `mainView`: `chat`, `newThread`, or `skills`.
- The session right dock is only available while `mainView == chat`.
- Browser/right panel and Git/diff panel are mutually exclusive.
- Opening the ordinary right panel closes the Git panel. Opening the Git panel closes the ordinary right panel.
- Opening Settings from the session sidebar dispatches a top-level page transition to settings, with `settingsDomain` defaulting to `general`.
- Settings domain navigation changes the same top-level settings page, not the session surface.

## Settings Domains

Windows currently exposes these settings domains:

- `appearance`: theme mode, palettes, tokens, fonts, contrast, and save/reset flow.
- `general`: config and developer instructions.
- `models`: BYOK/model providers, account-derived limits, and config refresh.
- `mcp`: MCP server list, auth state, and MCP chat handoff.
- `skills`: skill scan and skill list surface.
- `account`: account, login/logout, and rate limit surfaces.

Android has the same top-level Settings page boundary. The navigation rail now keeps the Windows-first order and then appends tablet host-specific sections where needed:

- `Appearance`: native Compose appearance tokens and DataStore-backed settings.
- `General`: developer instructions and behavior shell.
- `Models`: app-server model/config reads, official model list, and BYOK boundary.
- `MCP Servers`: MCP status/config shell owned by repository/app-server state.
- `Skills`: native skills/plugin shell owned by repository/app-server state.
- `Account`: login/logout, identity, and rate limits.
- `Connection`: app-server websocket and runtime topology.
- `Workspace`: app-private `CODEX_HOME` and workspace directories.
- `Git`: Git/diff settings shell; session Git review remains a right pane.

## Android Parity Decisions

- Android `AppPage.Settings` replaces the previous `RightPane.Settings` path. Settings must stay a top-level page.
- Android `RightPane` is now limited to `None`, `Browser`, and `Git`.
- Browser remains a session context dock with native `WebView`, address bar, assistant/user control mode, and navigation buttons.
- Git remains a session context dock backed by app-server `command/exec`, not a separate local Git implementation.
- The Android tablet shell keeps a landscape-first three-column session layout, but uses the Windows page hierarchy as the source of truth.
- Debug-only visual fixtures are allowed for screenshot coverage of deep states that require app-server prompts, but they must flow through the repository/ViewModel state model and must not create a second protocol or production UI pipeline.
