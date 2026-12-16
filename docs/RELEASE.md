# 发布流程

发布源是 GitHub 仓库 `XiaoleC05/dsh-workbench`。每个插件单独版本、单独 tag、单独 Release 资产。

## 普通插件

```powershell
$pnpm = "path\to\pnpm.mjs"   # 或 PATH 中的 pnpm
foreach ($rel in @("assist-suite","rd-suite","game-sim","work-pets","workbench")) {
  Push-Location "D:\05_Code\dsh-workbench\packages\$rel"
  node $pnpm pack --pack-destination "D:\05_Code\dsh-workbench\.release-assets"
  Pop-Location
}
```

pnpm pack 生成的文件名（如 `dsh-assist-suite-0.6.0.tgz`、`local-dsh-game-sim-0.10.0.tgz`）必须与 `packages/workbench/lib/catalog.js` 的 `assetPrefix` 匹配。

## 引擎套件

引擎的 6 个包需要保持同一版本，发布 `dsh-harness-bundle`、`dsh-harness` 和 4 个 `dsh-harness-engine-*` 共 6 个 `.tgz` 资产。当前打包脚本为 `packages/harness-engines/scripts/desktop.mjs`：先以本地 DSH profile 生成一套压缩包，再把 6 个资产复制到 `.release-assets`。

## 建 Release

`engines-vX.Y.Z` 的 Release 必须包含 6 个引擎资产；其他插件的 Release 包含各自一个资产。tag 前缀固定：`assist-v`、`rd-v`、`game-sim-v`、`work-pets-v`、`engines-v`、`workbench-v`。

## 版本与测试

发版前：更新 package.json 版本与 CHANGELOG，运行 `node scripts/test-all.mjs`，再用 `gh release create <tag> .release-assets/<资产> ...` 从本工作区发布。管理器只认 GitHub Release，不发版就不会有更新提示。

