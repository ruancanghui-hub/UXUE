# 界面图谱 MCP（第一刀）

术语以 [`CONTEXT.md`](../../CONTEXT.md)「源工程界面图谱」为准。ADR：[`0011`](../adr/0011-ui-map-mcp-on-source-repo.md)。

## 范围

- 载体：`web`（默认，可滚动拼接）+ `ios-simulator` / `ios-device` / `android-emulator` / `android-device`（单帧，见 `ui-map-device-carrier.md`）
- 保真：内容区一比一；Web 默认 390×844 @2x；原生可用 `crop` 去壳；禁止缩放
- 交付：`packages/ui-map-mcp` + 图谱技能；产物在源工程 `design/ui-map/`
- 工具：`ui_map_draft` / `ui_map_capture` / `ui_map_list` / `ui_map_get_screen`

## 非目标

原生长滚拼接、写暗夜精灵画布、改业务代码、无清单瞎爬、缩放充高清。

## 验收

`fixture-app`：预览起在 `4177` → 已确认 `map.yaml` → `capture` → 多屏 PNG + 分组总览 + 至少一屏长滚。
