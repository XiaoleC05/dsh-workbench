# 输入增强（dsh-input-studio）

`dsh-input-studio` 是对话助手中 pro-prompt 能力的独立插件：本地离线语音识别、转写润色、提示词优化、快捷提问，以及它们的功能开关和宿主清理。

## 功能

- 本地离线语音：`sherpa-onnx-node` + SenseVoiceSmall int8，CPU 非流式；模型按固定清单校验大小与 SHA-256，状态查询不触发下载。状态会在不启动 worker 的情况下解析 `sherpa-onnx-node`，依赖缺失时返回 `state: error`、`runtimeReady: false` 与明确错误，不会报 ready；`prepare`/识别也会以 503 `ASR_RUNTIME_UNAVAILABLE` 拒绝。
- 转写润色：`polish: auto | true | false`；只在需要时调用当前会话模型，识别本身不依赖网络。
- 提示词优化：`faithful`（保真润色）与 `structure`（结构优化）两种模式，用当前会话模型单次改写并替换输入。
- 快捷提问：`proPrompt.quickPrompts` 最多 6 条 `{ label, text }`；最新一轮回答结束后显示在下方，空草稿点击直接发送，已有草稿时插入光标处。
- 功能开关：`voice` / `optimize` / `quickPrompts` 三项，独立 store（window key `__INPUT_STUDIO_FEATURES__`）与独立路由 `/input-studio/features`。

## 配置

loader 行 id `input-studio`，包名 `dsh-input-studio`。`config` 只有两段：

```yaml
proPrompt:
  enabled: true
  localAsr:
    dataDir: ''            # 空：<DSH_HOME>/storages/assist-suite/local-asr/models
    modelDirectory: ''     # 只读自定义模型目录（须已包含校验通过的三个文件）
    threads: 2             # 1–8
    idleTimeoutMs: 300000  # 10000–3600000
    inferenceTimeoutMs: 120000 # 5000–300000
  defaultMode: structure   # structure | faithful
  language: zh              # auto | zh | en | yue | ja | ko
  maxSeconds: 60            # 5–120
  polish: auto              # auto | true | false | on | off
  quickPrompts: []          # 省略用默认 5 条；最多 6 条；空数组回退默认
features:
  voice: true
  optimize: true
  quickPrompts: true
```

- `proPrompt.enabled: false`：不注册任何 `/pro-prompt/*` 路由、不创建识别服务、三个开关显示为锁定关闭；`/input-studio/features` 仍可读，供页面显示原因。
- 旧在线识别字段（`apiKey`、`apiBase`、`asrModel`、`polishModel` 等）被忽略，并在保存默认模式/语音设置时从 `proPrompt` 段移除；警告不回显原值。
- 保存开关会写回当前 loader 行的 `features` 段；无 `configEditor` 时只在本次运行生效并返回 warning。

## 路由

全部沿用原路径与鉴权：方法白名单、同源检查（`origin`/`host`、`sec-fetch-site`）、宿主 Peer/connection fence、有界 JSON 请求体、`cache-control: no-store`、错误消息去路径。

- `GET /pro-prompt/status?sessionId=...`（HEAD 同）
- `POST /pro-prompt/optimize`
- `POST /pro-prompt/voice/process`
- `POST /pro-prompt/voice-settings`
- `POST /pro-prompt/default-mode`
- `POST /pro-prompt/local-asr/prepare`
- `GET|HEAD|POST /input-studio/features`

`features` 路由：GET 返回 `{ features: [{id, group, enabled, locked}], catalog, persisted }`；POST `{ id, enabled }` 翻转一项并写回 profile；未知 id → 400 `UNKNOWN_FEATURE`，锁定 → 409 `FEATURE_LOCKED`，未通过 guard → 401/403/503。

## 主面板与导航

- `main` 槽：key `input-studio`；视图 `overview`、`voice`、`optimize`、`quickPrompts`。概览复用旧语音 / 模式 / 优化三张卡片并加上三个开关。
- `sidebar.panellist`：id `input-studio`，order 24；`window.__DSH_WORKBENCH_ACTIVE__ === true` 时隐藏，并监听 `dsh-workbench:presence` 事件跟随切换。
- `sidebarRightTabs`：kind `input-studio`，右侧栏页签复用同一设置页。
- 输入框/回答尾部槽：`conversation.input.right`（id `input-studio-actions`）与 `conversation.chat.turnTail`（id `input-studio-quick-prompts`）。
- `ctx.provide('inputStudioNavigation', { open(view), views, panelId, getView() })`：切换本包主面板并切页；未知 view 回退 `overview`；`layout` 不可用时只切页不抛错。

## Workbench 摘要

若宿主提供 `dshWorkbenchSummaries` 服务，本包通过 `ctx.inject(['dshWorkbenchSummaries'], scope => ...)` 可选注册 id `input-studio` 的同步 getter，不自己 provide 同名服务。返回对象含：

- `id`、`title`、`version`、`headline`、`text`
- `voiceReady`、`voiceState`（从 ASR `status()` 缓存，限频刷新）
- `voice`、`optimize`、`quickPrompts`（当前开关）与 `features`
- `defaultMode`、`quickPromptCount`
- `optimizeCalls`、`voiceCalls`、`lastCallAt`、`recentCalls`（内存计数：optimize / voice.process / model.download）

计数值只在本进程内累计，插件重载后归零；不记录正文、音频或转写。

## 数据与清理

- 默认模型缓存位置保持 `<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8`。目录为空或文件缺失时 `status` 返回 `missing`，不创建目录、不联网；显式 `prepare` 才下载校验。
- 宿主入口用 `ctx.effect` 包装 `proPrompt.apply`，卸载或重载时调用返回的 `dispose()` 停掉 sherpa 预热子进程；`/pro-prompt/*` 路由由 `registerRoutes` 自己的 `ctx.effect` 注销。
- 不写 `assist-suite` 的 metrics/audit 文件；本包没有持久化指标。
- 旧的 `localStorage` 键（`dsh.prompt-studio.voice.*`）在激活时清理。

## 验证

```powershell
cd packages/input-studio
node scripts/build-client.mjs
node scripts/check-syntax.mjs
node --test "src/pro-prompt/test/*.test.js" "test/*.test.js"
```

测试覆盖：六个 `/pro-prompt/*` 路由与原鉴权、`/input-studio/features` 开关、`proPrompt.enabled=false` 锁定、配置默认与边界、优化器与宿主模型、语音服务、本地 ASR 模型校验、默认缓存路径与不重新下载、宿主 dispose、Workbench 摘要、客户端面板/导航/侧栏 presence/开关 store。
