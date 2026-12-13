# App 图标

- `icon-source.jpg`：原始稿（1024²）
- `resources/icon.*` 与 `build/icon.*`：Electron / macOS（`build/` 给 electron-builder 与 Dock）
- 启动转场：`src/renderer/src/assets/app-icon.png`

重新生成：`node scripts/generate-app-icon.mjs`
