# 实施状态与验证记录

时间：2026-12-17 02:25（Asia/Shanghai）。

## 本轮落地

- Workbench 首页按任务分组；把运行概览、插件管理、应用管理、运行诊断拆成独立页签。新增可选的 `dshWorkbenchSummaries` 宿主服务和 `/dsh-workbench/api/overview`。
- 管理器可以安装尚未安装的受管插件；更新/全部更新透传已安装 bundle 的当前 `enabled`，不会重新启用已停用插件。已修复像素办公室入口，改用 `sidebarRight.openTab('work-pets-office')`。
- 新增 `input-studio`：离线语音、转写润色、提示词优化、快捷提问；保留原 `/pro-prompt/*` 路由与 ASR 模型缓存目录。
- 新增 `personalization`：画像、规则卡、风格预设、生效预览与表达质量；保留原 persona/style 路由与 confluence 数据目录。
- 新增 `session-control`：回答模式、grilling、协作方式与新会话默认设置的统一入口；保留原回答模式状态目录与 fail-closed 策略。
- 从 `rd-suite` 拆出 `github-workflow`（Host-only，`github_workflow` 工具与提示段保持），保留研发模式与旧研发行 id。修复研发看板元数据根发现（仓库根可读 107 轮记录）与工具统计按 `{sessionId, root}` 分桶。
- `game-sim` 升级为多模型协作中心：新增同题对比、智能分工、接力复核页签，经 Harness owner RPC 执行；保留 Cascade 推演/评测/历史与后端。删除引擎运维里重复的多模型入口，保留团队协作开关。
- 新增配置型 `mcp-config`，迁移三条 MCP 行；未做自研 MCP 界面。
- 旧 `assist-suite` 源码仍保留作为迁移期参考，不在 Workbench 受管目录中；本轮未改 desktop profile、未安装拆分后的新包、未发布新 Release。

## 验证

- 根 `node scripts/test-all.mjs` 通过（共 10 组）：

| 包 | 通过 | 跳过 | 备注 |
|---|---:|---:|---|
| workbench | 14 | 0 | 含概览 registry、安装、停用保持、右栏入口测试 |
| input-studio | 102 | 0 | |
| personalization | 37 | 0 | |
| session-control | 82 | 0 | |
| rd-suite | 323 | 0 | |
| github-workflow | 113 | 0 | |
| game-sim | 206 | 1 | 跳过为缺 DSH 源码检出的既有 E2E |
| work-pets | 63 | 0 | |
| mcp-config | 12 | 0 | |
| harness-engines | 206 | 5 | 5 个为环境相关跳过 |
| assist-suite (legacy) | 229 | 0 | 过渡期旧包测试 |

- `node scripts/check-all.mjs` 通过。
- `pnpm install --offline` 成功，lockfile 已加入新 workspace 项目。
- 真实 DSH Desktop 界面（本机 127.0.0.1:57272）：Workbench 新首页与运行概览已加载；首次概览因 Host 尚未重载出现 404，用 `plugin_manager set_plugin`（`include:workbench`, enabled=true）重载后刷新摘要成功，返回 200。新插件尚未装进该 profile，因此界面显示“需启用”，摘要提供方为 0。
- 研发看板回归：仓库根 `collectStatus` 返回 `metadataRoot=packages/rd-suite`、`rounds=107`、`warnings=[]`。

## 未做 / 限制

- 未修改本机 `desktop` profile 的 bundle 列表，未安装新拆出的包，也未发布任何新 tag/Release；因此 Workbench 当前对未发布新包会显示未安装/未找到发布版。
- 旧 `assist-suite` 仍启用并保留源码与桌面重启宿主补丁脚本；迁移步骤见 `docs/MIGRATION.md`。新包与旧包不要同时启用来提供重复能力。
- 未向社区市场提交审核。
- harness-engines 在本机 profile 是 tarball 安装而不是 link；对其源码的修改（包括协作 UI 去除重复入口）要重新打包/安装后才进入运行中的 profile。
- Playwright、codebase-memory MCP 仍默认禁用；context7 的行配置已迁到 `mcp-config`，但需要安装该 bundle 才生效。
- 侧栏 presence 仍是各客户端插件各自监听 `dsh-workbench:presence`（P2 去重未做）。
- 跨平台未验证；当前主要针对 Windows / DSH 0.3.0-rc.3。
