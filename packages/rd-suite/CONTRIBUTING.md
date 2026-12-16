# 贡献指南

一个模块一个 Issue，一次原子提交，交付前过门禁。本文是动手前的最短路径。

## 开发环境

- Node.js ≥ 22，pnpm ≥ 9。
- DeepSeek Harness Desktop ≥ 0.2.3-alpha.1（联调插件时需要）。
- GitHub 流程联调需要 `gh` CLI 并已登录。

```bash
pnpm install
npm test                      # 全部用例，期望 # fail 0
node scripts/rd-doctor.mjs    # 六项自检，全过再提交
```

改界面源码（`client-sources/`）后必须重建浏览器模块：

```bash
node scripts/build-client.mjs
node --check client.js
```

`client.js` 是生成物，不手改。改技能正文后跑 `node scripts/skill-version.mjs --write` 同步版本表。

## 提交流程

1. **建 Issue**：写清现象、影响范围、验收标准（AC）、计划。一个模块一个 Issue，不混装。
2. **分支**：默认分支有保护时走 `<type>/<issue>-<slug>`；无保护可直接在主分支提交，但共享改动优先分支 + PR。
3. **提交**：Conventional Commits，`<type>(<module>): <summary> (#N)`，正文写 `Closes #N`。提交信息先过 `node scripts/commit-msg.mjs <消息文件>`。
4. **验证**：每条 AC 给真实运行过的命令与输出；跑不了的写「未验证：原因」。提交前 `node scripts/secret-scan.mjs --staged`。
5. **门禁**：`node scripts/preflight.mjs` 五道全过；CI 与本地跑同一套。
6. **关闭**：Issue 里贴验证证据再关；发版走 SemVer，破坏性变更升 major。

## 改动约定

- **宪章**（`cordis.patch.yml` 的 persona prefix）：只写每轮都需要的规则；领域细节放技能。改宪章要同步 `test/charter.test.mjs` 的结构断言。
- **技能**：frontmatter 用 name / version / description（≤200 字符）；正文 ≤6000 字符，细节进 `references/` 并被 SKILL.md 引用；新增技能同步宪章 §4 路由。
- **面板**：只读观测，不加写操作；新卡片走错误边界，文案进 locale 双语字典（键集与占位符必须对齐）。
- **文档**：README 面向使用者，开发过程留 `docs/`；结构表与打包清单由 `test/readme-structure.test.mjs` 对账，新增脚本要补行。
- **依赖**：引入前说清装什么、解决什么、缺失时降级成什么（见 `docs/REFERENCES.md`）。

## 发布安装包

合入默认分支并通过 CI 后，构建客户端，核对实际包清单再发布。

```bash
node scripts/build-client.mjs
node scripts/preflight.mjs
npm pack --dry-run --json
```

确认产物包含根入口、客户端、图标、中英文元数据、技能和成员运行时代码。测试和旧的独立 GitHub 插件资源留在包外。每个 Release 上传一个与标签版本一致的 `dsh-rd-suite-<版本>.tgz`，历史记录保留在变更日志。

## 报告问题

Issue 写清复现步骤、期望与实际、环境（DSH 版本 / 系统 / Node 版本）。安全相关问题不要公开贴密钥或凭据。
