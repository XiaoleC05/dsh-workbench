# Phase 0：接口验证结论

验证时间：2026-12-16–17，DSH 0.3.0-rc.3。

## 已验证事实

- 宿主插件可注入并调用 `ctx.pluginManager`：`listBundles`、`setBundleEnabled`、`installBundle`（来自 `@deepseek-ai/dsh-plugin-manager` 0.3.0-rc.3）。
- 浏览器侧 `ctx.layout.selectPanel(id)` 可切换已注册的 `main` 面板；当前主面板 id：`assist-hub`、`rd-hub`、`cascade`、`harness-engines`。
- 左侧栏入口通过 `sidebar.panellist` + `main` 两个 slot 注册（`@deepseek-ai/dsh-client-ui-sidebar` 0.3.0-rc.3）。
- 工作台客户端与各插件客户端在同一浏览器页面运行，可以用自定义事件协调入口显隐，不需要 dom 操作。
- 插件安装/更新可用 `installBundle(<本地 tgz 路径>)` 在 HMR 下替换已安装的 tarball/git 版本；不匹配旧 dependency spec 时允许覆盖安装。

## 待发布时验证的假设

- 新 GitHub 仓库 `XiaoleC05/dsh-workbench` 及按插件 tag 的 Release 资产尚未创建；管理器更新检查先用测试替身覆盖，再在发布后做真实检查。
- 社区插件市场对同一仓库多插件子目录的上架流程尚未实际提交；发布脚本会生成独立插件包与上架清单，提交前再核验市场字段。
