# 实施状态与验证记录

时间：2026-12-18（Asia/Shanghai）。

## 收尾记录（2026-12-18，用户确认先收尾）

- 用户明确“先收尾吧”，接受当前已知限制；不再等待 OMP/MiniMax 上游恢复修复、Kimi 订阅恢复或宿主新 API。
- 最终版本：`engines-v0.3.0-alpha.16`（commit `10cf8ca`，6 个资产回读）已安装并重载；最终代码提交为 `63e04d2`（本收尾记录提交在其后）。11 个引擎中心条目全部 integrated；5 个新 CLI 引擎行（OpenCode、Oh My Pi、Kimi Code、MiniMax Code、ZCode）均已加载，0 diagnostic。
- 最终验证：全量 **1310 通过 / 6 跳过 / 0 失败**；插件 **289 行 / 259 active / 0 diagnostic**；`dsh-purge-community` profile 行仍 `config.enabled: false`，未触碰。
- 保留的已知限制：OMP 真实 prompt 会话的 `session/load`、`session/resume` 失败（`-32002 Resource not found`）；MiniMax 的 `session/load`、`session/resume` 失败（`-32602 Invalid params`）；MiniMax `permissionMode` 为 `default(Ask)` 时写工作区内外仍成功、无 ACP 权限请求；Kimi 真实 prompt 需订阅权限；宿主锁/重启/UI 审批未实机（宿主未提供 model lock 与 `window.dshDesktop.lifecycle.restart`）。
- 继续条件：拿到 OMP/MiniMax 上游修复后可复测恢复；恢复 Kimi 订阅/登录后可复测 prompt；宿主提供模型锁/重启 API 或明确允许 UI 审批点测后可继续。
- 仍可用的已验证路径：OpenCode 真实 prompt/load/cancel/权限请求；OMP 真实 prompt/cancel（写工具 always-ask 请求权限并阻止未批准写盘）；MiniMax 真实 prompt/cancel；ZCode ACP 适配器真实 prompt（GLM-5.3）；ZCode 完整 CLI 4.0.0 与 BigModel Coding Plan 登录已在本地配置。

## 第 20 轮补充（2026-12-18，OMP 恢复与 MiniMax 权限边界复测）

- OMP `--no-title` 复测：真实 prompt 仍返回 OK；会话文件位于 Pi 数据目录，首行 `type:"title"`、第二行为 session header；新进程用同一 sessionId 调用 `session/load` 仍 `-32002 Resource not found`。未把 `--no-title` 加入行配置；恢复问题仍未定位修复。
- MiniMax `permissionMode=default(Ask)` 下，用写工具创建 `%TEMP%\minimax-outside-probe.txt` 也成功且没有 `session/request_permission`；再次确认该 configOption 不能让 DSH 权限预设控制其写入（工作区内、外均如此）。探针文件已删除。
- 本轮未改动 bundle/代码/版本；`dsh-purge-community` profile 行仍 `config.enabled: false`，未触碰。
- 截至本轮，未解决的阻塞：OMP/MiniMax `session/load`（及 OMP `session/resume`）在真实 prompt 会话上失败；Kimi 真实 prompt 需要订阅权限；宿主最外层模型按钮/`/model` 不读取 Harness 锁，应用管理重启桥 `window.dshDesktop.lifecycle.restart` 未由宿主提供；未在真实 DSH UI 触发审批流程。

## 第 19 轮真实验证（2026-12-18，OMP always-ask 与 MiniMax 权限）

- OMP 默认 `--mode acp` 收到写文件请求时不发 `session/request_permission` 就写出文件；`--approval-mode write` 重测仍自动写入、请求不稳定。已改为 `args: [--mode, acp, --approval-mode, always-ask]`（Issue #228，PR #229，commit `9555573`）：写工具发出 ACP `session/request_permission`（allow_once / allow_always / reject_once）；客户端回 `cancelled` 后 `stopReason=end_turn` 且文件不存在，写入被阻止。纯读 `read-probe.txt` 不请求权限、直接读取。
- MiniMax：本地 `~/.minimax/config.yaml` 已加 `permissionMode: default`（Ask，原文件备份在 Temp）；握手回显 `permissionMode.currentValue=default`。但该 Ask 模式下工作区内写入仍成功、未发 `session/request_permission`；`permissionMode` 不由 DSH 权限预设控制，需要上游开放控制或其它限制。仓库只更新了文案（同 PR #229），不修改 schema。
- 已发布 `engines-v0.3.0-alpha.16`（commit `10cf8ca`，6 资产回读）并重载；全量 **1310 通过 / 6 跳过**，插件 289 行 / 259 active / 0 diagnostic。
- 前轮未变：OMP/MiniMax `resume` 仍失败（见第 18 轮记录）；Kimi 仍被订阅权限阻塞；宿主锁/重启/UI 审批仍待实机。

## 第 18 轮真实验证（2026-12-18，OMP/MiniMax 的 resume 与 cancel）

- OMP：用真实 prompt 会话 ID 在新进程调用 `session/load`，返回 `-32002 Resource not found`；调用其广告的 `session/resume` 同样失败。对照：未 prompt 的空 `session/new` 会话 `session/load` 成功，说明不是完全不支持 load。另建独立数据目录（复制 Pi 的模型/凭据配置并设 `PI_CODING_AGENT_DIR`）复测：42 个模型仍可见、default prompt 返回 OK，但 prompt 后 `session/load` 仍 `-32002 Resource not found`；临时数据目录已删除。
- OMP 的 42 个模型来自继承的 `PI_CODING_AGENT_DIR=D:\01_DevTools\piagent-data\agent`；将其清空后握手只有 mode/thinking、没有 model 选项，确认 OMP 当前沿用 Pi 数据目录的模型配置，测试后未改其 route env。
- MiniMax：用真实 prompt 会话 ID 调用 `session/load` 与广告的 `session/resume`，均返回 `-32602 Invalid params`（`sessionId: expected string, received undefined`）；调试脚本确认实际发送了 `{"sessionId":"mvs_...","cwd":"D:\01_DevTools\dsh-engine-clis\acp-probe","mcpServers":[]}`，请求中的 sessionId 未丢失。未定位到服务端内部原因，未改 bundle 配置。
- `session/cancel` 计时测试：OMP 返回 `stopReason=cancelled`、`cancelRequested=true`、updates=3、chatLen=0；MiniMax 返回 `stopReason=cancelled`、`cancelRequested=true`、updates=5、chatLen=0。
- 结论：OpenCode 的 session/load 已验证成功；OMP 与 MiniMax 的 `resume: [load]` 在真实 prompt 会话上仍不可用，需要上游修复或替代恢复方式。本轮只记录证据，未改代码或版本。

## 修订版第十一轮开发记录（2026-12-18，OMP/MiniMax 接入，已发布）

- Oh My Pi 19.7.1 接入 `harness-engine-oh-my-pi`（PR #221，commit `faf2e90`，合并 `bc951bc`）：`command: omp`、`args: [--mode, acp]`；42 个模型（默认 `cc-switch-aicode-with/gpt-6.2-sol`）；`configOptions: {model: model, effort: thinking}`，`efforts: [off, auto, low, medium, high, xhigh, max]`，`defaultEffort: high`，输入 text/image；`resume: [load]`。默认模型真实 ACP prompt 返回 `OK`（end_turn）。
- MiniMax Code 0.8.9 接入 `harness-engine-minimax-code`：`command: node` 直接运行 `D:/01_DevTools/dsh-engine-clis/minimax-code/node_modules/@minimax-ai/code/cli.js acp`（不用 `.cmd`）；5 个模型（默认 `minimax/MiniMax-M3.1-Flash`）；`configOptions: {model: model, effort: thinkingEffort}`，`efforts: [default, low, medium, high, xhigh, max]`，`defaultEffort: default`，输入 text/image；`resume: [load]`。默认模型真实 ACP prompt 返回 `OK`（end_turn）。
- 真实 `openAcpConversation` 的 set_config_option 回显探针通过：OMP model/thinking（high、max）与 MiniMax model/thinkingEffort（high、default）均按广告回显；引擎中心 OMP/MiniMax 改为 integrated，11 项全部 integrated。
- 已发布 `engines-v0.3.0-alpha.15`（commit `3142a14`，6 资产回读）并重载；全量 **1310 通过 / 6 跳过**，harness-engines 308/5；插件 289 行 / 259 active / 0 diagnostic。
- 已知限制：MiniMax 的 `permissionMode`（default/auto/bypassPermissions，当前 auto）是 CLI 自己的 configOption，不由 DSH 权限预设控制；OMP/MiniMax 的 `resume: [load]` 未实测；非默认模型/thinking 组合与工具权限路径未逐一用真实 prompt 验证。
- ZCode 补充（取代前两节关于 zcode 只能用 headless、无 TUI 的状态）：已从官方源码 tag v4.0.0（Node 24.14.0 + pnpm 10.33.2）构建完整 CLI，位置 `D:\01_DevTools\dsh-engine-clis\zcode-full\zcode`；`zcode.cmd` 指向 `bin\zcode.mjs`，`zcode --version` 为 4.0.0，无参数正常进入官方终端 TUI（含 Web/app-server/TUI）；已加 `chcp 65001` 修复 CP936 乱码。通过内置 BigModel Coding Plan 登录命令保存 API Key（已配置，未回显、未写入仓库文件），TUI 显示 `GLM-5.4 account:bigmodel-individual-coding-plan | max`；因 Windows OS credential store 不可用，包装器设置 `ZCODE_CREDENTIAL_SECRET_FILE` 指向本地随机密钥文件。DSH 的 ZCode 引擎行仍走 `acp-extension-zcode` 适配器 + 独立 `zcode-cli` headless（模型 `account:bigmodel-individual-coding-plan\GLM-5.3`）；已保存 adapter bridge account，真实 ACP prompt 返回 `OK`（end_turn）。

## ZCode 桌面/TUI 清理（2026-12-18，已发布）

- 用户要求删除 ZCode TUI 版本后，已运行官方卸载器卸载 ZCode Desktop 4.0.0，并删除其开始菜单/桌面快捷方式。仅保留从安装包抽出的 headless CLI 文件到 `D:\01_DevTools\dsh-engine-clis\zcode-cli`（`glm/` + `config/`，71 MB）；不再需要也不存在 `D:\01_DevTools\ZCode` 桌面程序目录。
- `zcode.cmd` 指向 `...\zcode-cli\glm\zcode.cjs`，provider env 指向 `...\zcode-cli\config\provider\zcode-builtin.json`，不再启动任何桌面/TUI；`zcode --version` 0.18.0。
- `harness-engine-zcode` 的 route env 同步切到 `zcode-cli` 路径（PR #215/Issue #214）；引擎中心文案改为“从 ZCode 4.0.0 安装包抽出的独立 headless CLI”，不再写依赖 ZCode Desktop 安装。已发布 `engines-v0.3.0-alpha.14`（commit `2baff54`）并重载；1307/6 测试通过，插件 287/257/0。
- 未登录验证仍未变：ZCode 需要 `zcode login`；无 Desktop credential config 时真实 open 止于 `set_config_option`。

## 修订版第十轮开发记录（2026-12-18，ZCode ACP 接入，已发布）

- 用户纠正：要的是引擎用无界面 CLI，不是桌面/TUI。ZCode 官方公开渠道只有桌面版 4.0.0（GitHub Release `ZCode-4.0.0-win-x64.exe`，SHA256 与 `SHA256SUMS` 匹配），未公开独立 Windows CLI 分发包。已安装到 `D:\01_DevTools\ZCode`。
- `zcode.cmd` 现只调用 headless `resources/glm/zcode.cjs`（0.18.0）：清除 `ELECTRON_RUN_AS_NODE`、设置 `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE=D:\01_DevTools\ZCode\resources\config\provider\zcode-builtin.json`；无参数时打印 CLI 帮助，不再启动桌面。`zcode --version`、`zcode doctor --json` 通过。
- 桌面版未带 `@zcode/tui`（裸终端 TUI 的 `Cannot find package @zcode/tui`），因此不能用它启动完整 TUI；`zcode app-server` 等 headless 入口可用。官方没有公开 `latest.json`/`install.sh` CLI 分发索引；独立终端发行可另从源码 `pnpm build:zcode` 构建。
- 为接入引擎已安装第三方 Apache-2.0 适配器 `acp-extension-zcode@0.91.0` 到 `D:\01_DevTools\dsh-engine-clis\zcode-acp`；它驱动 ZCode 官方 `app-server`，不是 ZCode 官方 ACP。直接以 node 运行适配器 `dist/cli.js` 的 ACP `initialize`/`session/new` 成功：agentInfo acp-extension-zcode 0.91.0；model=`account:bigmodel-individual-coding-plan\GLM-5.3`（1 个）、thought low/high/max（current max）、mode plan/build/edit/guarded/yolo（current yolo）；prompt image/embeddedContext。
- 新增 `harness-engine-zcode`（PR #209）：`command: node`、args 为适配器 `dist/cli.js`，route env 注入 `ZCODE_BIN`/`ZCODE_NODE`/`ZCODE_BUILTIN_PROVIDER_CONFIG_FILE`；`configOptions: {model: model, effort: thought}`、`resume: [load]`；模型 `GLM-5.3` 默认，efforts low/high/max，defaultEffort max，text/image。引擎中心 ZCode 改为 integrated。文档已标注第三方适配器依赖、安装路径及登录要求。
- 已发布 `engines-v0.3.0-alpha.13`（6 资产，tag 指向 `5b91af23d0f8db0217fe64e714b548fb226a1f21`）并重载；全量 **1307 通过 / 6 跳过**，插件 287 行 / 257 active / 0 diagnostic。
- 限制：ZCode 当前未登录（无 `~/.zcode/v2/config.json`）。真实 DSH `openAcpConversation` 冒烟能完成 initialize/session/new，但在 `session/set_config_option` 阶段失败（`Cannot read Desktop credential configuration` / `no registry snapshot`）；`zcode --prompt` 提示未选模型。需 `zcode login` 或桌面登录后验证实际 prompt、权限与可用性。

## 修订版第九轮开发记录（2026-12-18，不等待登录的预配置，已发布）

- 按用户要求“先不用管登录，把其他配置好”：Kimi Code CLI 2.10.1 已通过 `D:\01_DevTools\nodeJS\node_global\kimi.exe` 硬链接加入当前 PATH；`kimi -m kimi-code/k3 acp` 可完成 initialize（session/new 仍认证要求，未测试登录后行为）。
- 从现有 `KIMI_CODE_HOME=D:\01_DevTools\kimi-data` 的 provider 配置安全读取到 3 个真实模型（未输出凭据）：`kimi-code/k3`（K3，默认，context 1048576，supportEfforts low/high/max，支持 image_in）、`kimi-code/kimi-for-coding`（K2.7 Coding，1048576）、`kimi-code/kimi-for-coding-highspeed`（K2.7 Coding Highspeed，1048576）。本轮不声明 efforts，避免未验证的 ACP effort 选项。
- 新增 `harness-engine-kimi-code` 行：engine `kimi-code`、displayName `Kimi Code`、preset `harness-kimi-code`、command `kimi`、args `[acp]`、`modelArgs: { insertAt: 0, model: ["-m","{model}"] }`、`resume: [load]`、routes.kimi-code 3 个模型（k3 default；text/image；context 1048576）。不声明 configOptions/efforts/authenticate。引擎中心 Kimi Code 改为 integrated，可配置/检测/实测，安装说明含官方脚本、`kimi --version`、`kimi login`，并注明未登录 `session/new` 要求认证。
- 引擎中心 OMP 与 MiniMax 仍为 catalog-only（未取得模型证据），但 install 从 catalog 改为 command，显示真实官方安装/验证/登录命令：OMP `irm https://omp.sh/install.ps1 | iex`、`omp --version`、`omp login`；MiniMax `npm install -g @minimax-ai/code`、`mcode --version`、`mcode login`。ZCode 仍 catalog-only 无安装说明。
- 引擎套件发布 `engines-v0.3.0-alpha.11`（非 draft，6 个资产，tag 指向 `6b702e8323980fd09bb62ef7adb7eb0def0b870e`）；已安装并重载 `dsh-harness-bundle@0.3.0-alpha.11`。全量 **1302 通过 / 6 跳过**；插件 286 行 / 256 active / 0 diagnostic；`check-all` 通过。
- OpenCode 取消补充：通过 ACP `session/prompt` 启动长列表生成，800ms 后发送 `session/cancel` 通知；prompt 返回 `stopReason=cancelled`，updateCount 1，无 agent 文本（`cancelRequested=true`）。这是直接 ACP 探针，不是 DSH UI。
- OpenCode 工具路径初始实测：读工具返回 `OK`，写工具创建 `probe-write.txt` 内容 `DENIED` 成功，均未发 `session/request_permission`，说明默认 build 模式绕过 DSH ACP permission presets。随后用 OPENCODE_CONFIG_CONTENT 将 `permission` 的 `edit/write/bash/webfetch` 设为 `ask` 重测：写工具发出 `session/request_permission`；原始客户端回错后 `stopReason=cancelled` 且文件未落盘。修复 PR #201（alpha.12）把该 env 加到 OpenCode route，read 保持允许；现有 AcpConversation 会按预设应答（workspace-write=ask / danger-full-access=allow / fallback=reject）。同一 ask env 下读工具仍直接返回 `OK`（`reverseRequests` 为空、`stopReason=end_turn`），read 保持默认允许。仍未在真实 DSH UI 触发审批。
- 未验证：Kimi 登录后的 session/new、根级 `-m` 预选实际效果、模型调用/额度；OMP 与 MiniMax 没有运行行、没有模型目录；OpenCode 其他模型、权限拒绝路径与 DSH UI 路径仍未验证。

## 修订版第八轮开发记录（2026-12-18，已发布）

- 用户授权把四个新 CLI 安装到 D 盘（全部实测：`--version` 可运行）：OpenCode `2.6.1`（`D:\01_DevTools\dsh-engine-clis\opencode`，并在 `D:\01_DevTools\nodeJS\node_global\opencode.exe` 建立硬链接，使当前 PATH 能解析）；Oh My Pi `19.7.1`（`...\omp`，官方安装器签名校验后安装，加入用户 PATH）；Kimi Code CLI `2.10.1`（`...\kimi-code`，`KIMI_CODE_HOME=...\kimi-code-home`，未修改 PATH）；MiniMax Code `0.8.9`（`...\minimax-code`，官方脚本下载 Node 卡住后改为 npm 安装 `@minimax-ai/code@0.8.9`，未修改 PATH）。安装前已下载并审阅官方脚本。
- ACP 无 prompt 握手证据：
  - OpenCode：`initialize` 成功（agentInfo OpenCode 2.6.1、authMethods `opencode-login`、promptCapabilities image+embeddedContext）；`session/new` 成功，广告 11 个模型（默认 `opencode/big-pickle`）和 mode build/plan；`session/set_config_option` 将 model 切到 `opencode/deepseek-v4.1-flash-free` 后完整回显，设置模型后出现 effort low/high/max/default。
  - Oh My Pi：`--mode acp` initialize + session/new 成功，但仅有 mode/thinking，未广告 model；`omp models --json` 返回空列表（无本地凭据/模型）。
  - Kimi Code：`acp` initialize 成功，session/new 返回 `Authentication required`（需在本机 `kimi` 登录）。
  - MiniMax Code：通过 node 启动 `cli.js acp` initialize 成功，session/new 返回认证要求（`mcode login`）。
- 接入 OpenCode（PR #181 / Issue #180）：新增 `harness-engine-opencode` 行（engine `opencode`、preset `harness-opencode`、command `opencode`、args `[acp]`、`configOptions: { model: model }`、`resume: [load]`）；`routes.opencode` 列出 ACP 实测广告的 11 个模型，默认 `opencode/big-pickle`，模态 text/image，省略未知 contextWindow 与 efforts。引擎中心 OpenCode 改为 integrated，启用配置/检测/实测入口，安装命令 `npm install -g @opencode/cli`，提示 `opencode auth login`。OMP、Kimi Code CLI、MiniMax Code、ZCode 仍仅介绍。
- 引擎套件发布 `engines-v0.3.0-alpha.10`（非 draft，6 个资产，tag 指向 `5415b7a82ec96940fe1abca380d40e6e520c5f8b`）；已安装并重载 `dsh-harness-bundle@0.3.0-alpha.10`。全量 **1297 通过 / 6 跳过**；插件 285 行 / 255 active / 0 diagnostic（新增 OpenCode 行）；`check-all` 通过。
- 真实 prompt 补充：直接通过 OpenCode ACP `session/prompt` 对 `opencode/deepseek-v4.1-flash-free` 发送最小短句（“Reply with only the word OK. Do not use any tools.”），`stopReason=end_turn`，回复 `OK`；usage input 3618 / output 3 / total 6309 / cachedRead 2688；3 条 session update。这是直接 ACP 探针，不是经 DSH 引擎行或 UI。
- ACP 恢复：新进程 `session/load` 成功恢复会话 `ses_d7b0ef20cffeXuyz6VfwLDiv6R`，返回 configOptions 保留 currentValue `opencode/deepseek-v4.1-flash-free`，并带 effort（low/high/max/default）与 mode build/plan；`sessionId` 字段在 load 响应中为空（由调用方已知 id）。
- 未验证：OpenCode 其他模型、工具权限、登录后额度/模型未测；OMP/Kimi/mcode 未登录未取得模型；未实机点击 OpenCode 检测/实测（CUA 前台焦点被 Windows 拒绝）。

## 修订版第七轮开发记录（2026-12-18，已发布）

- 引擎中心实测模型（PR #175 / Issue #174）：已注册六引擎详情新增显式会话选择与模型实测；打开页面不调用，未选会话时按钮禁用并解释；默认当前引擎，可选目标引擎/模型。旧 `probe` 与 Operations 行为保留。
- 新增 `probe-receipt` RPC：`accepted` 表示会话/CLI 接受选择意图，`completed` 表示收到完成回复，`upstreamConfirmed` 恒为 false；没有独立上游证据时显示“请求成功，模型身份未独立验证”。支持加载、取消、错误/超时保留上一次结果与防重复提交，不写 profile/配置/绑定；未接入五引擎仍禁用。
- 引擎套件已发布 `engines-v0.3.0-alpha.9`（非 draft，6 个资产，tag 指向 `cf8f974ee787debf459a64b3e5c60af831d20d01`）；已安装并重载 `dsh-harness-bundle@0.3.0-alpha.9`。
- 全量 `node scripts/test-all.mjs`：11 组，**1291 通过 / 6 跳过**（harness 289/5、workbench 38、input-studio 41、session-control 97、rd-suite 338 等）；`check-all` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- PR 创建曾连续返回 GitHub GraphQL 500；等待后重试成功，PR #175 正常合并。#174 代码在 main 合并前曾保留在分支；最终无遗留 worktree。
- 未验证：模型实测按钮与 probe-receipt 仅经 harness 测试/构建验证，未真实选择会话发测试短句；没有真实上游模型身份确认证据（按设计恒 false）；未做其它引擎实测。四个新 CLI 仍未安装和接入。

## 修订版第六轮开发记录（2026-12-17，已发布）

- Workbench 开关语义（PR #169）：`setBundleEnabled` 的 `applied / restart-required / overridden / cancelled / failed` 不再混成通用失败，顶层返回 application 并区分提示；`listPlugins` 抛错/非数组时返回 `stateUnknown / health:unknown`，客户端显示“状态未知”而不是部分启用 (0/N)；row `state` 与 item `activationPhase` 区分 pending（待生效）、loading/unloading（生效中）、failed（启动失败），健康不再误报 ok，卡片与诊断同步。
- `readOnlyReason` 透出，开关禁用并显示原因；可选 `ctx.get("pluginNavigation")` 调用宿主公开 `openBundle(packageName)`，部分启用时显示“在插件管理中查看”，无服务隐藏；未在 inject 中硬依赖。更新 workbench README 与 38 项测试；未做实机 UI 验证。
- Workbench 已发布 `workbench-v0.2.5`（非 draft，资产 `dsh-workbench-0.2.5.tgz` 36683 bytes，tag 指向 `0396d2c709da396efae4fcfda483c15629f37de4`）；已重载 `dsh-workbench@0.2.5`。
- 全量 `node scripts/test-all.mjs`：11 组，**1281 通过 / 6 跳过**（workbench 38、harness 279/5、rd 338 等）；`check-all` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- 发布过程中 GitHub Git HTTPS 出现 TLS EOF；改用 `-c http.sslBackend=schannel -c http.version=HTTP/1.1` 后拉取成功，open_pr 重试后创建成功，随后正常合并。
- 未验证：开关语义仅 fake pluginManager/客户端测试，未在真实插件管理中切换或观察 pending/loading；官方 `openBundle` 导航需宿主服务存在时才显示，未实机点击。

## 修订版第五轮开发记录（2026-12-17，已发布）

- 引擎中心配置导航（PR #159）：已注册六引擎的“配置引擎”恢复可用，先 `closePage()` 关闭插件页详情，再通过注入的宿主公开 `layout.selectPanel(PANEL_ID)` 打开现有 Harness 引擎/模型控制台；本页不写 profile、不触发 check、不发模型请求，检测结果保留；未接入五个引擎仍禁用，实测模型仍禁用。
- Workbench 清理（PR #162）：五区域结构原本已齐；本轮首页启用比分母改为全部受管插件，按 installed 区分未安装/已停用及对应提示；去掉插件管理摘要重复的 DSH/Workbench 版本，诊断 hint 只渲染一次；摘要正常时不再显示“没有插件错误”且正常摘要卡不挂徽标；清理未使用文案键；无重启桥时说明可从托盘菜单“重启应用与 Host”或退出重开。重启按钮本身仍依赖宿主公开接口。
- RD 宪章裁剪（PR #163）：§7 GitHub 流程改为指向宿主注入的 `github:issue-first-workflow` 并存 G 锚点；S3 压缩为讨论模式交付计划并提示切执行、其余指向宿主 plan-mode/PTC；§8 改执行模式审批清单；§1 去模式括号；prefix 4522→4281 字符，suffix 254 不变，338 tests。
- 三个 Release 已由 `github_workflow release` 发布并回读校验（非 draft，tag 均指向 `c98e6708907e7b54f7a5594cd14f7737ced33f0a`）：`workbench-v0.2.4`（dsh-workbench-0.2.4.tgz 34708）、`rd-v2.1.4`（dsh-rd-suite-2.1.4.tgz 138524）、`engines-v0.3.0-alpha.8`（6 个资产）。已安装并重载 workbench 0.2.4、rd-suite 2.1.4、harness alpha.8。
- 全量 `node scripts/test-all.mjs`：11 组，**1277 通过 / 6 跳过**（workbench 34、input-studio 41、session-control 97、rd-suite 338、harness 279/5 等）；`check-all` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- 恢复说明：本轮开发中途会话被打断，恢复后按用户“继续”完成遗留工作树测试/提交/PR/发布；Goal 在宿主中显示 paused，`update_goal resume` 被工具拒绝（需用户恢复），不影响已完成代码与发布。
- 只读审计结论：个性化已压到约 400 字符，不再单独立项压缩；Workbench 五区域已具备且“返回对话”不存在，剩余开关语义（overridden/cancelled、listPlugins 异常、外部 pending/loading）尚未实现；正式应用内重启仍缺宿主公开接口，插件侧保持禁用说明。
- 未验证：未实机点击“配置引擎”验证宿主面板切换；RD 新 prompt 未在真实会话重载后核对；Workbench 清理未实机 UI 复测；其余引擎环境检测与模型实测仍未实机。

## 修订版第四轮开发记录（2026-12-17，已发布）

- 引擎中心“检测环境”接入（PR #151）：通过 slot inject 使用现有 Harness `check` 诊断，仅在用户显式点击后调用并传 AbortSignal；只为已注册六引擎提供（DeepSeek Harness、Claude Code、Codex、Pi、Antigravity、Grok Build），显示 installed/auth/network/models 与检测时间，支持加载、取消、错误重试和诊断缺行提示；打开/进入详情不自动检测，不调用 probeModel、不发送 prompt、不写设置或绑定。未接入的 OpenCode、Oh My Pi、Kimi Code CLI、MiniMax Code、ZCode 保持禁用并说明仅介绍；配置引擎与实测模型仍禁用。
- 快捷提问 Tooltip（PR #150）：input-studio build-client 内联自有 shared/ui/tooltip；快捷提问胶囊使用 Tooltip 显示完整提示词（hover/focus），保留可见 label、aria-label 与确认/提交逻辑，移除该点原生 title；重建 client.js。
- 两个 Release 已由 `github_workflow release` 发布并回读校验（非 draft）：`input-studio-v0.3.1`（资产 dsh-input-studio-0.3.1.tgz 51220 bytes）与 `engines-v0.3.0-alpha.7`（6 个资产），tag 均指向 `4ae87a35a02f927474f1516aaade5a67f5118ddb`。已安装并重载 `dsh-harness-bundle@0.3.0-alpha.7`、`dsh-input-studio@0.3.1`。
- 全量 `node scripts/test-all.mjs`：11 组，**1273 通过 / 6 跳过**（workbench 33、input-studio 41、session 97、rd 337、harness 277/5 等）；`check-all` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- 实机验证（CUA）：打开插件页“引擎”→ DeepSeek Harness 详情，初始为“未检测”；显式点击“检测环境”后状态变为“已检测”，并显示“安装 已加载 / 登录与鉴权 由 DSH 管理 / 网络 地址可达 (HTTP 401) / 模型 目录中有 2 个模型 / 检测时间 22:45:01”。随后已切回工作会话。该结果仅证明这一引擎的环境检查路径，未测试其它引擎或模型实测；检测可能触发已注册 CLI 的登录/模型列表探测和网络 HEAD，仅在显式点击后发生，未发 prompt、不改配置。引擎中心配置引擎/实测模型、真实会话选择仍待实现；四新 CLI 仍未安装/接入。

## 修订版第三轮开发记录（2026-12-17，已发布）

- 引擎中心首版（PR #143）：通过宿主公开 `plugins.tab` 注册“引擎”标签，使用 `openPage`/`closePage` 原生详情/返回；列出 11 个引擎（DeepSeek Harness、Claude Code、Codex、Pi、Antigravity、Grok Build、OpenCode、Oh My Pi、Kimi Code CLI、MiniMax Code、ZCode）介绍、特点、场景、能力与限制，默认“未检测”。打开/浏览不启动 CLI、不联网、不发模型请求；操作区将浏览、安装 CLI（仅静态官方命令，不调用插件包安装）、配置引擎、检测环境、实测模型分开。配置/检测/实测首版禁用并给出原因；实测明确需要显式选会话，UI 区分 CLI 接受、请求完成、上游确认。
- CC Switch 扩展（PR #142）：`SwitchAppType` 与映射新增 `opencode/omp/kimi/mcode`。`opencode` 使用 `currentProviderOpencode`，其余三项 CC Switch 4.0.56 无 settings 指针，仅唯一 `is_current=1` 才判定当前；保留旧四应用、稳定 id/appType、无凭据返回，不扩展 `switchEnvironment`。
- 新 CLI 审计：本机 `opencode`/`omp`/`kimi`/`mcode`/`zcode` 均不在 PATH，无真实 ACP 握手/模型目录证据；当前 ACP `routes.models` 必须静态非空，未验证前不能注册可运行行或假 `default` 模型。故本轮只做目录介绍与 CC Switch 映射，未新增可运行引擎；ZCode 独立排期，本轮不加入可运行列表。后续需逐 CLI 先做无 prompt 的 initialize/session/new，确认命令、真实模型 id、model/effort 控制与恢复后再写 bundle。
- purge 只读排查（未启用、未运行 purge 工具）：profile 配置 `enabled:false`；`dsh-purge-community` 1.8.7 仅安装于 profile。静态推导 `qualified=false`、`level="sealed"`、`sealed_host=true`：兼容清单只到 rc.2/rc.1，且当前为未解包 `app.asar`；这不等于已证明补丁锚点漂移。另发现 `dsh.client.inject` 中 `@deepseek-ai/dsh-client-runtime` 在 DSH 0.3.0-rc.3 不存在。未执行 `host-status/selfcheck/diagnose`（需 Electron 只读入口）；建议优先升级上游声明支持 rc.3 的版本，不能只改版本白名单；继续关闭。
- 引擎套件已由 `github_workflow release` 发布并回读校验：`engines-v0.3.0-alpha.6`（6 个资产，tag 指向 `521587b0593e7c6f89692044ab7ecd965e8c44a4`）。已安装并重载 `dsh-harness-bundle@0.3.0-alpha.6`。
- 全量 `node scripts/test-all.mjs`：11 组，**1266 通过 / 6 跳过**（harness 271/5 等）；`check-all` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- CUA 实机：侧边栏“插件”页出现新增“引擎”标签；列表显示 11 个引擎卡片与未检测/仅介绍标记；进入 Kimi Code CLI 详情可见原生“← 引擎”返回、页内“返回引擎列表”、介绍/特点/场景/能力/限制，以及彼此独立的浏览/安装 CLI/配置引擎/检测环境/实测模型操作区；未点击任何检测或模型请求。
- 未验证/后续：引擎中心配置/环境检测/实测仍是禁用占位，需宿主公开的会话选择与受控测试 API；未真实安装新 CLI，也未产生真实模型接入；引擎中心无真实 hover/键盘细节复测；alpha.6 采用源码回退与 pnpm 打包安装，仍非从 Release 实装。

## 修订版第二轮开发记录（2026-12-17，已发布）

- 回答模式合并（PR #127）：规范 ID 复用 `chat`（显示讨论，只读）/`agent`（显示执行，全部工具），旧 `plan→chat`、`debug→agent` 在存储读取、HTTP POST、Host 服务、客户端响应边界归一化；旧文件不批量写、旧路径/错误码/registry cache key 保留，未知值仍 fail-closed。删除 `PROMPTS`/`modePrompt`/只读提示词、`systemPrompt.section` 注册与 `promptReady`，根 inject 仅留 `webServer`；保留工具 guard、只读注册表、execute 拦截、父子继承与忙碌禁切。客户端只显示两模式并重建 `client.js`。
- 锁定与默认同步（PR #128、#133）：Harness EngineMenu/CollaborationToggle 在 `modelSelectionLock` 未加载时禁用并显示等待，不再把未知当未锁；绑定记录新增可选 collaboration 快照，绑定后 pre-step 校验团队状态漂移并 fail-closed。删除 `reconcileSessionDefaults`；默认只对之后新建的空白根会话应用一次，恢复/已有/复用/已绑定会话不改，模型可用性校验提前到修改协作前。session-control 面板的协作选项在锁投影未知时禁用并显示原因；其 DETAIL 文档改为新默认语义。
- 模型真实性（PR #129、#135）：ACP 的 agyConfigDir 按 CC Switch 4.0.56 规则 trim、展开 ~、剥离尾部 antigravity-cli/antigravity/config 到共享根；有 override 但缺失时不回退 ~/.gemini；无 override 才默认为 ~/.gemini，不扫描/聚合私有供应商目录。创建/恢复/load 后校验 advertised configOptions 的目标选项与值，set_config_option 的返回快照必须回显目标 model/effort；缺失/无效/不匹配在发送 prompt 前抛 `HARNESS_ENGINE_START_FAILED`。新增 `AcpConversation.modelReceipt` 的 accepted/completed 阶段，`upstreamConfirmed` 按设计恒为 false。CC Switch 供应商增加稳定 `id`/`appType`，当前判定优先 settings 指针且仅在唯一 is_current 时兜底，歧义/缺失不随便选第一行；不返回 settings_config/凭据，也不把供应商目录当模型来源。
- 文案同步（PR #134）：Workbench 回答模式说明改讨论/执行；研发宪章、DESIGN/DETAIL 与测试守卫改两模式并移除对已删除回答模式提示词的引用，保留 DSH plan mode 与 PTC tools.exit_plan_mode 的独立流程；宪章前缀 4522 字符。
- 四个模块已由 `github_workflow release` 发布并回读校验（非 draft，tag 均指向 `cc9f4fc8771dd55f60ec511073e4ce756cc1151a`）：`session-control-v0.2.0`、`rd-v2.1.3`、`workbench-v0.2.3`、`engines-v0.3.0-alpha.5`（6 个资产）。
- 全量 `node scripts/test-all.mjs`：11 组，**1257 通过 / 6 跳过**（workbench 33、input-studio 40、session-control 97、rd-suite 337、harness-engines 262/5、shared-ui-tooltip 12 等）；`check-all` 通过。已安装并重载 engines 0.3.0-alpha.5、session-control 0.2.0、rd-suite 2.1.3、workbench 0.2.3；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- 实机信号：重载 session-control 后，宿主在当前会话发出系统提示“The earlier instructions from assist-suite:answer-mode no longer apply.”，确认旧的回答模式提示词注册已退役；当前模式权限由 guard/registry 接管，未做真实模式切换/拒绝工具调用的点测。
- 未验证：真实外部引擎在新两模式/ACP 严格选模回执下的调用与拒绝矩阵；当前会话未做讨论/执行切换 UI 点测；宿主最外层模型选择按钮与 `/model` 仍不读取 Harness 锁（服务端拒绝但 UI 仍可点，需宿主公开 per-session model lock 接口）；旧会话历史可能保留旧提示词文本；CC Switch 新路径/当前判定仅单测与只读数据核对，未在真实 agy 会话验证。

## 修订版第一轮开发记录（2026-12-17，已发布）

- 基于修订版最终方案，第一轮已合并：#110/#115 移除研发插件重复 Agent 预设设置项与 vendored 卡片，设置页只保留官方入口，研发用法迁到 `docs/GUIDE.zh.md` / `GUIDE.md` 详情指南；#113/#114 主面板禁用回答模式选项改为默认光标（输入框胶囊此前已是 default）；#111/#116 工作台 rightbar 条目记录来源/滚动位置并提供返回入口（使用宿主公开 sidebarRight API，200ms 状态复核）；#112/#118 永久删除输入优化、离线语音、ASR worker、模型读取、旧路由、测试与 `sherpa-onnx-node`（lockfile 与本地 node_modules 同步移除），只保留快捷提问，工作台/包展示名改“快捷提问”；#117/#119 新增 `shared/ui/tooltip` 自有组件（不依赖宿主内部 UI、不 portal）并接入回答模式胶囊与办公室门/座位。
- 快捷提问提交：宿主 `InputActions.submit()` 无返回值；实现以公开 `InputState` 的草稿是否被宿主清空作为接受依据，`requested` 不算成功；草稿仍在则提示未发送并保留内容可重试，同步锁防重复，切换会话/确认时复核草稿与附件，附件/有草稿路径只插入不发送。
- 五个模块已由 `github_workflow release` 发布并回读校验（非 draft，tag 均指向 `be539797176b7a8fa8735b7440b7bc467423f3bb`）：`rd-v2.1.2`（dsh-rd-suite-2.1.2.tgz）、`session-control-v0.1.3`、`workbench-v0.2.2`、`input-studio-v0.3.0`、`work-pets-v0.2.1`；大小/digest 均由工具回读确认。
- 全量 `node scripts/test-all.mjs`：11 组，**1237 通过 / 6 跳过**（shared-ui-tooltip 12、workbench 32、input-studio 40、session-control 94、rd-suite 336、work-pets 74 等）；`check-all` 通过。rd-suite preflight 出现过 client.js 比源码旧的 mtime 问题，重建后内容无差异并恢复 336/336。
- 已重载并启用：`dsh-rd-suite@2.1.2`、`dsh-session-control@0.1.3`、`dsh-workbench@0.2.2`、`dsh-input-studio@0.3.0`、`dsh-work-pets@0.2.1`；`plugin_manager` 284 行 / 254 active / 0 diagnostic。purge 配置保持 `enabled: false`，未触碰。
- 未验证/后续：本轮未通过真实鼠标复测禁用光标、Tooltip hover/focus/窄屏或返回入口视觉；快捷提问真实提交回执仅由 fake InputState 单测覆盖，未真实发送；Tooltip 仅迁移首批控件（回答模式胶囊、办公室门/座位），输入快捷提问/harness 协作等其余 title 仍待后续；修订版后续任务（讨论/执行合并、删除预设提示词、锁定、引擎中心与真实选模/新 CLI）尚未开始。

## 第五轮发布与真实模型验证（2026-12-17，已发布）

- 第二轮由 `github_workflow release` 发布并回读校验 6 个非 draft Release，tag 均指向 `40e92e7451b8eba2908d4be50ddf0a800f16636b`：`session-control-v0.1.2`、`workbench-v0.2.1`、`rd-v2.1.1`、`personalization-v0.2.0`、`work-pets-v0.2.0`、`engines-v0.3.0-alpha.4`（6 个资产）。资产 size/digest 均由工具回读。
- 本轮合并：PR #95 默认过滤不可用的 ACP 模型（`unavailableModels` 默认 `gemini-4-argon`，显式 `[]` 恢复；至少保留一个模型）；PR #97 个性化常驻上下文 956→400 字符（移除固定模型身份与重复规则，预览与 `promptPlan` 同源）；PR #98 Chat/Plan 外部引擎硬边界（`answerMode` Host 服务、fail-closed、权限拒绝、丢弃旧外部会话；Agent/Debug 保持）；PR #99 像素办公室默认手动开启、完成提醒去重清理、主智能体减少空动作；PR #94 研发宪章双 Plan 冲突修复与去重（4733→4513 字符）；PR #101 版本/CHANGELOG 同步。
- 全量 `node scripts/test-all.mjs`：10 组，**1290 通过 / 6 跳过**；`node scripts/check-all.mjs` 通过。已安装并启用 engines 0.3.0-alpha.4、session-control 0.1.2、workbench 0.2.1、rd-suite 2.1.1、personalization 0.2.0、work-pets 0.2.0；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- 真实 DSH 多模型协作：通过 `cascade_run` 发起任务 `task-2026-12-17T00-19-40-831Z-fcd34f`（dsh 通道、requested auto、fallback false），M1 `deepseek-account/deepseek-flash` 实际调用成功（2334 tokens），M2 `antigravity/gemini-4-hydrogen` 实际调用成功（1246 tokens，复核通过）；M3 `codex/gpt-6.3-astra` 因 M2 复核通过早停，**未实际执行**。报告记录 3580 tokens；尚无同一次真实协作覆盖三种模型或真实评测全量。
- 真实 Antigravity ACP 直连（不经 DSH）：hydrogen/neon/carbon 成功；argon 返回 400 deprecated，当前目录默认不再暴露 argon。日志显示每次 prompt 还自动发起一次默认 hydrogen 的会话标题请求（暂未验证 `/title off` 的 ACP 可达性或持久范围），该请求是否计费未确认。
- Workbench 真实检查/下载复验：用 8 个旧版本模拟 installed，`fetchReleases`+`check()` 对全部受管模块返回最新版、status=ready、downloaded=true，实际下载资产并通过 size+SHA-256 校验（input 0.2.0、personalization 0.2.0、session 0.1.2、rd 2.1.1、github 0.2.0、game-sim 0.11.0、work-pets 0.2.0、engines alpha.4）。仍未在干净 profile 上把 link 插件替换为 Release 包完成 installBundle 实装。
- 实机确认：当前会话系统提示的个性化部分改为紧凑核心；输入框只有 ✦ 优化图标；快捷提问胶囊显示在当前回答下方。
- 后续 CUA 实机复核：未锁定新会话 → 模型 → 引擎选择 Antigravity → 模型列表只显示 Gemini 4 Hydrogen、Gemini 4 Neon、Gemini 4 Carbon，未出现 Argon。截图后的新会话未发送消息并已切回原会话。
- 实机点测快捷提问发现空草稿确认条显示 `quickConfirmLabel quickConfirmSend quickConfirmCancel` 原始键（宿主 t 未回退）；PR #105 修复后重载输入增强，确认条正常显示「引用第 10 轮回答并发送『给个例子』？ 引用并发送 取消」，取消后草稿仍为空。修复发布为 `input-studio-v0.2.1`（tag 指向 `cc8118b14ecb1882ad63d952671652a606e85c5a`，资产 `dsh-input-studio-0.2.1.tgz` 回读 size=113760），并已重载启用 `dsh-input-studio@0.2.1`。
- 最新全量 `node scripts/test-all.mjs`：10 组，**1295 通过 / 6 跳过**；`node scripts/check-all.mjs` 通过；`plugin_manager` 284 行 / 254 active / 0 diagnostic。
- agy 自动标题请求探测：1.5.30 ACP `available_commands_update` 的 14 个命令（goal、compact、schedule、browser、plan、grill-me、teamwork、learn、boost、agy-customizations、antigravity-guide、run-workflow、swarm、usage）不含 title；没有发送 `/title off` 或任何 prompt，未产生模型调用/计费，也未改配置。该额外默认 hydrogen 标题请求暂时属于上游无法经 ACP 关闭的限制。
- 仍未做：真实 Codex/Claude/ACP/Pi 进程在 Chat/Plan 下尝试写入的端到端权限回归；在干净 profile 把 link 插件替换成 Release 包的实际 installBundle 验收。

## 第四轮发布记录（2026-12-17，已发布）

- 本轮已由 `github_workflow release` 发布并回读校验 7 个非 draft Release，tag 均指向 `3d2405b4774264a91c5e83faf6668a5884f8b09e`：`workbench-v0.2.0`、`input-studio-v0.2.0`、`session-control-v0.1.1`、`rd-v2.1.0`、`github-workflow-v0.2.0`、`game-sim-v0.11.0`、`engines-v0.3.0-alpha.3`（6 个资产）。URL 均为 `https://github.com/XiaoleC05/dsh-workbench/releases/tag/<tag>`，资产 size/digest 均由工具回读确认。personalization、work-pets、mcp-config 保持 0.1.0，没有重发。
- 发版前全量 `node scripts/test-all.mjs`：10 组，1246 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。已用新版打包与安装流程换入 engines 0.3.0-alpha.3，`desktop.mjs --check` 7 项哈希通过；当前 `main` 为 `3d2405b`。
- 真实读取 GitHub API 后，Workbench `fetchReleases`/`selectLatestRelease`/`selectReleaseAsset` 对 8 个受管模块均选到预期最新版本、精确资产名、size 与非空 sha256；engines 的五个成员资产全部匹配。本轮未在本机把 linked 源码插件替换成 Release 安装包，因此“从新 Release 实际下载并安装更新”仍待干净 profile 或后续验收执行。
- 发布过程遇到本机代理偶发 TLS EOF：凭工具重试成功；直连 HTTP/2 更长上传会触发 20 秒超时，已恢复原 Git 配置。
- agy ACP 直接调用证据已记录；其中 `gemini-4-argon` 在提供方返回 400 deprecated，四族不能视为全部有效。当前 harness 目录仍由生效配置推导四族，未据一次失败自动下架；后续应加可用性/弃用提示或配置排除。
- agy ACP 直接调用证据（2026-12-17，不是 DSH 端回归）：使用 `D:\02_AI_Tools\agy\cli\agy.exe acp` 直接执行 `initialize`、`session/new`、`set_config_option(model, thought_level=low)` 与 `session/prompt("只回复 OK")`，不经过 DSH、不启用工具、不带附件。`gemini-4-hydrogen`、`gemini-4-neon`、`gemini-4-carbon` 均返回 `stopReason=end_turn` 并回复 `OK`；usage 分别为 hydrogen `6920/30`（total `6950`）、neon/carbon `11273/1`（total `11274`）。`gemini-4-argon` 返回 `400 model_deprecated`（`The requested model has been deprecated and is no longer available`），无 usage。agy ACP 日志显示每次 prompt 对 hydrogen/neon/carbon 都会同时发出两个 Gateway 请求：一个固定为默认 `gemini-4-hydrogen`，另一个为所选 family；argon 同样先发 hydrogen，再发 argon 并以 400 失败。
- 已知限制：四个 Gemini family 并非全部有效（argon 不可用），且 ACP 内部还有一次固定默认模型请求。以上仅为 agy ACP 的直接调用证据，**不是 DSH 端完整真实调用回归**（DSH UI 未点测），也不代表上游模型身份已独立验证。harness 变更日志同步记录。

## 第三轮全插件自检与修复

- PR #63（`09d8a40`）会话控制：主面板回答模式在忙碌结束/功能开关变化后强制刷新；side、rewind、历史 fork 不再被当作子代理；协作方式读取 `modelSelectionLock` 并禁用解释；面板挂载刷新新会话默认；更正“只影响之后新建的会话”的说明。
- PR #64（`3a054b3`）工作台：已下载缓存按当前版本精确匹配，版本变化/下载失败不再复用旧 tgz；`check()` 保留更新与安装的待重启标记；插件事件同时刷新运行概览；`fiberPhase` 纳入健康与部分启用判断；插件管理可按共享 action 打开 GitHub 等 conversation 插件；运行概览过滤 id/title/version 元字段。
- PR #65（`6c5381b`）输入增强：`LocalAsrClient` 启动前检查 `sherpa-onnx-node` 可解析，依赖缺失时状态不再误报 ready、接口返回 503 并给明确提示；`polishModel` 加入退役在线字段；新增真实依赖烟测；重建客户端并更新快捷提问说明。
- PR #66（`c38df8f`）多模型协作：`resolveWorkspace` 读取 `workingDirectory` 与 `session.header.cwd`，命令、工具、评测、面板与存储根统一按会话工作区；`/cascade-list`、`/cascade-show` 改为宿主合法命令名；根客户端只硬注入 slots，connection/remote/remote.models 改可选并支持迟到服务；相对 storageRoot 基于工作区解析；透传 `standaloneGraceMs`；`cascade_eval` 文案按真实 32 例生成。
- PR #67（`267d603`）研发模式：S2/S8/§7 对 confluence_*、repo-map 等不总存在的工具改为条件分支；preset-rd 从缺失的旧 PTC 执行器迁到宿主 0.3.0-rc.3 的 `tool-registry-ptc`，仍保留 512/8 额度；README/DESIGN/DETAIL/自检同步 Workbench 入口与 PTC 说明；新增只读 `rd-suite` 工作台摘要。
- PR #68（`18d24d4`）GitHub 交付：`pr_status`/`merge_pr` 统一接受整数、字符串或 URL 的 PR 目标；共享 readiness（OPEN、非 draft、MERGEABLE、评审已满足、无失败/待定检查）用于 guidance 与合并守卫，未就绪返回 `PR_NOT_READY`；precheck 选中的 remoteName 贯穿 rev-list、fetch、prepare_branch、push 与 open_pr；release 新增 verify 参数并修正不一致提示。
- PR #71（`384eb17`）依赖：用 `pnpm.patchedDependencies` 为 `@deepseek-ai/schemastery@3.19.0` 增加仅 re-export `lib/index.mjs` 默认导出的根 `index.js` 与文件声明，后续 `pnpm install` 自动保留 DSH 加载器所需入口。

## 第三轮验证与限制

- 根 `node scripts/test-all.mjs`：10 组，1210 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。
- 依赖恢复：`pnpm install --force --frozen-lockfile` 从空目录恢复真实的 schemastery 3.19.0 与 sherpa-onnx-node 1.13.8；随后普通 `pnpm install --frozen-lockfile` 保留 patched 入口。语音 worker 用 1 秒静音 WAV 实测返回 `{ok:true}`；未做真人麦克风录音回归。
- 运行时：`plugin_manager list_plugins` 共 284 行、254 active、0 diagnostic；本轮涉及的 input-studio/session-control/github-workflow/github-issue-first-workflow/cascade/workbench/preset-rd/work-pets/context7 行均 active。work-pets 经 `set_bundle` 启用后，Workbench 首页显示 8/8 已启用；实机右栏可见“办公室”像素办公室界面。
- 实机：新会话页（选择研发模式）输入框可见 ✦ 与麦克风按钮；Workbench 运行概览显示 6 个摘要提供方（新增“研发模式”），输入增强卡片不再显示 id/title/version 元字段；输入增强面板显示“本地识别已就绪”；通过插件自身“将当前模式设为默认”保存两次，恢复默认 `structure` 并从当前 profile 的 input-studio 行清除了全部退役字段（含 apiKey），未在对话或日志输出密钥值；`dsh-purge-community` 未改动、未启用。
- 工具级：新 `github_workflow pr_status(pr: 68)`（整数）返回 PR #68 的 MERGED 状态与“不要调用 merge_pr”的 guidance；`cascade_list` 可正常调用。
- 未重启 DSH Desktop：部分已加载的客户端文本（如快捷提问开关说明）在当前窗口仍是旧缓存，构建产物与测试已是新文本，待下次重开应用生效。
- `context7`（4.7.3）插件行 active，但其 Node 子进程 fetch 未走 Windows 系统代理，调用仍会 `fetch failed`；需要在 profile 为 context7-mcp 提供 `HTTPS_PROXY`/`HTTP_PROXY` 与 `NODE_USE_ENV_PROXY=1`（本机代理 127.0.0.1:7890）后重载，本仓库没有写死本机代理地址。
- 应用管理“重启应用”仍受宿主缺少 `dshDesktop.lifecycle.restart` 限制，按钮保持禁用说明；旧密钥虽已从当前 profile 行移除，迁移备份文件仍含旧值，需另行轮换/吊销并清理备份。

## 第二轮交互精简

- PR #53（`ad5074c`）：移除输入框下方 `DockStatus`，不再重复显示引擎/模型/档位、已锁定、新建会话或进程状态；锁定后引擎列表每项只读显示锁图标 +「已锁定」。智能体团队协作改为底部无文字图标按钮，隐藏模型菜单里的宿主同名入口。
- PR #54（`423def6`）：快捷回答不再因输入草稿、光标或 `phase` 变化隐藏；按会话保留最后一次有效列表，后台无会话加载结束后补读当前会话；空草稿点击发送，有草稿仅插入，进入下一轮后收起。

## 第二轮验证

- 根 `node scripts/test-all.mjs`：10 组，1183 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。
- 新引擎包经 `plugin_manager` 换入，`desktop.mjs --check` 7 项哈希通过；harness 核心条目及 5 个链接插件均 active。
- 实机确认：底部 dock 只剩额度/上下文读数与协作图标；打开的引擎菜单中 6 个引擎均显示锁图标和「已锁定」，菜单里没有重复的团队协作项；在空闲会话输入单个字符时快捷回答胶囊保持可见，随后已清除测试输入并切回本会话。
- `dsh-purge-community` 保持未改动、未启用；未纳入本轮处理。

## 上一轮界面修复

- PR #44（`5a87e45`）：重排 Workbench 首页，移除无效“返回对话”，增加统一线性图标、紧凑协作入口与仅在 Workbench 发起导航后出现的“返回工作台”浮层；返回时恢复来源 tab 与滚动位置，普通对话/右栏入口不显示。
- PR #47（`553b25d`）：Workbench 订阅 `plugin-manager/changed` 与 `connection/reset` 自动刷新；管理器合并 bundle rows 与实时插件条目，展示部分启用计数、条目错误与待重启原因；官方与 Workbench 开关双向同步。
- PR #45（`0daa990`）：回答模式可切换时用 pointer，禁用时保留原生 disabled 并由可悬停外层显示原因；回答/输入阶段结束后强制刷新覆盖旧轮询，空闲轮询由 3s 缩短为 1s。
- PR #46（`95fce2e`）：快捷提问在最新回答结束且输入阶段为 plain 时保留，普通草稿/附件/光标移动不再隐藏；刷新按会话保留有效列表，显式空数组清空；有草稿时仅插入，空草稿才发送。
- PR #48（`0423bd9`）：引擎面板增加“已选择 / 已锁定”和显式“锁定当前选择”，服务端 `lock` 写入同一条绑定记录并沿用守卫；锁定后只读显示引擎、模型、推理档位并提供新建会话。新增稳定的 dock 摘要；协作开关与进程/上下文读数在短暂缺数据或失败时保留最近有效状态，进程失败做有限重试。

## 上一轮验证与限制

- 根 `node scripts/test-all.mjs`：10 组，1191 通过 / 6 跳过；`node scripts/check-all.mjs` 通过。
- 用 `plugin_manager remove_bundle` + `install_bundle` 换入新的 `dsh-harness-bundle` 本地 tarball（移除时自动保留配置），再对 workbench / input-studio / session-control 执行 `set_plugin` 重载；`desktop.mjs --check` 7 项哈希通过，harness 6 行均 active。
- 实机窗口观察到新的底部 dock 摘要（引擎/模型/推理档位、“已锁定”“新建会话”）与协作模式状态、快捷提问胶囊正常渲染；未对锁按钮、草稿插入及 Workbench 新首页做逐项实机点击回归（避免打断当前工作会话），这部分由组件/状态测试与构建校验覆盖。
- `dsh-purge-community` 1.8.7 未改动、未启用：profile 配置 `enabled: false`，最近 5 次启动日志均为 `[boot] enabled=false`；因 0.3.0-rc.3 下 `qualified=false / sealed_host=true` 被自检标为未验证，上游 1.8.11 已声明 rc.3 适配，是否升级另议。

以下为切换完成时的历史记录：

## 本机完整切换

`desktop` profile 已从旧六包切到新架构：`dsh-workbench` + 8 个功能插件（`dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-rd-suite`、`dsh-github-workflow`、`@local/dsh-game-sim`、`dsh-work-pets`、`dsh-harness-bundle`）均启用，`dsh-mcp-config` 提供 context7 / playwright / codebase-memory 三行。

- 5 个新 bundle 通过 `plugin_manager.install_bundle` 以 `link:` 装入；旧 `assist-core` 的 proPrompt、style、features、回答模式配置已迁到 `input-studio`、`personalization`、`session-control` 行，旧覆盖已移除。
- 旧 `dsh-assist-suite` 先停用再 `remove_bundle`；`packages/assist-suite`、旧 `assist-v` 历史 bundle 与旧 tgz 已从工作区/仓库删除。
- `dsh-harness-bundle` 用 `packages/harness-engines/scripts/desktop.mjs --apply` 换成本地构建的 6 个资产；当前 profile 使用新目录的 tarball。
- `context7-mcp` 行恢复 active；`playwright-mcp`、`codebase-memory-mcp` 保持停用。
- 数据原位保留并被新包复用：ASR 缓存 `<DSH_HOME>/storages/assist-suite/local-asr/`；回答模式 `<DSH_HOME>/storages/assist-suite/answer-modes/`；画像/规则卡 `<DSH_HOME>/storages/confluence/v1/`；推演历史沿用 game-sim 存储。

## 实机检查与修复

- `plugin_manager list_plugins`：278 行，0 个 error；新插件行与 `context7-mcp` 均 active；旧 assist 行 0。
- `list_bundles`：8 个受管功能插件 + `dsh-mcp-config` 全部 enabled、installed；旧 `dsh-assist-suite` 已不在 profile。
- Workbench：首页显示 8 已启用/8 已安装；输入增强（总览/语音/优化/快捷提问、模型已就绪）、个性化（总览/生效预览/表达质量）、会话控制（当前 preset ptc、Agent 模式、团队协作开启、新会话默认）、研发工作台（2.0.3、107 轮、107 次工具调用）、引擎控制台（6 引擎、18 模型）均在 Desktop 打开检查。
- 实机发现并修复：
  - 多模型协作 `remote.models` 未注入导致模型目录读取失败 → 客户端 inject 加 `connection/remote/remote.models`（PR #26）。
  - 运行概览只显示 Host 的 3 个摘要 → Workbench 客户端提供摘要注册表并合并 Host/客户端摘要（PR #28）。
  - RD 概览在无成员页时显示误导性“成员页面未加载” → 改为“概览、工具与运行状态不受影响”（PR #32）。
  - 应用管理读不到 DSH 运行时版本 → `readRuntimeVersion` 增加 `process.resourcesPath` 回退（PR #32，单测覆盖）。
- **重启 DSH 后已复验**：Workbench 首页显示 `DSH 0.3.0-rc.3` 与 8 已启用/8 已安装；运行概览显示 5 个摘要提供方（协同推演、GitHub 交付、输入增强、个性化、回答模式）；插件管理 8 已安装/0 待更新且全部“已是最新”；运行诊断 8 项正常、无错误；多模型协作模型目录正常列出模型（含 DeepSeek Harness），目标会话可选；协同推演与历史 iframe 正常加载；研发工作台显示新文案与 2.0.3/107 轮；应用管理显示 DSH 运行时 `0.3.0-rc.3`。

## 自动验证（第三轮）

根 `node scripts/test-all.mjs` 通过（10 组，1210 通过 / 6 跳过）；`node scripts/check-all.mjs` 通过：

| 包 | 通过 | 跳过 |
|---|---:|---:|
| workbench | 24 | 0 |
| input-studio | 110 | 0 |
| personalization | 37 | 0 |
| session-control | 88 | 0 |
| rd-suite | 329 | 0 |
| github-workflow | 120 | 0 |
| game-sim | 209 | 1 |
| work-pets | 63 | 0 |
| harness-engines | 218 | 5 |
| mcp-config | 12 | 0 |

## GitHub 仓库与 Release

- 新建公开仓库：`XiaoleC05/dsh-input-studio`、`dsh-personalization`、`dsh-session-control`、`dsh-github-workflow`、`dsh-mcp-config`、`dsh-work-pets`，已通过 subtree 推送包源码到 `main`。
- 仍在使用、保持公开：`dsh-workbench`、`dsh-rd-suite`、`dsh-game-sim`、`dsh-harness-engines` 及上述新仓库。
- 不再使用并转私密：`dsh-assist-suite`、`dsh-rd-mode`。
- `dsh-workbench` Release：`input-studio-v0.1.0`、`personalization-v0.1.0`、`session-control-v0.1.0`、`github-workflow-v0.1.0`、`mcp-config-v0.1.0`，均附带对应 `.tgz` 资产；Workbench 已可解析新包的发布版。

## 仍待或限制

- 应用管理的重启按钮只在 `window.dshDesktop.lifecycle.restart` 存在时可用；当前宿主没暴露该桥，页面会明确禁用，不伪造入口。
- `storages/assist-suite/` 只保留新插件仍在复用的 `local-asr/` 与 `answer-modes/`；旧的 `metrics.json` 与 `audit.json` 已删除。
- 侧栏 presence 仍是各客户端插件各自监听（P2 未做）。
- 新包的独立 GitHub 仓库暂无 tag/Release；集成发布资产仍指向 monorepo 的 `dsh-workbench` Release。
