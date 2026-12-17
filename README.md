# dsh-workbench

自研 DSH 插件的统一工作区：一个 Workbench 管理器和八个功能插件。`XiaoleC05/dsh-workbench` 是这些插件的唯一开发、文档与 Release 发布源。目标架构见 [架构说明](docs/ARCHITECTURE.md)，迁移步骤见 [迁移指南](docs/MIGRATION.md)。

## 插件

| 模块 | 包目录 | bundle | 入口 |
|---|---|---|---|
| 工作台 | `packages/workbench` | `dsh-workbench` | 侧栏「工作台」 |
| 快捷提问 | `packages/input-studio` | `dsh-input-studio` | 主面板 `input-studio`、每条已完成回答下方快捷提问 |
| 个性化 | `packages/personalization` | `dsh-personalization` | 主面板 `personalization` |
| 会话控制 | `packages/session-control` | `dsh-session-control` | 主面板 `session-control`、模式胶囊 |
| 研发模式 | `packages/rd-suite` | `dsh-rd-suite` | 主面板 `rd-hub`、`rd` 预设 |
| GitHub 交付 | `packages/github-workflow` | `dsh-github-workflow` | Host 工具 `github_workflow` |
| 多模型协作 | `packages/game-sim` | `@local/dsh-game-sim` | 主面板 `cascade`、Cascade 推演 |
| 像素办公室 | `packages/work-pets` | `dsh-work-pets` | 右侧栏 `work-pets-office` |
| 引擎与模型 | `packages/harness-engines` | `dsh-harness-bundle` 及成员包 | 主面板 `harness-engines`、输入框模型控件 |

另有一个支撑包：

- `packages/mcp-config`：配置型 bundle `dsh-mcp-config`，承载 Context7、Playwright、codebase-memory 三条 MCP 行；无自研界面，由 DSH profile/plugin manager 管理。

## 安装来源

所有模块统一从本仓库的 [GitHub Releases](https://github.com/XiaoleC05/dsh-workbench/releases) 安装；旧拆分仓库和旧 `dsh-assist-suite` / `dsh-rd-mode` 不再作为安装来源，也不要与新包同时启用。Workbench 管理的八个功能插件（input-studio、personalization、session-control、rd、github-workflow、game-sim、work-pets、engines）在 Workbench 的插件管理中检查更新、安装或一次性升级；Workbench 自身和不在管理目录的 `mcp-config` 由 DSH 插件管理安装对应 Release 资产。

每个 Release 的 tag 前缀与资产名见 [docs/RELEASE.md](docs/RELEASE.md)。版本变化必须同步 `package.json` 与模块 CHANGELOG 后再发布；合并到 main 只代表代码进入 GitHub，不等于 Workbench 已能看到或安装新版。

## 开发

先 `pnpm install`，再在仓库根目录运行：

- `node scripts/test-all.mjs`：各包测试。
- `node scripts/check-all.mjs`：入口与客户端语法检查。

管理器插件在 `packages/workbench`。各包保留自己的测试、构建与文档命令；旧 `docs/migration/` 只存历史包与旧 stash。

## 更新与发布

本地工作区只用于开发。已安装版本由 Workbench 对照 GitHub Release 检查；更新只从 Release 资产下载并安装，不保留旧版本，不做回退。更新保留插件原有的启用/停用状态；未安装的受管插件下载完成后可一键安装。

Workbench 只读取非 draft Release 的全部分页，要求 tag 严格等于模块前缀加 bare semver、资产名精确匹配，并校验资产大小与 SHA-256；engines 的六个资产逐项校验。缺失或非法摘要不会进入安装流程。

发布前缀见 [docs/RELEASE.md](docs/RELEASE.md)，当前验证与未完成项见 [docs/STATUS.md](docs/STATUS.md)，迁移指南见 [docs/MIGRATION.md](docs/MIGRATION.md)。

## 许可

各包均为 MIT 许可，见各包目录的 `LICENSE`；版权归 XiaoleC05。
