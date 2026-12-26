# 变更日志

## 0.6.1 — 2026-12-26

- 纠正适配基线：从误发的 DSH 0.4.0-alpha.2 回到 DSH 0.3.0-rc.5，根包版本由 0.6.0 递增为 0.6.1，`engines.dsh` 改为 `^0.3.0-rc.5`；README 的兼容目标、当前版本、发布 tag/资产示例与升级说明同步为 rc.5 和 0.6.1。
- 以恢复的原 rc.5 实现为基线，保留 0.6.0 的全部功能：移除个性化后的 7 个受管插件、插件管理、更新校验、运行概览与界面行为均不变。
- 此前误发的 alpha2 版本（版本号 0.4.0-alpha.2）仅作为历史记录，不适用于当前基线，也不再是升级目标；Workbench 更新器按 SemVer 会将 0.6.1 识别为高于 0.1.x–0.6.0 的可用更新；实际原地替换与旧版本保留行为以目标宿主实机结果为准，升级前请备份。
- 验证：官方 `@deepseek-ai/dsh@0.3.0-rc.5` + Node.js 24.23.0 隔离 Web 配置中，用最终 tgz 安装九仓修正版后启动；无头 Edge 打开工作台、技能库与便签，工作台显示 6/7 已启用、引擎与模型未安装（可选 engines 未安装）。仓库 50 个测试通过；未做桌面真实登录/模型会话或旧版原地替换。

## 0.6.0 — 2026-12-20

- 移除个性化功能：从受管插件目录、首页入口、导航映射、图标、摘要提供方和中英文文案中删除 personalization；受管插件由 8 个变成 7 个。
- dsh-personalization 已从 desktop profile 卸载；本地仓库、6 个发布备份、57 条画像记录与 166 份过期会话投影缓存一并清除，GitHub 仓库转为私有。

## 0.5.1 — 2026-12-20

- 修复受管目录包含私有仓库时首页报「GitHub Releases 请求失败：HTTP 404」：新增 Host 端 GitHub 认证（`lib/github-auth.js`），优先读 `GH_TOKEN` / `GITHUB_TOKEN`，否则调用本机 `gh auth token --hostname github.com`；凭据只存进程内存，只发给白名单 HTTPS GitHub 主机。
- Release 检查与资产下载共用认证 fetch；401 时刷新令牌重试一次，未登录或 `gh` 不可用时匿名回退，公开仓库不受影响。私有仓库的资产改用 GitHub API asset 地址并发送 `Accept: application/octet-stream`，跟随签名跳转后仍校验大小与 SHA-256。
- 新增 `test/github-auth.test.mjs` 与私有仓库下载测试；全套 49 项通过。已实测 8 个受管仓库（含私有 `XiaoleC05/dsh-skills`）均能解析最新 Release 与资产，私有资产下载 200 且字节数匹配。

## 0.5.0 — 2026-12-18

- 交接技能库插件 `dsh-skills`：受管 id `skills`、包名 `@local/dsh-skills-console`、面板 `skills-console`、tag 前缀 `skills-v`、资产前缀 `local-dsh-skills-console-`；首页「更多功能」提供入口。
- 随工作区插件最新 locale 元数据把「像素办公室」更名为「动物办公室」，说明改为右栏 2.5D 动物办公室、值班台与会话导航；英文入口同步为 Work pets。
- 插件管理新增「导入插件」：可手动填写或从已安装未纳管 bundle 预填，保存到 `<DSH_HOME>/storages/dsh-workbench/plugins.json` 并立即进入受管目录（检查更新、安装、启停与打开面板）；带面板的导入插件会显示在首页「已导入插件」分组。
- 新增 `POST /dsh-workbench/api/import`（沿用 owner guard）以及导入校验、持久化、重启恢复和面板打开字段；更新 README、DETAIL 与测试。

## 0.4.1 — 2026-12-18

- Workbench 自研控件的浏览器 title 提示框改用与 DSH 原生一致的 Tooltip：功能卡、返回、开关、打开、检查更新、更新全部与统计时间；禁用按钮通过外层 span 显示提示。
- 内嵌与共享实现一致的 Tooltip 代码与 CSS；`h` 包装器自动提取 DOM 的 title 属性并移除浏览器原生提示。

## 0.4.0 — 2026-12-18

- 移除快捷提问功能：从受管插件目录、首页入口、导航映射、图标和中英文文案中删除 input-studio；受管插件由 8 个变成 7 个。
- dsh-input-studio 已停用并从 profile 卸载；该插件仓库转为私有，本地仓库删除。

## 0.3.0 — 2026-12-18

- 仓库恢复为独立的 Workbench 插件；受管插件分别从自己的 GitHub 仓库（dsh-input-studio、dsh-personalization、dsh-session-control、dsh-rd-suite、dsh-github-workflow、dsh-game-sim、dsh-work-pets、dsh-harness-engines）读取 Releases。
- 每个受管插件目录项新增 repository；单仓库 repository 配置仅保留为可选覆盖。
- 版本改为 0.3.0，仓库元数据不再指向 monorepo 的 packages/workbench 子目录。

## 0.2.5 — 2026-12-17

- 插件开关处理 `applied / restart-required / overridden / cancelled / failed` 结果并回传 application，不再把覆盖/取消当普通失败。
- `listPlugins` 失败显示“状态未知”而非部分启用；row `pending` 显示待生效、`loading/unloading` 显示生效中、`failed` 显示启动失败。
- `readOnlyReason` 透出并禁用开关；可选通过宿主公开 `pluginNavigation.openBundle` 打开官方插件管理页。

## 0.2.4 — 2026-12-17

- 首页启用比的分母改为全部受管插件（`enabledCount / items.length`），不再只除以已安装数量；未安装与已停用插件分开提示。
- 去掉首页与插件管理中重复的运行时/版本展示；摘要卡片只在错误时显示徽标，清理死键与重复的诊断 hint。
- 桌面重启入口不可用时明确提示：从托盘菜单选择“重启应用与 Host”，或退出后重新打开。

## 0.2.3 — 2026-12-17

- 首页回答模式功能说明改为讨论（只读）/ 执行（全工具），同步中英文客户端文案，并补文案守卫测试；旧四模式列表不再出现。

## 0.2.2 — 2026-12-17

- 右栏条目返回：从工作台打开像素办公室等右栏条目时记录来源视图、滚动位置、目标 tab 与当前会话；在目标仍为右栏 active tab 且右栏展开时显示“返回工作台”，用户手动切换 tab、折叠右栏、切换会话或切到其他主面板后清除，不抢占用户的新状态。
- 首页快捷提问卡片改名与文案更新：“输入增强”改为“快捷提问”，描述改为在每条已完成的正式回答下方显示快捷提问，点击引用该回答后再发送。

## 0.2.1 — 2026-12-17

- 输入增强卡片移除已下线的语音文案与麦克风图标，改为提示词优化与每条回答的快捷提问。

## 0.2.0 — 2026-12-17

### 新增

- 插件管理支持从 monorepo GitHub Release 发现并安装尚未安装的受管插件，安装/更新时保留启用或停用状态。
- 首页按任务分组；新增运行概览、应用管理、运行诊断视图，并支持从功能面板返回工作台与滚动位置。
- 运行概览汇总插件注册的 `dshWorkbenchSummaries` 摘要，单个摘要源异常或超时不影响其他卡片。
- 接入拆分后功能插件的主面板导航；Workbench 启用时收起独立侧栏入口，停用后仍保留独立入口。

### 修复

- 插件启用状态与官方 plugin-manager 事件同步，合并 bundle 行与实时插件条目，显示部分启用和待重启原因。
- `fiberPhase` 纳入健康与部分启用判断；运行概览过滤 id、title、version 等元字段。
- 下载缓存按版本精确路径校验；更新/安装的待重启标记不会再被后续检查清除。

### 发布与校验

- Releases API 按页读取全部 Release；tag 必须是 `tagPrefix + bare semver`，排除 `draft`。
- 资产名精确匹配，校验正整数 `size` 与 `sha256` digest；下载时流式计算摘要，缓存命中同样核对大小与 SHA-256，不匹配就清理且不调用 `installBundle`；engines 六个资产逐项校验。
- 缺失或非法的摘要属于错误，不提供未校验回退。详见 [docs/DETAIL.md](docs/DETAIL.md)。
