# 发布流程

发布源是 GitHub 仓库 `XiaoleC05/dsh-workbench` 的 GitHub Releases。模块的源码、`package.json`、模块 CHANGELOG 与发布资产都来自本 monorepo；旧拆分仓库不再作为发布源。2026-12-17 已发布并回读校验两轮非 draft Release：第一轮 Workbench 0.2.0、输入增强 0.2.0、会话控制 0.1.1、研发模式 2.1.0、GitHub 交付 0.2.0、多模型协作 0.11.0、引擎 0.3.0-alpha.3；第二轮 Workbench 0.2.1、会话控制 0.1.2、研发模式 2.1.1、个性化 0.2.0、像素办公室 0.2.0、引擎 0.3.0-alpha.4；第三轮输入增强 0.2.1（快捷提问确认条翻译修复）。修订版第一轮：研发模式 2.1.2、会话控制 0.1.3、Workbench 0.2.2、快捷提问 0.3.0、像素办公室 0.2.1；修订版第二轮：会话控制 0.2.0、研发模式 2.1.3、Workbench 0.2.3、引擎 0.3.0-alpha.5；修订版第三轮：引擎 0.3.0-alpha.6；修订版第四轮：快捷提问 0.3.1、引擎 0.3.0-alpha.7；修订版第五轮：Workbench 0.2.4、研发模式 2.1.4、引擎 0.3.0-alpha.8；修订版第六轮：Workbench 0.2.5；修订版第七轮：引擎 0.3.0-alpha.9；修订版第八轮：引擎 0.3.0-alpha.10（OpenCode 接入）；修订版第九轮：引擎 0.3.0-alpha.11（Kimi 预配置与安装引导）；修订版第十轮：引擎 0.3.0-alpha.12（OpenCode 权限 ask 修复）、0.3.0-alpha.13（ZCode ACP 接入）、0.3.0-alpha.14（独立 zcode-cli，删除桌面/TUI 依赖）；修订版第十一轮：引擎 0.3.0-alpha.15（OMP 与 MiniMax Code ACP 接入，11 项引擎中心全部 integrated）、0.3.0-alpha.16（OMP always-ask 写审批修复与 MiniMax 权限文案）。下文是后续发版的操作规范。

## 发版前

1. 在模块目录更新 `package.json` 的 `version`，必须使用完整 SemVer（含 prerelease，例如 `0.3.0-alpha.4`）。harness 的六个发布包必须保持同一版本。
2. 在模块目录写同版本 CHANGELOG 标题：`CHANGELOG.md` 或 `docs/CHANGELOG.md`（rd-suite 用 `docs/CHANGELOG.md`，game-sim 用根 `CHANGELOG.md`，harness 发布入口 `packages/harness-engines/harness-bundle/CHANGELOG.md` 必须有标题）。标题格式：

   ```markdown
   ## <version> — YYYY-MM-DD
   ```

   `github_workflow release` 默认 `verify: true`，会拒绝 tag、`package_path/package.json` 版本或 CHANGELOG 标题不一致（`RELEASE_INCONSISTENT`）。只有用户明确要求跳过时才传 `verify: false`。
3. 更新模块 README 的安装来源、兼容性与变更索引；不要写入尚未核实的发布成功结论。
4. 如改动了 workspace 依赖声明，先在仓库根目录运行 `pnpm install` 并提交 lockfile 的同步结果；纯版本或文档改动也需确认 lockfile 没有残留旧版本记录。
5. 提交改动并合入默认分支。发布时工作区必须干净，当前分支必须是默认分支并与远端同步，HEAD 与 `target_commit`（默认 HEAD）一致。只能用已通过验证的默认分支提交发布，不能覆盖已有 tag/Release。
6. 在仓库根目录运行：

   ```powershell
   node scripts/test-all.mjs
   node scripts/check-all.mjs
   ```

   模块内测试、构建和格式检查按各模块 README 中的命令执行；发布工具不会替运行测试。

## 本地打包

产物放到仓库根的 `.release-assets`（`.tgz` 已被忽略，不提交）。可用 PATH 中的 `pnpm pack`，或等价地调用本机 pnpm/npm；下面是 PowerShell 示例：

```powershell
$repo = (Get-Location).Path
Push-Location packages/input-studio
pnpm pack --pack-destination "$repo/.release-assets"
Pop-Location
# 产出 .release-assets/dsh-input-studio-<version>.tgz
```

harness 六个包逐一打包：

```powershell
$repo = (Get-Location).Path
foreach ($name in @("harness-bundle","harness","harness-engine-acp","harness-engine-claude","harness-engine-codex","harness-engine-pi")) {
  Push-Location "packages/harness-engines/$name"
  pnpm pack --pack-destination "$repo/.release-assets"
  Pop-Location
}
```

也可沿用 `packages/harness-engines/scripts/desktop.mjs` 的现有 profile 打包/校验流程；但发布前必须逐个核对六个产物的版本、文件名与 `engines`，不要把已安装模板的旧版本带进 Release。发布工具只校验资产存在、非空和命名约定，GitHub 上传后还会回读 size 与 digest。

## 模块 tag 与资产对照

下表的 `<v>` 表示完整版本号（含 prerelease）。普通模块主资产名 = `<assetPrefix><v>.tgz`；`@local/dsh-game-sim` 的资产前缀会把 scope 的 `@` 去掉、`/` 换成 `-`。

| 模块 | package_path | tag_prefix | 当前准备版本 | 主资产 | member_packages |
|---|---|---|---|---|---|
| Workbench | `packages/workbench` | `workbench-v` | 0.2.1 | `dsh-workbench-<v>.tgz` | — |
| 输入增强 | `packages/input-studio` | `input-studio-v` | 0.2.0 | `dsh-input-studio-<v>.tgz` | — |
| 个性化 | `packages/personalization` | `personalization-v` | 0.2.0 | `dsh-personalization-<v>.tgz` | — |
| 会话控制 | `packages/session-control` | `session-control-v` | 0.1.2 | `dsh-session-control-<v>.tgz` | — |
| 研发模式 | `packages/rd-suite` | `rd-v` | 2.1.1 | `dsh-rd-suite-<v>.tgz` | — |
| GitHub 交付 | `packages/github-workflow` | `github-workflow-v` | 0.2.0 | `dsh-github-workflow-<v>.tgz` | — |
| 多模型协作 | `packages/game-sim` | `game-sim-v` | 0.11.0 | `local-dsh-game-sim-<v>.tgz` | — |
| 像素办公室 | `packages/work-pets` | `work-pets-v` | 0.2.0 | `dsh-work-pets-<v>.tgz` | — |
| MCP 配置（不在 Workbench 目录） | `packages/mcp-config` | `mcp-config-v` | 0.1.0（保持） | `dsh-mcp-config-<v>.tgz` | — |
| 引擎套件 | `packages/harness-engines/harness-bundle` | `engines-v` | 0.3.0-alpha.4（六包同版） | `dsh-harness-bundle-<v>.tgz` | `dsh-harness`、`dsh-harness-engine-acp`、`dsh-harness-engine-claude`、`dsh-harness-engine-codex`、`dsh-harness-engine-pi` |

- 引擎模块的 `member_packages` 是上表五个成员包名；`assets` 必须同时包含主资产与五个成员资产，共六个文件，文件名逐项为 `<成员包名>-<v>.tgz`。主包名 `dsh-harness-bundle` 不在 `member_packages` 中。
- `mcp-config` 本轮保持 0.1.0、仅补文档/CHANGELOG，**不要重发或覆盖已有 0.1.0 tag/Release**；要带文档变更发版，先按 SemVer bump 版本并写同版本 CHANGELOG。
- `game-sim` 的 bundle 名仍是 `@local/dsh-game-sim`，产品显示名已改为“多模型协作”，面板 id 仍为 `cascade`；资产名使用归一化后的 `local-dsh-game-sim-`。
- 发布前缀与 Workbench `packages/workbench/lib/catalog.js` 对应；新增/改名必须先同步并测试。

## 使用 github_workflow release

模块模式必须传 `tag_prefix`。`github_workflow` 的发布参数：

| 参数 | 说明 |
|---|---|
| `action: 'release'` | 创建 GitHub tag/Release 并回读验证 |
| `tag` | 必须精确等于 `tag_prefix + 完整 SemVer` |
| `tag_prefix` | 模块前缀，如 `engines-v`；不传则仍是旧单包仓库根模式 |
| `package_path` | 相对仓库根的模块目录；必须含 `package.json`（name + version）与模块 CHANGELOG |
| `assets` | 非空数组，每个条目指向仓库内存在且非空的 `.tgz`；文件名必须精确等于主资产加所有 `member_packages` 资产，缺失、多余、重复或错误版本名会在创建 tag 前拒绝 |
| `member_packages` | 成员包名数组（普通模块可省略）；每个成员期望 `<name>-<version>.tgz`，engines 五项见上表 |
| `target_commit` | 默认 HEAD；必须等于默认分支目标 commit，并与远端默认分支一致 |
| `title` / `notes` | 可选；省略 notes 时让 GitHub 生成发布说明 |
| `draft` | 可选；`true` 创建 draft 并回读标记 `releaseDraft: true`，**Workbench 忽略 draft，发布前不可安装** |
| `verify` | 默认 `true`；仅用户明确要求跳过内容校验时才可设 `false` |

普通模块示例：

```js
await github_workflow({
  action: 'release',
  package_path: 'packages/github-workflow',
  tag_prefix: 'github-workflow-v',
  tag: 'github-workflow-v0.2.0',
  assets: ['.release-assets/dsh-github-workflow-0.2.0.tgz'],
  target_commit: '<干净默认分支的 commit SHA>',
})
```

Engines 示例（等待发布时替换为已验证的六包产物路径）：

```js
await github_workflow({
  action: 'release',
  package_path: 'packages/harness-engines/harness-bundle',
  tag_prefix: 'engines-v',
  tag: 'engines-v0.3.0-alpha.4',
  assets: [
    '.release-assets/dsh-harness-bundle-0.3.0-alpha.4.tgz',
    '.release-assets/dsh-harness-0.3.0-alpha.4.tgz',
    '.release-assets/dsh-harness-engine-acp-0.3.0-alpha.4.tgz',
    '.release-assets/dsh-harness-engine-claude-0.3.0-alpha.4.tgz',
    '.release-assets/dsh-harness-engine-codex-0.3.0-alpha.4.tgz',
    '.release-assets/dsh-harness-engine-pi-0.3.0-alpha.4.tgz',
  ],
  member_packages: ['dsh-harness', 'dsh-harness-engine-acp', 'dsh-harness-engine-claude', 'dsh-harness-engine-codex', 'dsh-harness-engine-pi'],
  target_commit: '<干净默认分支的 commit SHA>',
})
```

工具在创建前会要求：工作区干净、位于默认分支、HEAD 与远端默认分支及 `target_commit` 一致、本地和远端 tag 不存在、GitHub Release 不存在。创建后使用 `gh release view` 回读；只有 `tagName`、`isDraft`、`targetCommitish` 与每个资产的 `name`/`size`/`digest` 全部匹配才返回成功（结果带 `releaseUrl`、`releaseCommit`、`releaseAssets`）。回读失败会返回 `RELEASE_READBACK_FAILED`，不得报告成功。

## 两项验收

### GitHub 合并

PR 合入默认分支并且提交可追溯，只证明代码和文档进入 GitHub。它不创建模块 tag/Release，也不改变任何 profile；Workbench 不会仅因合并而出现新版。合并到默认分支是执行模块 Release 的前置条件，不是“工作台可安装”的替代品。

### 工作台可安装

必须看到**非 draft** 的模块 Release 和实际可下载资产，并用发布工具的成功回读结果或 `gh release view` 证据确认：tag 精确等于 `<tag_prefix><version>`、`isDraft=false`、`targetCommitish` 指向已验证的默认分支 commit；普通模块有唯一精确主资产，engines 有主资产加五个成员资产，且每个资产的 GitHub size/digest 已回读。随后在 Workbench 执行“检查更新”，确认 `latestVersion` 为该版本、`assetSize`/`assetSha256` 已记录、状态显示可更新或可安装；更新/安装路径只在下载校验通过后才可用。对 Workbench 自身及不进入 Workbench 目录的 `mcp-config`，“可安装”由 DSH 插件管理对上述 Release 资产的安装结果验收。

在确认前不要在 `docs/STATUS.md` 或交付报告中写“已发布”“已可安装”。`draft: true` 只完成 GitHub 上的草稿创建，必须转成正式 Release 后再按本节验收。
