# M1 Session Main View Layout Map

Source of truth:
- `desktop/vendor/original-webview/assets/index-CO3z67k0.pretty.css`
- `desktop/vendor/original-webview/assets/index-CjSNJoGs.js`
- `cracked-webview/deobfuscated.js`

## Pane decomposition

1. Sidebar pane
- Surface: `.window-fx-sidebar-surface`
- Width token: `--spacing-token-sidebar`
- Open-state behavior: main pane width becomes `calc(100% - var(--spacing-token-sidebar))`

2. Main pane
- Surface: `.main-surface`
- Positioned below toolbar using toolbar inset/tokens.

3. Transcript pane
- Scroll container with `vertical-scroll-fade-mask-top`
- Width cap: `--thread-content-max-width`
- `data-thread-find-target="conversation"` acts as find/scroll anchor.

4. Composer pane
- Bottom stack constrained by `--thread-composer-max-width`
- Uses panel spacing token family (`--padding-panel-base` etc).

5. Tool/event stream
- Inline in transcript flow (not separate shell pane)
- Conversation gap tokens: `--conversation-block-gap`, `--conversation-tool-assistant-gap`

## Hard layout constants

- `--height-toolbar: 46px` (browser override observed at `56px`)
- `--spacing-token-sidebar: clamp(240px, 300px, min(520px, calc(100vw - 320px)))`
- Sidebar JS limits observed: `240 / 300 / 520 / 320`, reset `300`
- `--thread-content-max-width: 48rem`
- `--thread-composer-max-width: calc(var(--thread-content-max-width) + 1rem)`

## Selector anchors (execution-critical)

- Shell/chrome: `.main-surface`, `.window-fx-sidebar-surface`, `.app-header-tint`, `.app-header-divider`, `.top-toolbar`, `.pt-toolbar`
- Header portals: `#app-header-portal-sidebar`, `#app-header-portal-main`, `#app-header-portal-divider`
- Sidebar drag handle: separator with `cursor-col-resize` behavior
- Transcript search/find target: `[data-thread-find-target=conversation]`
