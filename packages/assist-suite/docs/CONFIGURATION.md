# 配置参考

插件的配置键、缺省值和持久化选项都在 profile 的 `assist-core` loader 行。目录和数据格式见 [架构说明](ARCHITECTURE.md)，离线模型细节见 [ASR.md](ASR.md)。

## 配置位置与优先级

最小 loader 行如下，字段都可以省，模块会填缺省值。

```yaml
- id: assist-core
  name: dsh-assist-suite
  config:
    persona: {}
    proPrompt: {}
    style: {}
    features: {}
    observability: {}
```

`features` 保存用户在页面上的开关选择，缺省项取 `true`。`persona.profile.enabled: false`、`proPrompt.enabled: false`、`style.enabled: false` 是配置级总闸，会让对应页面开关显示锁定。`observability.directory` 为空时由运行环境解析 `DSH_HOME`，改了需重载插件。

页面可写的字段走宿主 `configEditor.edit`：功能开关、四场景风格、输入增强的 `maxSeconds`、`language`、`polish` 与 `defaultMode`。写回失败时接口返回 `persisted: false` 或错误提示，运行值在进程存续期间保留。没有配置编辑器的宿主不会假装保存成功。其余字段改 loader 行并重启或重载。

## 功能开关 features

八个 id 与概览页顺序一致。布尔值缺省为 `true`，字符串 `'false'`、`'off'`、`'no'`、`'0'` 也按 false 归一化。

| id | 页面名称 | 关闭后的效果 | 可被哪个配置字段锁定 |
|---|---|---|---|
| `profile` | 用户画像 | 不注入画像；事实仍保留可管理 | `persona.enabled` 或 `persona.profile.enabled` 为 false |
| `styleCards` | 规则卡 | 不注入规则卡；卡片仍保留可管理 | `persona.enabled` 或 `persona.style.enabled` 为 false |
| `voice` | 语音输入 | 输入框右侧不显示麦克风，后端语音处理拒绝调用 | `proPrompt.enabled` 为 false |
| `optimize` | 提示词优化 | 输入框右侧不显示 ✦，优化路由拒绝调用 | `proPrompt.enabled` 为 false |
| `quickPrompts` | 预设提问 | 最新回答下方不显示快捷追问胶囊 | `proPrompt.enabled` 为 false |
| `style` | 风格预设 | 提示段撤下，禁用词统计停止 | `style.enabled` 为 false |
| `answerMode` | 回答模式 | 模式入口与切换停用 | 无独立锁定字段 |
| `grilling` | 拷问技能 | 注销 `grilling` 与 `grill-me` | 无独立锁定字段 |

不在上表的 id 不是合法开关，POST 会得到 `UNKNOWN_FEATURE`。锁定的 id 返回 409 `FEATURE_LOCKED`。配置里 `features` 为 false 的项目只是初值，页面仍可开启。

## 画像与规则卡 persona

`persona.enabled` 默认 `true`；为 false 时模块不挂载，画像与规则卡都不可用。其余设置分存储、注入与隐私三组。

| 键 | 缺省 | 归一化范围 | 作用 |
|---|---|---|---|
| `profile.enabled` | `true` | 布尔 | 画像事实能力；false 同时锁定 `profile` |
| `profile.inject` | `true` | 布尔 | 是否把合格事实写入提示词；false 仍可管理数据 |
| `profile.maxFacts` | `200` | 1–200 整数 | 单次写入后允许的总事实条数上限，超出使该次写入失败 |
| `profile.maxInjectChars` | `1200` | 200–4000 字符 | 画像注入块总字符预算 |
| `profile.minConfidence` | `0.3` | 0–1 有限数 | 注入时只取置信度不低于该值的事实 |
| `profile.maxValueBytes` | `1024` | 128–4096 字节 | 单条事实值的 UTF-8 字节上限；界面同时限制输入为 80 个字符 |
| `profile.maxExportBytes` | `65536` | 1024–262144 字节 | 画像导出文档大小上限 |
| `style.enabled` | `true` | 布尔 | 规则卡能力；false 同时锁定 `styleCards` |
| `style.inject` | `true` | 布尔 | 是否注入已启用规则卡；false 仍可管理 |
| `style.maxRules` | `100` | 1–100 整数 | 规则卡数量上限；`remove` 停用并移出启用集，`disable` 只停用 |
| `style.maxInjectCharsChat` | `600` | 100–2000 字符 | `chat` 通道注入预算 |
| `style.maxInjectCharsEngineering` | `900` | 100–3000 字符 | `engineering` 通道注入预算 |
| `store.dir` | 空 | 字符串 | 自定义画像与规则卡根目录；空表示 `<DSH_HOME>/storages/confluence/v1` |
| `store.retentionDays` | `90` | 7–3650 整数 | 日志保留设置，归一化后写入运行配置 |
| `store.maxBodyBytes` | `8192` | 256–49152 整数 | 存储记录体量上限 |
| `store.pollMs` | `4000` | 1000–60000 整数 | 日志轮询间隔 |
| `store.watch` | `true` | 布尔 | 是否监听日志变化 |
| `store.maxOpenWorkspaces` | `16` | 1–64 整数 | 兼容字段；当前画像只使用全局日志，不展示工作区总线 |
| `privacy.redact` | `true` | 布尔 | 写入前脱敏；关闭需先理解它将保存原始事实 |
| `privacy.redactTitles` | `true` | 布尔 | 对规则卡标题做脱敏 |
| `privacy.denyPathPatterns` | `["**/.env*", "**/*.pem"]` | 字符串数组 | 拒绝路径模式 |
| `privacy.privateSessions` | `[]` | 字符串数组 | 私有会话标识配置 |
| `privacy.redactPatterns` | `[]` | 字符串数组 | 追加的自定义脱敏匹配 |

画像事实固定六个分区：`identity`、`personality`、`communication`、`habits`、`boundaries`、`taste`。界面还接受旧别名 `preferences` → `communication`、`rules` → `boundaries`。事实的 `key` 以小写字母或数字开头，只含小写字母、数字、点、下划线、连字符，最长 64 字符；`confidence` 在 0–1，省略时用 0.6；`source` 可取 `agent`、`user`、`import`，面板写入标为用户来源。同名事实按后写覆盖折叠。接口写入要求 `value` 为非空字符串，原始值的 UTF-8 字节数不超过 `profile.maxValueBytes`（默认 1024），超出返回 `BODY_TOO_LARGE`。面板输入上限为 80 个字符；直接经接口保存的 81–1024 字节事实仍然入库，但提示词注入渲染只保留前 80 个字符（转义后超长时末尾用省略号），两者不是同一条校验。

规则卡是全局配置式书写规则，分两个渠道。`chat` 接受 `general`、`tone`、`structure`；`engineering` 接受 `commit`、`comment`、`docs`、`naming`、`error`、`log`、`ui`。`key` 规则同事实键；标题最多 120 字符，规则正文最多 1024 字节，优先级 0–100 缺省 50，示例最多 3 组、每条不超过 512 字节。标签写入时去首尾空白并转小写，去重后最多 8 个；每个为 1–32 个 Unicode 码点，以字母或数字开头，后续可含字母、数字、组合标记、下划线或连字符（例如 `语气`、`custom_tag`）。面板在提交前校验并提示，直接写接口时非法标签返回 `BAD_ARGUMENT`，已有规则卡保持不变。写入规则卡默认启用；移除在数据层表现为停用并从启用集移除。

## 输入增强 proPrompt

`proPrompt.enabled` 默认 `true`。为 false 时不装配模型、语音和优化服务，并锁定三个输入开关。已停用的在线识别字段包括 `apiKey`、`apiBase`、`apiKeyEnvFile`、`apiKeyEnvName`、`asrProvider`、`asrApiBase`、`asrModel`、`review`：载入时忽略并记一条警告，值不会回显；下一次经面板写 `proPrompt` 时会从配置 section 删除它们。

| 键 | 缺省 | 归一化范围 | 作用 |
|---|---|---|---|
| `maxSeconds` | `60` | 5–120 整数 | 页面录音上限；宿主校验略留 800 ms 编码余量 |
| `language` | `zh` | `auto`、`zh`、`en`、`yue`、`ja`、`ko` | 识别语言；页面写入本次运行设置并持久化 |
| `polish` | `auto` | `auto`、`true`、`false` | `auto` 仅对口语碎片、缺标点或重复片段调宿主润色；加载还接受 `on/off/always/never` |
| `defaultMode` | `structure` | `structure`、`faithful` 及已知别名 | 默认优化模式；保真润色尽量只修表达，结构优化整理成 agent 指令 |
| `localAsr.threads` | `2` | 1–8 整数 | SenseVoice CPU 推理线程数 |
| `localAsr.idleTimeoutMs` | `300000` | 10000–3600000 毫秒 | 完成后空闲多久回收预热子进程 |
| `localAsr.inferenceTimeoutMs` | `120000` | 5000–300000 毫秒 | 单次本地推理超时，超时停止子进程 |
| `localAsr.dataDir` | 空 | 路径字符串，最长 500 字符 | 受管模型根目录；空用 `<DSH_HOME>/storages/assist-suite/local-asr/models` |
| `localAsr.modelDirectory` | 空 | 路径字符串，最长 500 字符 | 自定义只读模型目录；插件只校验，不向此目录下载或修复 |
| `capabilityCatalog` | 内置目录 | 非空字符串，最长 6000 字符 | 结构优化提示里可引用的真实 DSH 能力清单，可换成你环境里的名称 |
| `quickPrompts` | 五条默认句 | 最多 6 条；标签 12 字符、正文 300 字符 | 最新回答下方的快捷追问胶囊；接受字符串或 `{label,text}`，空列表回退默认 |
| `optimizeTimeoutMs` | `180000` | 10000–180000 毫秒 | 提示词优化等待上限 |
| `polishTimeoutMs` | `90000` | 15000–180000 毫秒 | 语音润色等待上限；旧键 `speechTimeoutMs` 仅在前者缺省时兼容读取 |
| `maxPromptChars` | `20000` | 200–200000 字符 | 待优化草稿的长度上限，超限返回 413 |
| `optimizeMaxTokens` | `1536` | 256–8192 | 结构优化调用的最大输出 token |
| `maxOutputTokens` | `2048` | 128–8192 | 归一化保留的输出预算配置；当前优化调用用 `optimizeMaxTokens`，润色预算最多 512 |

默认预设的五条标签是「没看懂，重讲」「给个例子」「最小步骤」「先说结论」「拷问我」。最后一条引导 `grill-me` 按设计树分轮推进，每轮一次问完当前前沿；若配置了自定义 `quickPrompts`，它只影响快捷追问胶囊，不改写技能正文。加载时空文本或类型不对的条目被跳过，全空时回退默认并记警告。

语音设置保存只接受 `maxSeconds`、`language`、`polish`，未知字段不会写进运行配置；非法值整批返回 400。`localAsr` 与超时参数属于 loader 配置，改后要重载。优化与润色始终使用宿主当前会话模型，没有模型名、密钥或服务地址可填。

## 风格预设 style

`style.enabled` 默认 `true`，`style.selections` 只有四个场景键。值是 `src/style/catalog.js` 的 15 个风格 id；未知场景或失效 id 加载时记警告并各自回退默认，不阻止插件启动。

| 场景 id | 适用产物 | 默认风格 id |
|---|---|---|
| `reply` | 聊天回复，除另三类之外的回复 | `im-peer` 同行私聊 |
| `code` | 源码里的注释，如 `.js`、`.ts`、`.go`、`.py` | `senior-engineer` 老鸟工程师 |
| `docs` | README、说明、手册等 `.md`、`.mdx` | `manual` 工程手册 |
| `webCopy` | `.html`、`.tsx` 中给用户看的文案 | `plain-product` 克制白话 |

15 个风格分五组：极简效率 `im-peer`、`senior-engineer`、`chief-of-staff`；专业权威 `manual`、`consulting`、`academic`；商业传播 `plain-product`、`column`、`conversion`；教学引导 `feynman`、`socratic`、`coach`；人格创意 `roleplay`、`roast`、`prose`。页面保存整组四场景并重建提示段；它不修改单独的规则卡存储。

可选 `bannedWords` 是字符串数组，每词去空格后截到 12 字符、去重、最多 24 个；空数组合并后回退默认并告警。默认十项：`赋能`、`闭环`、`一站式`、`极致体验`、`重塑`、`抓手`、`矩阵`、`不仅`、`总而言之`、`希望这能帮到你`。`enforce` 缺省 `flag`，旧值 `rewrite` 仍可归一化保留，但当前实现只标记与计数，不改写回复，也不保存回复原文。

## 可观测 observability

`observability.directory` 为非空字符串时作为指标与审计目录，否则取 `<DSH_HOME>/storages/assist-suite`。该目录下写 `metrics.json` 与 `audit.json`，都采用临时文件写入后重命名；Windows 遇到短暂占用会重试。目录不可写不会挡住输入或提示注入，运行概览把对应卡片标成未落盘，重启后这类未落盘统计可能丢失。没有上报服务、保存时长或采样率等云端配置。

## 旧字段与兼容

旧版记忆或总线的配置段、已退出的在线识别字段都不参与运行，也不会被转换成新规则卡。画像日志目录名、记录格式与内部错误类型保留兼容，旧文件可继续读取画像与规则卡；其他记录不展示、不注入，插件不清空或搬迁。备份或手工编辑日志前先退出宿主，运行中的写入以模块日志为准。
