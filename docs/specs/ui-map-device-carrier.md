# 规格：界面图谱 · 模拟器 / 真机载体

> 接续 ADR-0011。Web 仍是默认；本刀补上 iOS / Android 截屏载体。

## 一句话

`map.yaml` 的 `carrier` 决定采集方式：`web` 用 Playwright（可滚动拼接）；`ios-simulator` / `android-emulator` / 真机用系统截屏 + deep link 开屏。

## carrier

| 值 | 工具 | 开屏 | 长滚拼接 |
|---|---|---|---|
| `web`（默认） | Playwright | `baseUrl` + path | 支持 |
| `ios-simulator` | `xcrun simctl` | `openurl`（可选先 `launch` bundleId） | 否（单帧） |
| `ios-device` | `idevicescreenshot` / `idevice-open` | deep link | 否 |
| `android-emulator` / `android-device` | `adb` | `am start -d`（可选 monkey 启包） | 否 |

## 清单字段

```yaml
carrier: ios-simulator
device: booted          # 或 UDID / adb serial；可省略自动选
deepLinkBase: myapp://
bundleId: com.example.app          # iOS 可选
androidPackage: com.example.app    # Android 可选
defaults:
  crop: { top: 90, right: 0, bottom: 0, left: 0 }  # 裁系统壳，像素，不缩放
```

- `path`：相对 deep link，或完整 `myapp://…`
- 环境变量 `UI_MAP_SCREENSHOT_ONLY=1`：跳过开屏，只截当前画面（真机手导页时用）

## 非目标

原生自动滚动拼接、自动起模拟器、裁刘海智能识别、Windows 载体。
