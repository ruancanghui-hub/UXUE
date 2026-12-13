import { join } from 'node:path';
import sharp from 'sharp';
import { listScreens, type UiMap } from './mapSchema.js';
import type { UiMapPaths } from './paths.js';

const PAD = 32;
const GAP = 24;
const LABEL_H = 44;
const COL_GAP = 40;
const TITLE_H = 56;
const BG = { r: 248, g: 248, b: 246 };

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function labelSvg(text: string, width: number, height: number, weight = 600): Buffer {
  const fontSize = Math.min(22, Math.max(14, Math.floor(width / Math.max(12, text.length * 0.55))));
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="rgb(${BG.r},${BG.g},${BG.b})"/>
  <text x="0" y="${Math.round(height * 0.68)}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="${fontSize}" font-weight="${weight}" fill="#111">${escapeXml(text)}</text>
</svg>`;
  return Buffer.from(svg);
}

export async function writeOverview(map: UiMap, paths: UiMapPaths): Promise<void> {
  type ColItem = {
    groupTitle: string;
    label: string;
    buffer: Buffer;
    width: number;
    height: number;
  };

  const columns: ColItem[][] = [];
  for (const group of map.groups) {
    const col: ColItem[] = [];
    for (const screen of group.screens) {
      const file = join(paths.screensDir, `${screen.id}.png`);
      const buffer = await sharp(file).png().toBuffer();
      const meta = await sharp(buffer).metadata();
      const label = screen.relation
        ? `${screen.title} · ${screen.relation}`
        : screen.title;
      col.push({
        groupTitle: group.title,
        label,
        buffer,
        width: meta.width ?? 0,
        height: meta.height ?? 0
      });
    }
    if (col.length) columns.push(col);
  }

  if (columns.length === 0) {
    await sharp({
      create: { width: 400, height: 200, channels: 3, background: BG }
    })
      .png()
      .toFile(paths.overviewFile);
    return;
  }

  const colWidths = columns.map((col) => Math.max(...col.map((c) => c.width), 200));
  const colHeights = columns.map((col) => {
    let h = TITLE_H;
    for (const item of col) h += LABEL_H + item.height + GAP;
    return h;
  });

  const width = PAD * 2 + colWidths.reduce((a, b) => a + b, 0) + COL_GAP * (columns.length - 1);
  const height = PAD * 2 + Math.max(...colHeights);

  const composites: sharp.OverlayOptions[] = [];
  let x = PAD;
  for (let ci = 0; ci < columns.length; ci++) {
    const col = columns[ci];
    const cw = colWidths[ci];
    let y = PAD;
    const groupTitle = col[0]?.groupTitle ?? '';
    composites.push({
      input: await sharp(labelSvg(groupTitle, cw, TITLE_H, 700)).png().toBuffer(),
      left: x,
      top: y
    });
    y += TITLE_H;
    for (const item of col) {
      composites.push({
        input: await sharp(labelSvg(item.label, cw, LABEL_H, 500)).png().toBuffer(),
        left: x,
        top: y
      });
      y += LABEL_H;
      composites.push({ input: item.buffer, left: x, top: y });
      y += item.height + GAP;
    }
    x += cw + COL_GAP;
  }

  // 页眉
  const header = labelSvg(`界面图谱 · ${map.baseUrl}`, Math.max(width - PAD * 2, 200), 36, 600);
  const headerBuf = await sharp(header).png().toBuffer();
  const finalH = height + 36 + GAP;
  await sharp({
    create: {
      width,
      height: finalH,
      channels: 3,
      background: BG
    }
  })
    .composite([
      { input: headerBuf, left: PAD, top: 12 },
      ...composites.map((c) => ({
        ...c,
        top: (c.top ?? 0) + 36 + GAP
      }))
    ])
    .png()
    .toFile(paths.overviewFile);

  void listScreens;
}
