# 文档索引

按「先看什么」排序。每份文档一句话用途，`test/doc-index.test.mjs` 保证不漏、不虚。

## 认识这个包

| 文档 | 用途 |
|---|---|
| [README](../README.md) | 定位、安装、场景、配置、结构与路线图：先读这个 |
| [CONTRIBUTING](../CONTRIBUTING.md) | 贡献指南：开发环境、门禁、提交流程与改动约定 |
| [DESIGN](DESIGN.md) | 设计取舍：为什么是一个模式、为什么分级、品牌命名 |
| [DETAIL](DETAIL.md) | 实现明细：模块、路由、面板与数据流 |
| [GUIDE](GUIDE.md) | R&D mode explanation and usage（English plugin detail document） |
| [GUIDE.zh](GUIDE.zh.md) | 研发模式说明与用法（中文插件详情页文档） |
| [REGISTRY](REGISTRY.md) | 能力登记簿：工具 / 技能 / 面板路由（MCP 配置已拆到 dsh-mcp-config） |

## 怎么干活

| 文档 | 用途 |
|---|---|
| [ITERATION](ITERATION.md) | 每轮迭代的固定协议：复盘 → 建单 → 实现 → 验证 → 提交 → 记账 |
| [ITERATIONS](ITERATIONS.md) | 逐轮账本：每轮做了什么、用了哪个技能 |
| [CHECKLIST](CHECKLIST.md) | 十轮一次的横向体检台账 |

## 交付与发布

| 文档 | 用途 |
|---|---|
| [CHANGELOG](CHANGELOG.md) | 开发向变更日志：文件名、函数名、用例数 |
| [SKILL-VERSIONS](SKILL-VERSIONS.md) | 技能版本表（脚本生成） |
| [OVERFLOW](OVERFLOW.md) | 五项体积上限与超限后的行为 |

## 参考与历史

| 文档 | 用途 |
|---|---|
| [REFERENCES](REFERENCES.md) | 外部参考与借鉴来源 |

## 技能内参考

技能正文按需加载的参考文件，都由对应的 `SKILL.md` 引用：

| 技能 | 参考文件 |
|---|---|
| rd-ecosystem | candidates.md（能力候选）、run-code-examples.md（批量调用示例）、subagent-templates.md（子代理简报） |
| rd-spec | spec.md / plan.md / tasks.md（规格三件套模板）、worktree.md（隔离工作区与五个坑） |
| rd-testing | verification-before-completion.md（声称完成前先验证） |
| rd-web | frontend-checklist.md（前端自检）、landing-copy.md（落地页文案）、react-performance.md（Vercel 性能规则）、design-taste.md（设计品味蒸馏） |
