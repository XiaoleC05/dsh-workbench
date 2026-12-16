# dsh-personalization

独立个性化插件（0.1.0）：用户画像、规则卡、风格预设、生效预览与表达质量。旧 `packages/assist-suite` 保持原样，本包不依赖它运行。

## 功能

- 画像事实与规则卡：沿用 `/assist-suite/persona` HTTP 路径、`<DSH_HOME>/storages/confluence/v1` 数据目录和 `confluence.store/v1` 记录格式，旧数据直接读取。
- 风格预设：沿用 `/assist-suite/style` HTTP 路径、`assist-style` 提示段和 15 种风格 / 4 个场景目录。
- 生效预览：`GET /personalization/preview` 读取当前状态，返回实际注入的三个提示段、逐条收录结果、优先级与来源，以及冲突提示。只读，不写文件。
- 表达质量：只保留 style 模块内存里的 `check` 统计（`checked` / `hits` / `byWord` / `commentHits` / `recent`），不再写 `assist-suite/metrics.json` 或审计文件。
- 功能开关：只认 `profile`、`styleCards`、`style` 三个键，路由为 `/personalization/features`（GET 快照，POST 切换并尽力写回当前 loader 行）。
- 客户端：主面板 key 与侧栏 entry id 都是 `personalization`；提供六个视图：总览、画像事实、规则卡、风格预设、生效预览、表达质量。

## Loader 行

`cordis.patch.yml` 插入一行：

```yaml
- id: personalization
  name: 'dsh-personalization'
  config:
    persona: {}
    style:
      selections:
        reply: im-peer
        code: senior-engineer
        docs: manual
        webCopy: plain-product
    features:
      profile: true
      styleCards: true
      style: true
```

### Config

- `persona`：与旧 `assist-core` 的 `persona` 段同结构（`enabled`、`store`、`profile`、`style`、`privacy`）。例如 `profile.minConfidence`、`profile.maxInjectChars`、`style.maxRules`、`style.maxInjectCharsChat`、`style.maxInjectCharsEngineering`。
- `style`：与旧 `assist-core` 的 `style` 段同结构（`enabled`、`selections`、`bannedWords`、`enforce`）。
- `features`：仅 `profile`、`styleCards`、`style` 三个布尔键，缺省为 `true`。旧行的 `voice`、`optimize`、`quickPrompts`、`answerMode`、`grilling` 在这里会被忽略。

## 从 assist-suite 迁移

旧 loader 行（`assist-core`）的 `persona` / `style` / `features` 的 custom 值**不会**自动传入本插件，也不会被本插件读取。迁移步骤：

1. 在 profile 的 `cordis.patch.yml` 中停用或移除 `assist-core` 行（或整个旧 bundle），避免画像 / 规则卡 / 风格提示段重复注入。
2. 从旧行复制需要保留的配置段到 `personalization` 行：`persona.*` 原样复制，`style.selections` / `style.bannedWords` 复制到新行 `style`，旧 `features` 中与本包相关的 `profile` / `styleCards` / `style` 三个键复制到新行 `features`。
3. 重启或重载插件。画像与规则卡数据不用动：它们就在同一目录，直接可读。

只启用其中一个插件即可。两个插件同时启用时共用同一 confluence 存储（各写自己的 writer shard），但会注册同名提示段并重复注入。

## 数据目录与兼容

- 默认目录：`<DSH_HOME>/storages/confluence/v1`（`DSH_HOME` 为空时用 `~/.dsh`）。`persona.store.dir` 仍可覆盖。
- 记录：`workspaces/<wsKey>/journal.<writerId>.v1.jsonl` 追加记录，`v1` 格式，字段与旧 `assist-suite` 完全一致。
- 提示段：`assist:persona-profile`（order 1400）、`assist:persona-style-cards`（order 1420）、`assist-style`（order 900）名称与顺序保持不变。
- 会话事件统计：仍监听 `session/event` 的 `assistant/message`，按旧规则统计禁用词与注释噪声；只保存在内存。
- 不写 `<DSH_HOME>/storages/assist-suite/metrics.json`，也不写旧审计文件。

## HTTP 路由

| 路径 | 方法 | 说明 |
|---|---|---|
| `/assist-suite/persona` | GET / POST | 画像事实与规则卡的读写（保持旧路径和响应结构） |
| `/assist-suite/style` | GET / POST | 风格目录、当前选择、注入提示段与内存 `check` 统计（保持旧路径） |
| `/personalization/features` | GET / POST | 三个功能开关的快照 / 切换 |
| `/personalization/preview` | GET | 最终生效规则、逐条收录原因与冲突提示（只读） |

所有路由沿用 `web.js` 的同源鉴权守卫与 `cache-control: no-store`。

## 客户端与集成

- 入口：`client.js` 由 `scripts/build-client.mjs` 从 `src/client/personalization.js` 生成，`id` 等于包名 `dsh-personalization`。不依赖 `hub-assist` 的 `pageSources`、`window.__ASSIST_SUITE_FEATURES__` 或任何跨插件全局。
- 槽位：`main` key `personalization`；`sidebar.panellist` id `personalization`。对齐 workbench presence：`window.__DSH_WORKBENCH_ACTIVE__ === true` 时不注册侧栏入口，并监听 `dsh-workbench:presence` 事件跟随显隐（与旧插件相同的约定）。
- 可选导航服务：存在 `ctx.provide` 时提供 `personalizationNavigation`，`open(view)` 会把主面板切到该视图并调用 `ctx.layout.selectPanel('personalization')`；`view` 取值：`overview`、`profile`、`cards`、`style`、`preview`、`quality`。
- 可选摘要：不提供 `dshWorkbenchSummaries`，而是消费 Workbench 提供的服务。`ctx.inject(['dshWorkbenchSummaries'], scope => ...)` 存在时调用 `scope.dshWorkbenchSummaries.register('personalization', () => summary)`；服务、`ctx.inject` 或注册函数缺失时静默跳过。

`summary` 形状（顶层 string / number / boolean 可直接展示；`headline` 是优先展示的摘要行）：

```js
{
  id: 'personalization', title: '个性化', version: '0.1.0',
  facts: 3, sections: 2, cards: 4, activeCards: 2,
  styleSelections: { reply: 'im-peer', code: 'senior-engineer', docs: 'manual', webCopy: 'plain-product' },
  styleSummary: 'reply=im-peer · code=senior-engineer · docs=manual · webCopy=plain-product',
  qualityChecked: 12, qualityHits: 1, qualityCommentHits: 0,
  quality: { checked: 12, hits: 1, commentHits: 0 },
  features: { profile: true, styleCards: true, style: true },
  text: '画像 3 条事实 · 规则卡 2/4 启用 · 风格 4 项 · 表达质量命中 1 次',
  headline: '画像 3 条事实 · 规则卡 2/4 启用 · 风格 4 项 · 表达质量命中 1 次',
}
```

## 目录

- `index.js`：插件入口、Config、汇总与摘要注册。
- `src/persona/**`、`src/style/**`：从 `assist-suite` 复制的宿主实现（只调整了引用位置）；`src/kit.js`、`src/web.js` 为共用工具子集。
- `src/features.js`：裁剪后的三开关 gate 与路由。
- `src/preview.js`：生效预览与冲突分析。
- `src/client/personalization.js` → `client.js`：独立客户端。
- `locale/`、`docs/DETAIL.md`、`icon.svg`、`README.md`：插件元数据与说明。
- `test/`、`src/persona/test/`：测试。

## 测试

在本目录运行：

```powershell
node --test "src/persona/test/*.test.js" "test/*.test.js"
node scripts/check-syntax.mjs
node scripts/build-client.mjs --check
```

改动 `src/client/personalization.js` 后先运行 `node scripts/build-client.mjs` 重新生成 `client.js`。
