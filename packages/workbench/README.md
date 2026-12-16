# dsh-workbench

自研 DSH 插件的统一入口和管理器。安装后左侧栏只显示「自研插件工作台」，五个自研插件的主面板、开关、版本和更新都从这里进入。

## 功能

- 总览：对话助手、研发工作台、协同推演、像素办公室、引擎与模型。
- 入口：打开各自的主面板；像素办公室仍保留会话右侧栏。
- 版本：显示当前安装版本与 GitHub Release 最新版本。
- 检查更新：逐个对比版本；落后时在该插件卡片后标记并自动下载更新包。
- 一键更新：每张卡片一个；顶部按钮更新全部可更新插件。
- 开关：启用或停用每个自研插件的 bundle。

## 更新来源

管理器只从 GitHub Release 读取更新：`XiaoleC05/dsh-workbench` 上以 `assist-v`、`rd-v`、`game-sim-v`、`work-pets-v`、`engines-v` 开头的 Release，各附对应 `.tgz` 资产。本地工作区仅用于开发。不保留旧版本备份，不提供回退。

## 独立模式

不安装或停用 workbench 时，各插件保持原侧栏入口和独立使用方式。workbench 启用时通过页面事件请求它们收起独立图标，统一由本插件展示入口。

## 安装/验证

在 DSH 的 Plugins 中添加本目录，或通过 `plugin_manager.install_bundle` 指向 `packages/workbench`。运行 `node --test test/*.test.mjs` 验证纯逻辑；安装后的界面与真实 GitHub Release 更新仍需在目标 profile 验证。
