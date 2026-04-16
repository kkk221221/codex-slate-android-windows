# 内嵌浏览器 Agent 工具设计

## 1. 目标

把当前桌面端里已经存在但尚未接通的内嵌浏览器能力，设计成一个可以在设置页 `MCP Servers` 中单独开启/关闭的内建工具入口。

最终效果：

- 设置页里出现一个独立卡片：`Embedded Browser`
- 用户可以像管理其他 MCP Server 一样开关它
- Agent 只看到一个工具：`embedded_browser`
- 这个工具可以覆盖内嵌浏览器的完整可控面，而不是零散的半接线接口
- 实际执行仍复用桌面主进程现有的浏览器宿主与 CDP 驱动

## 2. 当前现状

当前代码已经具备三块能力，但它们停在中间没有形成闭环。

### 2.1 已经存在的能力

- Electron 主进程已经有真实浏览器宿主：
  - `BrowserHostManager`
  - `DesktopBrowserSessionService`
  - `DesktopCdpBrowserSessionDriver`
- 右侧面板已经能承载 `WebContentsView`
- 主进程已经有浏览器 IPC：
  - `invokeBrowserHost`
  - `invokeBrowserSession`
  - `getBrowserSessionToolSpecs`
  - `invokeBrowserSessionTool`
- 浏览器动作协议已经存在：
  - `BrowserSessionCommand`
  - `browser_*` 工具定义

### 2.2 当前断点

- 线程启动时只注册 `desktop.execCommand` / `desktop.openExternal` / `desktop.echo`
- `browser_*` 工具没有被注入线程的 `dynamicTools`
- renderer 的动态工具执行层只支持 `desktop.*`
- 现有浏览器工具定义虽然存在，但既没有作为 MCP Server 暴露，也没有作为可执行动态工具接通

### 2.3 当前实现不应继续扩展的地方

当前 `browser_*` 是一组面向内部实验的细粒度工具名。它适合内部协议和单元测试，不适合直接成为面向 Agent 的产品化接口，原因如下：

- 工具数量多，暴露面碎片化
- 参数模型不统一
- 现在大量动作仍依赖脆弱的 CSS selector
- 没有线程隔离模型
- 没有用户控制权仲裁模型
- 没有统一安全策略入口

因此，产品化时不应直接把 `browser_*` 原样暴露给 Agent，而应对外收敛成一个工具，对内继续映射到命令总线。

## 3. 产品决策

### 3.1 设置页表现

在 `Settings > MCP Servers` 中新增一个固定卡片：

- 名称：`Embedded Browser`
- 类型：`Built-in`
- 描述：`Lets Codex operate the desktop app's embedded browser.`
- 开关：启用/禁用
- 状态标签：
  - `Available`
  - `Disabled`
  - `Desktop unavailable`
  - `User control locked`
- 附加说明：
  - 工具数显示为 `1 tool`
  - 资源显示为 `0 resources`
  - 模板显示为 `0 templates`

这张卡片不是“本地可执行 MCP 进程”，而是“桌面内建 MCP Server”。它要与现有 MCP Server 列表并列显示，但来源是内建能力，不是外部命令。

### 3.2 Agent 侧表现

对 Agent 只暴露一个工具：

- 工具名：`embedded_browser`

不再直接暴露 `browser_get_state`、`browser_click`、`browser_snapshot` 等多个工具名。

原因：

- 设置页可以把它当成一个独立能力开关
- Agent 的工具空间更稳定
- 后续可以在不改工具名的情况下扩展动作集合
- 更容易做权限和安全控制

## 4. 总体架构

## 4.1 设计原则

- 浏览器展示层继续留在桌面主进程
- Agent 工具发现与开关继续走 MCP 体系
- MCP 层只负责“可发现、可配置、可调用”
- 浏览器动作执行继续复用现有 `BrowserHostManager` 和 `DesktopBrowserSessionService`
- 对外一个工具，对内一个统一命令路由

## 4.2 推荐架构

推荐把它做成“内建 MCP Server + 主进程 Browser Bridge”，而不是额外的本地 sidecar 可执行进程。

原因：

- 浏览器宿主已经在 Electron 主进程里
- 额外 sidecar 进程还需要再建立到桌面主进程的 IPC
- 打包、路径、权限、升级成本都会显著增加
- 当前项目已经有桌面主进程和 app-server 的双向链路，适合直接加一层 bridge

## 4.3 分层

### A. Renderer 层

职责：

- 在设置页显示 `Embedded Browser` 卡片
- 切换 enabled 状态
- 展示工具可用性与错误状态

### B. Desktop Main 层

职责：

- 持有真实浏览器宿主
- 管理可视 `WebContentsView`
- 执行浏览器动作
- 维护浏览器 session 注册表
- 接收来自 app-server 的 browser tool call

### C. App Server / Core 层

职责：

- 把 `Embedded Browser` 作为内建 MCP Server 列入状态列表
- 根据配置决定是否暴露该工具
- 将 `embedded_browser` 工具调用转发到桌面 bridge

## 5. 配置模型

## 5.1 配置键

沿用现有 `mcp_servers.*` 写入模式。

建议配置如下：

```toml
[mcp_servers.embedded_browser]
enabled = true
transport = "desktop_builtin"
capability = "embedded_browser"
```

可选扩展配置：

```toml
[desktop.embedded_browser]
default_control_mode = "assistant"
session_scope = "thread"
max_tabs_per_session = 8
allow_file_upload = false
allow_downloads = false
allow_js_evaluate = true
allow_cookie_write = false
allow_storage_write = false
redact_sensitive_fields = true
```

说明：

- `mcp_servers.embedded_browser.enabled` 用于设置页开关
- `transport = "desktop_builtin"` 用于让 core 将其识别为桌面内建 MCP
- `capability = "embedded_browser"` 用于区分未来其他桌面内建能力
- 细粒度策略配置放在 `desktop.embedded_browser.*`

## 5.2 为什么不只写在 `desktop.*`

因为设置页当前 MCP 开关是围绕 `mcp_servers.${name}.enabled` 设计的。为了最小改动接入现有 UI、状态读取和配置写入，必须保留 `mcp_servers.embedded_browser` 这一入口。

## 6. 设置页设计

## 6.1 MCP 页面新增卡片

`Embedded Browser` 卡片信息：

- 标题：`Embedded Browser`
- 副标题：`1 tool | 0 resources | 0 templates`
- 描述：`Allows Codex to inspect and control the desktop app's embedded browser.`
- 状态说明：
  - 已开启且桌面在线：`Available`
  - 已关闭：`Disabled`
  - 桌面主进程未暴露浏览器 bridge：`Desktop unavailable`
  - 浏览器当前被用户锁定控制：`User control locked`
- 右侧操作：
  - Toggle 开关
  - `Open Browser Panel` 按钮
  - `Reset Sessions` 次级按钮

## 6.2 用户心智

用户在设置页看到的是“一个能力开关”，不是一堆离散动作。

Agent 看到的是：

- 有这个工具，或者没有这个工具

而不是：

- 今天 14 个浏览器工具，明天 23 个浏览器工具

## 7. 执行架构设计

## 7.1 线程隔离

当前 `browserHostManager` 是全局单实例，这不适合真正的 Agent 工具调用。

设计改造：

- 新增 `BrowserSessionRegistry`
- 以 `threadId` 为主键维护逻辑会话
- 每个线程拥有自己的标签页集合、历史、控制状态
- UI 当前显示哪个线程，就把该线程会话 attach 到右侧面板
- 非当前线程的浏览器会话保持后台存在，但不 attach

推荐配置：

- 默认 `session_scope = "thread"`

原因：

- 避免多个线程/agent 抢同一浏览器
- 线程关闭时可自然销毁会话
- 对用户更可解释

## 7.2 控制权模型

新增三态控制权：

- `assistant`
- `user`
- `user_locked`

规则：

- `assistant`：Agent 工具调用可直接执行
- `user`：Agent 工具调用仍可执行，但会在 UI 中标记“Agent resumed control”
- `user_locked`：Agent 工具调用直接失败，返回结构化错误，要求用户先解除锁定

这比当前的 `assistant` / `user` 两态更适合长期运行。

## 7.3 主进程 Browser Bridge

Desktop Main 新增一个统一入口，例如：

- `desktopBrowserBridge.run(threadId, command)`

它内部：

- 找到对应 `threadId` 的浏览器会话
- 如果会话不存在则按策略创建
- 将外部工具动作映射为内部 `BrowserSessionCommand`
- 调用 `DesktopBrowserSessionService`
- 返回标准化结果

## 7.4 Core 与 Desktop 间的桥

core 需要新增一种内建 MCP transport：

- `desktop_builtin`

行为：

- 配置启用时，`listMcpServerStatus` 返回一条名为 `embedded_browser` 的 server
- 该 server 包含 1 个 tool：`embedded_browser`
- 当 tool 被调用时，core 不走外部进程，而是通过 app-server 到 desktop main 的桥请求执行

这样可以避免额外 sidecar 可执行文件。

## 8. 工具协议设计

## 8.1 对外工具名

```json
{
  "name": "embedded_browser"
}
```

## 8.2 输入模型

对外统一为：

```json
{
  "action": "string",
  "session": {
    "threadId": "optional-string",
    "createIfMissing": true
  },
  "target": {},
  "options": {}
}
```

其中：

- `action` 决定动作类别
- `session` 指定线程级浏览器会话
- `target` 放动作对象
- `options` 放行为开关、超时、截图、返回格式等

## 8.3 动作分组

### A. 会话与标签

- `get_state`
- `create_tab`
- `activate_tab`
- `close_tab`
- `list_tabs`
- `set_control_mode`
- `reset_session`

### B. 导航

- `navigate`
- `go_back`
- `go_forward`
- `reload`
- `stop_loading`
- `open_external`

### C. 页面读取

- `snapshot`
- `screenshot`
- `get_html`
- `get_text`
- `get_accessibility_tree`
- `list_interactive_elements`
- `query_elements`
- `find_text`

### D. 元素交互

- `click`
- `double_click`
- `hover`
- `focus`
- `blur`
- `type`
- `press_key`
- `select_option`
- `check`
- `uncheck`
- `drag`
- `scroll`
- `upload_files`

### E. 执行与诊断

- `evaluate`
- `get_console_messages`
- `get_network_requests`
- `wait_for`
- `wait_for_navigation`
- `wait_for_idle`

### F. 状态读写

- `get_cookies`
- `set_cookies`
- `clear_cookies`
- `get_local_storage`
- `set_local_storage`
- `remove_local_storage`
- `get_session_storage`
- `set_session_storage`
- `remove_session_storage`

## 8.4 不再直接暴露 CSS selector 字符串为唯一控制手段

当前实现最大的问题之一是 selector 太脆弱。

设计改造：

- 每次 `snapshot` / `list_interactive_elements` 返回稳定 `elementRef`
- `elementRef` 由主进程缓存，绑定到具体 DOM 节点路径和快照代次
- 后续交互优先使用 `elementRef`
- 仍兼容 fallback selector

建议统一 target 结构：

```json
{
  "elementRef": "el_123",
  "selector": {
    "kind": "css",
    "value": "#submit"
  }
}
```

优先级：

1. `elementRef`
2. 结构化 selector
3. 纯字符串 selector

## 8.5 截图与返回模型

所有动作统一返回：

```json
{
  "ok": true,
  "session": {
    "threadId": "thread_123",
    "tabId": "tab_456"
  },
  "page": {
    "url": "https://example.com",
    "title": "Example"
  },
  "result": {},
  "artifacts": {
    "screenshotDataUrl": null
  },
  "warnings": []
}
```

好处：

- Agent 不需要适配很多种返回形状
- 可以统一挂接截图、告警、调试信息

## 9. 与现有代码的映射

## 9.1 保留并复用

以下代码保留：

- `BrowserHostManager`
- `DesktopBrowserSessionService`
- `DesktopCdpBrowserSessionDriver`
- `SessionRightPanel`
- `BrowserSessionCommand`

## 9.2 重构方向

### 现有 `browser_*` 工具定义

改成内部适配层，不再作为最终对外工具集合。

建议：

- `browserSessionTools.ts` 保留参数解析逻辑
- 新增 `embeddedBrowserTool.ts`
- `embeddedBrowserTool.ts` 负责：
  - 对外单工具 schema
  - `action -> BrowserSessionCommand` 的映射
  - 返回结果标准化

### 动态工具链

不再把浏览器能力通过线程 `dynamicTools` 注入。

原因：

- 用户明确要求它出现在 MCP 页面中
- 动态工具更适合会话临时能力
- 浏览器是桌面全局能力，更适合 MCP / settings 可配置入口

## 9.3 settings 层最小改动策略

当前 Settings 页已经支持：

- 展示 MCP server status
- 切换 `mcp_servers.${name}.enabled`

因此最小改动是：

- core 让 `listMcpServerStatus` 多返回一条 `embedded_browser`
- renderer 不需要新页面，只需要把它像普通 server 一样展示
- 额外为这张卡片增加“Built-in”徽标与专属文案

## 10. 安全设计

## 10.1 默认关闭

`Embedded Browser` 默认应为关闭。

原因：

- 它能代表用户控制真实网页
- 风险高于普通文本类 MCP

## 10.2 高风险动作开关

以下动作需要单独策略位：

- `evaluate`
- `upload_files`
- `set_cookies`
- `set_local_storage`
- `set_session_storage`
- 未来的下载、剪贴板、权限授权

建议默认值：

- `allow_js_evaluate = true`
- `allow_file_upload = false`
- `allow_cookie_write = false`
- `allow_storage_write = false`
- `allow_downloads = false`

## 10.3 敏感信息脱敏

快照、HTML、文本读取、console/network 输出都必须支持脱敏。

默认启用：

- 隐藏 password input 的值
- 隐藏信用卡、token、cookie 中常见敏感字段
- 对 `Authorization`、`Cookie`、`Set-Cookie` 做默认红线处理

## 10.4 用户接管优先级

当用户在 UI 中把浏览器切到 `user_locked`：

- Agent 的浏览器工具调用必须失败
- 返回错误：

```json
{
  "ok": false,
  "error": {
    "code": "USER_CONTROL_LOCKED",
    "message": "Embedded browser is locked for user control."
  }
}
```

## 11. 全面能力补足清单

当前实现只覆盖了基础 CDP 动作。要达到“Agent 可以全面操作浏览器任何细节”，需要补足以下能力。

### 第一层：闭环必需

- 单工具入口 `embedded_browser`
- MCP 设置页开关
- core 到 desktop 的 bridge
- 线程级 session registry
- 稳定 `elementRef`

### 第二层：高频动作完备

- hover
- select option
- file upload
- drag and drop
- stop loading
- wait for navigation
- console log capture
- network request capture
- accessibility tree snapshot

### 第三层：高级调试与状态控制

- cookie 读写
- localStorage / sessionStorage 读写
- permission 策略
- user agent / locale / viewport 模拟
- download 策略控制

## 12. 测试设计

## 12.1 单元测试

保留并扩展：

- `BrowserHostManager`
- `DesktopBrowserSessionService`
- `embeddedBrowserTool` 的 `action -> command` 映射
- 配置开关与 settings reducer

## 12.2 集成测试

新增：

- 设置页打开/关闭 `Embedded Browser`
- 配置写入 `mcp_servers.embedded_browser.enabled`
- core 能在 status 列表返回该 server

## 12.3 真实 e2e

必须新增至少一条真实链路：

1. 在设置页开启 `Embedded Browser`
2. 新开线程
3. Agent 调用 `embedded_browser`
4. 打开标签页并导航到测试页面
5. 获取快照
6. 点击、输入、提交
7. 返回截图或页面状态

这是当前浏览器功能缺失的关键测试闭环。

## 13. 实施顺序

### Phase 1: 产品闭环

- 设置页卡片
- 配置写入
- core 内建 MCP server 状态返回

### Phase 2: 工具闭环

- `embedded_browser` 单工具 schema
- bridge 转发
- 对内映射到现有 `BrowserSessionCommand`

### Phase 3: 线程化与稳定引用

- `BrowserSessionRegistry`
- `threadId` 作用域
- `elementRef`

### Phase 4: 高级能力

- console / network / storage / upload / drag

### Phase 5: 安全收口

- 用户锁定
- 写操作策略开关
- 敏感信息脱敏

## 14. 关键取舍

### 取舍 1：一个工具，不是一组工具

选择一个工具。

原因：

- 满足用户对“设置页单独一个工具”的诉求
- Agent 的工具面稳定
- 更方便以后扩展

### 取舍 2：MCP，不是动态工具

选择 MCP。

原因：

- 需要在设置页单独开关
- 需要成为长期桌面能力
- 不应绑死在每个线程启动参数里

### 取舍 3：内建桥，不是外部 sidecar

优先选择内建 bridge。

原因：

- 当前浏览器宿主就在 desktop main
- 少一个进程和少一层 IPC
- 打包简单

## 15. 最终结论

推荐的最终方案是：

- 在 `MCP Servers` 页面增加一个内建 server：`Embedded Browser`
- 通过 `mcp_servers.embedded_browser.enabled` 控制启停
- 对 Agent 只暴露一个工具：`embedded_browser`
- 该工具用 `action` 参数承载完整浏览器控制面
- 内部继续复用现有 `BrowserHostManager` / `DesktopBrowserSessionService`
- 新增 core 到 desktop 的内建 MCP bridge
- 引入线程级浏览器 session 和稳定 `elementRef`

这样既能最大化复用当前半接好的实现，也能把产品入口、工具协议、执行链路和安全边界一次性收束成可长期维护的方案。
