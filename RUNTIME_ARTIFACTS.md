# Runtime and Artifact Boundaries

`codex-full` has three active product surfaces:

- `desktop/`: Electron client.
- `core/`: Rust app-server and CLI.
- `android-tablet/`: Android native client.

Historical logs at the repository root are retained for debugging context only.
They are not current validation evidence. Re-run the relevant test, Gradle,
pnpm, or Cargo command before citing behavior.

Generated outputs under `artifacts/`, `desktop/output/`, Android `build/`, and
Gradle caches are output material. Keep them separate from source-level audits.

Large runtime payloads are not source files. Keep generated backend executables,
Android rootfs archives, APK/AAB files, and compiled `codex_app_server` native
libraries out of normal Git history. Rebuild them locally or publish them as
release assets after their third-party licenses and provenance are documented.

Inactive or draft materials:

- `agent_harness/`: inactive long-running-agent scaffold.
- `desktop/design/`: design and Pencil prototype references.
