export const DEFAULT_REPOSITORY = 'XiaoleC05/dsh-workbench'

export const MANAGED_PLUGINS = Object.freeze([
  {
    "id": "assist",
    "bundleName": "dsh-assist-suite",
    "title": "对话助手",
    "description": "离线语音、提示词优化、画像与规则卡、风格预设与回答模式。",
    "panelId": "assist-hub",
    "tagPrefix": "assist-v",
    "assetPrefix": "dsh-assist-suite-"
  },
  {
    "id": "rd",
    "bundleName": "dsh-rd-suite",
    "title": "研发工作台",
    "description": "研发模式、GitHub 工作流、技能与 Context7。",
    "panelId": "rd-hub",
    "tagPrefix": "rd-v",
    "assetPrefix": "dsh-rd-suite-"
  },
  {
    "id": "game-sim",
    "bundleName": "@local/dsh-game-sim",
    "title": "协同推演",
    "description": "多模型提案、串联审查、裁决与回放。",
    "panelId": "cascade",
    "tagPrefix": "game-sim-v",
    "assetPrefix": "local-dsh-game-sim-"
  },
  {
    "id": "work-pets",
    "bundleName": "dsh-work-pets",
    "title": "像素办公室",
    "description": "右侧栏像素动物办公室与会话导航。",
    "panelId": null,
    "rightbar": true,
    "rightbarTabKind": "work-pets-office",
    "tagPrefix": "work-pets-v",
    "assetPrefix": "dsh-work-pets-"
  },
  {
    "id": "engines",
    "bundleName": "dsh-harness-bundle",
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
