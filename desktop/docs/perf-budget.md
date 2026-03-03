# Renderer Perf Budget (FR-044)

This document defines a lightweight, executable budget for session timeline and diff rendering.

## Budget Targets

| Scenario | Metric | Budget |
| --- | --- | --- |
| First screen (timeline card) | `rendered timeline entries` | `<= 48` |
| Long session (timeline card) | `rendered timeline entries window` | `<= 140` |
| Long diff (virtualized diff) | `rendered diff rows per frame` | `<= 180` |

## Sampling Points

Sampling is implemented in `desktop/src/renderer/src/ui/perf/renderSampling.ts` and consumed by:

- `TimelineView.tsx`
  - `data-perf-first-screen`
  - `data-perf-long-session`
- `DiffVirtualizedView.tsx`
  - `data-perf-long-diff`

Each sampling point also publishes matching budget and pass/fail attributes:

- `data-perf-*-budget`
- `data-perf-*-within-budget`

## Test Coverage

Executable checks live under renderer tests:

- `renderSampling.test.ts`: validates budget math for first-screen, long-session, and long-diff scenarios.
- `DiffVirtualizedView.test.tsx`: validates virtualized row windowing and emitted long-diff sampling attributes.
- `TimelineView.test.tsx`: validates emitted first-screen and long-session sampling attributes on the timeline card.

## Local Verification

Run the focused FR-044 checks:

```bash
corepack pnpm vitest run src/renderer/src/test/diff/renderSampling.test.ts src/renderer/src/test/diff/DiffVirtualizedView.test.tsx src/renderer/src/test/session/TimelineView.test.tsx
```

## Notes

- The sampling helpers are deterministic and side-effect free.
- Budgets are intentionally conservative to keep this guard lightweight and stable in CI.

