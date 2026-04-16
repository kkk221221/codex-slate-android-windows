# Android 端 CoreX 能力基线

日期：2026-04-10
状态：已固化，作为安卓端立项、架构收口、能力裁剪和后续验收的共同基线
源码基线：`D:\github\codex\openai-codex` @ `88165e179a9547e6ff56a6538462f6efdf04db46`
核心范围：本文中的“CoreX”指最新 upstream `codex-rs` 中的 `app-server`、`app-server-protocol`、`core`、`state`、`login`、`exec-server`、`sandboxing` 及其直接依赖能力。

> 本文明确取代此前基于 `D:\github\codex\codex-full\core` 本地快照的安卓能力梳理。
> 原因：最新 upstream 的协议面、宿主责任、登录路径、exec/session 能力、skills/plugins/MCP 生态均已显著扩展，继续以旧快照做安卓需求基线会系统性漏项。

## 1. 结论先行

1. 安卓端不应该重新发明一套业务协议，正确接入点仍然是最新 upstream `codex app-server`。
2. 安卓端不是做“聊天 UI”，而是做一个能稳定承接 `app-server` 全量 JSON-RPC 能力的原生宿主。
3. 最新 core 并没有把宿主责任收敛成一个小接口。相反，它把宿主能力拆进了：
   - 每个 turn 的 `TurnContext`
   - 每个 session 的 `SessionServices`
   这意味着 Android 端若要完整对齐，不只是连上 websocket，而是要承担 environment、approval、sandbox、skills、plugins、MCP、state、auth、dynamic tools 等整套宿主职责。
4. 安卓端目前有两条真实可行路线：
   - 本地等价宿主：在本机补齐 runtime、PTY、文件系统、git、登录回调、Node、音频、状态持久化等。
   - 远端 exec 宿主：通过 `CODEX_EXEC_SERVER_URL` 把 exec/filesystem/session 下沉到 `exec-server`，Android 端保留 UI、事件流、登录与轻量宿主能力。
   这不是产品偏好问题，而是最新 core 源码自然暴露出来的架构分叉。
5. 最新 upstream 的协议面已经超出旧本地快照很多，新增重点包括：
   - `fs/*` 文件系统 RPC
   - `command/exec/*` 独立命令会话
   - `plugin/install` / `plugin/uninstall`
   - `item/permissions/requestApproval`
   - `thread/metadata/update`
   - `thread/shellCommand`
   - `thread/addCreditsNudgeEmail`
   - `externalAgentConfig/import`
   - `thread/realtime/listVoices`
   - `account/login/completed`
   - `fs/changed`
   - `model/rerouted`
   - `configWarning`
6. 如果目标是“安卓端完整功能”，就不能只接 `thread/start` 和 `turn/start`，还必须承接：
   - 审批
   - 用户输入问卷
   - 独立命令流式执行
   - 文件系统
   - skills / plugins / apps / MCP
   - 账号登录与额度状态
   - 配置读写与实验特性
   - 终端 session
   - 背景 terminals
7. 最新 upstream 的 websocket 传输仍被 README 标注为 `experimental / unsupported`。
   这不妨碍内部产品使用，但它是安卓 runtime 路线里的真实风险点，不能假装不存在。
8. 最新 upstream 没有 Android 专属 `SandboxType`。当前源码只定义了：
   - `None`
   - `MacosSeatbelt`
   - `LinuxSeccomp`
   - `WindowsRestrictedToken`
   这意味着安卓本地运行时默认不能假设具备桌面级等价 sandbox。
9. “右侧浏览器”“Appearance/布局”“workspace project 分组”“原生文件选择与分享”等不是 core 原生能力，必须由安卓产品宿主实现。
10. 从源码倒推，安卓端真正困难的部分不是聊天界面，而是：
   - 本地 runtime 与生命周期
   - PTY / shell / 进程控制
   - 登录回调与 token 存储
   - 工作区与绝对路径语义
   - 文件监控
   - WebView 浏览器宿主
   - Node / JS REPL / browser automation
   - 后台 terminal 和 session ownership

## 2. 文档依据

本文主要依据以下最新 upstream 源码路径：

- `D:\github\codex\openai-codex\codex-rs\app-server\README.md`
- `D:\github\codex\openai-codex\codex-rs\app-server-protocol\src\protocol\common.rs`
- `D:\github\codex\openai-codex\codex-rs\app-server-protocol\src\protocol\v2.rs`
- `D:\github\codex\openai-codex\codex-rs\app-server\src\command_exec.rs`
- `D:\github\codex\openai-codex\codex-rs\exec-server\src\environment.rs`
- `D:\github\codex\openai-codex\codex-rs\exec-server\src\protocol.rs`
- `D:\github\codex\openai-codex\codex-rs\exec-server\src\process.rs`
- `D:\github\codex\openai-codex\codex-rs\exec-server\src\local_file_system.rs`
- `D:\github\codex\openai-codex\codex-rs\exec-server\src\server\session_registry.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\codex.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\state\service.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\config\mod.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\config_loader\mod.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\project_doc.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\file_watcher.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\turn_diff_tracker.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\mcp_skill_dependencies.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\connectors.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\tools\js_repl\mod.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\tools\runtimes\shell.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\tools\runtimes\unified_exec.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\tools\handlers\unified_exec.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\tools\sandboxing.rs`
- `D:\github\codex\openai-codex\codex-rs\core\src\realtime_conversation.rs`
- `D:\github\codex\openai-codex\codex-rs\core-skills\src\manager.rs`
- `D:\github\codex\openai-codex\codex-rs\skills\src\lib.rs`
- `D:\github\codex\openai-codex\codex-rs\login\src\server.rs`
- `D:\github\codex\openai-codex\codex-rs\login\src\device_code_auth.rs`
- `D:\github\codex\openai-codex\codex-rs\login\src\auth\storage.rs`
- `D:\github\codex\openai-codex\codex-rs\state\src\runtime.rs`
- `D:\github\codex\openai-codex\codex-rs\state\src\runtime\threads.rs`
- `D:\github\codex\openai-codex\codex-rs\sandboxing\src\manager.rs`
- `D:\github\codex\openai-codex\codex-rs\utils\pty\src\pty.rs`

## 3. 为什么旧的本地快照基线已经不够

此前本地文档是围绕 `D:\github\codex\codex-full\core` 这份嵌入式快照做的。那份快照会低估至少八类安卓需求：

1. 它会低估协议面。最新 upstream 已经把 `fs/*`、`command/exec/*`、plugins、更多通知和更完整的审批链路暴露进 `app-server`。
2. 它会低估“宿主必须接住的请求类型”。最新 upstream 里不只有传统 approval，还有 `item/permissions/requestApproval`、`item/tool/requestUserInput`、`account/chatgptAuthTokens/refresh`。
3. 它会低估独立命令会话复杂度。最新 upstream 的 `command/exec` 已经是连接级、进程级、可写 stdin、可 resize、可 terminate 的长期会话。
4. 它会低估 skills/plugins/MCP 体系。现在 upstream 已经有 `plugin/list/read/install/uninstall`，且 MCP skill dependency 会主动触发安装与 OAuth。
5. 它会低估登录分叉。现在 upstream 不只支持浏览器回调登录，还存在 device-code 旁路，这对 Android 很关键。
6. 它会低估状态与后台进程复杂度。最新 core 已经有 background terminals、session ownership、resume session 等长期会话语义。
7. 它会低估 Node / JS REPL / browser automation 约束。缺 Node 时，一部分工具模式会直接退化或禁用。
8. 它会低估安卓产品壳责任。core 负责业务协议，不负责浏览器壳、布局、Appearance、工作区入口、系统分享等。

结论：安卓端需求必须以 `openai-codex` 最新 upstream 为准，而不是以 `codex-full/core` 快照为准。

## 4. Core 当前如何看待“宿主”

这是安卓立项必须读透的一层。

最新 upstream 里，宿主责任已经被拆进两层：

- `TurnContext`
- `SessionServices`

从 `core/src/codex.rs` 和 `core/src/state/service.rs` 能看到，session/turn 运行并不只依赖“模型 + 输入”，而是依赖：

- environment
- approval
- sandbox
- dynamic tools
- skills manager
- plugins manager
- MCP connection manager
- auth / account 状态
- state runtime

这直接决定两件事：

1. 安卓端不能把自己理解成“只显示一层消息的薄客户端”。
2. 如果安卓端想承接最新 core，就必须明确哪些宿主能力要本地实现，哪些能力要下沉到远端 `exec-server`。

## 5. 最新 upstream 协议面：安卓端必须承接的 Core 能力

### 5.1 传输、初始化与连接约束

`app-server` README 明确给出两类主传输：

- `stdio://`
- `ws://IP:PORT`

其中 websocket 在最新 README 中仍被标记为 `experimental / unsupported`，同时同一 listener 还暴露：

- `GET /readyz`
- `GET /healthz`

websocket 还支持两种认证模式：

- `capability-token`
- `signed-bearer-token`

初始化约束也更严格：

- 每个连接必须先 `initialize`
- 之后必须发 `initialized`
- 初始化前的业务请求应视为无效
- 重复初始化应拒绝
- `initialize.params.capabilities.optOutNotificationMethods` 支持按方法名精确屏蔽通知
- 过载时会返回 JSON-RPC `-32001`

对安卓端的含义：

1. 安卓端必须有长期存活的 JSON-RPC 连接管理器，不是简单的一次性 HTTP 客户端。
2. 安卓端必须有启动检查与健康检查链路，尤其是本地 runtime 起服务时。
3. 如果未来启用 websocket auth，安卓宿主必须负责 token 注入。
4. 安卓端必须具备断线重连、过载退避、通知裁剪能力。

### 5.2 线程与会话生命周期

最新 `ClientRequest` 中，线程域能力至少包括：

- `thread/start`
- `thread/resume`
- `thread/fork`
- `thread/archive`
- `thread/unarchive`
- `thread/unsubscribe`
- `thread/name/set`
- `thread/metadata/update`
- `thread/compact/start`
- `thread/shellCommand`
- `thread/addCreditsNudgeEmail`
- `thread/rollback`
- `thread/list`
- `thread/loaded/list`
- `thread/read`
- `thread/increment_elicitation`（实验性）
- `thread/decrement_elicitation`（实验性）
- `thread/backgroundTerminals/clean`（实验性）

对应通知至少包括：

- `thread/started`
- `thread/status/changed`
- `thread/archived`
- `thread/unarchived`
- `thread/closed`
- `thread/name/updated`
- `thread/tokenUsage/updated`
- `thread/compacted`

对安卓端的含义：

1. 线程管理不只是“新建和恢复”，还要覆盖归档、取消归档、压缩、回滚、重命名、元数据更新。
2. 安卓端必须维护线程级状态机，不能把线程列表当静态 UI。
3. 如果追求完整能力，安卓端还要承接 `thread/shellCommand` 和 background terminal 清理这类线程内环境能力。

### 5.3 Turn、review 与流式推送

最新 turn/review 相关请求至少包括：

- `turn/start`
- `turn/steer`
- `turn/interrupt`
- `review/start`

流式通知至少包括：

- `turn/started`
- `turn/completed`
- `turn/diff/updated`
- `turn/plan/updated`
- `item/started`
- `item/completed`
- `item/agentMessage/delta`
- `item/plan/delta`
- `item/reasoning/summaryTextDelta`
- `item/reasoning/summaryPartAdded`
- `item/reasoning/textDelta`
- `item/mcpToolCall/progress`
- `rawResponseItem/completed`
- `serverRequest/resolved`
- `error`

对安卓端的含义：

1. 安卓端必须有真正的流式 UI 管道，而不是只等一条最终回复。
2. plan、reasoning、tool progress、diff、review 都需要原生状态与渲染模型。
3. 如果只做“消息气泡”，会直接丢掉 core 当前大量原生能力。

### 5.4 审批、权限与用户输入问卷

最新 `ServerRequest` 中，安卓端必须承接的交互请求至少包括：

- `item/commandExecution/requestApproval`
- `item/fileChange/requestApproval`
- `item/tool/requestUserInput`
- `mcpServer/elicitation/request`
- `item/permissions/requestApproval`
- `item/tool/call`
- `account/chatgptAuthTokens/refresh`

这几类请求直接决定安卓端必须具备：

1. 命令执行审批 UI
2. 文件改动审批 UI
3. 权限增量授权 UI
4. `request_user_input` 问卷式交互 UI
5. 工具调用结果的接收与回传
6. ChatGPT token 刷新承接流程

容易误判的一点：

- `tool/requestUserInput` 不是客户端主动调的普通 RPC
- 它在协议上是 server request，宿主必须被动接住并回包

### 5.5 输入模型与附件能力

最新 `v2::UserInput` 已经支持：

- `Text`
- `Image`
- `LocalImage`
- `Skill`
- `Mention`

对安卓端的含义：

1. 输入框不能只支持纯文本。
2. 安卓端至少要支持本地图片选择与发送。
3. 如果要承接 skills / apps / plugin mention 生态，输入框必须支持结构化 mention。
4. 技能与 app 选择最好有原生 picker，而不是只靠字符串拼接。

### 5.6 文件系统与工作区能力

最新 upstream 已经把文件系统能力直接放进协议：

- `fs/readFile`
- `fs/writeFile`
- `fs/createDirectory`
- `fs/getMetadata`
- `fs/readDirectory`
- `fs/remove`
- `fs/copy`
- `fs/watch`
- `fs/unwatch`

相关通知：

- `fs/changed`

这些结构体在 `v2.rs` 中都是显式类型，并且路径语义是绝对路径。

对安卓端的含义：

1. 如果要做完整功能，安卓端必须有稳定的本地工作区语义，而不只是“发条消息”。
2. 安卓侧必须决定绝对路径体系如何映射。最稳的方案仍然是 app-private workspaces。
3. 安卓端需要文件浏览、文件元信息、目录树、文件监听刷新等产品壳能力。
4. 外部共享存储的“任意目录原地编辑”如果没有统一的路径与权限设计，会直接冲击 core 的绝对路径假设。

### 5.7 独立命令执行与终端会话

最新 upstream 已经不仅依赖 thread 内部工具调用，还额外暴露了 standalone exec：

- `command/exec`
- `command/exec/write`
- `command/exec/terminate`
- `command/exec/resize`

相关通知：

- `command/exec/outputDelta`
- `item/commandExecution/outputDelta`
- `item/commandExecution/terminalInteraction`

`CommandExecParams` 还显式支持：

- `process_id`
- `tty`
- `stream_stdin`
- `stream_stdout_stderr`
- `output_bytes_cap`
- `disable_output_cap`
- `disable_timeout`
- `timeout_ms`
- `cwd`
- `env`
- `size`
- `sandbox_policy`

`app-server/src/command_exec.rs` 进一步说明：

- 命令会话以 `(connection_id, process_id)` 为作用域
- 流式 / TTY exec 必须由客户端提供 `processId`
- `write` / `terminate` / `resize` 都针对连接级 process session

对安卓端的含义：

1. 如果目标是完整功能，安卓端必须支持真正的终端/命令会话，而不是只展示最终输出。
2. 安卓端必须维护“连接不掉线”的 exec session 生命周期。
3. 安卓端需要原生 terminal view、键盘输入、窗口 resize 语义。
4. 一旦 app 退后台、websocket 重连、进程被系统回收，命令会话恢复策略必须单独设计。

### 5.8 Skills、Apps、Plugins、MCP

最新 upstream 里，这块已经不是隐式能力，而是显式协议面：

- `skills/list`
- `skills/config/write`
- `plugin/list`
- `plugin/read`
- `plugin/install`
- `plugin/uninstall`
- `app/list`
- `mcpServer/oauth/login`
- `config/mcpServer/reload`
- `mcpServerStatus/list`
- `mcpServer/resource/read`

相关通知：

- `skills/changed`
- `app/list/updated`
- `mcpServer/oauthLogin/completed`
- `mcpServer/startupStatus/updated`

另外，`core/src/apps/render.rs` 明确把 apps/connectors 描述为：

- 用户消息里的 `app://<connector_id>` 形式
- apps 是 MCP tools 的一层应用包装

`core/src/mcp_skill_dependencies.rs` 还显示出更复杂的宿主责任：

- mention 某些 skill 时，core 可能发现缺失的 MCP 依赖
- core 可能发起 `request_user_input` 询问是否安装
- core 可能更新 MCP config
- core 可能继续触发 OAuth 登录

对安卓端的含义：

1. 如果安卓端要完整承接最新 core，就不能把 skills/plugins/MCP 当成“桌面独有”。
2. 安卓端必须至少能展示、安装、读取 plugin/skill/app 状态，否则会变成半残客户端。
3. 安卓端需要承接 MCP server OAuth 与资源读取流程。

### 5.9 账号、登录与额度

最新账号相关请求包括：

- `account/login/start`
- `account/login/cancel`
- `account/logout`
- `account/read`
- `account/rateLimits/read`

相关通知包括：

- `account/updated`
- `account/rateLimits/updated`
- `account/login/completed`
- `account/addCreditsNudgeEmail/completed`

额外还有：

- `thread/addCreditsNudgeEmail`
- `account/chatgptAuthTokens/refresh`

对安卓端的含义：

1. 账号系统不是单纯的“填 API key”。
2. 安卓端需要承接 ChatGPT 登录、取消、退出、额度展示、刷新 token 等完整链路。
3. 账号状态必须是实时订阅的，不是只读一次。

### 5.10 模型、配置、实验特性、协作模式

最新 upstream 中，这类请求包括：

- `model/list`
- `experimentalFeature/list`
- `experimentalFeature/enablement/set`
- `collaborationMode/list`
- `config/read`
- `config/value/write`
- `config/batchWrite`
- `configRequirements/read`
- `externalAgentConfig/detect`
- `externalAgentConfig/import`

相关通知包括：

- `model/rerouted`
- `configWarning`

对安卓端的含义：

1. 安卓设置页不能只做 appearance 和账号。
2. 如果追求完整功能，模型选择、实验特性、协作模式、配置要求检查都要有原生入口。
3. `configWarning` 说明配置问题也会在运行时推送给宿主，安卓端不能忽略。

### 5.11 Realtime 音频与 WebRTC

最新 realtime 请求包括：

- `thread/realtime/start`
- `thread/realtime/appendAudio`
- `thread/realtime/appendText`
- `thread/realtime/stop`
- `thread/realtime/listVoices`

相关通知包括：

- `thread/realtime/started`
- `thread/realtime/itemAdded`
- `thread/realtime/transcriptUpdated`
- `thread/realtime/outputAudio/delta`
- `thread/realtime/sdp`
- `thread/realtime/error`
- `thread/realtime/closed`

README 还明确说明：

- 可以不传 transport，走 websocket realtime
- 也可以传 `transport.type: "webrtc"`
- 当 browser 或 webview 拥有 `RTCPeerConnection` 时，应该使用 WebRTC 模式，由 app-server 产出 answer SDP

对安卓端的含义：

1. 如果安卓要做语音实时会话，必须自己承担音频采集、播放、会话状态与权限管理。
2. 如果语音或浏览器面板未来放进 `WebView`，upstream 已经允许“browser/webview 持有 `RTCPeerConnection`”的架构。
3. 这不是桌面专属扩展，而是 core 现在已经支持的能力面。

## 6. 从源码倒推：安卓宿主必须承担的运行时责任

这一节不是“协议列项”，而是从 core 内部实现倒推出来的宿主约束。

### 6.1 `CODEX_HOME`、SQLite、日志与运行目录

`core/src/config/mod.rs` 里配置对象显式包含：

- `codex_home`
- `sqlite_home`
- `log_dir`
- `codex_linux_sandbox_exe`
- `main_execve_wrapper_exe`
- `js_repl_node_path`
- `js_repl_node_module_dirs`
- `zsh_path`

`state/src/runtime.rs` 里初始化 SQLite 时显式设置：

- `WAL`
- `NORMAL`
- `busy_timeout = 5s`

这意味着安卓端至少要明确：

1. core 运行时根目录放哪。
2. SQLite 与日志放哪。
3. 这些目录是否都在 app-private storage。
4. 是否支持 Node / JS REPL / zsh 相关能力。

建议冻结结论：

- 安卓端使用 app-private runtime 根目录。
- 不把 `CODEX_HOME` 放在共享存储。
- SQLite、日志、auth、skills、plugins、workspace metadata 全部放同一私有根下。

### 6.2 工作区根目录、绝对路径与 `AGENTS.md`

`core/src/project_doc.rs` 明确说明：

- 项目级文档主文件是 `AGENTS.md`
- 局部覆盖文件是 `AGENTS.override.md`
- core 会从 project root 到 cwd 逐层搜集这些文件
- 最终与 config instructions 组合成运行时说明

`core/src/config_loader/mod.rs` 进一步说明：

- core 会基于 cwd/tree/repo 三层配置加载 `.codex/config.toml`
- repo 层直接依赖 `git rev-parse --show-toplevel`
- 信任链与项目根判断不是 UI 装饰，而是运行时行为的一部分

对安卓端的含义：

1. 安卓端不能只给 core 一个“聊天目录”，而必须设计出稳定的 project root、cwd、workspace absolute path。
2. 如果安卓端要保持和桌面类似的项目语义，最稳的模型仍然是 app-private workspaces。
3. “直接对外部任意目录原地工作”会让 root 发现、文件权限、watcher、git、路径持久化全都变脆。

这里“app-private workspaces 更稳”是基于上述源码约束做的架构推断，不是源码直接写死的产品规则。

### 6.3 文件监控与刷新失效

`core/src/file_watcher.rs` 使用 `notify::recommended_watcher` 建立共享 watcher，并支持多订阅者。

这意味着：

1. core 默认期待文件变更可被监听。
2. skills、project docs、某些运行时状态可能依赖变更感知。
3. 安卓 runtime 如果不能稳定提供本地文件变化事件，就需要明确接受“退化为手动刷新”的后果。

对安卓端产品设计的要求：

- 文件树 UI 需要和 `fs/changed` 通知打通。
- 如果使用外部目录，文件权限与 watcher 的可用性要单独验证。

### 6.4 PTY、shell 与进程控制

`core/src/tools/runtimes/shell.rs`、`core/src/tools/runtimes/unified_exec.rs`、`app-server/src/command_exec.rs`、`utils/pty/src/pty.rs` 共同表明：

- upstream 同时有一次性 shell 和会话式 exec
- 会话式 exec 依赖 `process_id + tty + write_stdin`
- 本地 PTY 在非 Windows 下直接走 `portable_pty::native_pty_system()`
- Unix 路径假设存在 process-group kill 语义

这意味着完整功能的安卓端必须回答四个问题：

1. 本地 runtime 是否真的提供 PTY 能力。
2. 安卓原生 UI 是否提供 terminal view 与键盘桥。
3. app 生命周期变化时如何保证进程不被错误中断或失联。
4. 如果改走远端 exec-server，是否接受本地终端能力下沉。

如果这四点没有闭环，`command/exec` 只能部分可用。

### 6.5 远端 `exec-server` 路线

最新 upstream 其实已经给出另一条架构路线。

`exec-server/src/environment.rs` 通过 `CODEX_EXEC_SERVER_URL` 构建远端环境；
`exec-server/src/protocol.rs` 又定义了：

- `resume_session_id`
- 流式输出序列号
- `after_seq`
- `max_bytes`
- `wait_ms`
- `process/output`
- `process/exited`
- `process/closed`

`session_registry.rs` 还实现了：

- detached session
- attach/re-attach
- TTL
- 被其他连接占用时拒绝 attach

对安卓端的含义：

1. 如果担心本地 PTY、后台进程、文件系统和 lifecycle 太脆，远端 exec-server 是最新 core 已经支持的现实备选。
2. 远端路线能显著减轻 Android 本机对 shell/filesystem/process 的负担。
3. 但它也意味着 Android 端不再是完全本地宿主，需要接受远端依赖与能力裁剪。

### 6.6 登录回调与 device-code 旁路

`login/src/server.rs` 顶部就写明它是 CLI login 的本地 OAuth callback server。
同一文件里又明确构造：

- `http://localhost:{port}/auth/callback`

并且流程里有：

- 本地回调 server
- 可选 `open_browser`
- 收到 `/auth/callback` 后交换 code

这是一套强烈的桌面/CLI 型登录假设。

但最新 upstream 还存在 `device_code_auth.rs`：

- device code 有 15 分钟有效期
- 按 interval 轮询
- 引导用户在外部页面输入一次性 code

对安卓端的含义：

1. 安卓端不能把登录简单理解成“调一个 RPC 就好了”。
2. 安卓宿主必须设计：
   - 如何打开浏览器或 Custom Tabs
   - 如何把回调送回 core
   - localhost callback 在安卓进程模型下是否可靠
3. 如果 localhost callback 不稳，device-code 是最新 upstream 已经存在的正式旁路。

“device-code 更适合 Android/Termux”是基于当前 CLI 型登录实现做的架构推断。

### 6.7 凭证持久化

`login/src/auth/storage.rs` 明确说明：

- `$CODEX_HOME/auth.json` 是正式持久化路径
- 存储模式包括 `File`、`Keyring`、`Auto`、`Ephemeral`
- `Auto` 允许 keyring 失败后回落到 file

这对安卓端有两个直接要求：

1. 安卓端必须决定最终走 file、keystore bridge，还是两者结合。
2. 安卓端不能假设桌面 keyring 语义存在。

最稳的落地方式通常是：

- core 继续使用 app-private file 语义
- 安卓宿主再叠加平台密钥库保护

### 6.8 Skills、系统技能与依赖安装

`core-skills/src/manager.rs` 与 `skills/src/lib.rs` 共同表明：

- system skills 会安装到 `CODEX_HOME/skills/.system`
- 有 marker/fingerprint 机制
- 可安装、更新、移除

这意味着安卓端必须提供：

1. 可写的 `CODEX_HOME/skills`
2. 系统技能升级/重装时的文件写入能力
3. skills 列表刷新与变更通知消费

如果把 skills 目录放在只读资产区，就和 upstream 机制直接冲突。

### 6.9 MCP 依赖发现、安装与 OAuth

`core/src/mcp_skill_dependencies.rs` 表明：

- mention 某些技能时，core 可能发现缺失的 MCP 依赖
- 可能发 `request_user_input` 询问是否安装
- 可能写入 config 中的 MCP servers
- 可能继续触发 OAuth 登录

这意味着安卓端要做完整功能，不能只“支持 MCP 工具调用结果展示”，还必须支持：

- 缺失依赖发现
- 安装确认
- 配置变更
- OAuth 登录
- 状态刷新

### 6.10 Node、JS REPL 与 browser automation

最新 core 里，browser / automation 并不只是“右侧 WebView UI”，还有一层工具运行时：

- `js_repl`
- code mode
- Playwright / connector 类工具

`project_doc.rs` 会把 JS REPL 能力说明注入上下文，
`js_repl/mod.rs` 又意味着宿主必须有 Node 与 module dirs 才能完整跑这类工具。

对安卓端的含义：

1. 如果 Android 不内置 Node 与相关模块目录，这部分能力必须明确禁用或下沉远端。
2. “有 WebView”不等于“有 browser automation”。
3. 右侧浏览器面板和自动化运行时是两层能力，不要混为一谈。

### 6.11 Realtime 音频

`core/src/realtime_conversation.rs` 表明：

- core 负责会话协议和队列
- 宿主负责真正的音频帧输入输出
- 队列满时会直接丢音频帧
- 当前 realtime 明确要求 API key auth

对安卓端的含义：

1. 如果没有原生 mic/speaker bridge 和持续音频任务，不应宣称支持完整 realtime voice。
2. 只有 ChatGPT token 并不等价于能跑当前 realtime audio。

### 6.12 线程/状态持久化与 background terminals

`state/src/runtime/threads.rs` 清楚显示线程元数据会持久化：

- title
- sandbox_policy
- approval_policy
- git_sha
- git_origin_url

`core/src/unified_exec/process_manager.rs` 还说明 background terminals 是一等对象，包含：

- TTL
- 数量上限
- LRU/prune
- session shutdown 时统一 terminate

这说明安卓端不能把“线程列表”当纯展示层。
如果要保留跨重启恢复、历史会话、项目归属、git 关联、后台命令，就必须把 state runtime 视为产品关键基础设施，而不是临时缓存。

### 6.13 Sandbox 与安全边界

`sandboxing/src/manager.rs` 中当前 `SandboxType` 只有：

- `None`
- `MacosSeatbelt`
- `LinuxSeccomp`
- `WindowsRestrictedToken`

没有 Android 专属 sandbox 类型。
结合 `core/src/exec.rs`、`core/src/tools/sandboxing.rs` 与 `exec-server/src/local_file_system.rs` 可推导出：

- core 确实有文件系统 policy enforcement
- approval 也确实是平台无关的
- 但这些不等价于 Android 上存在桌面级 OS sandbox backend

结论：

- Android 上“审批与策略检查可以有”
- “等价强沙箱”没有直接源码证据

这是必须写进安卓方案的真实非对等条件。

## 7. 哪些功能不是 Core 原生，但安卓完整产品仍然必须实现

这一节不是源码直接暴露的 RPC，而是从 core 边界倒推出的安卓产品宿主职责。

### 7.1 原生浏览器面板 / WebView 宿主

core 源码没有提供“右侧浏览器壳”。
它只提供：

- 工具/协议层能力
- realtime 中针对 browser/webview 的 WebRTC 接口提示

因此安卓端必须自己实现：

- `WebView` 容器
- 地址栏、tab、导航、下载、权限
- 页面状态与会话状态管理
- 后续 browser automation bridge

### 7.2 Appearance、布局与多面板壳层

core 不负责：

- 主题模式
- 字体
- 字号
- 侧栏/右栏布局
- 分栏切换
- 卡片视觉系统

这些全部仍然是产品端职责。
如果未来安卓和 Windows 要共享产品语义，应该共享“appearance 模型与 token 语义”，而不是共享 Electron/CSS 实现。

### 7.3 工作区项目分组与原生文件入口

core 只理解 cwd、project root、文件系统和绝对路径。
它不负责：

- 安卓首页的 workspace project 分组
- Clone / Import / Export UI
- 原生文件选择器
- 与系统分享菜单的集成

这些都必须由安卓端承担。

### 7.4 Git 面板与 diff 产品壳

core/state 会保存 git 元数据，但 Git 面板、diff 面板、提交 UI、筛选 UI、冲突处理 UI 不是 core 原生界面。
如果安卓端要完整功能，必须补齐这层原生产品壳。

## 8. 安卓端必须实现的能力清单

以下清单按“是否要完整承接最新 core”划分。

| 能力域 | 安卓端最低要求 | 若追求完整功能，还需要 | 依据 |
| --- | --- | --- | --- |
| 连接层 | websocket JSON-RPC、`initialize`、断线重连 | 健康检查、auth token、通知裁剪、过载退避 | `app-server/README.md` |
| 线程层 | 新建、恢复、列表、读取 | 归档、取消归档、重命名、回滚、压缩、metadata 更新、background terminals | `common.rs` |
| Turn 层 | `turn/start`、中断、基础流式消息 | steer、review、plan、reasoning、diff、tool progress | `common.rs` |
| 审批层 | 命令/文件审批 | 权限审批、问卷输入、token refresh、tool call 回包 | `common.rs`, `v2.rs` |
| 文件层 | 工作区目录、绝对路径、文件读写 | 目录树、metadata、copy/remove、watch/unwatch、`fs/changed` | `common.rs`, `v2.rs` |
| 终端层 | 至少能展示命令输出 | PTY、stdin 写入、resize、terminate、长期 exec session | `command_exec.rs`, `pty.rs`, `unified_exec.rs` |
| Skills/Plugins/MCP | skills 列表与变更感知 | plugin install/uninstall、MCP OAuth、resource read、依赖安装流 | `common.rs`, `mcp_skill_dependencies.rs` |
| 账号层 | 登录、登出、当前账号、额度展示 | ChatGPT token refresh、取消登录、device-code 旁路、加余额引导链路 | `common.rs`, `login/*` |
| 配置层 | 读配置、写关键配置 | batch write、requirements 检查、实验特性、协作模式、external agent import | `common.rs` |
| Realtime | 可不做 | 音频输入输出、voice list、WebRTC/browser-webview bridge | README, `v2.rs`, `realtime_conversation.rs` |
| Browser Host | 不属于 core | 安卓原生 `WebView` 宿主与后续 bridge | 源码边界推断 |
| Appearance/Product Shell | 不属于 core | 原生主题、布局、多面板壳层 | 源码边界推断 |
| Node/Automation | 可裁剪 | JS REPL、browser automation、code mode 对齐 | `project_doc.rs`, `js_repl/mod.rs` |
| 远端宿主 | 可不做 | `CODEX_EXEC_SERVER_URL`、remote exec/filesystem/session | `exec-server/*` |

## 9. 建议冻结的安卓架构决策

以下决策建议在开工前拍板，否则后面返工成本很高。

### 9.1 宿主路线

建议先明确只选下面两条中的一条为主路线：

1. 本地等价宿主
   目标：Android 本机尽量完整承接 core。
   代价：要补齐 PTY、git、文件系统、登录桥、Node、长期 session、音频与安全边界。

2. 远端 exec 宿主
   目标：Android 端以 UI/状态/账号为主，exec/filesystem/session 下沉到 `exec-server`。
   代价：接受远端依赖，并明确哪些本地能力被裁剪。

### 9.2 runtime 根目录

建议冻结：

- 所有 runtime 资产放 app-private storage
- `CODEX_HOME`、SQLite、日志、auth、skills、plugins、workspace metadata 不落共享存储

### 9.3 工作区模型

建议冻结：

- 首版工作区使用 app-private workspaces
- 入口是 Clone / Import / Export
- 不默认支持任意外部目录原地工作

理由：

- core 对绝对路径、project root、watcher、git、`AGENTS.md` 搜索都有强假设

### 9.4 登录方案

建议冻结：

- 先验证 localhost callback 是否在安卓进程模型下足够稳
- 如果不稳，尽早切到 Android bridge 或 device-code 路线

### 9.5 浏览器方案

建议冻结：

- 右侧浏览器由安卓原生 `WebView` 持有
- 不把浏览器壳做进 core 侧
- 不把浏览器 UI 等价理解为 MCP server

### 9.6 终端方案

建议冻结：

- 如果产品目标真的是“完整功能”，就把 PTY / terminal 当一等公民做
- 不要假设只展示 stdout 文本就能替代 `command/exec/*`

### 9.7 Node / automation 方案

建议冻结：

- 是否在 Android 本机内置 Node
- 是否支持 JS REPL / browser automation
- 如果不支持，是否明确下沉远端

### 9.8 安全边界

建议冻结：

- 安卓首版明确接受“无桌面级等价 sandbox”的现实
- 这是能力差异，不是后面再补一句“加强安全”就能消掉

## 10. 分阶段落地建议

### P0：跑通 core 连接与最小会话

必须完成：

- 启动 `app-server`
- websocket 连接、`initialize`
- `thread/start`
- `turn/start`
- 基础流式 transcript
- `item/commandExecution/requestApproval`
- `item/fileChange/requestApproval`
- `account/read`

### P1：完整聊天宿主

必须完成：

- `turn/interrupt`
- `request_user_input`
- 账号登录流
- 配置读写
- model list
- appearance 与基础设置
- 稳定线程列表与历史恢复

### P2：完整本地工作流

必须完成：

- 文件系统 RPC
- app-private workspace
- Git 面板壳
- `command/exec/*`
- 终端视图
- `AGENTS.md` / project root 语义
- background terminals

### P3：生态与扩展能力

必须完成：

- skills / plugins / apps
- MCP 依赖发现、安装、OAuth
- config requirements
- external agent config import
- Node/automation 取舍落地

### P4：实时语音与高级交互

必须完成：

- realtime audio
- voice list
- WebRTC / WebView bridge
- 更完整的 browser automation 产品壳

## 11. 当前必须承认的技术风险

1. websocket 传输在 upstream README 中仍标记为实验性。
2. 当前 upstream 没有 Android 专属 sandbox 类型。
3. 登录流默认是 CLI / localhost callback 导向，安卓宿主需要补桥。
4. `command/exec` 的完整能力依赖长期连接、PTY、process session 管理，安卓生命周期会让它比桌面更脆。
5. skills/plugins/MCP 在最新 upstream 已经是正式能力面，安卓若暂时不做，要明确写成“能力裁剪”，不能误称“已完整对齐 core”。
6. Node / JS REPL / browser automation 若不本地提供，必须显式转远端或禁用。
7. realtime audio 当前有认证与宿主音频桥限制，不应草率承诺完整可用。
8. 最新 core 并没有把 Android/Termux 当 first-class host 明确建模。当前抽象仍主要围绕 Unix/Linux/macOS/Windows 展开。

## 12. 对安卓端立项的最终结论

如果目标是“安卓端完整功能”，那么基于最新 upstream 源码，安卓端必须被定义成：

- 一个原生产品宿主
- 一个 runtime 管理器
- 一个长期 websocket JSON-RPC 客户端
- 一个文件/工作区/Git/终端/浏览器/登录/设置系统的整合体
- 一个清楚知道自己是走“本地等价宿主”还是“远端 exec 宿主”的平台

而不是：

- 一个聊天页面
- 一个桌面前端的简单移植
- 一个只会 `thread/start + turn/start` 的轻客户端

这就是当前 latest `Codex` core 源码对安卓端提出的真实能力边界。
