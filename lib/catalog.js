export const DEFAULT_REPOSITORY = 'XiaoleC05/dsh-workbench'

export const MANAGED_PLUGINS = Object.freeze([
  {
    "id": "personalization",
    "bundleName": "dsh-personalization",
    "repository": "XiaoleC05/dsh-personalization",
    "title": "个性化",
    "description": "用户画像、规则卡、风格预设、生效预览与表达质量。",
    "panelId": "personalization",
    "tagPrefix": "personalization-v",
    "assetPrefix": "dsh-personalization-"
  },
  {
    "id": "session-control",
    "bundleName": "dsh-session-control",
    "repository": "XiaoleC05/dsh-session-control",
    "title": "会话控制",
    "description": "工作预设、回答模式、协作方式与新会话默认设置。",
    "panelId": "session-control",
    "tagPrefix": "session-control-v",
    "assetPrefix": "dsh-session-control-"
  },
  {
    "id": "rd",
    "bundleName": "dsh-rd-suite",
    "repository": "XiaoleC05/dsh-rd-suite",
    "title": "研发模式",
    "description": "研发模式、领域技能、只读状态看板与工具耗时统计。",
    "panelId": "rd-hub",
    "tagPrefix": "rd-v",
    "assetPrefix": "dsh-rd-suite-"
  },
  {
    "id": "github-workflow",
    "bundleName": "dsh-github-workflow",
    "repository": "XiaoleC05/dsh-github-workflow",
    "title": "GitHub 交付",
    "description": "仓库预检、Issue、分支、PR、检查、合并与 Release。",
    "panelId": null,
    "action": "conversation",
    "tagPrefix": "github-workflow-v",
    "assetPrefix": "dsh-github-workflow-"
  },
  {
    "id": "skills",
    "bundleName": "@local/dsh-skills-console",
    "repository": "XiaoleC05/dsh-skills",
    "title": "技能库",
    "description": "本地技能的新建、编辑、导入、导出与多来源管理。",
    "panelId": "skills-console",
    "tagPrefix": "skills-v",
    "assetPrefix": "local-dsh-skills-console-"
  },
  {
    "id": "game-sim",
    "bundleName": "@local/dsh-game-sim",
    "repository": "XiaoleC05/dsh-game-sim",
    "title": "多模型协作",
    "description": "同题对比、智能分工、接力复核、协同推演、评测与历史。",
    "panelId": "cascade",
    "tagPrefix": "game-sim-v",
    "assetPrefix": "local-dsh-game-sim-"
  },
  {
    "id": "work-pets",
    "bundleName": "dsh-work-pets",
    "repository": "XiaoleC05/dsh-work-pets",
    "title": "动物办公室",
    "description": "右栏 2.5D 动物办公室、值班台与会话导航。",
    "panelId": null,
    "rightbar": true,
    "rightbarTabKind": "work-pets-office",
    "tagPrefix": "work-pets-v",
    "assetPrefix": "dsh-work-pets-"
  },
  {
    "id": "engines",
    "bundleName": "dsh-harness-bundle",
    "repository": "XiaoleC05/dsh-harness-engines",
    "title": "引擎与模型",
    "description": "按会话选择 DeepSeek、Claude Code、Codex、Pi 与 ACP 引擎。",
    "panelId": "harness-engines",
    "memberPackages": [
      "dsh-harness",
      "dsh-harness-engine-acp",
      "dsh-harness-engine-claude",
      "dsh-harness-engine-codex",
      "dsh-harness-engine-pi"
    ],
    "tagPrefix": "engines-v",
    "assetPrefix": "dsh-harness-bundle-"
  }
])
