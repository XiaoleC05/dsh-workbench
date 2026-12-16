# 能力登记簿

本文件记录本包当前对外提供的能力，供 `rd-ecosystem` 判断「已有 / 该新增 / 该合并」。
三张表都由脚本核对，改代码不改这里会被测试发现。

## 工具

一个，源码即事实，`node scripts/tool-inventory.mjs --strict` 与文档对账：

| 工具 | 作用 |
|---|---|
| `github_workflow` | 预检 / 建单 / 开分支 / 开 PR / 合 PR / 关单 / 发版 |

## 技能

八个，版本表由 `node scripts/skill-version.mjs --write` 生成，见 [SKILL-VERSIONS.md](SKILL-VERSIONS.md)。
路由表在宪章 §4，`test/skill-routing.test.mjs` 保证「提到的都存在、存在的都被路由」。

## 面板路由

| 路由 | 作用 |
|---|---|
| `/dsh-code-pipeline/api/status` | 版本、轮次与工具耗时，供概览页 |

## MCP 行

| 行 | 服务器 | 状态 |
|---|---|---|
| `context7-mcp` | context7（库文档检索） | 启用 |
| `playwright-mcp` | playwright（真实浏览器） | 默认禁用，按需启用 |
| `codebase-memory-mcp` | codebase-memory（代码图谱） | 默认禁用，按需启用 |

## 维护方式

新增能力时按顺序改三处：源码 → 本文件对应表 → 跑对应的对账脚本。
三处不一致时，`tool-inventory`、`skill-version`、`skill-routing` 三个测试会分别报出来。
