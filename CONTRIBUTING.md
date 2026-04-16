# Contributing

## Repository layout

- `core/` contains the Rust Codex backend and app-server protocol.
- `desktop/` contains the Electron + React client.
- `android-tablet/` contains the native Android tablet client.
- `scripts/` contains repository glue for local build and protocol generation.
- `docs/` contains cross-product design and audit notes.

Keep changes scoped to the product surface they affect. Shared protocol or
runtime changes should include focused tests in the affected client and backend
layer.

## Development setup

Use Node.js 20+ and pnpm 10+ for desktop tasks:

```powershell
corepack enable
pnpm install --frozen-lockfile
pnpm lint
pnpm test:unit
```

Android tasks are run from `android-tablet/`:

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon
```

Rust backend work is run from `core/`:

```powershell
cargo test
```

## Pull requests

- Explain the user-facing behavior change and the validation performed.
- Do not include generated runtime state, logs, screenshots, packaged apps, or
  local build products unless they are intentional source fixtures.
- Keep large runtime payloads outside Git history. Use documented build steps,
  release assets, or Git LFS only after maintainer approval.
- Add or update tests when changing protocol mappings, approval flows, command
  execution, Android runtime boot, or filesystem access.

## Code style

Follow existing local patterns before adding new abstractions. Avoid mixing UI,
runtime process control, protocol mapping, and persistence in the same file
unless the surrounding module already owns that boundary.
