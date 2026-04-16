# Inactive harness scaffold

This directory is not the current product specification for `codex-full`.
It is retained as a reusable long-running-agent harness template and must not
be treated as an active feature plan, smoke gate, or source of runtime facts.

## Current status

- Active project surfaces live under `desktop/`, `core/`, and `android-tablet/`.
- Android protocol truth lives in `android-tablet/docs/core-protocol-coverage.md`.
- Desktop runtime truth is the Electron app plus generated app-server protocol.
- Harness setup remains inactive until someone intentionally fills it for a
  specific project run.

## Boundary

- Do not use this scaffold to infer implemented product behavior.
- Do not treat the health gates in this directory as release validation.
- Keep project audits tied to source code, generated protocol, and active tests.

## Activation

To activate this harness, replace this file with a project-specific spec,
configure real health gates, and record evidence paths for the target run.
