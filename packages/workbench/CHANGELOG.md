# 变更日志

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

