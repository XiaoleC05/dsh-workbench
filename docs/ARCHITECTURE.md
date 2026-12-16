# 架构说明

## 工作区

`dsh-workbench` 是一个 pnpm workspace，自研 DSH 插件的源码都放在 `packages/`。`packages/harness-engines` 保留自己的多包布局（其 workspace 依赖指向 DSH 源码工作区），不纳入根 pnpm workspace 的解析范围。

- `packages/workbench`：新的管理器插件，DSH bundle 名 `dsh-workbench`，唯一侧栏入口 id `workbench`。
- `packages/assist-suite`：原 `dsh-assist-suite`。
- `packages/rd-suite`：原 `dsh-rd-suite`。
- `packages/game-sim`：原 `@local/dsh-game-sim`。
- `packages/work-pets`：原 `dsh-work-pets`。
- `packages/harness-engines`：原引擎与组合包，含 `harness`、四个引擎和 `harness-bundle`。

## 管理器

管理器 Host 入口注入 `pluginManager` 与 `webServer`，提供 `/dsh-workbench/api/{state,check,update,toggle}` 四个同源路由；浏览器 `client.js` 在主面板 `workbench` 渲染卡片，并向 `sidebar.panellist` 注册唯一条目。

管理器的受管清单在 `lib/catalog.js`；每个插件有独立 bundle 名、GitHub tag 前缀和 `.tgz` 资产前缀。管理器只读取 GitHub Release 与 profile 中实际安装的包版本，不把本地源码版本当作已安装版本。

## 统一入口约定

workbench 客户端加载时设置 `window.__DSH_WORKBENCH_ACTIVE__`，并派发 `dsh-workbench:presence` 事件；停用时反向清理。assist / rd / game-sim / harness 的侧栏图标注册监听该事件：workbench 在时收起自己的 `sidebar.panellist`，workbench 不在时恢复原入口。它们各自的 `main` 面板仍保持注册，workbench 卡片用 `ctx.layout.selectPanel(id)` 打开：

| 插件 | main 面板 id | 额外保留 |
|---|---|---|
| 对话助手 | `assist-hub` | 输入框控件 |
| 研发工作台 | `rd-hub` | 研发模式预设、Context7 |
| 协同推演 | `cascade` | — |
| 引擎与模型 | `harness-engines` | 模型菜单、会话状态 |
| 像素办公室 | 无主面板 | 会话右侧栏与头部入口（保持原行为） |

## 更新流程

1. `POST /dsh-workbench/api/check` 请求 GitHub Releases，按插件的 tag 前缀选最高 semver。
2. 与 profile 已安装 bundle 的版本比较；落后时自动下载匹配资产到 `<DSH_HOME>/storages/dsh-workbench/downloads/`。
3. 单个插件卡片“一键更新”调用 `pluginManager.installBundle(filePath, { enabled: true, expected })`；顶部“更新全部”更新所有待更新项。
4. `engines` 发布含 `dsh-harness-bundle` 与 5 个依赖包的 6 个资产；下载后把 bundle 的依赖改写到本地已下载的 file: 地址，再安装。
5. 更新成功后删除该插件之前版本的下载文件/目录；不保留回退版本。

## 版本与 tag

| 模块 | GitHub tag 前缀 | 资产示例 |
|---|---|---|
| 对话助手 | `assist-v` | `dsh-assist-suite-<version>.tgz` |
| 研发工作台 | `rd-v` | `dsh-rd-suite-<version>.tgz` |
| 协同推演 | `game-sim-v` | `local-dsh-game-sim-<version>.tgz` |
| 像素办公室 | `work-pets-v` | `dsh-work-pets-<version>.tgz` |
| 引擎与模型 | `engines-v` | `dsh-harness-bundle-<version>.tgz` + 五个 `dsh-harness*` |
| 管理器自身 | `workbench-v` | `dsh-workbench-<version>.tgz`（管理器不管理自身的更新，由 DSH 插件管理/市场更新） |

