# M1 Replication Priority

Target order:
1. Settings shell
2. Session main view
3. Settings subpages

## Execution mode

- `vendor` mode: default, loads `desktop/vendor/original-webview/index.html`.
- `replica` mode: loads maintainable renderer source.
- Toggle by env `CODEX_DESKTOP_UI_MODE=replica`.

## Commands

```bash
pnpm -C desktop dev:vendor
pnpm -C desktop dev:replica
pnpm -C desktop build
```

## M1 acceptance

1. Can boot in vendor mode without regressions.
2. Can boot in replica mode with:
- settings shell route/nav functional;
- session main layout (sidebar/main/transcript/composer) rendered;
- settings subpages routable (general-settings wired, others scaffolded).
3. State layer is wired (init, thread list, turn start, notification ingestion, approvals submit path).
