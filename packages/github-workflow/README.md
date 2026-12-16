# dsh-github-workflow

GitHub 交付插件：把 GitHub 仓库的 Issue → 分支 → PR → 检查 → 合并 → 关闭 → Release 固化成工具和提示词。纯 Host，无主面板。

原先由 `dsh-rd-suite` 内置，现在独立为 `dsh-github-workflow`，版本从 0.1.0 开始。研发套件的 `preset-rd` 仍保留 GitHub 交付规范；`github_workflow` 工具由本插件提供。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.2.0 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)（`packages/github-workflow`） · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 功能

- 注册 `github_workflow` 工具，保留全部 8 个动作与原有输出 schema。
- 注册 `github:issue-first-workflow` 提示词 section：order 700、`interpolate: false`。
- 保留旧配置字段 `githubIssueFirstWorkflow`，只接受不门控；流程恒为开启。
- Workbench 加载时可选注册 `dshWorkbenchSummaries` 运行摘要；没有该服务时工具照常可用。

## 动作

| action | 作用 |
|---|---|
| `precheck` | 读取 `strategy`（`pr` / `direct`）、默认分支、保护规则与警告 |
| `create_issue` | 每个模块建一个结构化 Issue |
| `prepare_branch` | 从默认分支创建或切换到 `<type>/<issue>-<slug>` |
| `open_pr` | 以 draft 打开 PR，正文包含关闭关键词 |
| `pr_status` | 读取检查、评审与可合并状态；未就绪时给出具体阻断原因 |
| `merge_pr` | 满足 OPEN、非 draft、`MERGEABLE`、评审通过、检查无失败/待定时合并（`auto: true` 可等待待定检查；默认 squash 并删分支） |
| `close_issue` | 写入验证评论并确认 Issue 为 CLOSED |
| `release` | 校验版本与 CHANGELOG 后创建 tag 与发布说明；模块模式要求干净默认分支、精确资产、`--target` 与回读校验；`verify: false` 仅用于用户明确要求跳过内容校验 |

`pr_status` 与 `merge_pr` 的 `pr` 参数统一接受数字、数字字符串、PR URL 或分支名；省略时使用当前分支。`release` 默认校验版本与 CHANGELOG，只有用户明确同意时才传 `verify: false`。

## 模块模式发版

不传 `tag_prefix` 时保留旧单包模式：plain `v1.4.0`/`1.4.0` tag，读仓库根 `package.json` 与 `CHANGELOG.md`/`docs/CHANGELOG.md`。传 `tag_prefix` 时进入模块模式：

- `tag` 必须精确等于 `tag_prefix` + `package_path/package.json` 的完整 SemVer（含 prerelease）；`package_path/CHANGELOG.md`（或 `docs/CHANGELOG.md`）必须有同版本标题，缺文件或不匹配返回 `RELEASE_INCONSISTENT`。
- `assets` 必须精确匹配主包 `<归一化包名>-<version>.tgz` 与每个 `member_packages` 的 `<name>-<version>.tgz`；缺失、多余、空文件或错误版本名会在创建 Release 前拒绝。engines 需要 bundle 与 5 个成员包共 6 个资产。
- 要求工作区干净、当前为默认分支、HEAD 与远端默认分支一致、`target_commit`（默认 HEAD）一致，并且本地/远端 tag 与 GitHub Release 不存在。
- `gh release create` 会带上 `--target <commit>` 与全部资产；随后用 `gh release view` 回读，只有 `tagName`、`isDraft`、`targetCommitish`、每个资产的 `name`/`size`/`digest` 全部匹配才返回 `ok: true`，否则返回 `RELEASE_READBACK_FAILED`。成功结果包含 `releaseDraft`、`releaseCommit` 与 `releaseAssets`。
- `draft: true` 只在回读确认后返回 `ok: true`，并标记 `releaseDraft: true`、明确提示 Workbench 在发布前看不到该 Release，不会报告为 Published。

示例（tag 前缀与 Workbench catalog 对齐）：

```js
await github_workflow({
  action: 'release',
  package_path: 'packages/github-workflow',
  tag_prefix: 'github-workflow-v',
  tag: 'github-workflow-v0.2.0',
  assets: ['.release-assets/dsh-github-workflow-0.2.0.tgz'],
  target_commit: '<default-branch-sha>',
})
```

模块发布前应确认该版本已经通过 `test-all`/`check-all`；工具不会实际运行测试，只在创建前核对版本、CHANGELOG、目标提交与资产契约。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `githubIssueFirstWorkflow` | `false` | 旧 profile 覆盖仍可传入；读入后不使用，不门控工具或提示词 |

## 依赖与限制

- Host 服务：`tools`、`systemPrompt`、`subprocess`、`workingDirectory`。
- 需要本机 `git` 与已登录的 `gh` CLI，并能访问 GitHub；缺失时动作返回结构化失败与下一步提示。
- 只对 GitHub remote 生效（`github.com` 或主机名包含 `github` 标签）；其他项目按普通工程流程处理。
- 审批、合并与关闭结果只报工具实际确认的状态，不绕过受保护分支。
- 没有浏览器入口、主面板或设置页。

## 结构

| 路径 | 作用 |
|---|---|
| `index.js` | Cordis Host 入口：注册提示词、工具与可选 Workbench 摘要 |
| `lib/service.js` | 8 个动作的实现 |
| `lib/process.js` | 有界子进程执行与诊断截断 |
| `lib/github-remote.js`、`lib/branch-name.js`、`lib/gh-version.js`、`lib/release-check.js`、`lib/result-schema.js`、`lib/workflow-prompt.js` | 纯函数与 schema / 提示词 |
| `lib/limits.js`、`lib/retry.js`、`lib/error-codes.js` | 自包含的上限、重试与错误码表 |
| `cordis.patch.yml` | bundle 行：`id: github-workflow`、`name: dsh-github-workflow` |
| `locale/` | 插件管理页的中英文名称与说明 |
| `docs/DETAIL.md` | 明细文档 |
| `test/` | 单元、流程与隔离检查；不随包分发 |

## 兼容性

已在 DSH 0.3.0-rc.3、Node.js 22 上验证；需要本机 `git`、已登录且满足最低版本的 `gh` CLI 与 GitHub 网络。

## 安装与测试

本包在 Workbench 受管目录中（`github-workflow`）。唯一安装源是 monorepo GitHub Releases：tag `github-workflow-v0.2.0`，资产 `dsh-github-workflow-0.2.0.tgz`。在 Workbench 插件管理中检查更新即可从 0.1.0 一次性升级到 0.2.0；不保留旧版本。手动安装时在 DSH 的「插件 → 添加插件」中选择 Release 资产，开发时也可选择本目录；或用 `plugin_manager install_bundle` 指向本目录。

```bash
node --test "test/**/*.test.mjs"
```

## 许可

MIT，版权归 XiaoleC05。见 [LICENSE](LICENSE) 与 [CHANGELOG.md](CHANGELOG.md)。源码与问题跟踪在 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench) 的 `packages/github-workflow`；发布流程见仓库 [docs/RELEASE.md](../../docs/RELEASE.md)。
