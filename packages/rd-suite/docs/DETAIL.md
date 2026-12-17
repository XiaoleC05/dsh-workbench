# 研发工作台

一个入口装好研发底盘：一个研发模式 + 只读工作台 + MCP 技能；GitHub 交付由独立插件 `dsh-github-workflow` 提供，MCP 配置由独立 bundle `dsh-mcp-config` 提供。

## 侧栏入口页

Workbench 启用时从 Workbench 首页「研发模式」打开研发工作台（此时独立侧栏图标会收起）；停用 Workbench 时从侧栏「研发工作台」打开。按控制面板的决策优先级组织：

- **状态横幅**：连接状态点（绿实时 / 黄陈旧 / 红不可达）、更新时间、每 30 秒轮询说明与手动刷新；不显示仓库路径。页面隐藏时轮询暂停，回前台立即补一次。
- **状态 KPI 卡**：插件版本（附最新变更版本）、已迭代轮次（附账本行数）、工具调用总数（附失败计数，失败标黄）、最慢工具（平均耗时超 2 秒标黄）。数据来自 `/dsh-code-pipeline/api/status`，读不到就不显示。
- **三步开始**：新建会话选研发模式 → 写清目标与验收标准 → 照验收表核对结果。
- **流水线 S1–S8**：常驻首屏；S5、S6 标「关卡」，不接受口头通过。
- **折叠明细**：GitHub 交付规范 G0–G7（需独立插件 `dsh-github-workflow` 提供工具）、分级与关卡、工具耗时表、已装能力、模式差异，默认收起，标题常驻，点开才展开。
- **容错**：每个页签包错误边界，单卡崩溃只降级该卡并给重试；接口失败翻译成原因与下一步（信任闸门 / Connection 服务 / HTTP 码 / 路由不可达），保留上次成功数据并标「陈旧」。
- **只读**：面板只观测不写文件；唯一动作是刷新。写操作发生在会话与已安装的 GitHub 交付插件里，高危动作按宪章红线先征得同意。本地单用户工具，无租户切换；服务端路由有宿主 Connection 信任闸门。

代码格式不由面板负责：仓库自带格式化或 lint 时先跑它的命令，结果写进交付报告。

## 包含

- **研发模式**：唯一模式；侦察与验收是流程内的子代理角色（`subagent` / `review_agent` 复用同一个 rd 预设）。
- **入口页**：状态横幅、状态 KPI 卡、三步开始、S1–S8 流水线、五组折叠明细、Ctrl+K 命令面板。
- **Host 半**：只读状态路由供概览页取数，并按 `ctx.inject(['dshWorkbenchSummaries'], ...)` 可选模式向 Workbench 运行概览注册只读摘要（版本、PTC 执行方式、工具调用/失败计数）；`github_workflow` 工具与 `github:issue-first-workflow` 提示词已拆到独立插件 `dsh-github-workflow`，`preset-rd` 保留 GitHub 交付规范。
- **MCP 配置**：context7、playwright、codebase-memory 三行由独立配置型 bundle `dsh-mcp-config` 提供，不属于本包。

## 维护

源码全部在本仓库：入口 `index.js`，状态数据在 `code-pipeline/`，界面在 `client-sources/`（入口页 `hub-rd.js`、`code-pipeline.js` 占位），技能在 `skills/`，测试在 `test/`。研发模式说明与用法在随包的 `docs/GUIDE.zh.md` / `docs/GUIDE.md`，由 `locale/*.json` 的 `meta.detail` 指向插件详情页。GitHub 交付源码在独立包 `packages/github-workflow/`，MCP 配置源码在独立包 `packages/mcp-config/`。改完界面运行 `node scripts/build-client.mjs`；`npm test` 跑全部用例。

## 已知限制

- 界面合并在同一个浏览器模块里，任一界面报错会影响整块界面加载。
- 预设行是 DSH 机制要求的独立行；MCP 行已拆到独立 `dsh-mcp-config`。
- 只有一个模式；不能把侦察/验收当独立模式选择。
- 浏览器半随页面加载，改完界面要刷新页面才生效；宿主半重载 bundle 即可。
- PTC 已启用：`preset-rd` 使用 DSH 0.3.0-rc.3 官方 ptc 预设同款 `tool-registry-ptc` 行（默认只有 `run_code` 可直接调用；`maxSubCallsPerMinute: 512`、`maxParallelSubCalls: 8`）；回滚为给该行加 `disabled: true`。讨论模式（chat，只读）时由 session-control 通过工具 guard/只读 registry 切换为宿主实际提供的原生只读工具，不暴露 `run_code`；回答模式只保留讨论（只读）与执行（全工具）两项，不再注入固定的回答模式系统提示词。
- 讨论与 DSH plan mode 不同：DSH plan mode 的 `plan:policy` 是独立状态，在执行模式下通过 PTC 程序内 `tools.exit_plan_mode({plan})` 提交审批；讨论模式（chat，只读）禁止 `run_code`/`exit_plan_mode`，只交付计划并提示用户切到执行模式（agent）。宪章优先级以宿主权限/只读限制为首。
- 宪章裁剪：§7 只保留 G0–G7 锚点 + `Closes` + precheck 停止短语，完整流程以宿主注入的 `github:issue-first-workflow` 为准；S3/plan-mode 的退出细节指向宿主 `plan:policy` 与 PTC `tools.exit_plan_mode`；§8 审批清单仅执行模式适用。
- `confluence_*` 仅在宿主另行安装对应插件时可用；未提供时按宪章条件分支在报告末行写“经验：…”。
