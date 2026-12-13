# @anye-jingling/ui-map-mcp

源工程 **界面图谱** MCP：一比一采集 Web 预览屏图、滚动拼接、按信息架构出总览。供 Cursor / Codex 接入。

## 安装（本仓开发）

```bash
cd packages/ui-map-mcp
npm install
npx playwright install chromium
npm run build
```

## 命令行

```bash
# 起草清单
node dist/cli.js --once draft --root /path/to/app --base-url http://127.0.0.1:4177

# 采集（需预览已起 + map 已 confirmed）
node dist/cli.js --once capture --root /path/to/app

# 列表
node dist/cli.js --once list --root /path/to/app

# MCP stdio（给 Cursor / Codex）
node dist/cli.js
```

## Fixture 验收

```bash
# 终端 A
npm run fixture:serve

# 终端 B
npm run build
node dist/cli.js --once capture --root fixture-app
```

应得到 `fixture-app/design/ui-map/screens/*.png` 与 `overview.png`（含长滚屏订单详情）。

## MCP 工具

| 工具 | 作用 |
|------|------|
| `ui_map_draft` | 扫路由起草 `map.yaml` |
| `ui_map_capture` | 确认后一比一采集 + 总览 |
| `ui_map_list` | 列出屏与文件 |
| `ui_map_get_screen` | 取单屏路径 |

技能：`skill/SKILL.md`。决策：仓库根 `docs/adr/0011-ui-map-mcp-on-source-repo.md`。
