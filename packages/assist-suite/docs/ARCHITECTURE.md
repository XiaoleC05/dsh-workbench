# 架构说明

对话助手是单包、双半边的 DSH 插件：根入口在宿主进程装配模块，构建脚本把六段浏览器代码合成一份 [client.js](../client.js)。本文说明职责怎样分开、接口在哪、数据留在哪里。使用步骤看 [README](../README.md)，逐项配置看 [CONFIGURATION.md](CONFIGURATION.md)。

![运行时架构图](architecture.svg)

## 运行时边界

| 层 | 入口 | 职责 |
|---|---|---|
| loader | [cordis.patch.yml](../cordis.patch.yml) | 只插入 `assist-core` 一行，name 指向包根；融合配置分五段 |
| 宿主 | [index.js](../index.js) | 归一化各段、建开关守卫、装配四个功能模块、挂功能与只读控制路由、按需注册运行时技能 |
| 浏览器 | [client.js](../client.js) | 六个界面共用一个模块，由源码仓库的 `scripts/build-client.mjs` 生成 |
| 桌面宿主（可选） | [dsh-desktop-host-actions.patch](../patches/dsh-desktop-host-actions.patch) | 独立上游源码补丁；收紧托盘并暴露重启、检查更新两个窄方法 |

宿主入口声明的服务并集是 `webServer`、`systemPrompt`、`subprocess`、`workingDirectory`、`llm`。模块用容错查找读取可选服务：没有 Web 服务时仍挂能挂的能力，没有 `skills` 服务时不注册拷问技能，没有 `configEditor` 时页面设置只在本次运行生效。

## 装配与开关

[src/features.js](../src/features.js) 保存唯一的八项状态。缺省全开；`features` 里的布尔值可改初值；profile 显式关闭某个模块时对应能力变为锁定。模块每次使用都查询同一个 `gate(id)`，不复制开关状态。

| 动作 | 守卫怎样生效 |
|---|---|
| 页面翻转 | `POST /assist-suite/features` 改内存态，通知订阅者；有配置编辑器就写回该 loader 行的 `features` |
| 关掉语音、优化或预设 | 下一次输入隐藏对应控件；后端输入增强路由按守卫拒绝被关掉的操作 |
| 关掉风格、画像或规则卡 | 下一次提示词装配返回空段；风格停用后也不再计数 |
| 关掉拷问技能 | 释放宿主 `skills.register` 返回的注销函数，下次从技能目录消失 |
| 关闭模块 section | `persona.enabled: false`、`proPrompt.enabled: false` 或 `style.enabled: false` 使相应能力锁定；页面不能反向开启，要改配置 |

写入失败的语义有两种。开关内存态已改但写回失败时响应带 `persisted: false` 与提示；风格选择、语音设置、默认优化模式也在状态中保留是否落盘，运行概览把未落盘标为风险。重启后以配置文件为准。

## 模块职责

| 模块 | 源码 | 负责 | 不负责 |
|---|---|---|---|
| 画像与规则卡 | [src/persona](../src/persona/index.js) | 全局画像六分区、两通道规则卡、脱敏、预算渲染、读写路由 | 记忆页面、模型工具、工作区消息、自动总结 |
| 输入增强 | [src/pro-prompt](../src/pro-prompt/index.js) | 离线模型校验、预热子进程、WAV 校验、可选宿主润色、单次优化、设置保存 | 云端 ASR、自带优化模型、保存录音、模板库 |
| 风格预设 | [src/style](../src/style/index.js) | 15 种风格目录、四场景选择、提示段替换、禁用词与注释噪声计数 | 改写回复、改代码、跨会话个人规则卡 |
| 回答模式 | [src/answer-mode](../src/answer-mode/index.js) | 会话模式视图、忙碌拦截、工具策略、PTC 只读边界、模式文件持久化 | 替宿主执行工具、修改聊天记录 |
| 守卫与可观测 | [src/observability.js](../src/observability.js)、[src/control.js](../src/control.js) | 本机日计数、耗时、禁用词聚合、最近操作、健康快照与风险优先级 | 云端上报、存储正文、自动修复故障 |
| 桌面设置面 | `src/client/desktop-settings.js` | 在 `settings.general.item` 注入两行；探测能力、等待结果、防重复点击、如实提示 | 自己重启进程、自己下载更新、绕过宿主确认 |

画像与规则卡的数据层沿用原实现的记录格式与错误类型名称，目录也叫 `confluence/v1`。这是兼容命名，运行时不注册长期记忆工具，也不折叠旧 `pattern`、总线或消息记录。`grilling` 两个技能定义在根入口中；方法来源与许可见 README。

输入区只通过宿主声明的 slot 扩展：回答模式注册在 `conversation.input.left`（`assist-answer-mode`，order 10），四种标签统一为 Chat、Plan、Debug、Agent；快捷追问注册在 `conversation.chat.turnTail`（`pro-prompt-quick-prompts`，order 30），只在最新已关闭轮次且草稿为空、阶段 plain、无附件时显示；提示词优化与语音注册在 `conversation.input.right`（`pro-prompt-actions`，order 30），位于发送动作之前，使用相同的 28px 图标按钮。权限、协作模式、Agent preset、模型选择、任务进度与底部统计遥测由宿主渲染，插件不替换。

## 接口面

浏览器只调用同源相对路径。宿主的 `guard` 先检查连接来源，路由再限制方法、读取有界 JSON、返回 `cache-control: no-store`；控制面不回传密钥、画像原文或提示词正文。

| 路径 | 方法 | 用途 |
|---|---|---|
| `/assist-suite/control` | `GET` `HEAD` | 运行快照：版本、风险、八项开关、输入增强/模型/风格/画像/模式健康、7 天用量与最近审计 |
| `/assist-suite/metrics?days=N` | `GET` `HEAD` | 本机用量快照；路由只接受 7、14、30 天，其他值回退 7 天，页面提供同样三档 |
| `/assist-suite/features` | `GET` `HEAD` `POST` | 读取开关目录与状态；写请求 `{id, enabled}` 翻转一项 |
| `/assist-suite/persona` | `GET` `HEAD` `POST` | 读取画像与规则卡；写请求用 `action` 区分事实 set/forget、规则卡 set/enable/disable/remove 及批量动作 |
| `/assist-suite/style` | `GET` `HEAD` `POST` | 读取目录、提示段、检查统计；写请求 `{selections}` 保存四场景选择 |
| `/assist-suite/answer-mode?sessionId=...` | `GET` `HEAD` `POST` | 读取会话模式；写请求校验忙碌与子任务限制后切换并保存 |
| `/pro-prompt/status?sessionId=...` | `GET` `HEAD` | 模型就绪、下载进度、语音设置、优化默认模式与当前会话可用模型 |
| `/pro-prompt/local-asr/prepare` | `POST` | 显式准备模型：只从固定来源补缺或修复受管文件，逐个校验 SHA-256 |
| `/pro-prompt/voice/process` | `POST` | 校验有界 WAV，本地识别；按设置决定是否调当前会话模型润色 |
| `/pro-prompt/voice-settings` | `POST` | 校验并保存最长录音、语言、是否润色；无已知字段的补丁被拒绝 |
| `/pro-prompt/default-mode` | `POST` | 切换并保存默认优化模式 |
| `/pro-prompt/optimize` | `POST` | 用当前会话模型单次生成草稿优化结果，不写回会话历史 |

模型准备失败、缺失或校验不过时，语音处理在启动转写前返回 503 类错误；模型下载期间重复准备复用同一任务。运行快照读取任一下游失败只降级相应区块，不抛成整页 500。输入增强与回答模式的路由还处理取消信号，关闭连接或宿主取消会中止下游调用并释放本地转写等待。

## 桌面设置桥

插件不直接碰 Electron。设置面通过隔离 preload 暴露的 `globalThis.dshDesktop` 调用宿主，能力检测在渲染时完成。

| 调用 | 新宿主行为 | 插件怎样显示 |
|---|---|---|
| `lifecycle.restart()` 返回 `restarting` | 主进程通过来源校验与忙碌确认，安排 `relaunch` 后退出当前实例 | 保持等待态并提示正在重启；不承诺新进程已成功启动 |
| 同上前提返回 `cancelled` | 用户拒绝确认框，未安排新进程 | 恢复按钮，说明已取消 |
| 同上前提返回 `blocked` | 无法重启、忙碌状态变化或安排失败 | 恢复按钮，警告未执行；宿主记录日志，可显示错误框 |
| `updates.check()` | 主进程聚焦主窗口并进入手动检查路径；源码检出对比上游并报告结果 | 等 Promise 完成再提示请求已接受；具体进度由宿主展示 |
| `updates.open()` | 只打开已有更新入口 | 明确显示已打开入口，不声称检查完成 |
| 任何调用被拒绝 | preload 或主进程抛错 | 按钮恢复为可点，显示通用失败提示 |

只有显式 `lifecycle.restart` 算可重启，插件不退回托盘或旧入口模拟重启。更新检查先探测 `updates.check`，再退回 `updates.open`。同一行请求期间按钮禁用，因此重复点击不会并发调用两个重启确认。

独立宿主补丁改了四个源文件与两份测试：`ipc.ts` 增加 IPC 名称、结果联合类型与接口声明；`preload-app.ts` 转发两个方法；`main.ts` 把原托盘回调改为主进程动作并去掉托盘装配参数；`tray.ts` 只保留打开、分隔线、退出。归档上游不是可推送仓库，补丁以本地提交 `9288ba669b` 导出，应用基线是带本地增强的 `5495e63012`。它没有进入安装版 0.3.0-rc.2 与 0.3.0-rc.3。两个安装构建可分别用 `scripts/patch-desktop-restart.mjs` 的指纹热修复启用重启；rc.3 以 `app.asar` 归档交付，工具按构建校验并同步条目偏移与完整性哈希，rc.2 的 `resources/app` 目录布局保持兼容。

## 状态、隐私与故障

| 状态 | 写入者 | 保留与边界 |
|---|---|---|
| loader 行配置 | 页面经 `configEditor`，或用户直接改 profile | 非敏感设置；插件从不写 profile 密钥 |
| 画像与规则卡 | `POST /assist-suite/persona` | `<DSH_HOME>/storages/confluence/v1` 的追加日志；全局同一 profile 共用；旧记录原样保留 |
| 会话模式 | `POST /assist-suite/answer-mode` | `<DSH_HOME>/storages/assist-suite/answer-modes/`，只放会话标识到模式的映射 |
| 用量 | `createMetrics.record` 异步队列 | 按本机自然日聚合，保留 30 天；每天存次数、耗时、错误、风格命中与禁用词计数；写入失败只改健康态 |
| 审计 | `createAudit.record` | 新版在前，默认上限 100 条；存动作名、时间、成败、短固定摘要与错误码；不存正文、音频、明文画像或路径 |
| 离线模型 | 显式准备 | 受管目录在 `<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8`；也可配置只读自定义目录 |

提示词、转写、回复正文、密钥与文件路径不进入审计摘要。禁用词词条来自用户配置，计数与高频词只留本机。画像和规则卡写入前经脱敏器处理，提示渲染有字符预算；删除画像事实后后续装配不再带它，旧日志行按原设计保留在磁盘。

语音的离线边界只覆盖识别。选了润色且模型可用时，转写文本会随宿主 `llm.stream` 请求发往当前会话所用模型提供方；请求不进入聊天历史，但受宿主模型配置约束。提示词优化同理，发送草稿与内置能力目录。音频、转写与草稿不写插件日志或指标；性能与错误统计只带长度受限的代码、次数与耗时。

## 验证边界

自动化覆盖模块归一化、注入预算、脱敏、路由守卫、离线模型文件校验与下载恢复、子进程协议、WAV 校验、宿主模型调用形状、润色降级、六面静态渲染、桌面设置结果映射和可观测持久化。真实麦克风授权、识别质量、真实 React 宿主挂载、升级安装与 Electron 重启或更新窗口仍需在对应环境验收。宿主补丁的定向 Vitest 在独立 worktree 跑过，完整宿主类型检查、打包和安装不在本次插件仓库验证范围。
