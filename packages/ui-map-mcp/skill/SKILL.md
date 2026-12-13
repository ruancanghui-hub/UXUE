---
name: ui-map
description: 在源工程起草并确认界面图谱清单，启动 Web 预览后调用图谱 MCP 一比一采集屏图与总览。Use when capturing app screens for redesign, ui-map, 界面图谱, or 一比一截图.
---

# 图谱技能

把 Cursor / Codex **当前源工程**里跑着的 Web APP，采成一比一**屏图**与**图谱总览**。术语见暗夜精灵 `CONTEXT.md`「源工程界面图谱」。

## 何时用

- 需要按信息架构（Tab / 侧栏分组）截齐各界面
- 长页要滚动拼接，且内容区像素与预览一致
- 给后续重做 UI / 喂暗夜精灵当底稿

## 流程

1. **确保预览已起**（本 MCP 不替你起进程）。记下 `baseUrl`（如 `http://127.0.0.1:5173`）。
2. 调用 MCP **`ui_map_draft`**（可传 `root`、`baseUrl`）→ 写出 `design/ui-map/map.yaml`，`status: draft`。
3. **人改清单**：删掉无关路由、补深链、写清 `title` / `relation` / 分组；登录态页加 `storageState` 路径。
4. 确认：设 `status: confirmed`，或给每屏 `confirmed: true`。
5. 调用 **`ui_map_capture`** → `screens/*.png` + `overview.png` + `README.md`。
6. 用 **`ui_map_list`** / **`ui_map_get_screen`** 只读核对。

## 硬约束

- 一比一：内容区、锁定逻辑像素、**禁止缩放重采样**
- 默认视口 390×844 @2x；屏级可覆写 `viewport` / `sticky`
- sticky 默认去重（`header`）；特殊页可 `sticky: none`
- **不写**暗夜精灵画布、**不改**业务源码、不做模拟器截屏

## 产物

```
design/ui-map/
  map.yaml
  screens/<id>.png
  overview.png
  README.md
```

## 接入 MCP

源工程 MCP 配置示例（路径按安装位置改）：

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

也可不设 `UI_MAP_ROOT`，在工具参数里每次传 `root`。

把本文件拷到源工程 `.cursor/skills/ui-map/SKILL.md`（Codex 对应 skills 目录同理）。片段说明见包内 `AGENTS.snippet.md`。
