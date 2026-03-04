# Codex (1).dmg 前端原型功能闭环蓝图（子代理汇总）

## 1. 分析输入
- 原型（解包产物）
  - `D:/github/codex/codex_extracted_source/source/.vite/build/main.js`
  - `D:/github/codex/codex_extracted_source/source/.vite/build/preload.js`
  - `D:/github/codex/codex_extracted_source/source/webview/index.html`
  - `D:/github/codex/codex_extracted_source/source/webview/assets/*`
- 当前可维护工程
  - `D:/github/codex/codex-full/desktop`

## 2. 功能闭环定义
每项按 6 维判定：
1) UI 可触发 2) 状态可承接 3) IPC 主进程通道 4) 后端调用 5) 错误处理 6) 自动化验证。

## 3. 领域级功能清单（原型对照）

### 3.1 会话与线程
- 原型能力
  - 本地/远端会话路由
  - 线程新建/切换/归档/重命名/搜索/分叉（含 worktree 方向）
  - plan/diff、attempt 切换、会话级事件回流
- 当前状态
  - 已有：`thread/list/read/resume/fork/archive/unarchive/rollback`，`turn/start/interrupt/steer`，plan/diff/tool events/transcript
  - 缺口：thread compact/closed/token usage/realtime 分支、远端任务流与 attempt 模型
- 闭环等级：`部分闭环`

### 3.2 审批与交互
- 原型能力
  - command approval、patch approval、tool requestUserInput、tool call
- 当前状态
  - 已有：command/file approval
  - 缺口：`item/tool/requestUserInput`、`item/tool/call`、`applyPatchApproval`、`execCommandApproval`、`account/chatgptAuthTokens/refresh`
- 闭环等级：`部分闭环`

### 3.3 设置中心（10 域）
- 原型能力
  - General / Agent / Git / MCP / Personalization / Remote / Usage / Worktrees / Local Environments / Skills（另有 Data Controls）
- 当前状态
  - 10 域骨架与读写逻辑已接入，可操作
  - 仍缺：Data Controls、部分云端联动项
- 闭环等级：`已闭环（10 域） + 扩展未闭环`

### 3.4 账号、Skills、Apps
- 原型能力
  - 登录态迁移、authStatus 变化、app list 更新、skills 多源管理
- 当前状态
  - 已有：account/read、rateLimits/read、skills list/write
  - 缺口：登录完成事件链、authStatusChange、app/list 更新面板
- 闭环等级：`部分闭环`

### 3.5 Remote / Worktree
- 原型能力
  - 远端连接配置 + 执行编排
  - worktree 生命周期与 handoff/move
- 当前状态
  - 已有：remote-ssh 配置读写、worktree keep-count
  - 缺口：执行编排与生命周期控制
- 闭环等级：`部分闭环`

### 3.6 本地系统能力（主进程）
- 原型能力
  - 文件读写、路径/对话框、PTY、SQLite、OAuth deep link、外部打开
- 当前状态
  - 已有：文件/路径/外链/本地配置读写
  - 缺口：PTY+SQLite 的产品级整合链、更新与诊断通道
- 闭环等级：`部分闭环`

## 4. IPC 与 app-server 关键映射（原型提取）
- 关键 channel（原型）
  - `codex_desktop:message-from-view`
  - `codex_desktop:message-for-view`
  - `codex_desktop:worker:${id}:from-view`
  - `codex_desktop:worker:${id}:for-view`
  - `codex_desktop:show-context-menu`
  - `codex_desktop:get-sentry-init-options`
  - `codex_desktop:get-build-flavor`
- 关键 message type（原型）
  - `mcp-request`（client request）
  - `mcp-notification`（client notification）
  - `mcp-response`（server request 回包）

## 5. 协议覆盖率（当前工程）
- ServerRequest：`2/7`（28.6%）
  - 已实现：command/file approval
  - 未实现：tool request/input、tool call、chatgpt token refresh、applyPatchApproval、execCommandApproval
- ServerNotification：`24/46`（约 52.2%）
  - 重点未实现：`thread/closed`、`thread/tokenUsage/updated`、`thread/compacted`、`thread/realtime/*`、`app/list/updated`、`authStatusChange`、`account/login/completed`、`configWarning`、`deprecationNotice` 等

## 6. 三迭代落地（可验证）

### Iteration A（P0，先打通协议主干）
- 目标
  - 让 ServerRequest 7/7 全进入处理分支（至少最小可用处理，不再 default reject）
  - 通知覆盖补到 >= 30/46
- 交付
  - 增加 5 类 ServerRequest handler
  - 补 `account/updated`、`account/rateLimits/updated`、`app/list/updated`、`thread/closed`、`mcpServer/oauthLogin/completed`
- 验收
  - 单测：协议 handler 覆盖
  - 回放测试：通知映射新增用例

### Iteration B（P1，会话/账号可运维闭环）
- 目标
  - 会话状态机支持 closed/compacted/token usage/realtime 最小映射
  - 账号状态支持 login-completed/auth-status 推送
- 交付
  - session reducer/eventFlow 扩展
  - settings 或独立账号面板补状态展示
- 验收
  - E2E 场景 6 条（会话3 + 账号2 + apps/skills1）

### Iteration C（P2，执行域与稳定性收口）
- 目标
  - 补 remote/worktree 执行闭环
  - 建立协议防回归门禁
- 交付
  - worktree 生命周期操作链
  - 协议覆盖报告 + CI 阈值
- 验收
  - 通知回放压测（大批量事件）
  - CI 报告稳定绿

## 7. 当前建议执行顺序（直接进入开发）
1. 先做 Iteration A 的协议覆盖（收益最大，风险最可控）
2. 同步补测试基线，避免后续回归
3. 再进 Iteration B 的会话/账号状态扩展

## 8. 备注
- 解包产物是发布态，存在混淆与版本差异；不能逐行复刻，应按“行为与协议”对齐。
- 现有 `codex-full/desktop` 已具备良好可维护骨架，建议继续增量实现而非重写。
