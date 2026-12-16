# dsh-mcp-config

DeepSeek Harness 的独立 MCP 配置 bundle：三行 `@deepseek-ai/dsh-mcp-client` 配置，context7 文档检索默认启用，Playwright 浏览器与 codebase-memory 代码图谱默认禁用。纯配置，无 Host / Client 入口，没有自研界面。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.1.0 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)（`packages/mcp-config`） · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 兼容性与来源

已在 DSH 0.3.0-rc.3、Node.js 22 上验证；运行时需要本机 `npx` 与网络。唯一维护与发布源是 monorepo `XiaoleC05/dsh-workbench`；旧独立仓库不再作为安装来源。本包不在 Workbench 受管目录中，由 DSH 插件管理安装。

## 包含的配置

| 行 id | serverName | 工具 | 默认状态 | 固定版本 |
|---|---|---|---|---|
| `context7-mcp` | `context7` | `mcp__context7__<tool>` | 启用 | `@upstash/context7-mcp@4.7.3` |
| `playwright-mcp` | `playwright` | `mcp__playwright__<tool>` | 禁用（`disabled: true`） | `@playwright/mcp@0.0.87` |
| `codebase-memory-mcp` | `codebase-memory` | `mcp__codebase-memory__<tool>` | 禁用（`disabled: true`） | `codebase-memory-mcp@0.13.0` |

三行都用 stdio 经 `cmd /c npx -y` 启动，写死版本，并设 `failOnStartupError: true`：首次连接或工具同步失败会直接报错，不会静默地不带工具运行。需要本机 `npx` 与网络。

## 与 dsh-rd-suite 的关系

`dsh-mcp-config` 是独立的 profile 层，与 `dsh-rd-suite` 互不依赖，可单独安装，也可同时装在同一个 profile。`dsh-rd-suite` 的 `cordis.patch.yml` 不再含 MCP 行，也不依赖本包。两个 bundle 同时启用不需要合并 `cordis.patch.yml`，各自保持独立层即可。

三行沿用原行 id、原包名 `@deepseek-ai/dsh-mcp-client` 与原 config。已有 profile 对 `context7-mcp`、`playwright-mcp`、`codebase-memory-mcp` 的按行 id 覆盖仍命中。

## 安装

发布源是 monorepo GitHub Releases：tag `mcp-config-v0.1.0`，资产 `dsh-mcp-config-0.1.0.tgz`。在 DSH 的「插件 → 添加插件」中选择 Release 资产；开发时选择 `packages/mcp-config`，或在会话中执行：

```text
plugin_manager install_bundle target="link:D:\path\dsh-workbench\packages\mcp-config"
```

启用 bundle 后新建会话；MCP 工具以 `mcp__<serverName>__<tool>` 出现。

升级时在 DSH 插件管理中安装新版；若提示 `already-installed`，先移除旧 bundle 再安装。版本保持 0.1.0 时不会生成新 Release，本轮仅补充文档与变更日志，需要新包时先升版本再按发布流程操作。

## 启用与停用

- 启用可选行：删掉 `cordis.patch.yml` 中 `playwright-mcp` 或 `codebase-memory-mcp` 行的 `disabled: true`，重载 bundle，新建会话。
- 停用单行：给该行加 `disabled: true`，或通过 `plugin_manager` 的 `set_plugin` 关闭对应行，再重载 bundle。
- 停用整个 bundle：在 `plugin_manager` 中调用 `list_bundles` 取得本包的 exact id，再用 `set_bundle` 把 `enabled` 设为 `false`。
- 没有自研 MCP 配置界面；配置只来自本包的 `cordis.patch.yml` 和 profile 的按行覆盖。

## 测试

在本目录运行：

```bash
npm test
# 等价于：node --test "test/**/*.test.mjs"
```

测试覆盖 manifest 与导出、locale 与图标、三条 MCP 行的结构与固定版本，以及本包与 `dsh-rd-suite` 无交叉依赖。改动 JS 后用 `node --check` 做语法检查（本包运行时没有 JS 入口）。

## 结构

| 路径 | 作用 |
|---|---|
| `cordis.patch.yml` | 三行 MCP 配置（行 id / name / config） |
| `locale/en.json`、`locale/zh.json` | 插件管理页显示元数据与 `docs/DETAIL.md` 声明 |
| `docs/DETAIL.md` | 行明细、启用方式与限制 |
| `icon.svg` | 插件图标（36×36，无背景） |
| `test/` | manifest、patch 结构与隔离测试；不随包分发 |
| `LICENSE` | MIT 许可证 |

## 许可

MIT，版权归 XiaoleC05。见 [LICENSE](LICENSE) 与 [CHANGELOG.md](CHANGELOG.md)；源码在 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench) 的 `packages/mcp-config`。
