# 发布流程

发布源是 GitHub 仓库 `XiaoleC05/dsh-workbench`。每个插件单独版本、单独 tag、单独 Release 资产；本轮尚未发布拆分后的新版本。

## 普通插件

```powershell
$pnpm = "path\to\pnpm.mjs"   # 或 PATH 中的 pnpm
foreach ($rel in @("workbench","input-studio","personalization","session-control","rd-suite","github-workflow","game-sim","work-pets","mcp-config")) {
  Push-Location "D:\05_Code\dsh-workbench\packages\$rel"
  node $pnpm pack --pack-destination "D:\05_Code\dsh-workbench\.release-assets"
  Pop-Location
}
```

`pnpm pack` 生成的文件名必须与 `packages/workbench/lib/catalog.js` 的 `assetPrefix` 匹配：

| 模块 | tag 前缀 | 资产前缀 |
|---|---|---|
| 输入增强 | `input-studio-v` | `dsh-input-studio-` |
| 个性化 | `personalization-v` | `dsh-personalization-` |
| 会话控制 | `session-control-v` | `dsh-session-control-` |
| 研发模式 | `rd-v` | `dsh-rd-suite-` |
| GitHub 交付 | `github-workflow-v` | `dsh-github-workflow-` |
| 多模型协作 | `game-sim-v` | `local-dsh-game-sim-` |
| 像素办公室 | `work-pets-v` | `dsh-work-pets-` |
| Workbench | `workbench-v` | `dsh-workbench-` |
| MCP 配置（独立，不进管理器目录） | `mcp-config-v` | `dsh-mcp-config-` |

注意：`game-sim` 的 bundle 名仍是 `@local/dsh-game-sim`，但产品显示名已改为“多模型协作”，面板 id 仍为 `cascade`。

## 引擎套件

引擎的 6 个包需要保持同一版本，发布 `dsh-harness-bundle`、`dsh-harness` 和 4 个 `dsh-harness-engine-*` 共 6 个 `.tgz` 资产。当前打包脚本为 `packages/harness-engines/scripts/desktop.mjs`：先以本地 DSH profile 生成一套压缩包，再把 6 个资产复制到 `.release-assets`。

## 建 Release

- 普通模块：每个 Release 至少包含对应 `.tgz`；管理器按 tag 前缀和资产前缀选择。
- `engines-vX.Y.Z`：Release 必须包含 6 个引擎资产。
- 新包的 Release 创建后，Workbench 才能检查、下载并显示“安装”。

## 版本与测试

发版前：更新 `package.json` 版本与 CHANGELOG，在仓库根目录运行 `pnpm install`（保持 lockfile 同步）、`node scripts/test-all.mjs`、`node scripts/check-all.mjs`，再用 `gh release create <tag> .release-assets/<资产> ...` 从本工作区发布。管理器只认 GitHub Release，不发版就不会有更新或安装提示。
