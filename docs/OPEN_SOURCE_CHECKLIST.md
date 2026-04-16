# Open Source Release Checklist

Use this project directory as the repository root and publish it as
`codex-slate-android-windows`. Do not publish the parent `D:\github\codex`
directory; it contains local workspaces, backups, extracted sources, bug
reports, and temporary UI files that are outside this project.

## Must pass before first GitHub push

- Confirm the intended project name, owner, copyright statement, and license.
  This repository currently uses Apache-2.0 because `core/Cargo.toml` already
  declares `license = "Apache-2.0"` and the upstream Codex source tree carries
  the Apache-2.0 text.
- Review Git history for accidental credentials, private data, proprietary
  binaries, local logs, and generated artifacts.
- Remove tracked build artifacts from the index. In the current tree,
  `desktop/build-resources/backend/codex.exe` is a tracked generated binary and
  should not be published as source history.
- Keep Android runtime payloads out of normal Git history:
  `android-tablet/app/src/main/assets/linux-runtime/*/rootfs.tgz` and
  `android-tablet/app/src/main/jniLibs/*/libcodex_app_server.so` are generated
  runtime artifacts. Publish them as release assets or rebuild them in CI.
- Verify third-party binary licenses for proot, loader, libtalloc, rootfs
  packages, Android native libraries, and any bundled backend executable.
- Re-run secret scanning after staging the final commit.

## Recommended validation

Desktop:

```powershell
corepack enable
pnpm install --frozen-lockfile
pnpm lint
pnpm test:unit
```

Android:

```powershell
cd android-tablet
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon
```

Rust:

```powershell
cd core
cargo test
```

## GitHub repository settings

- Enable private vulnerability reporting.
- Require pull request review before merging to the default branch.
- Enable secret scanning and push protection if the repository owner has access
  to those GitHub features.
- Add branch protection for required CI checks once the first green workflow is
  available.
- Do not configure release signing secrets until release ownership and signing
  process are finalized.

## Publication boundary

Source code belongs in Git. Build outputs, local runtime homes, emulator
captures, packaged desktop apps, Android APK/AAB files, generated Linux rootfs
archives, and compiled app-server native libraries belong outside Git history.
