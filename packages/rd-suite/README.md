# dsh-rd-suite

DeepSeek Harness 的「研发模式」插件：把分级开发、证据验收和领域技能固化成一条流程，改完说得清对不对。GitHub 交付由独立插件 `dsh-github-workflow` 提供，MCP 配置由独立 bundle `dsh-mcp-config` 提供；本套件保留交付规范与 MCP 技能。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 兼容 DSH 0.3.0-rc.3 · 当前版本 2.1.4 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)（`packages/rd-suite`） · [变更日志](docs/CHANGELOG.md) · [MIT 许可](LICENSE)

## 特性

- **分级流水线**：任务先分 L0–L3。小改直接干；大改先出规格卡与验收标准（AC），实现后逐条给真实运行证据。
- **两道关卡**：S5 验证不接受口头通过；L3 由独立验收子代理 `review_agent` 不带作者上下文亲自重跑，先给 VERDICT。
- **GitHub 交付规范**：`preset-rd` 保留 G0–G7 规范（预检 → 建单 → 分支 → 提交 → PR → 合并 → 关单 → 发版）；`github_workflow` 工具与提示词由独立插件 `dsh-github-workflow` 提供，需要时另装并启用。
- **8 个按需技能**：规格与方案（含 worktree 隔离）、编码规范、测试与调试、Web（含 Vercel React 性能规则与设计品味）、数据、AI/Agent、生态评估、安装自检。
- **PTC 程序化调用**：`preset-rd` 使用 `@deepseek-ai/dsh-tool-registry-ptc`，只有 `run_code` 可直接调用，其余工具是程序内 SDK 绑定；长循环与批量调用合并成一个程序。
- **研发工作台面板**：只读观测——状态横幅、状态 KPI、数据新鲜度、工具耗时、折叠明细、Ctrl+K 跳转；单卡失败只降级该卡。
- **Workbench 运行概览摘要**：可选向 `dshWorkbenchSummaries` 注册只读摘要（版本、执行方式、工具调用/失败计数）；Workbench 不在时不影响本插件。
- **MCP 技能**：`rd-ecosystem` 保留 MCP 的发现、评估与接入指引；context7、playwright、codebase-memory 三行配置由独立配置 bundle `dsh-mcp-config` 提供（context7 默认启用，另两条默认禁用）。

## 安装

唯一安装源是 monorepo GitHub Releases：tag `rd-v2.1.4`，资产 `dsh-rd-suite-2.1.4.tgz`。已在 Workbench 中的用户从插件管理检查更新，一次性升级到 2.1.4；不保留旧版本。旧独立 `dsh-rd-suite` 仓库与旧 `dsh-assist-suite` 不再作为安装来源或共存组件。

### 前置要求

- DeepSeek Harness Desktop ≥ 0.3.0-rc.3（Windows x64 为主；PTC registry 行随该版本提供）。
- 使用 GitHub 交付时需另装 `dsh-github-workflow`，并联网、登录 `gh` CLI。GitHub 仓库预检失败时，先按提示恢复访问。
- 需要 MCP 工具时另装并启用 `dsh-mcp-config`（context7 默认启用，playwright / codebase-memory 默认禁用）；本套件不随包提供 MCP 行。
- 开发者另需 Node.js ≥ 22 与 pnpm。

### 安装与运行

从 [GitHub Releases](https://github.com/XiaoleC05/dsh-workbench/releases) 的 `rd-v2.1.4` Release 下载 `dsh-rd-suite-2.1.4.tgz`（或后续版本同名模板资产），在 DSH 中用「插件 → 添加插件」选择该文件。也可以在会话中指定本地文件。

```bash
plugin_manager install_bundle target="file:C:\path\dsh-rd-suite-X.Y.Z.tgz"
```

开发时可以链接仓库根目录。

```bash
plugin_manager install_bundle target="link:D:\path\dsh-workbench\packages\rd-suite"
```

安装后在 Workbench 首页点「研发模式」打开研发工作台（Workbench 启用时会收起独立的「研发工作台」侧栏图标；停用 Workbench 后才从侧栏进入）。新建会话选「研发模式」，写清要改什么和怎么验收。

```text
给 src/date.ts 的 parseDate 补时区处理，验收：新增测试在旧实现上失败、新实现上通过。
```

第一条回复会给出分级（如【L2｜跨文件功能】），随后是规格卡、实现与带证据的验收表。

`dsh-rd-suite` 不再内置 `github_workflow`：需要 GitHub 交付时另装 `dsh-github-workflow`（row id `github-workflow`，包名 `dsh-github-workflow`）。旧 profile 的 `github-issue-first-workflow` 行仍对应本套件。

本套件也不再内置 MCP 配置：context7、playwright、codebase-memory 三行改由独立配置 bundle `dsh-mcp-config` 提供，行 id 保持 `context7-mcp`、`playwright-mcp`、`codebase-memory-mcp`，已有 profile 的按行 id 覆盖继续命中。

## 使用场景

**日常小改**：说清要改什么。L0/L1 不写规格卡，直接改、直接验，一行「验证：命令 → 结果」。

**接手陌生仓库**：先用 read / glob / grep 与 README、构建配置画出目录与入口骨架；只有在本套件源码目录（当前仓库的 `packages/rd-suite`，存在 `scripts/repo-map.mjs`）时才运行 `node scripts/repo-map.mjs <目录> --budget 3000`，其他仓库不要假设有该脚本。`rd-spec` 先给 2–3 个方案与取舍。

**缺陷排查**：`rd-testing` 四阶段——稳定复现 → 定位到文件与行 → 最小修复 → 补一条会在旧代码上失败的测试。

**带 GitHub 流程交付**：安装并启用独立插件 `dsh-github-workflow` 后，L2 以上按预设里的 G0–G7 规范走。提交信息与密钥扫描脚本只在本插件源码仓库提供：有 `scripts/commit-msg.mjs` / `scripts/secret-scan.mjs` 时按 README 的命令校验；在业务仓库按项目自带规范执行，没有 `scripts/secret-scan.mjs` 时用 `git diff` 自查新增行的硬编码凭据。

在 Workbench 首页打开「研发模式」（或停用 Workbench 后从侧栏「研发工作台」）查看插件版本、工作区迭代轮次、工具调用次数、失败次数和最慢工具。数据每 30 秒刷新，页面隐藏时暂停。Workbench 运行概览另显示插件版本、PTC 执行方式与累计工具调用/失败计数。

## 配置

| 配置 | 默认 | 作用 |
|---|---|---|
| `githubIssueFirstWorkflow` | `false` | 兼容旧 profile 的占位字段，读入后不使用，也不门控任何能力；GitHub 流程由独立插件提供 |
| `codePipeline` | 无 | 兼容旧 profile 覆盖的占位字段 |

## 可选能力与执行方式

| 能力 | 启用方式 | 什么时候启用 |
|---|---|---|
| playwright MCP（真实浏览器） | 安装 `dsh-mcp-config`，删掉其 `cordis.patch.yml` 里 `playwright-mcp` 行的 `disabled: true`，重载 bundle | 需要网站视觉验证时（rd-web 的截图检查） |
| codebase-memory MCP（代码图谱） | 同上，改 `dsh-mcp-config` 的 `codebase-memory-mcp` 行 | 仓库大到 grep 不够用时 |
| worktree 隔离工具（官方实验） | `plugin_manager set_bundle target=@deepseek-ai/dsh-experimental-tool-worktree enabled=true` | L3 高风险多文件改动 |
| 持久终端（官方实验） | `plugin_manager set_bundle target=@deepseek-ai/dsh-experimental-terminal-bundle enabled=true` | 需要 REPL、调试器、交互式输入 |
| 历史会话搜索（官方实验） | `plugin_manager set_bundle target=@deepseek-ai/dsh-experimental-session-search enabled=true` | 需要跨会话检索（约 940 token/请求） |
| crisp-quality-gate（用户自研） | `plugin_manager set_bundle target=@local/crisp-quality-gate enabled=true` | 需要最终回答质量门禁（每次回答约 1.8k token 评审） |

实验插件随 Desktop 安装但默认关闭；宿主版本没有对应 bundle 时先用 `plugin_manager` 的 list_bundles 确认。
MCP 三项由独立 `dsh-mcp-config` 提供（`context7-mcp` 默认启用，另外两条在安装后仍默认禁用）；未安装或未启用时不影响本套件。
PTC 已启用：`preset-rd` 使用 DSH 0.3.0-rc.3 官方 ptc 预设同款 `@deepseek-ai/dsh-tool-registry-ptc`（`maxSubCallsPerMinute: 512`、`maxParallelSubCalls: 8`）；只有 `run_code` 可直接调用，其余工具通过程序内 SDK `await tools.<name>(args)` 调用。回滚时给该行加 `disabled: true` 并重载 bundle。

## 依赖与联网

本插件不承诺零依赖或完全离线。按能力分档：

| 能力 | 要网络吗 | 要额外依赖吗 | 说明 |
|---|---|---|---|
| 面板、技能、状态路由 | 不要 | 不要 | 纯本地文件与浏览器模块 |
| GitHub 流程（独立插件） | 要 | 要 `gh` CLI 与 `dsh-github-workflow` | 未安装时只影响 GitHub 交付；安装后无网络或未登录则 precheck 会失败 |
| context7 文档检索（独立 dsh-mcp-config） | 要 | 要 `dsh-mcp-config` 与 `npx` | 未安装、未启用或未连时不影响其它能力 |
| playwright / codebase-memory MCP（独立 dsh-mcp-config，默认禁用） | 要 | 要 `dsh-mcp-config`、`npx` 与对应服务器 | 只在启用对应行后出现工具 |

引入新依赖的门槛写在 [docs/REFERENCES.md](docs/REFERENCES.md)：说清装什么、解决什么、缺失时降级成什么。

## 结构

| 目录 / 文件 | 作用 |
|---|---|
| `index.js` | 融合插件：只读状态路由与浏览器模块的 Host 半 |
| `cordis.patch.yml` | 预设与根行的完整声明（MCP 行见独立 `dsh-mcp-config`） |
| `client.js` | 合并后的浏览器模块（`node scripts/build-client.mjs` 生成，勿手改） |
| `code-pipeline/lib` | 只读状态读取、宿主鉴权与工作区根策略 |
| `lib/` | 共享底座：错误码表、体积上限、重试判定、工具耗时统计 |
| `skills/` | 8 个 rd-* 技能目录（正文 + references） |
| `client-sources/` | 工作台入口页 `hub-rd.js`、`code-pipeline.js` 占位 |
| `locale/` | 插件管理页的中英文名称与功能说明 |
| `scripts/` | 门禁与维护脚本，逐个见下表 |
| `icon.svg` | 插件图标源文件 |
| `README.md` | 本文件 |
| `LICENSE` | MIT 许可证 |
| `docs/INDEX.md` | 文档索引 |
| `docs/REGISTRY.md` | 能力登记簿：工具 / 技能 / 路由（MCP 见独立 `dsh-mcp-config`） |
| `docs/REFERENCES.md` | 参考项目与致谢 |
| `docs/OVERFLOW.md` | 体积上限与超限行为 |
| `docs/SKILL-VERSIONS.md` | 技能版本表（脚本生成） |
| `docs/GUIDE.md` | R&D mode explanation and usage（English plugin detail document） |
| `docs/GUIDE.zh.md` | 研发模式说明与用法（中文插件详情页文档） |

| 脚本 | 作用 |
|---|---|
| `scripts/preflight.mjs` | 交付门禁：打包 / 冒烟 / 文档示例 / CI 覆盖四合一 |
| `scripts/rd-doctor.mjs` | 六项自检一个入口：工具清单 / 技能版本 / 引用完整 / git 网络 / CI 覆盖 / 交付门禁 |
| `scripts/health.mjs` | 横向体检：宪章体积 / 技能 / 测试 / 打包缺口 |
| `scripts/perf-budget.mjs` | 自检与全量测试的耗时预算 |
| `scripts/build-client.mjs` | 合并 client-sources 生成 client.js |
| `scripts/smoke-install.mjs` | 按清单制作副本，验证入口、语言文件和注册结果 |
| `scripts/verify-package.mjs` | 打包校验：files 覆盖 / frontmatter / 成员目录 / client 新鲜度 |
| `scripts/rollback-drill.mjs` | 临时仓库真跑 revert 的回滚演练 |
| `scripts/repo-map.mjs` | 仓库地图：按字符预算输出骨架 |
| `scripts/secret-scan.mjs` | 提交前密钥扫描，命中打码输出 |
| `scripts/commit-msg.mjs` | 提交信息校验并推导 semver 与 CHANGELOG 条目 |
| `scripts/push-via-api.mjs` | push 被链路掐断时的 Git Data API 回退 |
| `scripts/git-net-check.mjs` | git 凭据 / 代理 / TLS 自检 |
| `scripts/claim-audit.mjs` | 无证据断言审查：结论句必须邻近有证据 |
| `scripts/doc-cmd-check.mjs` | 文档示例命令校验 |
| `scripts/link-check.mjs` | 文档引用完整性 |
| `scripts/ci-parity.mjs` | CI 与本地门禁覆盖度对账 |
| `scripts/tool-inventory.mjs` | 工具清单与文档对账 |
| `scripts/skill-version.mjs` | 技能版本表生成与校验 |
| `scripts/skill-cost.mjs` | 技能体积与 token 粗估 |
| `scripts/skill-hits.mjs` | 按轮次统计技能命中率 |
| `scripts/skill-usage.mjs` | 技能引用量与合并建议 |
| `scripts/ledger.mjs` | 迭代账本维护 |
| `scripts/resume.mjs` | 中断恢复摘要 |
| `scripts/round-report.mjs` | 单轮评估报告（证据四段） |
| `scripts/release.mjs` | 版本推进与 CHANGELOG 骨架 |
| `scripts/release-notes.mjs` | 用户向发布说明草稿 |

开发过程文档（设计、明细、迭代协议、账本、体检清单、变更日志）留在仓库 `docs/`，不随 npm 包分发。

## 文档与进阶

- [文档索引](docs/INDEX.md)：每份文档一句话说明。
- [设计取舍](docs/DESIGN.md) · [实现明细](docs/DETAIL.md) · [能力登记簿](docs/REGISTRY.md)。
- [研发模式说明与用法（中文）](docs/GUIDE.zh.md) · [R&D mode explanation and usage](docs/GUIDE.md)。
- [超限行为](docs/OVERFLOW.md) · [技能版本表](docs/SKILL-VERSIONS.md) · [参考与致谢](docs/REFERENCES.md)。
- [贡献指南](CONTRIBUTING.md)：开发环境、门禁与提交流程。
- [变更日志](docs/CHANGELOG.md)：按版本记录改动；本轮版本为 2.1.4。

## 贡献

欢迎 Issue 与 PR。动手前先读 [CONTRIBUTING.md](CONTRIBUTING.md)：一个模块一个 Issue，提交走 Conventional Commits，交付前跑 `node scripts/rd-doctor.mjs` 与 `npm test`。项目活跃维护中。

## 路线图

- **宿主新能力**：LSP（跳转定义 / 查引用）、browser-use、hooks、llm-replay 随宿主版本落地后按需接入。
- **已落地**：PTC 程序化工具调用（`tool-registry-ptc`）、Workbench 运行概览只读摘要、Vercel React 性能规则、完成前验证门、设计品味蒸馏进技能参考；MCP 配置拆分到独立 bundle `dsh-mcp-config`。

## 故障排查

| 现象 | 先查 |
|---|---|
| 侧栏没有图标 | Workbench 启用时独立侧栏入口会收起，改从 Workbench 首页「研发模式」打开；停用 Workbench 后再查宿主日志里有没有 `dsh-rd-suite: failed to import`、依赖装没装 |
| 工具列表里没有 `github_workflow` | 是否安装并启用了独立插件 `dsh-github-workflow`；预设是否选中研发模式 |
| 工具列表里没有 `mcp__context7__*` 等 MCP 工具 | 是否另装并启用 `dsh-mcp-config`；对应行是否被禁用；是否新建了会话 |
| 面板显示「不可达」 | bundle 是否启用；从 Workbench 首页「研发模式」（或停用 Workbench 后的侧栏入口）打开，不要直接访问接口 |
| `git push` 报连不上代理 | 关掉代理软件后清 `http.https://github.com.proxy`，或启动代理 |

## 注意

- 一个 bundle 只有一个浏览器模块（模块 id = 包名）；改完界面必须 `node scripts/build-client.mjs` 并刷新页面。
- 预设行是 DSH 机制要求的独立行，不能并入融合主体；MCP 行在独立 `dsh-mcp-config` 中，不写进本包。
- Agent 预设设置项由宿主官方插件提供；本包不再 vendored/shadow 该设置页，研发模式的说明与用法改由插件详情页展示（`locale/*.json` 的 `meta.detail` → `docs/GUIDE*.md`）。
- 面板只读：不写文件、不做配置变更；写操作发生在会话与已安装的 GitHub 交付插件里。

## 许可

MIT，版权归 XiaoleC05。见 [LICENSE](LICENSE) 与 [docs/CHANGELOG.md](docs/CHANGELOG.md)。源码与问题跟踪在 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench) 的 `packages/rd-suite`；发布流程见仓库 [docs/RELEASE.md](../../docs/RELEASE.md)。

致谢：流程与脚本做法参考 [github/spec-kit](https://github.com/github/spec-kit)、[Aider](https://github.com/Aider-AI/aider)、[gitleaks](https://github.com/gitleaks/gitleaks)、[commitlint](https://github.com/conventional-changelog/commitlint)、[release-please](https://github.com/googleapis/release-please)；技能参考接入 Vercel React Best Practices（MIT）、superpowers 的 verification-before-completion 与 tasteskill 设计研究，详见 [docs/REFERENCES.md](docs/REFERENCES.md)。
