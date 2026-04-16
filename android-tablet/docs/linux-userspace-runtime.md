# Linux Userspace Runtime

This is the Android product runtime target for running Codex inside a real Linux userspace instead of directly as an Android-native process.

## Runtime Topology

- `RuntimeTopology.LinuxUserspace` is the default device-local topology.
- `LinuxUserspaceBackend` owns process lifecycle, health checks, cleanup, and websocket endpoint handoff.
- `RemoteAppServerBackend` remains available for host/remote app-server workflows.
- `TermuxLocalBackend` remains as the older Android-native app-server fallback and is not the complete Linux target.

The protocol boundary is unchanged:

```text
Android UI -> CodexRuntimeBackend -> codex app-server websocket -> codex core
```

Only the local process launch path changes:

```text
LinuxUserspaceBackend -> proot -> Linux rootfs -> codex-app-server
```

## Required APK Assets

The runtime provisioner expects ABI-specific assets:

```text
app/src/main/assets/linux-runtime/<abi>/manifest.properties
app/src/main/assets/linux-runtime/<abi>/proot
app/src/main/assets/linux-runtime/<abi>/loader
app/src/main/assets/linux-runtime/<abi>/loader32
app/src/main/assets/linux-runtime/<abi>/libtalloc.so.2
app/src/main/assets/linux-runtime/<abi>/rootfs.tgz
```

Supported `<abi>` values follow `Build.SUPPORTED_ABIS`, such as `arm64-v8a` and `x86_64`.

`manifest.properties` fields:

```properties
version=<runtime asset version>
proot=proot
prootNativeLibrary=libcodex_proot.so
prootLoader=loader
prootLoaderNativeLibrary=libproot_loader.so
prootLibraries=libtalloc.so.2
prootLibrariesNative=libtalloc.so
rootfs=rootfs.tgz
appServerPath=/usr/local/bin/codex-app-server
```

`rootfs.tgz` must contain a Linux userspace with a Linux `codex-app-server` executable at `appServerPath`. The Android-native `libcodex_app_server.so` is not sufficient for this topology. Use `.tgz` rather than `.tar.gz` for the asset name so Android packaging preserves the manifest path.

`prootLoader`, `prootLibraries`, and their `*NativeLibrary` variants are part of the runtime contract for the packaged Termux proot binary. On Android 10+ app-private data files cannot be executed directly, so x86_64 packages `libcodex_proot.so`, `libproot_loader.so`, and `libtalloc.so` through `jniLibs/x86_64` and the provisioner prefers those `/data/app/.../lib/x86_64` files for execution/loading. The asset copies remain a manifest-visible fallback for ABIs that do not yet have native-library packaging.

## Install And Launch

On connect, `AndroidAssetLinuxUserspaceRuntimeProvisioner`:

- reads the ABI-specific manifest from assets,
- installs or replaces the rootfs when the asset version changes or the install is incomplete,
- extracts `rootfs.tgz` under `files/codex/runtime/linux-userspace/<abi>/rootfs`,
- copies `proot` under `files/codex/runtime/linux-userspace/<abi>/bin/proot` when no native proot is declared,
- copies proot loader files under `files/codex/runtime/linux-userspace/<abi>/libexec/proot` when no native loader is declared,
- copies proot libraries under `files/codex/runtime/linux-userspace/<abi>/lib` when no native libraries are declared,
- sets executable bits on `proot`, the loader files, and the rootfs app-server,
- binds app-private workspaces to `/workspaces`,
- binds app-private `CODEX_HOME` to `/codex-home`,
- binds a runtime temp directory to `/tmp`,
- starts `/usr/local/bin/codex-app-server --listen ws://127.0.0.1:<port>` inside proot,
- waits for the loopback TCP listener to accept connections,
- delegates websocket traffic to the normal app-server client.

If the assets are absent, the backend reports an explicit disabled/failure reason instead of pretending the Android-native app-server is a complete Linux runtime.
