import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { applyCrop } from './deviceCapture.js';

describe('applyCrop', () => {
  it('crops edges without resampling', async () => {
    const src = await sharp({
      create: { width: 100, height: 200, channels: 3, background: { r: 10, g: 20, b: 30 } }
    })
      .png()
      .toBuffer();
    const out = await applyCrop(src, { top: 20, right: 10, bottom: 30, left: 5 });
    const meta = await sharp(out).metadata();
    expect(meta.width).toBe(85);
    expect(meta.height).toBe(150);
  });
});
