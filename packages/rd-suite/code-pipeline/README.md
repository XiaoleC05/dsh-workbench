# code-pipeline（成员目录）

代码修正功能已下线：`code_list_files` / `code_standardize` 工具、写后自动格式化与模块关闭审计都已移除，代码格式交给仓库自带的 oxfmt / prettier / eslint / biome。本目录只保留概览页需要的只读底座。

## 现存文件

| 路径 | 作用 |
| --- | --- |
| `lib/status.js` | 并行读取版本、轮次和变更日志，汇总工具耗时前 5 |
| `lib/roots.js` | 工作区根策略：HTTP 路由只接受已注册工作区 |
| `lib/trust.js` | 识别新版 WebServer 已鉴权的 Peer，兼容旧版 Connection 校验 |

宿主半的路由注册在包根 `index.js`：`GET /dsh-code-pipeline/api/status`，供研发工作台概览页读取。浏览器半的占位在 `client-sources/code-pipeline.js`（无界面，防回归）。

## 验证

```powershell
node --test test/status.test.mjs    # 状态快照与缺省降级
npm test                            # 全部用例
```
