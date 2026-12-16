# 架构说明

## 工作区

当前 `pnpm-workspace.yaml` 覆盖 `packages/*`。当前结构是 **1 个 Workbench 管理器 + 8 个功能插件**，另有一个配置型的 `mcp-config` bundle。旧 `assist-suite` 在本机切换完成后已删除。`packages/harness-engines` 仍保留自己的多包布局，统一版本发布。

```text
dsh-workbench
├── workbench               统一入口、安装/更新、应用管理、运行概览
├── 对话与偏好
│   ├── input-studio        离线语音、提示词优化、快捷提问
│   ├── personalization     画像、规则卡、风格、生效预览与表达质量
│   └── session-control     工作预设、回答模式、协作方式、新会话默认
├── 研发与交付
│   ├── rd-suite            研发预设、技能、只读看板
│   └── github-workflow     github_workflow 工具与交付规范
├── 智能协作
│   └── game-sim            多模型协作中心（保留 Cascade 推演引擎与历史）
├── 底层能力
│   └── harness-engines     引擎适配、模型路由、会话绑定与运维
├── 可选扩展
│   └── work-pets           像素办公室
└── mcp-config              Context7 / Playwright / codebase-memory 独立配置行
```

旧 `assist-suite` 源码、profile bundle 与旧 tgz 已移除。保留的旧路由名和存储目录名只用于兼容，不再是旧插件依赖；不要从历史仓库重新安装旧 bundle。

## 入口与页面

Workbench 左侧栏只有一个入口 id `workbench`；停用它时各插件恢复自己的侧栏图标。

| 插件 | 主面板 id / 入口 | 关键页面或控件 |
|---|---|---|
| 工作台 | `workbench` | 首页、运行概览、插件管理、应用管理、运行诊断 |
| 输入增强 | `input-studio` | 总览、语音、优化、快捷键设置；composer 语音/优化按钮、快捷提问、右栏页签 kind `input-studio` |
| 个性化 | `personalization` | 画像、规则卡、风格预设、生效预览、表达质量 |
| 会话控制 | `session-control` | 工作预设、回答模式、协作方式、新会话默认；`conversation.input.left` 模式胶囊 |
| 研发模式 | `rd-hub` | 研发状态看板；preset `rd` |
| GitHub 交付 | 无主面板 | 模型工具 `github_workflow`、系统提示段 `github:issue-first-workflow` |
| 多模型协作 | `cascade` | 同题对比、智能分工、接力复核；iframe 复用 `#/setup`、`#/eval`、`#/history` |
| 像素办公室 | 右栏 `work-pets-office` | 会话右侧栏 |
| 引擎与模型 | `harness-engines` | 引擎总览、引擎配置、高级运维；模型菜单、会话状态 |

客户端页内导航由各插件提供的 Cordis 服务承担，而不是 DOM 或全局事件：

- `inputStudioNavigation.open(view)`：`overview|voice|optimize|quickPrompts`
- `personalizationNavigation.open(view)`：`overview|profile|cards|style|preview|quality`
- `sessionControlNavigation.open(view)`：`overview|answer-mode|team|defaults`
- `collaborationNavigation.open(view)`：`compare|assign|relay|setup|eval|history`

Workbench 先 `layout.selectPanel(panelId)`，再调用对应 `*Navigation.open(view)`；没有导航服务时停在默认视图。像素办公室入口使用 `ctx.get('sidebarRight').openTab('work-pets-office')`，不再直接调用 `layout.openRightbar`。

### Workbench 运行摘要

Workbench Host 在 `apply` 同步开头提供 `dshWorkbenchSummaries` 服务。其他 Host 插件可选消费：

```js
ctx.inject(['dshWorkbenchSummaries'], scope => {
  const off = scope.dshWorkbenchSummaries.register('personalization', () => ({ headline: '...', facts: 12 }))
  return () => off()
})
```

`GET /dsh-workbench/api/overview` 收集 Host 摘要（2.5s 超时与异常隔离），连同 Workbench 自己的插件计数返回。摘要用扁平原始字段，便于通用的键值渲染。客户端插件（`session-control`、`game-sim`）通过 Workbench 客户端提供的同名 `dshWorkbenchSummaries` 注册表注册，概览加载/刷新时与 Host 摘要按 id 去重合并。

## 数据与 API 兼容

拆分后的插件保留原用户数据，不搬运或重写：

| 数据 | 保留位置 | 读取方 |
|---|---|---|
| ASR 模型缓存 | `<DSH_HOME>/storages/assist-suite/local-asr/`（可由 `proPrompt.localAsr.dataDir` 覆盖） | input-studio |
| 回答模式状态 | `<DSH_HOME>/storages/assist-suite/answer-modes/<sha256>.json` | session-control |
| 画像与规则卡 | `<DSH_HOME>/storages/confluence/v1/...` | personalization |
| 推演历史/评测 | game-sim 原有 `.cascade`/配置的 storageRoot | game-sim |
| 研发状态账本 | 工作区与 `rd-suite` 的 `docs/ITERATIONS.md`、`docs/CHANGELOG.md`；响应 `metadataRoot` 指向实际文档根 | rd-suite |

保留的旧路由（减少客户端与 profile 迁移）：`/pro-prompt/*`（input-studio）、`/assist-suite/answer-mode`（session-control）、`/assist-suite/persona` 与 `/assist-suite/style`（personalization）、`/dsh-code-pipeline/api/status`（rd-suite）、`/cascade/*`（game-sim）、`/dsh-workbench/api/*`（Workbench）。新功能使用自己的命名空间，例如 `/input-studio/features`、`/personalization/preview`、`/session-control/features`。

loader 行 id：`workbench`、`input-studio`、`personalization`、`session-control`、`rd` 的行仍保留旧名 `github-issue-first-workflow`/`dsh-rd-suite`（profile name 断言兼容）、`github-workflow`、`cascade`、`work-pets`、引擎六行，以及独立配置包的 `context7-mcp`/`playwright-mcp`/`codebase-memory-mcp`。

## 管理、更新与安装

管理器 Host 已注册路由：`/dsh-workbench/api/{state,overview,check,update,install,toggle}`。`state` 的每个条目包含安装版本、来源、`enabled`、更新/安装状态与面板元数据。

1. `check` 读取 GitHub Releases，按 tag 前缀选最高 semver；已安装且落后、或尚未安装的受管插件都会下载匹配 `.tgz`。
2. 更新调用 `installBundle(filePath, { enabled: 当前值, expected })`，不改变停用状态。
3. 未安装插件使用 `install`，`enabled: true` 安装并校验 `expected`，成功后清理旧下载。
4. `engines` 仍需 6 个同版本资产；其余新插件各有自己的 tag 前缀和资产前缀。

## 版本与 tag

| 模块 | GitHub tag 前缀 | 资产前缀 |
|---|---|---|
| Workbench | `workbench-v` | `dsh-workbench-` |
| 输入增强 | `input-studio-v` | `dsh-input-studio-` |
| 个性化 | `personalization-v` | `dsh-personalization-` |
| 会话控制 | `session-control-v` | `dsh-session-control-` |
| 研发模式 | `rd-v` | `dsh-rd-suite-` |
| GitHub 交付 | `github-workflow-v` | `dsh-github-workflow-` |
| 多模型协作 | `game-sim-v` | `local-dsh-game-sim-` |
| 像素办公室 | `work-pets-v` | `dsh-work-pets-` |
| 引擎与模型 | `engines-v` | `dsh-harness-bundle-` + 五个成员包 |
| MCP 配置（独立） | `mcp-config-v` | `dsh-mcp-config-` |

Workbench 不管理自身；管理器自身升级走 DSH 插件管理/市场。

## 已知口径

- `rd-suite` 的工具统计按 `{sessionId, root}` 分桶；没有当前会话时不返回进程级样本，也不标称“本会话”。
- 研发看板在 workspace 根内发现唯一 `dsh-rd-suite` 包文档根；无法发现时不越界读取并显示 warnings。
- `harness-engines` 仍是多包同版本发布；修改源码后在真实 profile 中需重新打包/安装才会生效（它与工作区无 `link:` 时尤其如此）。
