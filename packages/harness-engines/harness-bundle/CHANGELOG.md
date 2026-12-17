# 变更日志

发布入口：`dsh-harness-bundle`。六个发布包共享版本 `0.3.0-alpha.4`；版本标题需与 `package.json` 和 tag 精确一致。

## 0.3.0-alpha.4 — 2026-12-17

- 同版包：`dsh-harness-bundle`、`dsh-harness`、`dsh-harness-engine-acp`、`dsh-harness-engine-claude`、`dsh-harness-engine-codex`、`dsh-harness-engine-pi`，统一升至 `0.3.0-alpha.4`。
- ACP `unavailableModels` 默认排除 `gemini-4-argon`，动态目录与静态回退都过滤；字段缺失时补齐默认值，显式 `[]` 可恢复，覆盖默认模型晋升、监听刷新与旧绑定会话路径。
- 外部引擎遵守回答模式硬边界：Chat/Plan 或状态不可读时 fail-closed，不启动新进程、不复用旧会话，拒绝权限请求并丢弃旧会话；Agent/Debug 保持原有行为。

## 0.3.0-alpha.3 — 2026-12-17

## 0.3.0-alpha.3 — 2026-12-17

- 同版包：`dsh-harness-bundle`、`dsh-harness`、`dsh-harness-engine-acp`、`dsh-harness-engine-claude`、`dsh-harness-engine-codex`、`dsh-harness-engine-pi`。
- 六个包补齐 MIT `LICENSE` 与 `engines.dsh: ^0.3.0-rc.3`；repository 指向 monorepo `packages/harness-engines`。
- 引擎与模型显式锁定；锁定后列表只读，Dock 精简为协作图标并保留最近有效状态。
- Antigravity 模型目录按 `config.json` 动态推导，保留四族静态回退。
- 多模型协作接入 Harness 的外部模型目录与协作 RPC；修复可选服务注入。

### 已知限制与验证

- 2026-12-17 直接运行 `D:\02_AI_Tools\agy\cli\agy.exe acp`，依次执行 `initialize`、`session/new`、`set_config_option(model, thought_level=low)` 与 `session/prompt("只回复 OK")`；没有经过 DSH，没有工具调用，没有附件。
- `gemini-4-hydrogen`、`gemini-4-neon`、`gemini-4-carbon` 均 `stopReason=end_turn` 并回复 `OK`。usage：hydrogen `6920/30`（total `6950`）；neon/carbon `11273/1`（total `11274`）。
- `gemini-4-argon` 返回 `400 model_deprecated`（`The requested model has been deprecated and is no longer available`），没有 usage。
- agy ACP 日志显示每次 prompt 对 hydrogen/neon/carbon 都会发出两个 Gateway 请求：一个始终为默认 `gemini-4-hydrogen`，另一个为所选 family；argon 同样先发 hydrogen，再发 argon 并以 400 失败。
- 已知限制：四族并非全部有效（argon 不可用），且 agy ACP 内部还会固定请求一次默认模型。以上是 agy ACP 直接调用证据，**不是 DSH 端完整真实调用回归**（DSH UI 未点测），也不代表上游模型身份已独立验证。
