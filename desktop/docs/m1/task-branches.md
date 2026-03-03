# M1 Task Branches

Created from `main`:

1. `m1/guard-rail-scaffold`
- Responsibility: M1 baseline guard scripts and CI entrypoints.

2. `m1/runtime-state-machine-scaffold`
- Responsibility: session runtime explicit state machine and store skeleton.

3. `m1/shell-routing-scaffold`
- Responsibility: app shell/page routing composition split.

## Suggested split workflow

1. `git checkout m1/guard-rail-scaffold`
2. cherry-pick guard-related commits
3. `git checkout m1/runtime-state-machine-scaffold`
4. cherry-pick runtime commits
5. `git checkout m1/shell-routing-scaffold`
6. cherry-pick shell/routing commits

## Naming convention (next phases)

- `m2/token-host-theme-*`
- `m3/session-timeline-*`
- `m4/visual-regression-*`
