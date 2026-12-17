# dsh-session-control

统一会话设置入口：在一个主面板里查看工作预设、切换当前会话的回答模式与协作方式、读取/保存新会话默认设置。回答模式的输入框胶囊继续保留。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.2.0 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)（`packages/session-control`） · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 安装与升级

本包在 Workbench 受管目录中（`session-control`）。唯一安装源是 monorepo GitHub Releases：tag `session-control-v0.2.0`，资产 `dsh-session-control-0.2.0.tgz`。在 Workbench 插件管理中检查更新即可从旧版一次性升级到 0.2.0；不保留旧版本。手动安装时在 DSH「插件 → 添加插件」选择 Release 资产，开发时也可选择本目录。

## 功能

- **工作预设**：说明标准与研发两种用法，只读显示当前 agentPreset（列表摘要或 `agentPreset` 投影可读时），并打开研发面板（主面板 key `rd-hub`）。不写入预设。
- **回答模式**：读取/切换当前会话的讨论（`chat`，只读）与执行（`agent`，全部工具）；旧值 `plan` 归一化为 `chat`、`debug` 归一化为 `agent`。复用 `src/client/answer-mode.js` store 与 `/assist-suite/answer-mode` 路由。
- **协作方式**：读取 `agentTeam` 与 `modelSelectionLock` 投影，调用 `ctx.remote.agentTeams.setEnabled(sessionId, enabled)` 切换根会话的单智能体/团队协作；子代理会话与已锁定引擎/模型的会话只读并展示原因。`modelSelectionLock` 投影未加载、缺失或格式异常时按未知处理：禁用协作选项并显示等待/无法确认原因，不调用 `setEnabled`；仅明确加载且未锁定（`modelSelectionLock` 为 `null` 或 selection 为空）才允许操作。原输入框下方协作开关保持不变。
- **新会话默认**：通过 Harness 的 `/harness-settings` RPC `load` / `save-session-defaults` 读取默认模型与默认协作，可在可写且 revision 有效时切换默认协作；保存后仅应用到之后新建的空白根会话一次，已有的、复用的、恢复的与已绑定的会话均不改动。响应不符合预期时保持只读。
- **功能开关**：`answerMode` 与 `grilling` 默认开启；面板底部可翻转并尽量写回 loader 行。新客户端使用 `window.__SESSION_CONTROL_FEATURES__`，不读取 `__ASSIST_SUITE_FEATURES__`。
- **grilling 技能**：提供 `grilling` / `grill-me` 提示词；`skills` 服务不存在时静默跳过。

## 配置

Loader 行 id 为 `session-control`，name 为 `dsh-session-control`：

```yaml
- insert:
    - id: session-control
      name: 'dsh-session-control'
      config:
        features:
          answerMode: true
          grilling: true
        answerMode: {}
```

- `features.answerMode` / `features.grilling`：缺省开启，也接受 `"true"` / `"false"` / `"on"` / `"off"` 字符串；其它旧 features 键忽略。
- `answerMode`：可选段，当前保留，不改变默认存储位置。

## 兼容性与数据位置

- 已在 DSH 0.3.0-rc.3、Node.js 22 上验证。
- 回答模式路由保持 `/assist-suite/answer-mode`，响应体与错误码保持 assist-suite 语义。
- 状态目录保持 `<DSH_HOME>/storages/assist-suite/answer-modes`；文件名为 `sha256(sessionId).json`，内容为 `{ version: 1, sessionId, mode }`。旧文件中的 `plan`/`debug` 只在读取时归一化为 `chat`/`agent`，不批量改写；显式切换时才写入规范值。
- 工具 registry 的全局缓存键保持 `Symbol.for("dsh-assist-suite.answer-mode.registries.v1")`。
- 工具 guard、只读工具白名单、忙碌禁切、父子会话继承和 fail-closed 行为随 `src/answer-mode` 原样迁入。
- 旧 `dsh-assist-suite` 已从本仓库移除，不要重新启用旧包；当前只由本包注册 `grilling` / `grill-me` 技能。若历史 profile 仍有旧包或旧技能行，升级前先移除，避免同名技能按宿主 first-wins 规则互相遮蔽。

## Host 服务

`apply()` 通过 `ctx.provide('answerMode', service)` 可选提供只读服务；宿主没有 `ctx.provide` 或没有消费者时，路由、工具 guard 与功能开关保持原有行为。

```js
const service = ctx.get('answerMode')
if (service !== undefined) {
  const mode = service.effectiveMode(agent) // 'agent' | 'chat'
}
```

- `effectiveMode(agent)` 返回当前会话的 effective answer mode（规范值 `'chat'` 或 `'agent'`），包含父子会话继承与 `features.answerMode` 开关；开关关闭时返回 `agent`。旧存储和服务边界接受的 `plan`/`debug` 在内部归一化。
- 状态损坏或继承关系不可读时抛出 `ModeStateError`（`MODE_STATE_UNAVAILABLE`），消费方必须 fail-closed。
- 服务对象冻结且只暴露 `effectiveMode`，不提供切换或写入状态的能力。harness 在外部引擎打开前与权限回调中读取它：讨论模式（`chat`）或读取失败时以 `HARNESS_ANSWER_MODE_RESTRICTED` 拒绝外部引擎请求并拒绝所有外部权限请求；执行模式（`agent`）保持原有权限预设与引擎行为；无该服务时外部引擎保持原行为。
- 本插件不再注册固定的回答模式系统提示词，也不依赖 `systemPrompt` 服务；讨论模式的只读约束完全由工具 guard、只读工具 registry 与 `tools/execute` 拦截执行。旧版本注入的提示词可能残留在已有会话的历史系统消息中，新会话不再注入；需要干净上下文时请新建会话或压缩。开关关闭时所有会话按执行模式处理。

## 目录

- `index.js` / `src/features.js` / `src/skills.js`：宿主入口、功能开关路由（`/session-control/features`）、技能注册。
- `src/answer-mode/`：迁入的宿主模块（index、policy、registry、store）。
- `src/client/`：三个 ModuleLoader 工厂（features、answer-mode、panel），由 `scripts/build-client.mjs` 合并为 `client.js`。
- `test/`：迁入的 answer-mode 测试，以及宿主插件、兼容性、面板、默认设置和成品 client 的测试。

## 开发与验证

```powershell
node scripts/build-client.mjs
node scripts/check-syntax.mjs
node --test "test/*.test.js"
```

修改 `src/client/` 后运行构建；成品 `client.js` 已包含合并后的模块。

## 限制

- 当前 preset 只读；写入预设由 DSH 的新会话入口负责。
- 没有 `remote.agentTeams` 时协作方式区只读；没有 `agentTeam` 投影时不对状态做猜测；`modelSelectionLock` 未加载或无法确认时协作方式区禁用并等待确认。
- `/harness-settings` 不存在、返回结构不符或 `revision` 无效时，新会话默认区只读并给出原因。
- 面板只显示当前主视图会话；没有 mainView 保留的会话时给出空态说明。
- 旧版本写入的固定回答模式提示词不会从历史会话记录中被批量删除；权限以当前工具 guard 为准。

## 变更与许可

- [CHANGELOG.md](CHANGELOG.md) · [MIT LICENSE](LICENSE)
- 源码与问题跟踪：[XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)；发布流程见 [docs/RELEASE.md](../../docs/RELEASE.md)。
