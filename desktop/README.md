# desktop

Maintainable Electron GUI that speaks to `codex app-server` over stdio JSONL (JSON-RPC).

Current runtime policy:
- UI runtime is vendor-only (`desktop/vendor/original-webview`).
- Self-built replica view layer has been removed from `desktop/src/renderer`.
- Reusable client/session logic is retained under `desktop/src/logic/state`.
