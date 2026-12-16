# GitHub 交付

把 GitHub 仓库的变更交付固化成一条流程：先建 Issue，再创建分支，提出可审查的 PR，检查通过后合并并关闭 Issue。插件纯 Host，没有主面板；安装并启用后，工具和提示词自动生效。

## 提供的工具

`github_workflow` 有 8 个动作：`precheck`、`create_issue`、`prepare_branch`、`open_pr`、`pr_status`、`merge_pr`、`close_issue`、`release`。每个动作返回结构化结果；失败时带 `code`、`message` 与 `guidance`，不会把未确认的合并、关闭或发布报告成成功。

## 使用方式

1. 确认插件行 `github-workflow` 已启用（包名 `dsh-github-workflow`）。
2. 在 GitHub 仓库里先调用 `github_workflow({ action: "precheck", path: "<文件或目录>" })`，按 `strategy` 走 PR 或直推。
3. 按提示词里的 G0–G7 顺序建单、建分支、提交、开 PR、读检查、合并、关单与发版。

加载后自动注册 `github:issue-first-workflow` 提示词 section（order 700，`interpolate: false`）。研发套件的 `preset-rd` 仍保留 GitHub 交付规范，但工具本身只由本插件提供。

## 配置与依赖

- `githubIssueFirstWorkflow` 是兼容旧 profile 的字段，读入后不使用，也不门控任何能力。
- 需要 Host 的 `tools`、`systemPrompt`、`subprocess`、`workingDirectory` 服务。
- 需要本机 `git`、已登录的 `gh` CLI 与 GitHub 网络访问；缺少时预检或动作会失败并给出下一步。
- 只处理 GitHub remote（github.com 或主机名包含 `github` 标签）。
- Workbench 启用时，本插件会在其 `dshWorkbenchSummaries` 服务上注册 `github-workflow` 摘要；Workbench 不存在时不影响使用。

## 已知限制

- 没有浏览器界面或主面板；不能从插件页面直接查看历史动作结果。
- 检查与合并状态以 `gh` 返回为准；不自动重试所有失败，也不绕过受保护分支或评审要求。
- 旧行 id `github-issue-first-workflow` 留给 `dsh-rd-suite`，不要用它加载本插件。
