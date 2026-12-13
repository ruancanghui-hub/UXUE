/**
 * 从 resources/icon-source.jpg 生成 macOS / Electron 图标与渲染进程启动图。
 * 用法：node scripts/generate-app-icon.mjs
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'resources/icon-source.jpg');
const resources = join(root, 'resources');
const buildDir = join(root, 'build');
const rendererAsset = join(root, 'src/renderer/src/assets/app-icon.png');
const iconset = join(resources, 'icon.iconset');

const SIZES = [
  [16, 'icon_16x16.png'],
  [32, 'diana.k@example.org'],
  [32, 'icon_32x32.png'],
  [64, 'ivan.p@example.net'],
  [128, 'icon_128x128.png'],
  [256, 'wendy.h@example.net'],
  [256, 'icon_256x256.png'],
  [512, 'wendy.h@example.net'],
  [512, 'icon_512x512.png'],
  [1024, 'walt.e@example.net'],
];

await mkdir(resources, { recursive: true });
await mkdir(buildDir, { recursive: true });
await mkdir(dirname(rendererAsset), { recursive: true });
await rm(iconset, { recursive: true, force: true });
await mkdir(iconset, { recursive: true });

const png1024 = join(resources, 'icon.png');
await sharp(source).ensureAlpha().resize(1024, 1024).png().toFile(png1024);
await sharp(source).resize(512, 512).png({ compressionLevel: 9 }).toFile(rendererAsset);

for (const [size, name] of SIZES) {
  await sharp(source).ensureAlpha().resize(size, size).png().toFile(join(iconset, name));
}

const icns = join(resources, 'icon.icns');
execFileSync('iconutil', ['-c', 'icns', iconset, '-o', icns], { stdio: 'inherit' });
await rm(iconset, { recursive: true, force: true });

// electron-builder 默认读 build/；开发态 Dock 也读这里
await sharp(source).ensureAlpha().resize(1024, 1024).png().toFile(join(buildDir, 'icon.png'));
execFileSync('cp', [icns, join(buildDir, 'icon.icns')]);

await writeFile(
  join(resources, 'README.md'),
  `# App 图标

- \`icon-source.jpg\`：原始稿（1024²）
- \`resources/icon.*\` 与 \`build/icon.*\`：Electron / macOS（\`build/\` 给 electron-builder 与 Dock）
- 启动转场：\`src/renderer/src/assets/app-icon.png\`

重新生成：\`node scripts/generate-app-icon.mjs\`
`,
);

console.log('已生成 build/icon.png、build/icon.icns、resources/icon.*、启动图');
