# 实施状态与验证记录

时间：2026-12-17 00:33（Asia/Shanghai）。

## 已完成

- 新建 `D:\05_Code\dsh-workbench` 工作区，移入五个自研项目：assist-suite、rd-suite、game-sim、work-pets、harness-engines。原五个顶层目录已移除；历史包和旧 stash 保留在 `docs/migration/`。
- 新增 `packages/workbench` 管理器（0.1.1）：单侧栏入口、五张受管卡片、版本/状态、打开按钮、开关、检查更新、自动下载、单插件和全部更新、健康/错误提示、返回对话。
- assist、rd-suite、game-sim、harness 的侧栏图标已支持 workbench 占位时隐藏、未安装或停用时恢复；像素办公室右侧栏和引擎模型菜单/会话状态保留。
- 当前 desktop profile 已切到新工作区路径；`dsh-workbench` 已安装启用并正在运行。
- 已创建公开 GitHub 仓库 `https://github.com/XiaoleC05/dsh-workbench`，推送 main 与初始发布标签：`workbench-v0.1.0`、`workbench-v0.1.1`、`assist-v0.6.0`、`rd-v2.0.3`、`game-sim-v0.10.0`、`work-pets-v0.1.0`、`engines-v0.3.0-alpha.2`。
- 管理器现从该仓库的 GitHub Releases 检查版本；初始版本与已安装版本一致，因此显示 5 个已安装、0 个待更新。

## 验证

- `node scripts/test-all.mjs` 通过：workbench 6、assist 229、rd-suite 398、game-sim 192 通过 + 1 跳过、work-pets 63、harness-engines 205 通过 + 5 跳过。
- `node scripts/check-all.mjs` 语法检查通过。
- 真实 GitHub Release 检查：5 个模块的最新 tag、版本和资产均被解析；在隔离目录测试时能自动下载全部资产，并将 engines 的 6 个资产重写为本地 `file:` 依赖后生成可安装 bundle。
- 界面验证（DSH Desktop）：左侧栏自研插件只剩「自研插件工作台」；管理器显示 5 已安装/5、0 待更新、Workbench 0.1.1；「打开」对话助手能进入其主面板；「返回对话」正常；停用「像素办公室」后卡片显示已停用、打开按钮禁用，随后已恢复启用。
- 单插件更新和更新全部的 `installBundle` 调用、状态更新和旧下载清理由管理器测试覆盖（用假插件管理器）；真实更新到更高版本未在本机执行，因为当前已安装等于 GitHub 最新版。

## 未做/限制

- 没有向社区插件市场提交审核；`docs/MARKETPLACE.md` 有各插件的仓库内路径和上架清单。市场是否接受同仓库子目录尚未核验。
- 管理器卡片不管自己；管理器自身版本在页头显示，升级走 DSH 插件管理/市场。
- 当前实现主要针对 DSH Desktop Windows 0.3.0-rc.3；跨平台行为未验证。
- 旧 GitHub 仓库不删除；新的发布统一从 `XiaoleC05/dsh-workbench` 出。
