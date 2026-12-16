# dsh-input-studio

输入增强独立插件：提示词优化与快捷提问。离线语音入口已下线；语音源码与本地模型缓存保留，旧配置仍可读取。

## 安装与启用

把 `packages/input-studio` 作为 bundle 安装，或在 profile 的 loader 配置中加入 `cordis.patch.yml` 的 `input-studio` 行。

```yaml
- insert:
    - id: input-studio
      name: 'dsh-input-studio'
      config:
        proPrompt: {}
        features:
          optimize: true
          quickPrompts: true
```

- 行 id 是 `input-studio`；包名是 `dsh-input-studio`。
- `proPrompt` 沿用旧对话助手的同名配置段；`proPrompt.enabled: false` 仍会关闭优化与快捷提问，并在页面上显示为锁定。
- `features` 只认 `optimize` / `quickPrompts` 两个布尔值；缺省全部开启。已下线的 `voice` 键和其他旧键被忽略并原样保留。

## 界面

- 主面板 key `input-studio`：总览、优化、快捷提问三个视图。
- 侧栏入口 `sidebar.panellist` id `input-studio`；Workbench 激活时隐藏，由 Workbench 入口打开主面板。
- 输入框右侧：✦ 优化输入。
- 每条已完成 Turn 的 closing 正式回答下方：快捷提问胶囊。点击会用引用绑定该条原回答；空草稿先内联确认再发送，已有草稿或附件时只插入、不发送。
- 右侧栏页签（可选）：`kind: input-studio`。
- 导航服务：`inputStudioNavigation.open(view)`，`view` 取 `overview` / `optimize` / `quickPrompts`；旧 `voice` 视图回退 `overview`。

## 路由

沿用原路径与原鉴权，全部挂在宿主 `webServer` 上：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/pro-prompt/status` | 优化模式、快捷提问、开关与当前会话模型（不含语音字段） |
| POST | `/pro-prompt/optimize` | 用当前会话模型优化输入 |
| POST | `/pro-prompt/default-mode` | 保存默认优化模式 |
| GET/HEAD/POST | `/input-studio/features` | 读取/翻转两个功能开关 |

语音路由 `/pro-prompt/voice/process`、`/pro-prompt/voice-settings`、`/pro-prompt/local-asr/prepare` 已不再注册。

## 数据与缓存

- 默认模型缓存位置保持 `<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8`，不会被删除或自动准备；当前宿主不再构造 ASR，也不启动模型探测或下载。
- `proPrompt.localAsr`、`language`、`maxSeconds`、`polish` 等旧语音字段仍被接受但不再生效；保存默认模式时保留这些字段，只清理退役的在线识别字段和旧密钥。
- 默认模式写回当前 loader 行的 `proPrompt` 段；开关写回 `features` 段，无 `configEditor` 时只在本次运行生效。
- 语音实现（`src/pro-prompt/lib/voice.js`、`local-asr.js`、`asr-worker.js`）与 `sherpa-onnx-node` 依赖保留，供以后恢复。

## 开发

```powershell
cd packages/input-studio
node scripts/build-client.mjs        # 由 src/client/features.js 与 src/pro-prompt/client.js 生成 client.js
node scripts/check-syntax.mjs        # 全部 JS 语法检查
node --test "src/pro-prompt/test/*.test.js" "test/*.test.js"
```

更细的配置项、快捷提问状态机、路由约束、Workbench 摘要字段与恢复路径见 [docs/DETAIL.md](docs/DETAIL.md)。