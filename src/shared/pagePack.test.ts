import { describe, expect, it } from 'vitest';
import { buildPagePack, parsePagePack, PAGE_PACK_KIND } from './pagePack';
import type { CanvasCard, PageCard, Version } from './project';

function version(id: string, file = `assets/${id}.png`): Version {
  return {
    id,
    file,
    width: 1179,
    height: 2556,
    createdAt: '2026-01-01T00:00:00.000Z',
    origin: 'import',
  };
}

describe('pagePack', () => {
  it('builds pack with relative coords and asset copies', () => {
    const base = version('base');
    const asset = version('asset');
    const page: PageCard = {
      kind: 'page',
      id: 'page-1',
      name: '首页',
      x: 100,
      y: 200,
      width: 480,
      height: 1040,
      base,
      background: '#fff',
      devicePreset: 'iphone',
      exportScale: 3,
      baseSource: 'borrowed',
      baseCardId: null,
      wireframePromptId: null,
      sketchHidden: false,
      exportIncludeBase: false,
    };
    const cards: CanvasCard[] = [
      page,
      {
        kind: 'image',
        id: 'img-1',
        name: '图标',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        versions: [asset],
        currentVersionId: asset.id,
        groupId: null,
      },
      {
        kind: 'ref',
        id: 'ref-1',
        x: 140,
        y: 260,
        width: 48,
        height: 48,
        imageCardId: 'img-1',
        pageId: 'page-1',
        lockedVersionId: null,
      },
      {
        kind: 'decor',
        id: 'decor-1',
        x: 120,
        y: 240,
        width: 80,
        height: 80,
        pageId: 'page-1',
        fill: '#E8E8ED',
        cornerRadius: 12,
      },
    ];
    const built = buildPagePack('page-1', cards);
    expect(built.document.kind).toBe(PAGE_PACK_KIND);
    expect(built.document.page.name).toBe('首页');
    expect(built.document.page.baseImageKey).toBeTruthy();
    expect(built.document.refs[0]).toMatchObject({ x: 40, y: 60, width: 48, height: 48 });
    expect(built.document.decors[0]).toMatchObject({ x: 20, y: 40 });
    expect(built.copies.length).toBeGreaterThanOrEqual(2);
    expect(() => parsePagePack(built.document)).not.toThrow();
  });

  it('rejects path traversal in pack images', () => {
    expect(() =>
      parsePagePack({
        schemaVersion: 1,
        kind: PAGE_PACK_KIND,
        exportedAt: '',
        page: { name: 'x', width: 1, height: 1, background: '#fff', devicePreset: null, exportScale: 2, baseSource: 'own', exportIncludeBase: false, baseImageKey: null },
        images: [{ key: 'a', name: 'a', file: '../secret.png', width: 1, height: 1 }],
        refs: [],
        blocks: [],
        decors: [],
      }),
    ).toThrow(/不合法|assets/);
  });
});
