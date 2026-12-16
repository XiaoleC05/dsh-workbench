# 维护与恢复

本文给仓库维护者和自托管用户使用。它只描述本仓库的恢复、备份、发布与排查，不涉及任何用户 profile 的具体内容。

## 工作副本损坏

旧版本曾发生过工作目录被外部脚本覆盖。判断当前副本是否完整，用只读命令核对 Git 元数据、入口、界面产物与清单。

```sh
git rev-parse --is-inside-work-tree
git status --short
git log -1 --oneline
node scripts/check-syntax.mjs
```

第一条应返回 `true`，最后一条应报告所有 JS 文件语法通过。缺 `.git` 或文件不完整时，先把现有目录改名保留为带日期的备份，再从远端重新克隆。不要把早期独立插件目录解包到本仓库内部或覆盖同名路径；0.5.0 只需要本仓库一个安装项。

```sh
git clone https://github.com/XiaoleC05/dsh-assist-suite.git
cd dsh-assist-suite
pnpm install
npm test
npm run check
```

测试通过后才把旧目录移走并让宿主指向新副本。不要为了恢复源码而修改已有用户数据目录；画像、规则卡、模式、统计与模型不属于仓库内容。

## 备份与诊断

- 日常恢复以 GitHub 远端为准；重要节点用 `git bundle create <目标路径> --all` 留存全部引用，再单独保存 bundle 的校验值。
- 发版前确认工作树干净，版本在包清单与代码常量一致。构建客户端后检查差异只含预期生成内容。
- 诊断运行问题时先看运行概览的健康码与最近操作；再看宿主日志里 `assist-*`、`pro-prompt` 前缀。日志与审计按设计不含密钥、画像原文、提示词、转写或音频。
- 桌面端重启桥热修复的备份随布局保存：rc.2 在 `resources/app/lib/.assist-suite-restart-backup`，rc.3 在 `resources/app.asar.assist-suite-restart-backup`。`restore` 先校验原件哈希再回滚；完全退出应用后再运行 `scripts/patch-desktop-restart.mjs`，升级或覆盖安装前也先确认补丁已回滚或重新应用。
- 备份用户数据属于宿主运维：先完全退出应用，再备份对应 profile 与 `<DSH_HOME>/storages`。本仓库脚本不自动清理这些目录。旧 `storages/confluence/v1` 可能含历史记忆或总线的遗留记录，备份时原样保留，不手工挑选未知记录。

## 发布前检查

```sh
npm test
npm run check
npm pack --dry-run
git diff --check
```

安装包应包含宿主入口、合并后的 `client.js`、bundle patch、语言资源、图标、使用文档、许可证与可选桌面补丁。浏览器源码、开发脚本与测试只保存在源码仓库。模型由插件按需准备。

从通过验证的默认分支运行 `npm pack` 生成 `dsh-assist-suite-<version>.tgz`，将其附到同版本的 GitHub Release。确认 Release 可下载后，移除工作区中已被新版本替代的临时包。已发布版本可用于回滚。用户 profile、数据目录和模型缓存随宿主维护。

维护者检查模型下载后再分发时，不要把大权重提交到仓库，也不要改变固定文件哈希去迁就未知镜像。权重与运行时许可参见 [ASR.md](ASR.md)；宿主补丁的上游边界参见 [ARCHITECTURE.md](ARCHITECTURE.md)。
