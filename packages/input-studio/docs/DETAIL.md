# 快捷提问（dsh-input-studio）

`dsh-input-studio` 现在只提供快捷提问：每条已完成的正式回答下方显示问题胶囊，点击引用该回答并提交。包名与 loader 行 id 暂留，界面与工作台展示名为“快捷提问”。

## 功能与移除清单

- 快捷提问：`proPrompt.quickPrompts` 最多 6 条 `{ label, text }`；每个已完成 Turn 的 closing 正式回答下方都显示胶囊（含历史回答）。
- 正式回答：`turn.status === 'closed'`，`turn.data.get('turn-tail').closing` 存在，`closing.finalNode.messageId` 非空，且 `closing.blocks` 含非空 text。中断 fallback、无 closing、open Turn、仅非文本 block 或读取失败时不显示。
- 引用绑定：从 closing 的 text block 拼出原文（超过 2000 字截断并加 `…`），`insertQuote(原文, summary)` 插入原生引用；`summary = { label: '原回答', title: '第 N 轮回答', detail: messageId, body: 40 字摘要 }`；再用 `captureInsertion()` + `insertText(prompt, span)` 在引用后插入问题。
- 永久移除：提示词优化（`optimize` 入口、`/pro-prompt/optimize`、`/pro-prompt/default-mode`、优化器、宿主模型调用、模式设置）、离线语音（麦克风/录音入口、`voice` 路由、`VoiceService`、`LocalAsrClient`、ASR worker、模型读取/下载、`sherpa-onnx-node` 依赖、语音设置）、相关字符串/翻译/样式/测试/文档，以及 `conversation.input.right` 的优化按钮槽注册。

## 配置

loader 行 id `input-studio`，包名 `dsh-input-studio`。配置段仍接受旧形状，但只读取两个字段：

```yaml
proPrompt:
  enabled: true            # false：不注册快捷提问目录路由，并锁定功能开关
  quickPrompts: []         # 可选；数组为空/非法时回退内置 5 条；最多 6 条
features:
  quickPrompts: true       # 唯一开关，缺省开启
```

- 旧字段 `localAsr`、`language`、`maxSeconds`、`polish`、`defaultMode`、`capabilityCatalog`、`apiKey`/`apiBase`/`asrModel`/`polishModel` 等全部忽略；不读取、不告警、不写回、不清理。旧 `features.optimize` / `features.voice` 同样忽略。
- `proPrompt.enabled: false` 时宿主不注册 `/input-studio/quick-prompts`；`/input-studio/features` 仍返回 `quickPrompts` 锁定关闭。
- 只有用户翻转 `quickPrompts` 开关时才会写 profile：`features` 段合并 `quickPrompts` 并保留已有旧键；没有 `configEditor` 时只在本次运行生效并返回 warning。

## 路由

所有路由使用 `src/web.js` 的宿主鉴权：当前宿主通过 Peer，旧宿主走 connection fence；响应 `cache-control: no-store`，错误消息不含路径。

- `GET /input-studio/quick-prompts`（HEAD 同）：返回 `{ ok: true, data: { quickPrompts: [{ label, text }], version } }`；其他方法 405，`allow: GET, HEAD`。
- `GET|HEAD|POST /input-studio/features`：唯一开关 `quickPrompts`；GET 返回 `{ features, catalog, persisted }`；POST `{ id, enabled }` 翻转并合并写回；未知 id（含 `optimize`、`voice`）→ 400 `UNKNOWN_FEATURE`，锁定 → 409 `FEATURE_LOCKED`，守卫失败 → 401/403/503。
- 不再注册任何 `/pro-prompt/*` 路由（包括旧 `/pro-prompt/status`）；旧客户端调用会得到宿主 404。

## 提交回执与状态机

宿主公开 API 的依据（DSH 0.3.0-rc.3 `dsh-client-ui-conversation`）：`InputActions.submit(): void` 没有返回值；`InputState.phase` 为 `plain | adjudicating | claimed | submitting | sending`；提交机在 `sink-settled` 成功时才派发 `commit-draft` 清空草稿，拒绝/失败保留草稿并回到 `plain`（`input/machine.ts` 的 `onSinkSettled`）。

- 空闲（`plain` + 空草稿 + 无附件）：点胶囊只进入该回答的内联确认 `confirming`，不改稿、不提交；确认“引用并发送”后重新检查最新输入状态。
- 确认后：`insertQuote → captureInsertion → insertText`，成功即同步调用 `inputActions.submit()`；不再延迟 submit，也不在调用前宣称已发送。
- `pending` 期间状态行“正在提交…”；点击/重复确认被忽略，保证只提交一次。
- 观察到非 `plain`（`sending`/`adjudicating`/`claimed`/`submitting`）→ 仍在提交中；观察到 `plain` 且草稿为空、无附件 → 认为宿主已接受，提示“已提交，输入框已清空”；观察到 `plain` 但仍有草稿/附件 → 拒绝或失败，提示“未发送，内容已保留，可在输入框重试发送”。
- 已有草稿或附件：点击只引用+插入，不调用 `submit`；`phase` 非 `plain` 时点击不写稿并提示稍后再试。
- 插入失败：`insertQuote` 失败不写稿、不提交；`insertText` 失败且原草稿为空时 `setDraft('')` 回滚空基线；`submit()` 抛错或 API 缺失时返回 `submit-failed`，已插入的引用与问题保留可重试（点击输入框发送/回车）。
- 切换会话或卸载时清空 `confirming`/`pending`；每条历史回答各自一个 `QuickSuggestions` 实例，状态互不共享。输入 selector 只返回 3 字符状态（`plain/sending/busy` + `empty/draft` + `clear/attachments`），长历史不随每次按键全量重渲染。
- 提示词列表来自 `GET /input-studio/quick-prompts`；刷新失败保留上一份列表，非数组或无效条目忽略；有效空数组清空。

## 界面与导航

- 主面板 key `input-studio`：唯一视图 `overview`，包含 `quickPrompts` 开关与快捷提问列表卡片。
- `sidebar.panellist`：id `input-studio`，order 24；`window.__DSH_WORKBENCH_ACTIVE__ === true` 时隐藏，并监听 `dsh-workbench:presence` 事件。
- `sidebarRightTabs`：kind `input-studio`，右侧栏页签复用同一面板。
- Workbench 卡片标题/文案显示“快捷提问”；内部 key、行 id、包名、`panelId` 保持不变。
- `ctx.provide('inputStudioNavigation', { open(view), views: ['overview'], panelId, getView() })`：切换本包主面板；未知视图回退 `overview`；`layout` 不可用时只切页不抛错。
- 唯一 composer 槽：`conversation.chat.turnTail`（id `input-studio-quick-prompts`，order 30）。`conversation.input.right` 不再注册。
- 激活时清理旧语音 `localStorage` 键；不写其它存储。

## Workbench 摘要

若宿主提供 `dshWorkbenchSummaries`，通过 `ctx.inject(['dshWorkbenchSummaries'], scope => ...)` 注册 id `input-studio` 的同步 getter：`{ id, title: '快捷提问', version, headline, quickPrompts, quickPromptCount, features: { quickPrompts }, text }`。不再包含任何 optimize/voice/模型字段或调用计数。

## 依赖与数据

- `package.json` 只保留 `@deepseek-ai/schemastery`；`sherpa-onnx-node` 及 lockfile 中相关条目已移除。
- 不读取、不创建、不清理任何本地模型目录或 ASR 数据；旧 profile 中的 `proPrompt`/`features` 字段保持原样。

## 验证

```powershell
cd packages/input-studio
node scripts/build-client.mjs
node scripts/check-syntax.mjs
node --test "test/*.test.js"
```

测试覆盖：单开关 gate 与 `/input-studio/features`、快捷提问目录路由与鉴权、图标/文案/依赖清单、宿主 apply（旧配置兼容、无 optimize/voice 路由、不触碰 profile、summary）、客户端构建产物与槽注册、每条完成正式回答显示、引用/草稿保护/确认/提交回执（接受、拒绝、同步未启动、重复确认）/失败回退。