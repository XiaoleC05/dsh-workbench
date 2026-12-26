# dsh-workbench

自研 DSH 插件的统一入口和管理器：一个管理器和七个功能插件从这里打开、安装、启停和更新。快捷提问与个性化插件已退役，不再属于受管目录。

> 兼容 DSH 0.3.0-rc.5 · 当前版本 0.6.1 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench) · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 安装与升级

Workbench 由 DSH 插件管理安装，不由自己管理。唯一安装源是本仓库的 GitHub Releases：tag `workbench-v0.6.1`，资产 `dsh-workbench-0.6.1.tgz`；在 DSH「插件 → 添加插件」选择资产，或开发时选择本目录。Workbench 更新器按 SemVer 会将 0.6.1 识别为高于 0.1.x–0.6.0 的可用更新；实际原地替换及旧版本是否保留以目标宿主实机结果为准，升级前请备份自定义配置，且不由本插件自动回退。

## 功能

- **首页**：分为常用功能、更多功能、多模型协作、可选扩展四组，并显示各自是否已安装/启用。
- **运行概览**：通过宿主 Cordis 服务 `dshWorkbenchSummaries` 汇总各插件主动提供的运行摘要，隔离单个插件的异常与超时。
- **插件管理**：版本、来源、检查更新、单插件/全部更新、启停、安装未安装插件；支持手动导入新的自研插件，并可从已安装但未纳管的 bundle 填入包名/名称。导入条目保存在 `<DSH_HOME>/storages/dsh-workbench/plugins.json`，无需修改 Workbench 源码。
- **应用管理**：DSH 运行时与 Workbench 版本，桌面重启与桌面更新检查（按 `window.dshDesktop` 可用性展示；当前宿主没有重启桥时提示从托盘菜单选择“重启应用与 Host”，或退出后重新打开）。
- **运行诊断**：受管插件健康状态、错误与摘要来源列表。

## 开关与激活状态

- 开关调用宿主 `pluginManager.setBundleEnabled(bundleName, enabled)`，不改用私有接口。`applied` 与 `restart-required` 属于成功；`overridden`（被 profile 更高层设置覆盖）与 `cancelled` 分别显示提示，`failed` 才显示失败原因。
- `listPlugins()` 抛错或返回非数组时，已安装且启用的插件显示“状态未知”，不再伪装成“部分启用 (0/N)”。
- 行的 `fiberPhase`：`pending` 与无 phase 的启用行显示“待生效”，`loading`/`unloading` 显示“生效中”，`failed` 显示“启动失败”；只有部分行已激活、其余行停用时才显示“部分启用”。`/state` 的 `stateUnknown`、`activationPhase` 与行级 `state` 携带这些区分，健康状态不会把待生效或生效中报成 `ok`。
- `readOnlyReason`（`management-required`、`unaddressable`）会透出到 item：Workbench 禁用该开关并显示原因。
- 插件卡在部分启用、状态未知、待生效、生效中、启动失败、错误或只读时，如果官方公开的 `pluginNavigation.openBundle(packageName)` 服务可用，显示“在插件管理中查看”；该服务可选读取（`ctx.get`），不写进 `inject`，不可用则不显示。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `repository` | 未设置 | 可选：把所有受管模块的 GitHub 仓库统一覆盖为此值（测试/镜像）；正常使用每个插件自己的仓库，通常无需设置 |
| `checkTimeoutMs` | `20000` | 单次 Releases/资产请求超时 |

下载缓存位于 `<DSH_HOME>/storages/dsh-workbench/downloads`（`DSH_HOME` 为空时为 `~/.dsh`）。

### GitHub 认证（私有仓库）

Workbench 在 Host 端读取 GitHub Releases。默认匿名请求只能访问公开仓库；如果受管插件中有一个私有仓库（例如 `XiaoleC05/dsh-skills`），匿名 API 会把它当成 HTTP 404，并使首页显示“GitHub Releases 请求失败”。0.5.1 起：

- 优先使用 Host 环境变量 `GH_TOKEN` 或 `GITHUB_TOKEN`；未设置时调用本机已登录的 `gh auth token --hostname github.com`（GUI 启动的 Host 若 PATH 缺少 `gh`，会再尝试 Windows / macOS / Linux 的常见安装位置）。两者都不可用时回退匿名访问，公开仓库照常检查。
- 令牌只保留在 Host 进程内存中，只发送给 HTTPS 的 GitHub 主机（`api.github.com`、`github.com` 及 GitHub 下载跳转主机）；不会写入配置、缓存、日志或返回给前端。第三方下载地址和 HTTP 地址不会收到令牌。
- 私有 Release 的资产下载改用 GitHub API asset 地址并带 `Accept: application/octet-stream`，由 GitHub 返回签名跳转后再流式下载，仍按资产 `size` 和 `sha256` 校验。
- 如果首页仍提示私有仓库 404，请在本机执行一次 `gh auth login -h github.com`（或设置 `GH_TOKEN`），再点检查更新。

## 入口与导航

左侧栏只保留一个 `workbench` 入口。各功能插件提供主面板与导航服务；Workbench 打开某项能力时先选择面板，再调用对应的 `*Navigation.open(view)`。没有导航服务时退回打开该插件主面板。

### 返回工作台与右栏

- 打开主面板条目或右侧栏条目时，Workbench 记录来源视图与滚动位置，并通过公开的 `shell.overlay` 插槽显示“返回工作台”。
- 右栏跳转还会记录目标 tab kind、当前 tab id 与挂起时的会话；返回入口只在目标仍是右栏当前 active tab、右栏展开且主面板位于会话时显示。用户手动切换 tab、折叠右栏、切换会话或选择其他主面板后，返回状态自动清除，不修改用户的新状态；点击返回时还会再次核对，避免用过期按钮抢占切换结果。
- DSH 0.3.0-rc.3 的公开 `sidebarRight` 提供同步读取的 `active()`、`isExpanded()`，以及可订阅的 `mounted`（当前会话）与 `openTabs`（tab 成员）。宿主没有公开 active/expanded 的变更事件，因此 Workbench 只在右栏返回挂起期间订阅上述公开 observable，并以约 200ms 的轻量检查补足手动切换 tab/折叠；不引用宿主内部 UI 组件或私有 DOM。若宿主不提供 `active()` / `isExpanded()`，则不显示右栏返回入口，主面板返回行为不受影响。

## 更新与安装

管理器只从 GitHub Releases 读取：每个受管插件读取它自己的仓库（见下表）上按模块前缀命名的 Release 与 `.tgz` 资产。检查后：

| 模块 | GitHub 仓库 |
|---|---|
| 会话控制 | `XiaoleC05/dsh-session-control` |
| 研发模式 | `XiaoleC05/dsh-rd-suite` |
| GitHub 交付 | `XiaoleC05/dsh-github-workflow` |
| 多模型协作 | `XiaoleC05/dsh-game-sim` |
| 技能库 | `XiaoleC05/dsh-skills` |
| 动物办公室 | `XiaoleC05/dsh-work-pets` |
| 引擎与模型 | `XiaoleC05/dsh-harness-engines` |

- 已安装且落后：下载后更新；更新透传当前 `enabled`，不会重新启用已停用插件。
- 未安装：下载后显示安装，调用 `/dsh-workbench/api/install`，成功后启用。
- 不保留旧版本，不提供回退。

校验规则：

- Releases API 按 `per_page=100&page=N` 读取全部分页。
- tag 必须严格等于 `<tagPrefix><bare semver>`，拒绝重复 `v`、空白或不规范版本；draft 被忽略。
- 资产名精确匹配 `<assetPrefix><version>.tgz`；engines 的 `dsh-harness-bundle` 与五个成员包逐项匹配 `<成员包名>-<version>.tgz`。
- 每个资产必须有正整数 `size` 与 `sha256` digest；下载时流式计算摘要，缓存命中前核对路径、大小与 SHA-256。不匹配就清理缓存并报错，失败不会调用 `installBundle`；缺失摘要的旧资产不提供未校验回退。详见 [docs/DETAIL.md](docs/DETAIL.md)。

## 摘要契约

其他 Host 插件可选消费服务：`ctx.inject(['dshWorkbenchSummaries'], scope => scope.dshWorkbenchSummaries.register('id', () => summary))`。摘要优先返回扁平顶层原始字段（string/number/boolean/短数组），最多约 8 项；Workbench 不硬依赖任何插件。

## 独立模式

不安装或停用 workbench 时，各插件保留自己的侧栏入口。workbench 启用时通过 `dsh-workbench:presence` 事件与 `__DSH_WORKBENCH_ACTIVE__` 标记请求它们收起独立图标；动物办公室继续打开右栏标签 `work-pets-office`。

## 兼容性

兼容 DSH 0.3.0-rc.5（`engines.dsh: ^0.3.0-rc.5`），包声明需要 Node.js >=22。此前 0.6.0 基线已在 DSH 0.3.0-rc.3、Node.js 22 上完成运行验证；0.6.1 已在官方 `@deepseek-ai/dsh@0.3.0-rc.5`、Node.js 24.23.0 的隔离 Web 配置中通过发布 tgz 安装并启动，无头 Edge 实际加载工作台并打开技能库、便签面板。未在桌面完整登录、真实模型会话或旧版原地升级中复验。本版本依赖宿主提供插件管理、WebServer 与 Cordis 服务；不适用于 DSH 0.2.x。

## 导入自己的插件

在「插件管理」展开「导入插件」，可以直接手动填写包名、显示名称、GitHub 仓库、Tag 前缀、资产前缀与可选的面板 ID；也可以从「已安装但未纳管」的本机 bundle 按钮填入默认值。导入成功后插件进入受管列表：已安装的立即显示版本与启停状态，未安装的可在检查更新后安装；填写了 `panelId` 的已启用插件会出现在首页的「已导入插件」分组。

Tag 需为 `<tagPrefix><bare semver>`，资产名为 `<assetPrefix><version>.tgz`。前缀留空时默认 `tagPrefix=<id>-v`，`assetPrefix` 取包名去掉 `@`、斜杠换为连字符并追加 `-`。导入条目保存在 `<DSH_HOME>/storages/dsh-workbench/plugins.json`，无需修改 Workbench 源码。

## 开发与验证

在仓库根目录运行：

```powershell
node --test test/*.test.mjs
```

本地源码仅用于开发，不会自动变为已安装版本；未发布的新插件没有 Release 时，Workbench 会显示未找到发布版。

## 变更与许可

- [CHANGELOG.md](CHANGELOG.md)
- [MIT LICENSE](LICENSE)
- 发布 tag `workbench-v<version>`，资产 `dsh-workbench-<version>.tgz`（当前为 `workbench-v0.6.1`）。
