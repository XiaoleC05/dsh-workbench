# dsh-input-studio

快捷提问独立插件。包名 `dsh-input-studio` 与 loader 行 id `input-studio` 暂留，安装识别不变；界面和工作台展示名为“快捷提问”。0.3.0 起已永久删除提示词优化、默认模式与离线语音及相关路由、ASR worker 和依赖，只保留快捷提问。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.3.1 · 源码 [XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)（`packages/input-studio`） · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 安装与启用

本包在 Workbench 受管目录中（`input-studio`）。唯一安装源是 monorepo GitHub Releases：tag `input-studio-v0.3.1`，资产 `dsh-input-studio-0.3.1.tgz`。在 Workbench 的插件管理中检查更新即可从旧版一次性升级到 0.3.1；不保留旧版本。手动安装时从 Release 下载资产，在 DSH「插件 → 添加插件」选择它，或执行 `plugin_manager install_bundle target="file:..."`。开发时也可把 `packages/input-studio` 作为 bundle 链接安装，或在 profile 的 loader 配置中加入 `cordis.patch.yml` 的 `input-studio` 行。

```yaml
- insert:
    - id: input-studio
      name: 'dsh-input-studio'
      config:
        proPrompt:
          quickPrompts: []   # 可选；缺省使用内置 5 条，最多 6 条
        features:
          quickPrompts: true
```

- `proPrompt.quickPrompts`：快捷提问列表，最多 6 条 `{ label, text }`；省略或非法值回退内置 5 条。
- `proPrompt.enabled: false`：不注册快捷提问路由，功能开关显示为锁定关闭；`/input-studio/features` 仍可读。
- 旧 `proPrompt` 字段（`localAsr`、`language`、`maxSeconds`、`polish`、`defaultMode`、`apiKey` 等）与 `features.optimize` / `features.voice` 全部忽略，不读取内容、不写回清理。

## 界面

- 工作台入口与主面板显示“快捷提问”，不再出现“输入增强”或“输入优化”。
- 主面板 key `input-studio`：快捷提问开关 + 已配置的快捷提问列表。
- 侧栏入口 `sidebar.panellist` id `input-studio`；Workbench 激活时隐藏，由 Workbench 入口打开主面板。
- 右侧栏页签（可选）：`kind: input-studio`。
- 每条已完成 Turn 的 closing 正式回答下方显示快捷提问胶囊；点击会用引用绑定该条原回答。空草稿先内联确认再提交，已有草稿或附件时只插入、不提交。
- 快捷提问胶囊使用插件内联的自有共享 Tooltip 显示完整提示词，支持悬停/键盘聚焦与 Escape 关闭；保留原有 `aria-label`、确认与提交逻辑，不再写入原生 `title`。
- 导航服务：`inputStudioNavigation.open('overview')`；旧 `voice` / `optimize` / `quickPrompts` 等视图 id 回退 `overview`。

## 路由

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/input-studio/quick-prompts` | 读取快捷提问列表与版本 |
| GET/HEAD/POST | `/input-studio/features` | 读取/翻转 `quickPrompts` 开关 |

旧 `/pro-prompt/status`、`/pro-prompt/optimize`、`/pro-prompt/default-mode`、`/pro-prompt/voice/process`、`/pro-prompt/voice-settings`、`/pro-prompt/local-asr/prepare` 全部不再注册。

## 提交回执

空草稿点击“引用并发送”后，插件先插入原回答引用与问题，再立即调用 `inputActions.submit()`。`InputActions.submit()` 没有返回值；插件不把调用当作“已发送”，而是继续读取宿主发布的 `InputState`：

- 非 `plain` 阶段：显示“正在提交…”，期间不重复提交。
- 回到 `plain` 且草稿已清空：宿主已接受并提交，显示“已提交，输入框已清空”。
- 回到 `plain` 但草稿仍在：提交被拒绝/失败，显示“未发送，内容已保留，可在输入框重试发送”。

## 数据与依赖

- 本包只依赖 `@deepseek-ai/schemastery`；已删除 `sherpa-onnx-node`、ASR worker、模型读取/下载、提示词优化器与宿主模型调用。
- 不读取、不写入 `<DSH_HOME>/storages/assist-suite/local-asr` 或旧优化数据；旧 profile 字段保持原样。
- 开关写回当前 loader 行的 `features.quickPrompts`，合并时保留已有旧键（如 `features.optimize`、`features.voice`），不会删除或改写用户 profile 里的其他字段。
- 旧语音 `localStorage` 键（`dsh.prompt-studio.voice.*`）仍在激活时清理。

## 开发

```powershell
cd packages/input-studio
node scripts/build-client.mjs        # 由 src/client/features.js 与 src/client/studio.js 生成 client.js
node scripts/check-syntax.mjs        # 全部 JS 语法检查
node --test "test/*.test.js"
```

更细的配置、路由、回执状态机、移除清单与测试见 [docs/DETAIL.md](docs/DETAIL.md)。

## 变更与许可

- [CHANGELOG.md](CHANGELOG.md) · [MIT LICENSE](LICENSE)
- 源码与问题跟踪：[XiaoleC05/dsh-workbench](https://github.com/XiaoleC05/dsh-workbench)；发布流程见仓库 [docs/RELEASE.md](../../docs/RELEASE.md)。
