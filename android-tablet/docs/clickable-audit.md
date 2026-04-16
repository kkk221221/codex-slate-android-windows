# Android Clickable Audit

This audit classifies Android tablet buttons, clickable rows, menu items,
`TextButton`, `IconButton`, and custom clickable primitives as of this tree.

## Real Runtime Actions

- `CodexComposer`: attach starts `fuzzyFileSearch/sessionStart`, file matches attach through repository state, skill/image attachment actions update the structured composer input, permission/model/effort/mode pills update composer defaults, `Stop` calls turn interrupt, `Send` calls `turn/start`, and attachment `Remove` updates composer state.
- `CodexSessionToolbar`: `Open` starts a new thread, `Commit` opens the Git pane, diff stats open the Git pane, and `Browser` / `Git` / `Terminal` / `Settings` open their real panes or settings route.
- `CodexSidebar`: new thread, skills/settings navigation, named workspace create/select, thread select/read/unsubscribe/archive/unarchive/rename/fork/compact/rollback, and connection footer connect/retry/stop all call repository-backed handlers. The footer actions are phase-gated so disconnected/connecting/ready states no longer present every action as equally available.
- `CodexRightPanes`: Browser URL/control-mode actions update the native WebView host; Terminal start/clear/thread shell/clean background terminal controls use repository command paths; Git refresh/source/layout/wrap/copy/sync/review/commit/stage/unstage/restore use repository-owned `command/exec`, clipboard, or review/thread metadata paths.
- `CodexSettingsScreen`: settings-domain navigation and Back return to session are real state transitions.
- `CodexSettingsDomains`: account login/cancel/logout/refresh/rate-limit actions, model/config writes, BYOK/provider writes, MCP refresh/reload/OAuth/resource read/local-server writes, skills refresh/enable/bulk toggle, filesystem browse/read/write/copy/remove/watch, and Git refresh all use repository-backed handlers.
- `CodexRuntimeCards`: approval decisions and request-user-input submit actions answer upstream server requests; the request-user-input `Clear` action only resets the local form draft and is labeled accordingly.
- `CodexTranscript`: prompt suggestion chips write into the composer.
- `CodexAppearanceSettings`: appearance palette/mode/reset/save controls update draft settings and persist through repository preferences.

## Disabled Empty States

- `CodexComposer`: file-search error/empty rows, empty enabled-skills row, and "No local runtime model" rows are intentionally disabled popover rows.
- `CodexSettingsDomains`: disabled buttons are guarded by missing selected thread, unavailable provider state, missing file selection, or disabled binary file reads.
- `CodexRuntimeCards`: submit/previous controls disable when validation or prompt state makes the action invalid.

## Explicit Boundary or Status Surfaces

- `CodexComposer`: microphone is disabled because Android has no complete microphone realtime capture/start/send/stop path in this client.
- `CodexSessionToolbar`: Activity running/idle is a static status pill; there is no hidden click action.
- `CodexSidebar` + `GeneralSettingsPane`: Automations is a disabled boundary note entry, not a working automation manager.
- `AppsSettingsPane`: app inventory is wired, but activation/trust review remains disabled until upstream exposes a dedicated app activation request.
- `BrowserPane`: safe native WebView state/navigation is wired; DOM click/type/snapshot automation remains an upstream protocol gap.
- `GitSettingsPane`: changed-file rows are static summary rows. File selection and actions live in the right Git pane.
- `McpSettingsPane`: MCP progress rows are static status rows. Resource reads and OAuth actions have separate real buttons.

## Fixed Fake Interactions

- Removed the enabled no-op microphone action.
- Converted the Activity pill from a clickable no-op into static status.
- Added `GitUiState.selectedPath` selection flow from Git file row to repository state and file actions.
- Converted Settings Git file rows and MCP progress rows to non-clickable `CodexActionRow` instances.
- Added nullable/static support to `CodexActionRow` and `CodexPopoverRow` so future status rows do not need empty click handlers.
- Removed the workspace-row ellipsis affordance because workspace rows only select a workspace and do not expose a workspace action menu yet.
- Split sidebar Workspaces, Threads, and Archived into separate sections so workspace rows no longer appear under the Threads count.
- Removed plugin marketplace/read/install/uninstall controls from the Android UI while the packaged app-server lacks plugin management methods.
- Removed terminal stdin/stop/resize controls while the packaged app-server lacks `command/exec/write`, `command/exec/terminate`, and `command/exec/resize`.
- Converted Git source/layout/wrap/copy patch from display-only pills into real repository or clipboard actions.
- Converted Automations from a clickable detour into a disabled boundary row.
- Converted sidebar workspace creation from an immediate hard-coded `workspace-N` row action into a named confirmation dialog, removed the eight-workspace display cap, and removed stale sidebar endpoint/browser/Git parameters that had no rendered controls.
- Converted the new-thread landing workspace chip from a fake project selector into a static selected-workspace summary, removed the composer hint for nonexistent slash commands, rendered all pending request_user_input cards instead of only the first one, and renamed the local form reset from `Cancel` to `Clear`.

No `onClick = {}` occurrences remain in the Android UI package.
