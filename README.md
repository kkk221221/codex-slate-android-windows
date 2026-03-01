# codex-full

Monorepo scaffold for a maintainable Codex Desktop (GUI) that talks to the open-source Rust backend via `codex app-server` (JSON-RPC over stdio JSONL).

## Layout

- `core/`: Rust backend source (copied from `openai-codex/codex-rs`)
- `desktop/`: Electron + React (maintainable GUI source)
- `scripts/`: glue scripts (build core, generate protocol types, run dev)
- `artifacts/`: build outputs (ignored)

## Next Steps (after scaffolding)

1. Build the backend binary:
   - Windows: `powershell -NoProfile -File scripts/build-core.ps1 -Configuration Release`
2. Generate app-server TS protocol types:
   - `powershell -NoProfile -File scripts/gen-protocol.ps1`
3. Start desktop dev:
   - `powershell -NoProfile -File scripts/dev-desktop.ps1`

