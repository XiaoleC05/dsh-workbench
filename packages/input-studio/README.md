# dsh-input-studio

输入增强独立插件：本地离线语音输入、转写润色、提示词优化与快捷提问。

## 安装与启用

把 `packages/input-studio` 作为 bundle 安装，或在 profile 的 loader 配置中加入 `cordis.patch.yml` 的 `input-studio` 行。

```yaml
- insert:
    - id: input-studio
      name: 'dsh-input-studio'
      config:
        proPrompt: {}
        features:
          voice: true
          optimize: true
          quickPrompts: true
```

- 行 id 是 `input-studio`；包名是 `dsh-input-studio`。
- `proPrompt` 沿用旧对话助手的同名配置段；`proPrompt.enabled: false` 仍会关闭语音、优化与快捷提问，并在页面上显示为锁定。
- `features` 只认 `voice` / `optimize` / `quickPrompts` 三个布尔值；缺省全部开启。旧行里的其他键被忽略。

## 界面

- 主面板 key `input-studio`：总览、语音、优化、快捷提问四个视图。
- 侧栏入口 `sidebar.panellist` id `input-studio`；Workbench 激活时隐藏，由 Workbench 入口打开主面板。
- 输入框右侧：✦ 优化输入、麦克风语音输入；最新回答下方：快捷提问胶囊。
- 右侧栏页签（可选）：`kind: input-studio`。
- 导航服务：`inputStudioNavigation.open(view)`，`view` 取 `overview` / `voice` / `optimize` / `quickPrompts`。

## 路由

沿用原路径与原鉴权，全部挂在宿主 `webServer` 上：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/pro-prompt/status` | 模型状态、模式、快捷提问、开关与当前会话模型 |
| POST | `/pro-prompt/optimize` | 用当前会话模型优化输入 |
| POST | `/pro-prompt/voice/process` | 本地转写，可选宿主模型润色 |
| POST | `/pro-prompt/voice-settings` | 保存语音设置 |
| POST | `/pro-prompt/default-mode` | 保存默认优化模式 |
| POST | `/pro-prompt/local-asr/prepare` | 显式准备并校验本地模型 |
| GET/HEAD/POST | `/input-studio/features` | 读取/翻转三个功能开关 |

## 数据与缓存

- 默认模型缓存：`<DSH_HOME>/storages/assist-suite/local-asr/models/sensevoice-small-int8`（沿用旧对话助手的位置，不重新下载）。
- `proPrompt.localAsr.modelDirectory` 可指向只读的自定义模型目录；`proPrompt.localAsr.dataDir` 可改托管根目录。
- 状态查询只读，不创建目录、不下载；只有显式 `prepare` 才按固定清单逐文件校验 SHA-256 并在缺失时下载。
- 语音设置和默认模式写回当前 loader 行的 `proPrompt` 段；不会写在线识别字段或旧密钥。

## 开发

```powershell
cd packages/input-studio
node scripts/build-client.mjs        # 由 src/client/features.js 与 src/pro-prompt/client.js 生成 client.js
node scripts/check-syntax.mjs        # 全部 JS 语法检查
node --test "src/pro-prompt/test/*.test.js" "test/*.test.js"
```

更细的配置项、路由约束、Workbench 摘要字段与清理行为见 [docs/DETAIL.md](docs/DETAIL.md)。
