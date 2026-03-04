# M1 Settings Shell Route & Section Map

Source of truth:
- `desktop/vendor/original-webview/assets/index-CjSNJoGs.js`
- `desktop/vendor/original-webview/assets/index-CO3z67k0.pretty.css`

## Router structure

- Base: `/settings`
- Index redirect: `/settings/general-settings`
- Section route pattern: `/settings/:section/*`
- Wildcard redirect: `/settings/general-settings`

## Primary visible sections (`yee`)

1. `general-settings` (General)
2. `agent` (Configuration)
3. `personalization` (Personalization)
4. `usage` (Usage)
5. `mcp-settings` (MCP servers)
6. `remote-connections` (Remote connections)
7. `skills-settings` (Skills)
8. `git-settings` (Git)
9. `local-environments` (Environments)
10. `worktrees` (Worktrees)
11. `data-controls` (Archived threads)

## Section chunk mapping (`ozn`)

- `agent` -> `agent-settings-13gz5LKb.js`
- `git-settings` -> `git-settings-2d9Tsxms.js`
- `data-controls` -> `data-controls-B3Dn30iS.js`
- `personalization` -> `personalization-settings-DKO0RNyW.js`
- `usage` -> `usage-settings-CozqsOlE.js`
- `local-environments` -> `local-environments-settings-page-C02lqlu3.js`
- `worktrees` -> `worktrees-settings-page-Cusbb6zh.js`
- `mcp-settings` -> `mcp-settings-DU2Rv481.js`
- `remote-connections` -> `remote-connections-settings-CaIGvgmM.js`
- `skills-settings` -> `skills-settings-B9kytID5.js`

## Non-primary placeholders (present in map, not in visible list)

- `account`
- `environments` (Cloud Environments)

## Layout hooks used by shell

- Root split: `flex h-full min-h-0`
- Sidebar container: `bg-token-surface-secondary w-token-sidebar flex shrink-0 flex-col`
- Header strip: `draggable h-toolbar w-full`
- Content pane: `min-w-0 flex-1 overflow-visible`
- Nav wrapper: `px-row-x`
