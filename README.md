# codex-full

`codex-full` 是一个多端 Codex 工作区，包含 Rust 后端、Electron 桌面端和原生 Android 平板端。桌面端和 Android 端都围绕 `codex app-server` 的 JSON-RPC/WebSocket 能力接入 Codex 核心。

## Android 平板横屏

![Android 平板横屏运行状态](docs/images/android-tablet-landscape.png)

## 仓库结构

- `core/`：Rust Codex 后端、CLI、app-server 和协议实现。
- `desktop/`：Electron + React 桌面客户端。
- `android-tablet/`：Kotlin + Jetpack Compose 原生 Android 平板客户端。
- `scripts/`：后端构建、协议生成和本地开发脚本。
- `docs/`：跨端设计、Android 审查、浏览器工具设计和开源发布清单。
- `artifacts/`：本地构建产物目录，默认不进入 Git。

## 开源发布边界

请把 `codex-full/` 作为 GitHub 仓库根目录，不要发布外层 `D:\github\codex` 工作区；外层目录包含本地备份、临时文件、抓取产物和其它工作副本。

首次公开发布前请阅读 [开源发布清单](docs/OPEN_SOURCE_CHECKLIST.md)。普通 Git 历史只应包含源码、文档、测试和必要配置。以下内容不要直接提交到 Git：

- 生成出来的桌面后端二进制。
- Android `rootfs.tgz`。
- Android native app-server `.so`。
- proot/loader/libtalloc 等运行时 payload。
- APK、AAB、DMG、ZIP、日志、截图输出和本地 runtime home。

这些大体积或第三方运行时产物应通过可复现构建、GitHub Release 资产或经过维护者确认的 LFS 策略分发。

## 开源协议

本仓库采用 [Apache License 2.0](LICENSE) 开源。第三方来源和保留声明见 [NOTICE](NOTICE)。

发布前需要再次确认：

- 仓库所有者、版权归属和 README 中的项目描述一致。
- `NOTICE` 覆盖所有派生代码和必须保留的第三方声明。
- Android runtime payload、rootfs、native `.so`、proot/loader/libtalloc 等二进制产物的来源和许可证已单独核验。

## 本地开发

### 桌面端

```powershell
corepack enable
pnpm install --frozen-lockfile
corepack pnpm -C desktop dev
```

常用检查：

```powershell
corepack pnpm lint
corepack pnpm test:unit
corepack pnpm -C desktop build
```

### Android 平板端

```powershell
cd android-tablet
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon
```

Android 默认目标是 `LinuxUserspace`：应用在本机通过 proot 启动 Linux userspace 内的 `codex-app-server`，再通过 loopback WebSocket 与 app-server 通信。运行时 payload 不随普通源码提交，需要按 `android-tablet/docs/linux-userspace-runtime.md` 准备。

### Rust 后端

```powershell
cd core
cargo test
```

也可以先构建后端二进制：

```powershell
powershell -NoProfile -File scripts/build-core.ps1 -Configuration Release
```

## 桌面打包

桌面打包会按以下顺序寻找后端可执行文件：

- `CODEX_BACKEND_BINARY`
- `artifacts/bin/<platform>/<arch>/codex(.exe)`
- `artifacts/bin/<platform>/codex(.exe)`
- `artifacts/bin/codex(.exe)`
- `core/target/release/codex(.exe)` 或 `core/target/debug/codex(.exe)`

构建与打包：

```powershell
corepack pnpm -C desktop build
corepack pnpm -C desktop package:smoke
corepack pnpm -C desktop package
```

平台快捷命令：

```powershell
corepack pnpm -C desktop package:win
corepack pnpm -C desktop package:mac
corepack pnpm -C desktop package:linux
```

发布签名检查由 `CODEX_REQUIRE_SIGNING=1` 控制。Windows、macOS 和 GitHub 发布所需 secrets 请看 [贡献指南](CONTRIBUTING.md) 与现有 GitHub Actions 配置。

## 视觉回归

桌面端视觉回归常用命令：

```powershell
corepack pnpm -C desktop test:visual:spec
corepack pnpm -C desktop visual:collect:baseline -- --theme light --page shell-main --limit 6
corepack pnpm -C desktop visual:approve -- --theme light --page shell-main --limit 6
```

CI 中的 `test:visual` 会构建桌面端、采集已批准页面的实际截图，并用 masks/thresholds 与基线比对。

## 安全与贡献

- 安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。
- 贡献流程请看 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 开源发布前的最后核对请看 [docs/OPEN_SOURCE_CHECKLIST.md](docs/OPEN_SOURCE_CHECKLIST.md)。
