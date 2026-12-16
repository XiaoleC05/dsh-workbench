# dsh-assist-suite

DeepSeek Harness 的对话助手插件包。一个 loader 行 `assist-core` 提供八项可独立开关的能力：本地离线语音、提示词优化、预设提问、用户画像、规则卡、风格预设、回答模式、拷问技能。浏览器侧由同一份 `client.js` 交付六个界面面，不需要分别安装子插件。

当前版本 0.6.0，要求 Node `>= 22`、DSH `>= 0.2.2-rc.5`。它由浏览器界面与宿主本地模块组成：没有云端账号入口，没有模型可调用的长期记忆工具，也没有工作区共享总线。

## 1. 项目定位

对话助手补的是输入、上下文与表达三处，把可控的规则放在模型外面。

| 关注点 | 做法 | 落地位置 |
|---|---|---|
| 输入 | 本地离线转写；用当前会话模型整理草稿；一键发送常用句 | 输入框右侧语音、✦；最新回答下方的快捷追问胶囊 |
| 上下文 | 你维护的用户画像事实与规则卡按预算注入；规则卡与风格预设分开管理 | 「对话助手 → 画像与规则卡」「风格」标签 |
| 行为边界 | 四种回答模式；Chat 与 Plan 由工具执行层拒绝写入 | 输入框左侧模式胶囊、宿主工具守卫 |
| 可观察 | 本机计数、耗时、禁用词命中与最近操作审计；只读控制接口 | 「对话助手 → 运行概览、用量与质量」 |
| 桌面动作 | 重启与检查更新放进设置通用页；旧桌面桥缺失时禁用并说明原因 | 「设置 → 通用」两行 |

升级到 0.5.0 后，长期记忆页面、工作区总线、模型记忆工具、输出质量技能与在线 ASR 路由都已退出。旧配置里的记忆、总线与在线识别密钥字段会被忽略，旧画像与规则卡数据保留在原处。

## 2. 功能地图

| 能力 | 开关 id | 你可以做什么 | 入口 |
|---|---|---|---|
| 本地离线语音 | `voice` | 用麦克风录音，由本机 SenseVoiceSmall int8 转写并插入光标处；可选润色 | 输入框右侧麦克风按钮、「输入增强」标签、运行概览 |
| 提示词优化 | `optimize` | 在「保真润色」与「结构优化」间选一次生成，结果只回填草稿，不写入聊天历史 | 输入框右侧 ✦ 按钮、「输入增强」标签 |
| 预设提问 | `quickPrompts` | 点一下直接发送整句；默认五条，可由配置换成最多六条 | 最新回答下方、输入框为空时显示的快捷追问胶囊 |
| 用户画像 | `profile` | 手工新增、编辑、删除事实；按置信度、条数上限与字符预算筛选后注入 | 「对话助手 → 画像与规则卡」 |
| 规则卡 | `styleCards` | 为聊天与工程产物写规则、反例、正例、标签和优先级；可启停、移除、批量处理 | 「对话助手 → 画像与规则卡」 |
| 风格预设 | `style` | 15 种风格分 5 组，为聊天回复、代码注释、文档、网页文案各选一种；回复落地时统计禁用词 | 「风格」标签 |
| 回答模式 | `answerMode` | Chat、Plan、Debug、Agent 四选一；按会话保存，忙碌时拦切换 | 输入框左侧模式胶囊 |
| 拷问技能 | `grilling` | 运行时注册 `grilling` 与用户入口 `grill-me`，把方案拆成设计树按轮拷问 | 最新回答下方快捷追问「拷问我」，或直接点名技能 |

语音链路先在本机识别。提示词优化始终经宿主 `llm` 调用当前对话模型；语音润色用同一路的单次调用，设为 `auto` 时只对口语碎片、缺标点或重复片段触发。两者没有插件自己的模型或独立密钥。首次识别前要显式准备约 230 MiB 的模型文件，下载完成后转写不再联网。细节见 [ASR 说明](docs/ASR.md)。

Chat 模式可读、可搜、可讨论，文件修改、命令行、代码执行、子代理、电脑自动化和未知工具在执行层被拒绝。Plan 模式在同样只读的边界内用选择框问卷澄清决定，再给出目标、范围、方案、步骤、验收、风险与未决问题；实施要由你切到 Agent。Debug 保留工具能力，按复现、证据、假设、根因、最小修复、回归的次序工作。宿主没有可用的原生只读工具时，拒绝进入只读模式，不退化成只靠提示词约束。

输入区由插件和宿主共同组成：插件负责左侧回答模式胶囊、右侧提示词优化与语音动作，以及最新一条已结束回答下方的快捷追问胶囊；快捷追问只在草稿为空、阶段为 plain 且没有附件时出现。权限、协作模式、Agent preset、模型选择、任务进度和底部统计遥测由宿主渲染，插件不替换也不改写它们的样式。

### 桌面设置两行

「设置 → 通用」由 `desktop-settings` 面注册两行，按钮行为取决于宿主桥，不靠界面猜测。

| 行 | 宿主能力 | 结果 |
|---|---|---|
| 重启 DeepSeek Harness | `dshDesktop.lifecycle.restart()` | 主进程校验调用来源、确认忙碌任务、弹确认框；返回 `restarting`、`cancelled` 或 `blocked`。只有 `restarting` 表示已安排新进程，不保证新进程启动成功 |
| 检查更新 | 优先 `dshDesktop.updates.check()`；没有时回退 `updates.open()` | 新桥执行手动检查并展示结果；旧桥只打开已有更新入口，文案如实说打开入口；两者都没有则禁用 |

浏览器模式没有 `dshDesktop`，两行显示不可用原因。安装版 0.3.0-rc.2 与 0.3.0-rc.3 的原始桥只有 `updates.open()` 等更新接口，没有重启方法，检查更新行走旧桥回退。仓库提供这两个构建的重启桥热修复工具；应用并完全退出重开一次后，重启行启用，由桌面主进程确认并重启。

宿主源改动没有推进上游仓库，作为可选补丁交付：[dsh-desktop-host-actions.patch](patches/dsh-desktop-host-actions.patch)。它基于宿主 `5495e63012` 之后的本地提交 `9288ba669b`，把托盘菜单收敛为「打开」、分隔线、「退出」，并新增 `dsh-desktop:updates-check` 与 `dsh-desktop:app-restart` 两个窄 IPC。应用菜单里的检查更新保留。补丁不包含安装包或构建产物。

#### 已安装桌面端的重启桥热修复

适用于 `@deepseek-ai/dsh-desktop` `0.3.0-rc.2`（构建 `7196f87a0274d73be3e5317f856286ca0487a298`，`resources/app` 目录布局）与 `0.3.0-rc.3`（构建 `4dc8703c334f03becd46d65654a70ca4303424be`，`resources/app.asar` 归档布局）。工具只接受这两个构建的原始文件 SHA-256；其他版本、文件被改过或备份损坏都会拒绝写入。

```powershell
# 只查看，不改文件
node scripts/patch-desktop-restart.mjs status --app "<安装目录>\resources"

# 先备份原文件，再补主进程窄 IPC 与隔离 preload 的 lifecycle.restart()
node scripts/patch-desktop-restart.mjs apply --app "<安装目录>\resources"

# 完整退出并重新打开 DeepSeek Harness，让新 preload 和主进程生效
# 之后在 设置 → 通用 点击「重启应用」

# 需要撤销时恢复原文件，再完整退出并重新打开
node scripts/patch-desktop-restart.mjs restore --app "<安装目录>\resources"
```

`--app` 可指向 `resources`、`resources/app` 或 `resources/app.asar`；工具自动识别目录或归档布局。热修复只改安装目录的 `lib/main.js` 与 `lib/preload-app.cjs`：rc.2 把原件和清单留在 `lib/.assist-suite-restart-backup`；rc.3 先在 `app.asar` 旁创建 `app.asar.assist-suite-restart-backup`，再原子替换归档并同步条目偏移与完整性哈希。`apply` 幂等，`restore` 校验备份后还原字节，rc.3 恢复为与原始归档字节一致。`dsh-desktop:app-restart` 只接受当前主窗口主框架的调用；主进程检查安装、退出和恢复状态并复用任务确认，确认后才调用 `app.relaunch()`。它不开放通用 `ipcRenderer`，也不增加后端执行重启的 HTTP 路由。应用或回滚前应完全退出 DeepSeek Harness，避免归档被占用；重新安装或升级桌面版可能覆盖补丁。新版本文件指纹不匹配时工具会拒绝修改，需先确认上游是否已提供 `lifecycle.restart()`。

## 3. 安装与升级

| 方式 | 操作 | 适用条件 |
|---|---|---|
| GitHub 安装包 | 从 [Releases](https://github.com/XiaoleC05/dsh-assist-suite/releases) 下载 `dsh-assist-suite-0.6.0.tgz`，执行 `dsh plugin add ./dsh-assist-suite-0.6.0.tgz` | 已构建的发布包 |
| GitHub 源码 | `dsh plugin add github:XiaoleC05/dsh-assist-suite#v0.6.0` | 固定到 0.6.0 标签 |
| npm | `dsh plugin add dsh-assist-suite` | 包发布到 npm 且 registry 可见该版本后可用 |
| 本地开发 | 在 DSH 工具中执行 `plugin_manager install_bundle target=<本地克隆目录>` | 开发目录；改界面要重建并刷新，改宿主代码要重载 bundle 或重启 |

升级时替换插件版本并刷新页面或重启宿主。根清单只有一行 `assist-core`，八个功能不再各自安装。配置里显式关闭的模块会在概览页显示为锁定，解锁要改配置；概览页的开关翻转会写回 profile 的 `features`，宿主不提供配置编辑器时只在本次运行生效并给出提示。

使用桌面两行的前置条件是宿主已经带上重启桥。从宿主源码构建时，在宿主源码根目录执行 `git apply patches/dsh-desktop-host-actions.patch`，然后按宿主的桌面构建流程重新打包并完全退出旧进程。使用已安装的 rc.2 或 rc.3 时，运行上面的指纹热修复工具，完全退出重开一次即可生效；只刷新页面不够，因为主进程仍在运行旧代码。未应用任何补丁的安装版保留禁用并说明原因的行为；旧托盘补丁不应再叠加。

## 4. 配置与数据

配置挂在 profile 的 `assist-core` loader 行。下面是一份可直接删减的起点，完整键名、范围与持久化规则见 [配置参考](docs/CONFIGURATION.md)。

```yaml
persona:
  profile:
    inject: true
    maxInjectChars: 1200
  style:
    inject: true
    maxInjectCharsChat: 600
    maxInjectCharsEngineering: 900
proPrompt:
  defaultMode: structure   # 或 faithful
  maxSeconds: 60
  language: zh             # auto / zh / en / yue / ja / ko
  polish: auto             # auto / true / false
  localAsr:
    threads: 2
style:
  selections:
    reply: im-peer
    code: senior-engineer
    docs: manual
    webCopy: plain-product
features: {}               # 八项开关的初始值，缺省全部为 true
observability: {}          # directory 为空时写入 <DSH_HOME>/storages/assist-suite
```

个人数据只在本机，位置随用途分开。

| 数据 | 默认位置 | 说明 |
|---|---|---|
| 功能开关、风格选择、语音设置、默认优化模式 | profile 的 `assist-core` 配置行 | 页面保存时经宿主 `configEditor` 写回；后两类运行时设置缺省值来自模块默认值 |
| 用户画像、规则卡 | `<DSH_HOME>/storages/confluence/v1` | 沿用旧目录与 JSONL 日志格式，升级不搬迁、不清空；只折叠画像与规则卡，旧记忆记录不参与注入或面板展示 |
| 回答模式 | `<DSH_HOME>/storages/assist-suite/answer-modes/` | 按会话 ID 只存模式；聊天记录仍由宿主保存 |
| 用量与审计 | `<DSH_HOME>/storages/assist-suite/metrics.json`、`audit.json` | 30 天本机日计数，审计最多 100 条；不保存提示词、转写、回复正文、音频或凭据；禁用词命中只记次数与词条 |
| 离线模型 | `<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8/` | 可由 `localAsr.dataDir` 或只读 `modelDirectory` 改位置；音频只在内存中处理 |

`DSH_HOME` 未设置时取 `~/.dsh`，设置了环境变量就按该值解析。插件不提供云端密钥输入页，旧 `proPrompt` 在线密钥字段不会进入运行时配置，下一次经面板保存时会从该 section 删除。不要把真实密钥粘进配置示例、Issue 或日志。

## 5. 架构与接口

![对话助手架构：浏览器界面、同源路由、宿主模块与本机存储](docs/architecture.svg)

根入口 `index.js` 装配 persona、pro-prompt、style、answer-mode，再挂上开关守卫、功能/控制路由与运行时技能。每个开关都按需查询，模块不缓存第二份状态；关掉语音或优化后下一次输入就见效，关掉画像或规则卡后下一次提示词装配不再注入。

浏览器产物由脚本合并六个面：功能开关、输入增强、风格标签、回答模式、助手主页与桌面设置行。每个面独立隔离，一处异常只留自己的诊断入口。宿主路由全部走同源校验与有界请求体，控制面只有 GET/HEAD。模块边界、全部路由、桌面桥数据流与故障隔离见 [架构说明](docs/ARCHITECTURE.md)。

## 6. 开发与验证

```sh
pnpm install                      # 安装 @deepseek-ai/schemastery 与 sherpa-onnx-node
npm test                          # 根集成测试 + src/*/test 与 test 下全部 Node 测试
npm run check                     # 检查 index.js、client.js 与 src 下所有 JS 语法
node scripts/build-client.mjs     # 修改 src/client 或子模块界面后重建 client.js
npm pack --dry-run                # 核对发布清单与版本
```

源码仓库保留 `src/client/`、`src/pro-prompt/client.js` 与构建脚本。改界面源后重新生成 `client.js`。安装包只带合并后的客户端、宿主模块、使用文档与可选桌面补丁。测试使用 Node 内置 `node:test`，默认不访问网络、不启动真实麦克风或 Electron。

当前仓库没有 CI 工作流，也没有单独配置 lint/formatter；交付前以测试、语法检查、生成物一致性和打包清单为证据。补丁涉及宿主时，要在具备已构建 workspace 依赖的宿主 checkout 中另跑类型检查、桌面构建与真实窗口验证。贡献步骤、提交约定和验收边界见 [贡献指南](CONTRIBUTING.md)。

## 7. 贡献、路线图与许可

欢迎提交可复现的缺陷、文档修订与范围清楚的 PR。参与前读 [贡献指南](CONTRIBUTING.md) 与 [行为准则](CODE_OF_CONDUCT.md)；后续方向与暂未验证的事项列在 [路线图](ROADMAP.md)，版本变化记录在 [变更日志](CHANGELOG.md)。文档入口在 [docs/README.md](docs/README.md)。

本仓库代码以 MIT 许可发布，见 [LICENSE](LICENSE)。第三方组件与模型保留各自许可：

- `grilling` 与 `grill-me` 的方法改编自 [mattpocock/skills](https://github.com/mattpocock/skills)，MIT，Copyright (c) 2026 Matt Pocock。
- 本地推理运行时为 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)，Apache-2.0；npm 包 `sherpa-onnx-node` 1.13.8 元数据同样声明 Apache-2.0。
- 模型来源为 [FunAudioLLM/SenseVoiceSmall](https://huggingface.co/FunAudioLLM/SenseVoiceSmall)，插件下载的是 [csukuangfj 的 sherpa-onnx 转换版本](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17)。模型卡把权重标为 `license: other`，指向 [FunASR Model Open Source License Agreement 1.1](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE)；使用、复制、修改或分享权重时按该协议保留来源、作者与模型名称。本仓库的 MIT 许可不替代模型权重许可。
