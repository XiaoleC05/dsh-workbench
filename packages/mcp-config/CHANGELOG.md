# 变更日志

## 0.1.0 — 2026-12-17

- 独立 MCP 配置 bundle：`context7-mcp` 默认启用，`playwright-mcp` 与 `codebase-memory-mcp` 默认禁用，三行均固定服务器版本并通过 stdio/npx 启动。
- 与 `dsh-rd-suite` 解耦，不合并 `cordis.patch.yml` 即可共存；保留旧行 id，已有 profile 的按行 id 覆盖继续命中。
- 本轮补齐 README 与 CHANGELOG 的安装、兼容、测试和许可说明；运行时版本保持 0.1.0，无运行逻辑变更。

