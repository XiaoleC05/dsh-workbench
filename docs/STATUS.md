# 实施状态与验证记录

时间：2026-12-17 06:37（Asia/Shanghai）。

## 第二轮交互精简

- PR #53（`ad5074c`）：移除输入框下方 `DockStatus`，不再重复显示引擎/模型/档位、已锁定、新建会话或进程状态；锁定后引擎列表每项只读显示锁图标 +「已锁定」。智能体团队协作改为底部无文字图标按钮，隐藏模型菜单里的宿主同名入口。
- PR #54（`423def6`）：快捷回答不再因输入草稿、光标或 `phase` 变化隐藏；按会话保留最后一次有效列表，后台无会话加载结束后补读当前会话；空草稿点击发送，有草稿仅插入，进入下一轮后收起。

## 第二轮验证

- 根 `node scripts/test-all.mjs`：10 组，1183 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。
- 新引擎包经 `plugin_manager` 换入，`desktop.mjs --check` 7 项哈希通过；harness 核心条目及 5 个链接插件均 active。
- 实机确认：底部 dock 只剩额度/上下文读数与协作图标；打开的引擎菜单中 6 个引擎均显示锁图标和「已锁定」，菜单里没有重复的团队协作项；在空闲会话输入单个字符时快捷回答胶囊保持可见，随后已清除测试输入并切回本会话。
- `dsh-purge-community` 保持未改动、未启用；未纳入本轮处理。

## 上一轮界面修复

- PR #44（`5a87e45`）：重排 Workbench 首页，移除无效“返回对话”，增加统一线性图标、紧凑协作入口与仅在 Workbench 发起导航后出现的“返回工作台”浮层；返回时恢复来源 tab 与滚动位置，普通对话/右栏入口不显示。
- PR #47（`553b25d`）：Workbench 订阅 `plugin-manager/changed` 与 `connection/reset` 自动刷新；管理器合并 bundle rows 与实时插件条目，展示部分启用计数、条目错误与待重启原因；官方与 Workbench 开关双向同步。
- PR #45（`0daa990`）：回答模式可切换时用 pointer，禁用时保留原生 disabled 并由可悬停外层显示原因；回答/输入阶段结束后强制刷新覆盖旧轮询，空闲轮询由 3s 缩短为 1s。
- PR #46（`95fce2e`）：快捷提问在最新回答结束且输入阶段为 plain 时保留，普通草稿/附件/光标移动不再隐藏；刷新按会话保留有效列表，显式空数组清空；有草稿时仅插入，空草稿才发送。
- PR #48（`0423bd9`）：引擎面板增加“已选择 / 已锁定”和显式“锁定当前选择”，服务端 `lock` 写入同一条绑定记录并沿用守卫；锁定后只读显示引擎、模型、推理档位并提供新建会话。新增稳定的 dock 摘要；协作开关与进程/上下文读数在短暂缺数据或失败时保留最近有效状态，进程失败做有限重试。

## 上一轮验证与限制

- 根 `node scripts/test-all.mjs`：10 组，1191 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。
- 用 `plugin_manager remove_bundle` + `install_bundle` 换入新的 `dsh-harness-bundle` 本地 tarball（移除时自动保留配置），再对 workbench / input-studio / session-control 执行 `set_plugin` 重载；`desktop.mjs --check` 7 项哈希通过，harness 6 行均 active。
- 实机窗口观察到新的底部 dock 摘要（引擎/模型/推理档位、“已锁定”“新建会话”）与协作模式状态、快捷提问胶囊正常渲染；未对锁按钮、草稿插入及 Workbench 新首页做逐项实机点击回归（避免打断当前工作会话），这部分由组件/状态测试与构建校验覆盖。
- `dsh-purge-community` 1.8.7 未改动、未启用：profile 配置 `enabled: false`，最近 5 次启动日志均为 `[boot] enabled=false`；因 0.3.0-rc.3 下 `qualified=false / sealed_host=true` 被自检标为未验证，上游 1.8.11 已声明 rc.3 适配，是否升级另议。

以下为切换完成时的历史记录：

## 本机完整切换

`desktop` profile 已从旧六包切到新架构：`dsh-workbench` + 8 个功能插件（`dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-rd-suite`、`dsh-github-workflow`、`@local/dsh-game-sim`、`dsh-work-pets`、`dsh-harness-bundle`）均启用，`dsh-mcp-config` 提供 context7 / playwright / codebase-memory 三行。

- 5 个新 bundle 通过 `plugin_manager.install_bundle` 以 `link:` 装入；旧 `assist-core` 的 proPrompt、style、features、回答模式配置已迁到 `input-studio`、`personalization`、`session-control` 行，旧覆盖已移除。
- 旧 `dsh-assist-suite` 先停用再 `remove_bundle`；`packages/assist-suite`、旧 `assist-v` 历史 bundle 与旧 tgz 已从工作区/仓库删除。
- `dsh-harness-bundle` 用 `packages/harness-engines/scripts/desktop.mjs --apply` 换成本地构建的 6 个资产；当前 profile 使用新目录的 tarball。
- `context7-mcp` 行恢复 active；`playwright-mcp`、`codebase-memory-mcp` 保持停用。
- 数据原位保留并被新包复用：ASR 缓存 `<DSH_HOME>/storages/assist-suite/local-asr/`；回答模式 `<DSH_HOME>/storages/assist-suite/answer-modes/`；画像/规则卡 `<DSH_HOME>/storages/confluence/v1/`；推演历史沿用 game-sim 存储。

## 实机检查与修复

- `plugin_manager list_plugins`：278 行，0 个 error；新插件行与 `context7-mcp` 均 active；旧 assist 行 0。
- `list_bundles`：8 个受管功能插件 + `dsh-mcp-config` 全部 enabled、installed；旧 `dsh-assist-suite` 已不在 profile。
- Workbench：首页显示 8 已启用/8 已安装；输入增强（总览/语音/优化/快捷提问、模型已就绪）、个性化（总览/生效预览/表达质量）、会话控制（当前 preset ptc、Agent 模式、团队协作开启、新会话默认）、研发工作台（2.0.3、107 轮、107 次工具调用）、引擎控制台（6 引擎、18 模型）均在 Desktop 打开检查。
- 实机发现并修复：
  - 多模型协作 `remote.models` 未注入导致模型目录读取失败 → 客户端 inject 加 `connection/remote/remote.models`（PR #26）。
  - 运行概览只显示 Host 的 3 个摘要 → Workbench 客户端提供摘要注册表并合并 Host/客户端摘要（PR #28）。
  - RD 概览在无成员页时显示误导性“成员页面未加载” → 改为“概览、工具与运行状态不受影响”（PR #32）。
  - 应用管理读不到 DSH 运行时版本 → `readRuntimeVersion` 增加 `process.resourcesPath` 回退（PR #32，单测覆盖）。
- **重启 DSH 后已复验**：Workbench 首页显示 `DSH 0.3.0-rc.3` 与 8 已启用/8 已安装；运行概览显示 5 个摘要提供方（协同推演、GitHub 交付、输入增强、个性化、回答模式）；插件管理 8 已安装/0 待更新且全部“已是最新”；运行诊断 8 项正常、无错误；多模型协作模型目录正常列出模型（含 DeepSeek Harness），目标会话可选；协同推演与历史 iframe 正常加载；研发工作台显示新文案与 2.0.3/107 轮；应用管理显示 DSH 运行时 `0.3.0-rc.3`。

## 自动验证

根 `node scripts/test-all.mjs` 通过（10 组，1183 通过 / 6 跳过）；`node scripts/check-all.mjs` 通过：

| 包 | 通过 | 跳过 |
|---|---:|---:|
| workbench | 20 | 0 |
| input-studio | 106 | 0 |
| personalization | 37 | 0 |
| session-control | 85 | 0 |
| rd-suite | 323 | 0 |
| github-workflow | 113 | 0 |
| game-sim | 206 | 1 |
| work-pets | 63 | 0 |
| harness-engines | 218 | 5 |
| mcp-config | 12 | 0 |

## GitHub 仓库与 Release

- 新建公开仓库：`XiaoleC05/dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-github-workflow`、`dsh-mcp-config`、`dsh-work-pets`，已通过 subtree 推送包源码到 `main`。
- 仍在使用、保持公开：`dsh-workbench`、`dsh-rd-suite`、`dsh-game-sim`、`dsh-harness-engines` 及上述新仓库。
- 不再使用并转私密：`dsh-assist-suite`、`dsh-rd-mode`。
- `dsh-workbench` Release：`input-studio-v0.1.0`、`personalization-v0.1.0`、`session-control-v0.1.0`、`github-workflow-v0.1.0`、`mcp-config-v0.1.0`，均附带对应 `.tgz` 资产；Workbench 已可解析新包的发布版。

## 仍待或限制

- 应用管理的重启按钮只在 `window.dshDesktop.lifecycle.restart` 存在时可用；当前宿主没暴露该桥，页面会明确禁用，不伪造入口。
- `storages/assist-suite/` 只保留新插件仍在复用的 `local-asr/` 与 `answer-modes/`；旧的 `metrics.json` 与 `audit.json` 已删除。
- 侧栏 presence 仍是各客户端插件各自监听（P2 未做）。
- 新包的独立 GitHub 仓库暂无 tag/Release；集成发布资产仍指向 monorepo 的 `dsh-workbench` Release。
