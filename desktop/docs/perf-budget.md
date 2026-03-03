# Renderer Perf Budget (FR-044)

Legacy renderer perf sampling documentation was archived during the view-layer purge.

- Old implementation paths under `desktop/src/renderer/src/ui/*` are intentionally removed.
- Runtime now loads vendor webview assets directly, and state-layer tests live under `desktop/src/renderer/src/state/__tests__/*`.

If a new maintainable renderer perf budget is introduced later, document it in this file with current `state/` or vendor-driven paths only.
