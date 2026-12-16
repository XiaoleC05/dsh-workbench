# 素材契约

`scripts/build-assets.mjs` 的输出文件、尺寸和 `assets/manifest.json` 格式。客户端只按本文读取素材。

## 像素规则

- 单位是素材像素。客户端整数倍放大，`image-rendering: pixelated`。
- PNG 为 8 位 RGBA 或索引色。背景透明，无抗锯齿，无半透明像素。
- 每个物种调色板不超过 24 色。全部素材原创，禁止复制现有角色或第三方像素图。
- 生成必须确定：同一份源码重复运行，输出逐字节相同。

## 场景

场景 204×160。顶部 36 像素是墙面（窗、公告板、门）。其下两行三列共六个工位，单元 68×62，左上角从 (0,36) 起按阅读顺序排列。

| 工位 id | 单元左上角 | 物种 |
|---|---|---|
| main | (0,36) | capybara |
| sub1 | (68,36) | owl |
| sub2 | (136,36) | beaver |
| sub3 | (0,98) | fox |
| sub4 | (68,98) | frog |
| sub5 | (136,98) | duck |

- `assets/scene-back.png`：204×160，整幅背景。墙、地板、门、窗、公告板、绿植、六把椅子。
- `assets/desk-<main|sub>-<off|on>.png`：68×30，画在动物之上，锚点 (seat.x, seat.y+32)。`off` 是空座，屏幕熄灭。`on` 是有人，屏幕点亮。`main` 款有主工位标记（星标牌）。

## 角色图集

`assets/animals/<species>.png`：192×288。32×32 单元，6 列（帧）、9 行（动作）。动物正面坐姿。精灵左上角在场景中的位置是 (seat.x+18, seat.y+4)。

单元下方 4 行（y 28–31）被桌面盖住。手、道具和主要动作必须画在 y 0–27。

| 行 | 动作 | 帧数 | fps | 循环 | 画面 |
|---|---|---|---|---|---|
| 0 | think | 4 | 3 | 是 | 托腮、转铅笔、头顶思考点 |
| 1 | read | 4 | 4 | 是 | 放大镜扫过书页 |
| 2 | write | 4 | 6 | 是 | 敲键盘、握笔写画 |
| 3 | terminal | 4 | 6 | 是 | 操作命令台、小锤敲击 |
| 4 | net | 4 | 4 | 是 | 举望远镜左右看 |
| 5 | work | 4 | 5 | 是 | 通用：搬箱子、摆弄零件 |
| 6 | wait | 4 | 3 | 是 | 举手或举牌，牌上有感叹号 |
| 7 | cheer | 4 | 6 | 否，停在末帧 | 双臂上举、星光 |
| 8 | fail | 4 | 4 | 否，停在末帧 | 垂头、汗滴 |

帧数允许 3–6，必须写进清单。入场和离场由客户端用位移完成，不画帧。

## 清单

`assets/manifest.json`，坐标全部是场景绝对坐标。

```json
{
  "version": 1,
  "frame": { "width": 32, "height": 32 },
  "scene": {
    "width": 204, "height": 160, "back": "scene-back.png",
    "seats": [
      {
        "id": "main", "role": "main", "species": "capybara",
        "x": 0, "y": 36, "width": 68, "height": 62,
        "sprite": { "x": 18, "y": 40 },
        "desk": { "x": 0, "y": 68, "width": 68, "height": 30,
                  "off": "desk-main-off.png", "on": "desk-main-on.png" }
      }
    ]
  },
  "actions": { "think": { "row": 0, "frames": 4, "fps": 3, "loop": true } },
  "animals": { "capybara": { "sheet": "animals/capybara.png" } }
}
```

`seats` 恰好 6 项，顺序为 main、sub1…sub5。`actions` 含上表 9 个动作。`animals` 含 6 个物种。

## 体积

- `assets/` 总计不超过 450 KB。
- 预览图放 `art/preview/`，不进入 `assets/`。
