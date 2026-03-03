# M1 Scaffold

This directory tracks the architecture-alignment scaffold for M1.

## Scope

1. Guard rail entrypoint (`check:m1`)
2. Session runtime state machine scaffold (`idle -> needs_resume -> resuming -> resumed`)
3. Shell + routing composition scaffold for session/settings split

## Local checks

```bash
corepack pnpm -C desktop check:m1
corepack pnpm -C desktop lint
corepack pnpm -C desktop test
```

## Notes

- This is intentionally a skeleton phase: the current behavior is preserved while structure is split.
- Visual fidelity and token/host/theme parity are tracked in M2 and later.
