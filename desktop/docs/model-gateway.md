# Model Gateway 设计说明

本项目在桌面端主进程内提供一个本地 HTTP 网关（`modelGateway`），对 core 暴露 **OpenAI Responses** 风格的最小接口集：

- `GET /v1/models`
- `POST /v1/responses`

目标：

- **内部规范协议（canonical）只有 `/v1/responses`**，避免引入 `/v1/chat/completions` 的二次维护面。
- 支持 `vendor:model` 命名约定，让多厂商模型在同一系统内共存。
- **任何显式 model 变更都必须确认（fail-closed）**，并支持自动 fallback（同样需要确认）。

## 1. `/v1/models`（Codex 兼容）

返回结构严格为：

```json
{ "models": [ /* ModelInfo[] */ ] }
```

约束：

- 只返回 `supportsTools=true` 的模型（系统不允许配置“不可工具调用”的模型）。
- `slug` 使用统一命名：`vendor:model`。
- `ModelInfo` 字段满足 core 解析需要（至少包含 `slug`、`display_name`、`supported_reasoning_levels`、`shell_type`、`visibility`、`truncation_policy`、`experimental_supported_tools` 等）。

## 2. `/v1/responses`（状态机与确认）

### 2.1 基本输出

非流式（`stream=false`）：

- 网关返回 JSON `response` 对象，`output` 内含 `response.output_item.done` 的 `item` 列表。

流式（默认 `stream=true`）：

- 网关返回 SSE（`text/event-stream`），事件 `event:` 为 `type`，`data:` 为 JSON。
- 响应头始终回传 `x-codex-turn-state`（用于同 turn 粘性路由）。

### 2.2 Fallback（模型不存在时）

当请求的 `model` 不在网关“工具可用模型目录”里，但目录存在可用替代模型时：

1. 首包不执行模型，返回一个 `request_user_input` 的 `function_call`（用于确认是否切换）。
2. 同一个 turn 内，必须带着同一个 `session_id + x-codex-turn-state` 回传 `function_call_output` 并匹配 `call_id`。
3. 未确认前的后续请求直接 `409`（fail-closed）。

### 2.3 显式 Model Switch（模型变化时）

当同一 `session_id` 下，用户显式传入的 `model` 与上一次执行的模型不同：

1. 首包不执行模型，返回 `request_user_input` 的 `function_call` 进行确认。
2. 同 turn 回传匹配的 `function_call_output` 才会执行切换后的模型。
3. 未确认前后续请求 `409`（fail-closed）。

补充：如果请求未显式提供 `model`，网关会默认沿用该 `session_id` 的“上一次已确认并执行的模型”。

## 3. Turn 粘性路由（fail-closed 收口点）

- 网关以 `turnKey = session_id + "::" + x-codex-turn-state` 作为 pending 确认的键。
- 任何 pending 确认未满足（缺少或 `call_id` 不匹配）都不会“猜测用户意图”，直接阻断。

## 4. Anthropic 真实适配（Messages -> Responses）

上游调用：`POST /v1/messages`（Anthropic）。

输入映射（Responses -> Anthropic）：

- `message.content.input_text/output_text` -> `text`
- `function_call` -> `tool_use`
- `function_call_output` -> `tool_result`

输出映射（Anthropic -> Responses）：

- `text` -> `message/output_text`
- `tool_use` -> `function_call`

### 4.1 图片输入策略（默认 fail-closed）

Anthropic 输入图片目前只接受 `data:` URL（base64）。

- 若 `input_image.image_url` 不是 `data:` URL：直接 `400`（fail-closed）
- 远程 URL 的 fetch/代理/缓存策略后续可作为显式开关加入（避免引入隐性网络与安全面）

### 4.2 真流式桥接（Anthropic SSE -> Responses SSE）

对于 `stream=true` 且 `vendor=anthropic` 的请求，网关会逐事件桥接：

- 先发送 `response.created`
- 再发送 `response.output_item.added`（assistant message，显式 `item.id`，用于 core 设置 active item）
- 再逐段发送 `response.output_text.delta`
- 结束时发送 `response.output_item.done`（同一个 message id，包含完整文本）
- 最后发送 `response.done`（含 usage）

这样可以避免 core 侧的约束错误：`response.output_text.delta` 必须在 active item 存在后才能被接受。

## 5. Desktop 接线（让 app-server 走网关）

桌面端在启动 `codex app-server` 前会先启动本地网关，然后通过以下方式让 core 走本地网关：

- 启动参数强制：`-c model_provider=ollama`（选择 OSS provider：Responses over HTTP，无 websockets、无需 OpenAI auth）
- 通过环境变量注入 base url：`CODEX_OSS_BASE_URL=http://127.0.0.1:<port>/v1`

从而 core 的 `/v1/models` 与 `/v1/responses` 都会打到本地网关，实现多厂商共存与统一确认策略。

## 6. OpenAI 兼容 Responses 厂商（透传）

除 `anthropic:*` 外，其它厂商按“OpenAI 兼容 Responses”透传：

- 非流式：网关向上游 `POST {BASE_URL}/responses`，并把 `vendor:model` 的 `model` 改写为纯 `model`（去掉 `vendor:` 前缀）
- 流式：网关对上游 SSE 做字节级透传（仍会回传 `x-codex-turn-state`）

环境变量约定：

- `openai:*`
  - `OPENAI_API_KEY`（必需）
  - `OPENAI_BASE_URL`（可选，默认 `https://api.openai.com/v1`）
- 其它 `vendor:*`
  - `CODEX_VENDOR_<VENDOR>_BASE_URL`（必需）
  - `CODEX_VENDOR_<VENDOR>_API_KEY`（必需）
  - `<VENDOR>` 会做归一化：转大写并将 `-` 等非字母数字替换为 `_`。例如 `deepseek` -> `CODEX_VENDOR_DEEPSEEK_BASE_URL`。
