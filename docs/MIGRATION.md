# 迁移指南

从旧的六个包迁移到目标结构：Workbench 管理器 + 8 个功能插件，另有独立的 MCP 配置 bundle。新包不自动搬走旧 loader 行里的自定义配置；数据目录和旧路由保留。**本机已完成切换**：新包已装入 desktop profile、旧 `assist-suite` bundle 与源码已删除；下列步骤保留给其他环境或回退时参考。

## 包去向

| 旧能力 | 新归属 |
|---|---|
| 对话助手：离线语音、转写润色、提示词优化、快捷提问 | `input-studio` |
| 对话助手：画像、规则卡、风格、表达质量 | `personalization` |
| 对话助手：回答模式、grilling 技能 | `session-control` |
| 对话助手：桌面重启与更新检查 | Workbench「应用管理」 |
| 研发工作台的 GitHub 工具/提示段 | `github-workflow` |
| 研发预设、技能、只读看板、工具统计 | 保留在 `rd-suite` |
| 引擎运维里的同题对比、分工、接力复核 | 多模型协作中心（`game-sim` 主面板）；Harness 后端保留 |
| 引擎团队协作开关、新会话默认设置、模型路由 | `harness-engines` 保留；`session-control` 提供统一入口 |
| Context7、Playwright、codebase-memory MCP 行 | `mcp-config` 配置包 |
| 像素办公室、引擎套件 | 保持独立 |

## 数据不搬

- ASR 模型缓存仍在 `<DSH_HOME>/storages/assist-suite/local-asr/`；input-studio 默认复用旧缓存，不会重新下载。
- 回答模式状态仍在 `<DSH_HOME>/storages/assist-suite/answer-modes/`；session-control 使用相同哈希文件名。丢失会改变权限回退，迁移时不要改这一目录。
- 画像和规则卡仍在 `<DSH_HOME>/storages/confluence/v1/`；personalization 原样读取。
- 推演历史延续 game-sim 原存储；包名、bundle id 与 `cascade` 面板 id 保留。

## 配置要手工对照

新 loader 行只能收到本行 config，旧 `assist-core` 的 `config` 不会自动传给新包。使用 profile 的配置编辑器或 DSH 受控配置入口，按段复制（不要把密钥贴进对话/提交）：

| 新 loader 行 | 从旧 `assist-core` 复制 |
|---|---|
| `input-studio` | `proPrompt` 整段；`features.voice`、`features.optimize`、`features.quickPrompts` |
| `personalization` | `persona`、`style` 整段；`features.profile`、`features.styleCards`、`features.style` |
| `session-control` | `features.answerMode`、`features.grilling`（可选 `answerMode` 段） |
| `mcp-config` | 旧 `context7-mcp`、`playwright-mcp`、`codebase-memory-mcp` 的行级覆盖继续按 id 命中；前提是安装/启用 `dsh-mcp-config` |

研发套件旧的 `github-issue-first-workflow` 行 id 与 name `dsh-rd-suite` 保留给研发套件（profile 中对该 id 的覆盖仍命中）；GitHub 插件使用新的 `github-workflow` 行与 `dsh-github-workflow` 包名，旧 `githubIssueFirstWorkflow` 值仅兼容读入、不门控。

## 推荐顺序

1. 更新 Workbench 并打开「插件管理」，先检查更新。
2. 安装新包（发布后可点卡片“安装”；本地源码目录可由 DSH 插件管理/`plugin_manager.install_bundle` 安装）。若使用本地目录，先把新包作为 profile 依赖装上。
3. 启用新包前**先停用旧 `dsh-assist-suite` bundle**，避免重复注册 `/assist-suite/*` 路由、技能、回答模式 guard、slot 与功能开关。
4. 按上表对照配置；保存后分别验证：输入增强的语音模型缓存、个性化读取到旧画像/规则卡、回答模式读到旧会话状态、多模型协作可用、GitHub 工具出现。
5. 确认新包工作后，再停止/移除旧 `assist-suite`。本机已移除旧 bundle 与 `packages/assist-suite`、旧历史 bundle 与 tgz，并清掉旧 `assist-core` 行配置。
6. 启用 `mcp-config` 后，在 DSH 插件管理里查看三个 MCP 行状态；Playwright 与 codebase-memory 默认禁用，按需启用。

## 本机当前 profile 说明

`desktop` profile 已通过 `plugin_manager.install_bundle` 以 `link:` 装入 `input-studio`、`personalization`、`session-control`、`github-workflow`、`mcp-config`；旧配置已迁到 `input-studio`、`personalization`、`session-control` 行，旧的 `assist-core` 覆盖已移除。`dsh-assist-suite` 依赖与 bundle 选择已移除。引擎套件已用本地工作区产物更新；新插件 release 尚未发布时 Workbench 会显示未找到 release，发布后消除。
