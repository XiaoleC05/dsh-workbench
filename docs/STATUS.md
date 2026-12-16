# 实施状态与验证记录

时间：2026-12-17 02:35（Asia/Shanghai）。

## 本机切换结果

`desktop` profile 已从旧六包切到新架构：8 个功能插件（`dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-rd-suite`、`dsh-github-workflow`、`@local/dsh-game-sim`、`dsh-work-pets`、`dsh-harness-bundle`）与 `dsh-workbench` 均启用，`dsh-mcp-config` 提供 context7 / playwright / codebase-memory 三行。

- 5 个新 bundle 通过 `plugin_manager.install_bundle` 以 `link:` 装入；旧 `assist-core` 的 proPrompt、style、features、回答模式配置已迁到 `input-studio`、`personalization`、`session-control` 行，旧覆盖已移除。
- 旧 `dsh-assist-suite` 已先停用再 `remove_bundle`；`packages/assist-suite`、旧 `assist-v` 历史 bundle 与旧 tgz 已从工作区删除。
- `dsh-harness-bundle` 已用 `packages/harness-engines/scripts/desktop.mjs --apply` 换成本地构建的 6 个资产，当前 profile 使用新目录的 tarball。
- `context7-mcp` 行恢复为 active；`playwright-mcp` 与 `codebase-memory-mcp` 按配置保持停用。
- 数据原位保留并被新包复用：ASR 缓存 `<DSH_HOME>/storages/assist-suite/local-asr/`；回答模式 `<DSH_HOME>/storages/assist-suite/answer-modes/`；画像/规则卡 `<DSH_HOME>/storages/confluence/v1/`；推演历史沿用 game-sim 存储。
- 配置中旧 `assist-core` 的 secret 未写入仓库、未打印到回复；仅在本机 profile 的新 loader 行内平移。

## 实机验证

- `plugin_manager list_plugins`：278 行，0 个 error；新插件行与 `context7-mcp` 均 active；旧 assist 行 0。
- `list_bundles`：8 个受管功能插件 + `dsh-mcp-config` 全部 enabled、installed；旧 `dsh-assist-suite` 不在 profile 中。
- Workbench：首页显示 8 已启用/8 已安装；输入增强（总览/语音/优化/快捷提问、模型已就绪）、个性化（总览/生效预览/表达质量）、会话控制（当前 preset ptc、Agent 模式、团队协作开启、新会话默认）、研发工作台（2.0.3、107 轮、107 次工具调用）、引擎控制台（6 引擎、18 模型）均在 Desktop 打开检查。
- 实机发现并修复两处集成问题：
  - 多模型协作的 `remote.models` 读取报错（缺 inject）：已加入 `connection/remote/remote.models`，`game-sim` 207 tests（206 pass/1 skip）。
  - 运行概览只显示 Host 的 3 个摘要：Workbench 客户端现在提供客户端 `dshWorkbenchSummaries` 注册表并与 Host 摘要合并；`workbench` 15/15 tests。
- Workbench 概览在修复前实机显示 3 个摘要提供方；修复后窗口被最小化，未再截图，合并逻辑由 15 项测试与源码断言覆盖。

## 自动验证

根 `node scripts/test-all.mjs` 通过（10 组，1159 通过 / 6 跳过）；`node scripts/check-all.mjs` 通过：

| 包 | 通过 | 跳过 |
|---|---:|---:|
| workbench | 15 | 0 |
| input-studio | 102 | 0 |
| personalization | 37 | 0 |
| session-control | 82 | 0 |
| rd-suite | 323 | 0 |
| github-workflow | 113 | 0 |
| game-sim | 206 | 1 |
| work-pets | 63 | 0 |
| harness-engines | 206 | 5 |
| mcp-config | 12 | 0 |

## GitHub 仓库

- 新建公开仓库：`XiaoleC05/dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-github-workflow`、`dsh-mcp-config`、`dsh-work-pets`，均已推送包源码到 `main`。
- 仍在使用、保持公开：`dsh-workbench`、`dsh-rd-suite`、`dsh-game-sim`、`dsh-harness-engines` 及上述新仓库。
- 不再使用并转私密：`dsh-assist-suite`、`dsh-rd-mode`。

## 仍待完成/限制

- 新插件的 GitHub Release 资产尚未发布；Workbench 插件管理当前会显示“未找到 release”。
- `应用管理` 的 DSH 运行时版本在宿主环境取不到显示 `—`；`window.dshDesktop.lifecycle.restart` 未暴露时重启按钮禁用。
- `rd-suite` 概览在无成员页时仍显示旧文案“成员页面未加载：检查 bundle 是否完整启用。”，功能不受影响。
- 旧 `assist-suite` 的历史 metrics/audit 文件仍在 `storages/assist-suite/` 下，新包不复用它们；与新插件复用的 ASR/回答模式目录共存。
