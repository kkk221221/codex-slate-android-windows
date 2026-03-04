# Frontend True Replication - Next Tasks Plan

## 1. Scope

- Target: pixel-level UI replication + behavior consistency.
- Truth source: `desktop/vendor/original-webview/*` only.
- Current status: M0 freeze done; M1 dual-run scaffold (`vendor` / `replica`) done.

## 2. Execution Order

1. Settings shell hardening
2. Session main view behavior parity
3. Settings subpages full behavior parity
4. Motion/interaction parity pass
5. Pixel comparison gate
6. Real desktop E2E gate

## 3. Work Packages

| ID | Work Package | Key Deliverables | Done Criteria |
|---|---|---|---|
| M1-1 | Settings shell hardening | route guards, section loader parity, sidebar interaction parity | `/settings` index/wildcard/section behavior matches source; section switching is consistent |
| M1-2 | Session main view parity | sidebar resize+reset, transcript structure parity, composer behavior parity | main layout and route transitions align with baseline docs and source behavior |
| M1-3 | Settings subpages parity | 11 visible settings sections wired to real read/write flows | each section has load/save/error paths; no placeholder remains for visible sections |
| M1-4 | Approval/tool stream parity | command/file/toolInput/applyPatch/exec approval UX alignment | all approval branches can be triggered, submitted, and resolved in UI |
| M1-5 | Rich render stack parity | markdown/diff/code/math/diagram/pdf rendering behavior alignment | rendering output and fallbacks are consistent with source expectations |
| M2-1 | Motion parity pass | keyframes/transitions/easing/durations wired from baseline motion tables | all priority transitions validated against `baseline/m0/animation-parameters.csv` |
| M2-2 | Token/layout parity pass | token-driven spacing/typography/color parity pass | delta token list reduced to approved exceptions only |
| M3-1 | Pixel regression gate | per-platform baselines + compare reports | Windows/macOS/Linux baselines separated; compare gate pass rate meets threshold |
| M3-2 | Real desktop E2E | Electron runtime E2E scripts for critical paths | critical flows pass on packaged runtime (not jsdom-only) |
| M4-1 | Release-readiness close | docs/runbooks/checklists updated | replication checklist complete and auditable |

## 4. Immediate Sprint (Start Now)

### A. Settings shell hardening (`M1-1`)

1. Implement strict route behavior: `/settings` index redirect, wildcard redirect, `/settings/:section/*`.
2. Match section nav ordering and labels from `baseline/m0/page-inventory-curated.csv`.
3. Add section-level loading boundaries and error states.
4. Add parity checks for hidden placeholders (`account`, `environments`) to avoid accidental exposure.

### B. Session main view parity (`M1-2`)

1. Implement sidebar resize drag limits and double-click reset.
2. Implement transcript anchor and search-target parity (`data-thread-find-target=conversation`).
3. Wire thread hydrate/resume/fork/archive/unarchive/rollback flows to visible controls.
4. Align tool stream grouping and phase ordering with existing state trace model.

### C. Settings subpages full parity (`M1-3`)

1. `general-settings`: complete real field mapping and save semantics.
2. `agent`, `git-settings`, `usage`, `personalization`, `mcp-settings`, `remote-connections`, `skills-settings`, `local-environments`, `worktrees`, `data-controls`: remove placeholders and wire read/write.
3. Normalize save-note, error-note, and optimistic/rollback behavior.

## 5. Verification Matrix

| Layer | Required Checks |
|---|---|
| Static | `pnpm -C desktop lint`, `pnpm -C desktop build` |
| Logic | unit/integration tests for route+state+approval branches |
| Visual | per-platform snapshot compare with isolated baselines |
| Runtime | real Electron dev run + packaged smoke |

## 6. Risk Controls

1. Keep `vendor` mode as control path until M3 gate passes.
2. Each merged page must include evidence: source mapping + screenshot diff + runtime log.
3. No new UI abstraction unless mapped to source selectors/tokens.

## 7. Planned Outputs

1. `desktop/docs/m1/next-tasks-plan.md` (this document)
2. `desktop/docs/m1/next-tasks-plan.csv` (execution board version)
3. `desktop/docs/m1/replication-priority.md` updates per completed package
4. `baseline/m1/*` delta docs for each completed parity domain
