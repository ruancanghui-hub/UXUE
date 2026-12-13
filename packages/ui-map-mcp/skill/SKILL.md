---
name: ui-map
description: 在源工程起草并确认界面图谱清单，按 carrier（Web / iOS / Android）一比一采集屏图与总览。Use when capturing app screens for redesign, ui-map, 界面图谱, simulator, or 一比一截图.
---

# 图谱技能

把 Cursor / Codex **当前源工程**里的 APP 界面，采成一比一**屏图**与**图谱总览**。术语见暗夜精灵 `CONTEXT.md`「源工程界面图谱」。

## 何时用

- 需要按信息架构（Tab / 侧栏分组）截齐各界面
- Web 长页要滚动拼接；或从模拟器 / 真机采一比一帧
- 给后续重做 UI / 喂暗夜精灵当底稿

## 流程

1. **选载体**：Web 先起预览；iOS 模拟器保持 Booted；Android `adb devices` 有设备。
2. 调用 **`ui_map_draft`** → `design/ui-map/map.yaml`。
3. **人改清单**：设 `carrier`、`baseUrl` 或 `deepLinkBase` / `bundleId` / `androidPackage`；写清分组与 `relation`；需要时设 `defaults.crop` 裁状态栏。
4. 确认：`status: confirmed`（或每屏 `confirmed: true`）。
5. **`ui_map_capture`** → `screens/*.png` + `overview.png`。
6. **`ui_map_list` / `ui_map_get_screen`** 核对。

真机若不好自动跳转：先手动打开目标屏，再 `UI_MAP_SCREENSHOT_ONLY=1` 采集。

## 硬约束

- 一比一；**禁止缩放重采样**
- Web：默认视口 390×844 @2x；可滚动拼接 + sticky 去重
- 原生：单帧系统截屏；长滚拼接不做；用 `crop` 去壳
- **不写**暗夜精灵画布、**不改**业务源码

## 产物

```
design/ui-map/
  map.yaml
  screens/<id>.png
  overview.png
  README.md
```

## 接入 MCP

```json
{
  "mcpServers": {
    "ui-map": {
      "command": "node",
      "args": ["/绝对路径/packages/ui-map-mcp/dist/cli.js"],
      "env": { "UI_MAP_ROOT": "/绝对路径/源工程根" }
    }
  }
}
```

把本文件拷到源工程 `.cursor/skills/ui-map/SKILL.md`。见 `AGENTS.snippet.md`。
