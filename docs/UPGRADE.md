# DSH 升级时怎么处理

DSH 升级后，先只打开 `D:\05_Code\dsh-workbench` 工作区，在一个会话里处理全部自研插件。

1. 运行 `pnpm install`（工作区已新增拆分包），再运行 `node scripts/test-all.mjs` 与 `node scripts/check-all.mjs`，记录失败包与错误。
2. 按 DSH 的错误定位到对应 `packages/*`；只需要改受影响的包。共享宿主导航、布局或摘要接口的变更优先在 Workbench 或对应插件边界统一，不复制多份修复。
3. 改完重新运行该包测试和根测试。
4. 如果需要发布：按 `docs/RELEASE.md` 打包、提升对应包版本并创建带前缀的 tag/Release。
5. 在 DSH 中打开「工作台」→「插件管理」→「检查更新」，按卡片安装/更新；新插件首次安装后才提供摘要与导航。

## 注意

- 管理器自身不能修复“DSH 升级导致管理器也加载失败”的情况；此时按 README/本文件在 `dsh-workbench` 工作区修复，或使用 DSH 自带的插件管理/市场。
- 本地源码只是开发源；管理器不会把本地未发布的改动当成已安装版本。
- 更新不保留旧版本、不回退；发布前必须把测试跑完。
- 拆分迁移期间旧 `assist-suite` 与新包不要同时启用重复功能；步骤见 [迁移指南](MIGRATION.md)。
- 本机桌面重启用的是 `window.dshDesktop` 桥；旧包里的 `assist-suite/scripts/patch-desktop-restart.mjs` 在迁移完成前仍保留用于宿主补丁维护。
