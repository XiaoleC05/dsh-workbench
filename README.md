# dsh-workbench

自研 DSH 插件的统一工作区：五个插件源码在这里维护，`dsh-workbench` 管理器把它们收进一个侧栏入口。

## 内容

- `packages/workbench`：管理器插件（总览、版本、开关、入口、更新）。
- `packages/assist-suite`：对话助手。
- `packages/rd-suite`：研发工作台。
- `packages/game-sim`：协同推演。
- `packages/work-pets`：像素办公室。
- `packages/harness-engines`：引擎与组合套件。
- `docs/migration`：迁移历史包与旧 stash。

## 开发

在仓库根目录运行 `node scripts/test-all.mjs`。各软件包保留原有开发命令；管理器测试在 `packages/workbench`。

## 更新原则

本地工作区只用于开发。已安装版本由 workbench 对照 GitHub Release 检查；更新只从 Release 资产下载并安装，不保留旧版本，不做回退。

详细说明见 `docs/ARCHITECTURE.md` 和 `docs/UPGRADE.md`；当前实施状态与验证记录见 `docs/STATUS.md`。
