# desktop

Maintainable Electron GUI that speaks to `codex app-server` over a loopback websocket (`ws://127.0.0.1:PORT`) using JSON-RPC.

Note:
- The visualization (UI) layer has been intentionally removed so it can be rebuilt from scratch.
- `desktop/src/logic/state` remains as the functional/state layer for the future UI.
- `desktop/src/main` + `desktop/src/preload` keep the app-server + model gateway runtime working.
