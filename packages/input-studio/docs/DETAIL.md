# 输入增强（dsh-input-studio）

`dsh-input-studio` 是对话助手中 pro-prompt 能力的独立插件：提示词优化、快捷提问、功能开关与宿主清理。离线语音入口已下线，语音源码、本地模型缓存和旧配置兼容保留。

## 功能

- 提示词优化：`faithful`（保真润色）与 `structure`（结构优化）两种模式，用当前会话模型单次改写并替换输入；输入框右侧 ✦ 按钮直接触发。
- 快捷提问：`proPrompt.quickPrompts` 最多 6 条 `{ label, text }`。每个已完成 Turn 的 closing 正式回答下方都显示胶囊（含历史回答，不再只看最新一轮）。
- 功能开关：`optimize` / `quickPrompts` 两项，独立 store（window key `__INPUT_STUDIO_FEATURES__`）与独立路由 `/input-studio/features`。未知 id（包括已下线的 `voice`）gate 为 false，POST 返回 400 `UNKNOWN_FEATURE`。
- 离线语音：已下线。宿主不构造 `LocalAsrClient`/`VoiceService`，不调用 ASR `status()`，不注册语音路由；客户端不移载麦克风、录音状态、语音视图或语音开关。`voice` / `polish` 文案与 helper 定义保留在源码中但不可达。

## 配置

loader 行 id `input-studio`，包名 `dsh-input-studio`。`config` 只有两段：

```yaml
proPrompt:
  enabled: true
  defaultMode: structure   # structure | faithful
  quickPrompts: []          # 省略用默认 5 条；最多 6 条；空数组回退默认
  # 以下旧语音字段仍被读取接受，但当前不生效：
  localAsr: {}
  language: zh
  maxSeconds: 60
  polish: auto
features:
  optimize: true
  quickPrompts: true
```

- `proPrompt.enabled: false`：不注册任何 `/pro-prompt/*` 路由、不构造优化服务或语音服务，两个开关显示为锁定关闭；`/input-studio/features` 仍可读，供页面显示原因。
- 旧语音字段 `localAsr`（`dataDir`、`modelDirectory`、`threads`、`idleTimeoutMs`、`inferenceTimeoutMs`）、`language`、`maxSeconds`、`polish` 保持解析与配置兼容；宿主不会据此初始化模型或准备目录。
- 旧 `features.voice` 被忽略；保存开关时不会删除已有旧键，也不新增未知键。
- 旧在线识别字段（`apiKey`、`apiBase`、`asrModel`、`polishModel` 等）仍被忽略，并在保存默认模式时从 `proPrompt` 段移除；警告不回显原值。
- 保存开关会写回当前 loader 行的 `features` 段；无 `configEditor` 时只在本次运行生效并返回 warning。

## 路由

保留的路由沿用原鉴权：方法白名单、同源检查（`origin`/`host`、`sec-fetch-site`）、宿主 Peer/connection fence、有界 JSON 请求体、`cache-control: no-store`、错误消息去路径。

- `GET /pro-prompt/status?sessionId=...`（HEAD 同）
- `POST /pro-prompt/optimize`
- `POST /pro-prompt/default-mode`
- `GET|HEAD|POST /input-studio/features`

语音路由 `POST /pro-prompt/voice/process`、`POST /pro-prompt/voice-settings`、`POST /pro-prompt/local-asr/prepare` 不再注册。

`GET /pro-prompt/status` 返回：`{ enabled, defaultMode, defaultPersisted, modes, quickPrompts, features: { optimize, quickPrompts }, version, model }`。不包含 `asr`、`asrReady`、`runtimeReady`、`modelState`、`offlineRecognition`、`language`、`maxSeconds`、`polish` 等语音字段。

`features` 路由：GET 返回 `{ features: [{id, group, enabled, locked}], catalog, persisted }`（各两项）；POST `{ id, enabled }` 翻转一项并写回 profile；未知 id → 400 `UNKNOWN_FEATURE`，锁定 → 409 `FEATURE_LOCKED`，未通过 guard → 401/403/503。

## 快捷提问

- 扩展点：`conversation.chat.turnTail`（id `input-studio-quick-prompts`，order 30）。宿主 `TurnTailNodeView` 在每个 completed Turn 的 `turn-tail` 节点渲染该槽；不再订阅 `timeline.turnOrder`，因此不存在“只显示最新一轮”的限制。
- 正式回答判定：`turn.status === 'closed'` 且 `turn.data.get('turn-tail').closing` 存在、`closing.finalNode.messageId` 是非空字符串、`closing.blocks` 中有非空 text block。中断合成 fallback（无 messageId）、无 closing、open Turn、只有非文本 block 的 Turn 都不显示胶囊；读取数据失败时安全隐藏。
- 原回答绑定：从 `closing.blocks` 的 text block 拼出原文（超过 2000 字截断并加 `…`），点击时调用 `inputActions.insertQuote(原文, summary)` 插入原生引用；`summary = { label: '原回答', title: '第 N 轮回答', detail: messageId, body: 40 字摘要 }`。随后 `captureInsertion()` 取新光标 span，再用 `insertText(prompt, span)` 插入问题。胶囊容器带 `data-answer-turn` / `data-answer-message-id`。
- 空草稿（`phase === 'plain'`、`draft.trim() === ''`、无附件）：第一次点击只进入该回答的内联确认 `confirming`，不动草稿、不发送；确认按钮“引用并发送”会再检查最新输入状态，仍为空闲空草稿才执行 `insertQuote → captureInsertion → insertText`，成功后在下一个 tick 调用一次 `submit()`。
- 草稿保护：已有草稿或附件时点击只走插入路径（引用 + 问题插入光标），不调用 `setDraft`、不提交；`phase` 非 `plain` 时点击不写稿，提示稍后再试。确认期间草稿变化、`draftRev` 变化、换会话或点取消都会清除确认；旧确认处理器再次被触发时按最新输入状态重查，发现草稿非空只插入不发送。
- 防重复与回滚：确认处理器带同步锁，重复确认事件只提交一次；`insertQuote` 返回 false 时不写稿、不发送；`insertText` 返回 false 时若原草稿为空则 `setDraft('')` 回滚空基线且不发送；非空草稿路径失败时保留原稿。`InputActions.submit()` 无返回值，插件只确认已派发，不伪造 host 接受回执。
- 多个历史回答各自渲染一个 `QuickSuggestions` 实例，输入 selector 只返回 `plain/empty/attachments` 原始状态字符串，避免长历史在每次按键时全量重渲染；实例状态互不共享。
- 提示词来源仍按会话缓存（`quickPromptsFor` / 状态请求），刷新或失败时保留上一份有效列表；有效空数组清空，非数组/非法条目忽略。

## 主面板与导航

- `main` 槽：key `input-studio`；视图 `overview`、`optimize`、`quickPrompts`。概览包含两个开关与优化模式 / 提示词优化卡片，不再挂载语音卡片。
- `sidebar.panellist`：id `input-studio`，order 24；`window.__DSH_WORKBENCH_ACTIVE__ === true` 时隐藏，并监听 `dsh-workbench:presence` 事件跟随切换。
- `sidebarRightTabs`：kind `input-studio`，右侧栏页签复用同一设置页（模式与优化卡片）。
- 输入框/回答尾部槽：`conversation.input.right`（id `input-studio-actions`，仅优化按钮）与 `conversation.chat.turnTail`（id `input-studio-quick-prompts`）。
- `ctx.provide('inputStudioNavigation', { open(view), views, panelId, getView() })`：views 为 `overview` / `optimize` / `quickPrompts`；旧 `voice` 或未知 view 回退 `overview`；`layout` 不可用时只切页不抛错。

## Workbench 摘要

若宿主提供 `dshWorkbenchSummaries` 服务，本包通过 `ctx.inject(['dshWorkbenchSummaries'], scope => ...)` 可选注册 id `input-studio` 的同步 getter，不自己 provide 同名服务。返回对象含：

- `id`、`title`、`version`、`headline`、`text`
- `optimize`、`quickPrompts`（当前开关）与 `features: { optimize, quickPrompts }`
- `defaultMode`、`quickPromptCount`
- `optimizeCalls`、`lastCallAt`、`recentCalls`（内存计数只有 optimize / total / lastKind / lastAt）

摘要不再包含 `voiceReady`、`voiceState`、`voiceCalls`、`voice`、`modelPrepare`。计数值只在本进程内累计，插件重载后归零；不记录正文、音频或转写。

## 数据、清理与恢复

- 模型缓存位置保持 `<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8`。当前运行时不会读取、准备、下载或删除该目录；不要因下线清理它。
- `src/pro-prompt/lib/voice.js`、`local-asr.js`、`asr-worker.js` 与 `config.js` 中的语音解析逻辑保留；`sherpa-onnx-node` 依赖保留，用于以后恢复与现有恢复测试。
- 恢复路径：重新把 `voice` 加回 `FEATURES` / `lockedFeatures` / `FEATURE_KEYS` / `NAV_VIEWS`；在 `proPrompt.apply` 构造 `LocalAsrClient` 与 `VoiceService` 并把 `voice`、`asr`、`setVoiceSettings` 传入 `registerRoutes`（恢复三条语音路由与 status 字段）；恢复 `VoiceCard`、`useVoiceController` 的挂载；把 `client.js` 重新构建。模型与旧配置不需要迁移。
- 宿主入口用 `ctx.effect` 包装 `proPrompt.apply`，卸载时调用可选的 `dispose()`；当前没有 ASR 进程需要停止，`/pro-prompt/*` 路由由 `registerRoutes` 自己的 `ctx.effect` 注销。
- 不写 `assist-suite` 的 metrics/audit 文件；本包没有持久化指标。旧的 `localStorage` 键（`dsh.prompt-studio.voice.*`）仍在激活时清理。

## 验证

```powershell
cd packages/input-studio
node scripts/build-client.mjs
node scripts/check-syntax.mjs
node --test "src/pro-prompt/test/*.test.js" "test/*.test.js"
```

测试覆盖：三条非语音 `/pro-prompt/*` 路由与原鉴权、语音路由不存在且未触碰 ASR、`/input-studio/features` 两项开关与退役 voice 拒绝、`proPrompt.enabled=false` 锁定、旧配置兼容、优化器与宿主模型、保留的语音服务/本地 ASR 模型校验、默认缓存路径未触碰、Workbench 摘要无语音字段、客户端无语音入口、每个完成回答的引用/确认/草稿保护/竞态/失败回滚状态机、面板/导航/侧栏 presence/开关 store、构建产物单模块校验。