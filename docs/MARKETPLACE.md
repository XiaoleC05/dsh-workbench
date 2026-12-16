# 社区插件市场上架资料

以同一个 GitHub 仓库 `XiaoleC05/dsh-workbench` 承载各插件的独立页面与安装路径：

| 插件 | 包名 | 仓库内路径 |
|---|---|---|
| 工作台 | `dsh-workbench` | `packages/workbench` |
| 输入增强 | `dsh-input-studio` | `packages/input-studio` |
| 个性化 | `dsh-personalization` | `packages/personalization` |
| 会话控制 | `dsh-session-control` | `packages/session-control` |
| 研发模式 | `dsh-rd-suite` | `packages/rd-suite` |
| GitHub 交付 | `dsh-github-workflow` | `packages/github-workflow` |
| 多模型协作 | `@local/dsh-game-sim` | `packages/game-sim` |
| 像素办公室 | `dsh-work-pets` | `packages/work-pets` |
| 引擎与模型 | `dsh-harness-bundle` | `packages/harness-engines/harness-bundle` |
| MCP 配置（配置型） | `dsh-mcp-config` | `packages/mcp-config` |

旧 `dsh-assist-suite` 已在本机切换后删除并转为私有仓库，不再进入新上架清单。新拆分插件各自有公开的独立 GitHub 仓库，同时保留本 monorepo 的 Release 发布源。

上架前需要核验市场是否支持“一个仓库多个插件子目录”以及 Release 资产安装。如果市场只接受仓库根插件，则保留各插件旧仓库为上架源，由 monorepo 发布对应版本资产。当前没有向任何公开市场提交审核。

管理器读取的是同一仓库的 GitHub Release，不依赖市场索引；市场侧安装/更新是否回写已安装版本由市场负责。
