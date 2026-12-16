# 变更日志

## 0.2.0 — 2026-12-17

- `release` 支持模块模式：新增 `package_path`、`tag_prefix`、`assets`、`member_packages`、`target_commit`；发布前校验完整 SemVer、模块 CHANGELOG 标题与精确资产名，创建时带 `--target` 并回读校验 tag、目标提交和每个资产的名称、大小、摘要。
- `release` 发布前要求工作区干净、位于同步的默认分支；不存在本地/远端 tag 或已有 Release。`draft: true` 只在回读后报告 draft，并明确 Workbench 在发布前不可见。
- `pr_status` 与 `merge_pr` 统一接受 PR 编号、数字字符串、PR URL 或分支名；补充共享 readiness 守卫、`PR_NOT_READY` 原因与详细 guidance。
- `precheck` 选中的 `remoteName` 贯穿分支、推送与 PR 流程；`release` 的 `verify: false` 仅用于用户明确要求跳过内容校验。

