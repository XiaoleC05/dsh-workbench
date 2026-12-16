# 变更日志

六个发布包（`dsh-harness-bundle`、`dsh-harness` 与四个 `dsh-harness-engine-*`）保持同一版本。发布入口为 `harness-bundle`，其 [专用 CHANGELOG](harness-bundle/CHANGELOG.md) 与发布工具读取的版本标题同步。

## 0.3.0-alpha.3 — 2026-12-17

- 六个包统一升至 `0.3.0-alpha.3`，补齐各包 MIT `LICENSE` 与 `engines.dsh: ^0.3.0-rc.3` 兼容声明，并把 repository 元数据指向 `XiaoleC05/dsh-workbench` 的 `packages/harness-engines`。
- 显式锁定引擎与模型；锁定后引擎列表只读，底部 Dock 仅保留协作图标，协作状态在投影缺失时保留最近有效值。
- Antigravity 模型目录从生效的 `config.json` 动态推导，支持四个模型族并提供静态目录回退。
- 多模型协作拆分后，Harness 提供外部模型目录与协作 RPC 接线。

### 已知限制与验证

- 2026-12-17 直接用 `D:\02_AI_Tools\agy\cli\agy.exe acp` 执行 `initialize`、`session/new`、`set_config_option(model, thought_level=low)` 与 `session/prompt("只回复 OK")`；无 DSH、无工具、无附件。
- `gemini-4-hydrogen`、`gemini-4-neon`、`gemini-4-carbon` 返回 `stopReason=end_turn` 且回复 `OK`；usage 分别为 hydrogen `6920/30`（total `6950`）、neon/carbon `11273/1`（total `11274`）。
- `gemini-4-argon` 返回 `400 model_deprecated`：`The requested model has been deprecated and is no longer available`，无 usage。
- agy ACP 日志显示每次 prompt 都会发出两个 Gateway 请求：一个固定为默认 `gemini-4-hydrogen`，另一个为所选 family；argon 同样先发 hydrogen，再发 argon 并失败。
- 因此四个 family 并非全部有效，且 ACP 内部还有一次固定默认模型请求。这是 agy ACP 的直接调用证据，**不是 DSH 端完整真实调用回归**（DSH UI 未点测），也不表示上游模型身份已独立验证。

