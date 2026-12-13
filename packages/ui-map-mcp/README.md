# @anye-jingling/ui-map-mcp

源工程 **界面图谱** MCP：按 **采集载体**（Web / iOS / Android）一比一采屏图、出总览。供 Cursor / Codex 接入。

## 安装

```bash
cd packages/ui-map-mcp
npm install
npx playwright install chromium   # 仅 Web 需要
npm run build
```

原生额外依赖：

- iOS 模拟器：Xcode `xcrun simctl`
- iOS 真机：`brew install libimobiledevice`（`idevicescreenshot` / `idevice-open`）
- Android：`adb` 在 PATH

## 命令行

```bash
node dist/cli.js --once draft --root /path/to/app --base-url http://127.0.0.1:4177
node dist/cli.js --once capture --root /path/to/app
node dist/cli.js --once list --root /path/to/app
node dist/cli.js   # MCP stdio
```

## map.yaml 载体示例

```yaml
# Web（默认）
carrier: web
baseUrl: http://127.0.0.1:5173

# iOS 模拟器
carrier: ios-simulator
device: booted
deepLinkBase: myapp://
bundleId: com.example.app
defaults:
  crop: { top: 90, right: 0, bottom: 34, left: 0 }

# Android
carrier: android-emulator
deepLinkBase: myapp://
androidPackage: com.example.app
```

`UI_MAP_SCREENSHOT_ONLY=1`：只截当前屏，不执行 openurl / am start。

## Fixture（Web）

```bash
npm run fixture:serve   # 终端 A
npm run build && node dist/cli.js --once capture --root fixture-app
```

## MCP 工具

| 工具 | 作用 |
|------|------|
| `ui_map_draft` | 扫路由起草 `map.yaml` |
| `ui_map_capture` | 按 carrier 采集 + 总览 |
| `ui_map_list` / `ui_map_get_screen` | 只读 |

技能：`skill/SKILL.md`。规格：`docs/specs/ui-map-device-carrier.md`。
