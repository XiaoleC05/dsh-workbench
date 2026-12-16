# 社区插件市场上架资料

计划以同一个 GitHub 仓库 `XiaoleC05/dsh-workbench` 承载各插件的独立页面与安装路径：

| 插件 | 包名 | 仓库内路径 |
|---|---|---|
| 自研插件工作台 | `dsh-workbench` | `packages/workbench` |
| 对话助手 | `dsh-assist-suite` | `packages/assist-suite` |
| 研发工作台 | `dsh-rd-suite` | `packages/rd-suite` |
| 协同推演 | `@local/dsh-game-sim` | `packages/game-sim` |
| 像素办公室 | `dsh-work-pets` | `packages/work-pets` |
| 引擎与模型 | `dsh-harness-bundle` | `packages/harness-engines/harness-bundle` |

上架前需要核验市场是否支持“一个仓库多个插件子目录”以及 Release 资产安装。如果市场只接受仓库根插件，则保留各插件旧仓库为上架源，由 monorepo 发布对应版本资产。当前没有向任何公开市场提交审核。

管理器读取的是同一仓库的 GitHub Release，不依赖市场索引；市场侧安装/更新是否回写已安装版本由市场负责。

