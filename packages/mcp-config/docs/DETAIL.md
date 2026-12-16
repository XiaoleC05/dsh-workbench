# MCP 服务器配置

`dsh-mcp-config` 用三行 `@deepseek-ai/dsh-mcp-client` 把通用 MCP 服务器接到 profile；纯配置，无 Host / Client 入口或界面。

## 行

| 行 id | serverName | 默认状态 | 启动命令 |
|---|---|---|---|
| `context7-mcp` | `context7` | 启用 | `cmd /c npx -y @upstash/context7-mcp@4.7.3` |
| `playwright-mcp` | `playwright` | `disabled: true` | `cmd /c npx -y @playwright/mcp@0.0.87` |
| `codebase-memory-mcp` | `codebase-memory` | `disabled: true` | `cmd /c npx -y codebase-memory-mcp@0.13.0` |

三行均为 `transport: stdio`、`failOnStartupError: true`。`context7` 提供库文档检索；`playwright` 提供真实浏览器工具；`codebase-memory` 提供大型仓库的代码图谱检索。工具名形如 `mcp__context7__<tool>`。

## 启用与覆盖

- 启用 `playwright-mcp` 或 `codebase-memory-mcp`：删除对应行的 `disabled: true`，重载 bundle 后新建会话。
- 行 id 与原 `dsh-rd-suite` 完全一致；已有 profile 按行 id 写的覆盖（尤其是 `context7-mcp`）仍命中。覆盖 `config` 时整块替换，需写全字段。
- `dsh-rd-suite` 不再包含这些 MCP 行，也不依赖本包；两个 bundle 在 profile 中各自启用，不要把这些行复制回 `rd-suite`。
- 没有自研 MCP 配置 UI；改启用状态只能改本包 patch 或 profile 的按行覆盖。

## 依赖与限制

- 需要本机 `npx`、Node.js 与网络；首次启动或工具同步失败时该行报错。
- 启动命令保留原配置的 Windows 形式 `cmd /c npx -y ...`；其他平台需在覆盖里改 `command` / `args`。
- 启用 `playwright` 或 `codebase-memory` 会增加较多工具定义，因此默认禁用。
- 三行只提供配置，`@deepseek-ai/dsh-mcp-client` 本体由 DSH 宿主提供。
