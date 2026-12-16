# dsh-workbench

自研 DSH 插件的统一入口和管理器：一个管理器和八个功能插件从这里打开、安装、启停和更新。

## 功能

- **首页**：按用户任务分为对话与偏好、研发与交付、多模型协作、模型与会话、可选扩展，并显示各自是否已安装/启用。
- **运行概览**：通过宿主 Cordis 服务 `dshWorkbenchSummaries` 汇总各插件主动提供的运行摘要，隔离单个插件的异常与超时。
- **插件管理**：版本、来源、检查更新、单插件/全部更新、启停、安装未安装插件。
- **应用管理**：DSH 运行时与 Workbench 版本，桌面重启与桌面更新检查（按 `window.dshDesktop` 可用性展示）。
- **运行诊断**：受管插件健康状态、错误与摘要来源列表。

## 入口与导航

左侧栏只保留一个 `workbench` 入口。各功能插件提供主面板与导航服务；Workbench 打开某项能力时先选择面板，再调用对应的 `*Navigation.open(view)`。没有导航服务时退回打开该插件主面板。

## 更新与安装

管理器只从 GitHub Release 读取：`XiaoleC05/dsh-workbench` 上按模块前缀命名的 Release 与 `.tgz` 资产。检查后：

- 已安装且落后：下载后更新；更新透传当前 `enabled`，不会重新启用已停用插件。
- 未安装：下载后显示安装，调用 `/dsh-workbench/api/install`，成功后启用。
- 不保留旧版本，不提供回退。

## 摘要契约

其他 Host 插件可选消费服务：`ctx.inject(['dshWorkbenchSummaries'], scope => scope.dshWorkbenchSummaries.register('id', () => summary))`。摘要优先返回扁平顶层原始字段（string/number/boolean/短数组），最多约 8 项；Workbench 不硬依赖任何插件。

## 独立模式

不安装或停用 workbench 时，各插件保留自己的侧栏入口。workbench 启用时通过 `dsh-workbench:presence` 事件与 `__DSH_WORKBENCH_ACTIVE__` 标记请求它们收起独立图标；像素办公室继续打开右栏标签 `work-pets-office`。

## 开发与验证

在仓库根目录运行 `node scripts/test-all.mjs`；本包测试为 `node --test test/*.test.mjs`。本地源码仅用于开发，不会自动变为已安装版本；未发布的新插件没有 Release 时，Workbench 会显示未找到发布版。
