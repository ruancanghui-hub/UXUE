import {
  isBlockCard,
  isDecorCard,
  isImageCard,
  isPageCard,
  isRefCard,
  refDisplayVersion,
  type BlockCard,
  type CanvasCard,
  type DecorCard,
  type PageCard,
  type Version,
} from './project';

export const PAGE_PACK_KIND = 'anye-page-pack';
export const PAGE_PACK_SCHEMA = 1;
export const PAGE_PACK_FILE = 'page-pack.json';

/** 包内一张图（底稿或素材） */
export interface PagePackImage {
  key: string;
  name: string;
  /** 相对页面包根目录，如 assets/xxx.png */
  file: string;
  width: number;
  height: number;
  sourceName?: string;
}

export interface PagePackRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PagePackRef extends PagePackRect {
  imageKey: string;
}

export interface PagePackBlock extends PagePackRect {
  name: string;
  blockType: BlockCard['blockType'];
  group: string | null;
}

export interface PagePackDecor extends PagePackRect {
  fill: string;
  cornerRadius: number;
}

export interface PagePackDocument {
  schemaVersion: typeof PAGE_PACK_SCHEMA;
  kind: typeof PAGE_PACK_KIND;
  exportedAt: string;
  page: {
    name: string;
    width: number;
    height: number;
    background: string;
    devicePreset: string | null;
    exportScale: number;
    baseSource: PageCard['baseSource'];
    exportIncludeBase: boolean;
    /** 底稿在 images 里的 key；无底稿为 null */
    baseImageKey: string | null;
  };
  images: PagePackImage[];
  refs: PagePackRef[];
  blocks: PagePackBlock[];
  decors: PagePackDecor[];
}

/** 导出前：收集要拷的项目内相对路径 */
export interface PagePackBuildResult {
  document: PagePackDocument;
  /** project-relative file → pack-relative file */
  copies: { from: string; to: string }[];
}

function assertProjectRelative(file: string): void {
  if (!file || file.includes('..') || file.startsWith('/') || file.includes('\\')) {
    throw new Error(`图片路径不合法：${file}`);
  }
}

/** 从画布状态打出可携页面包清单（坐标相对页面左上角） */
export function buildPagePack(pageId: string, cards: readonly CanvasCard[]): PagePackBuildResult {
  const page = cards.find((card): card is PageCard => card.id === pageId && isPageCard(card));
  if (!page) throw new Error('找不到页面框');

  const images: PagePackImage[] = [];
  const copies: { from: string; to: string }[] = [];
  const keyByVersion = new Map<string, string>();

  const addVersion = (version: Version, name: string): string => {
    const existing = keyByVersion.get(version.id);
    if (existing) return existing;
    assertProjectRelative(version.file);
    const key = `img-${images.length + 1}`;
    const ext = version.file.includes('.') ? version.file.slice(version.file.lastIndexOf('.')) : '.png';
    const packFile = `assets/${key}${ext}`;
    images.push({
      key,
      name,
      file: packFile,
      width: version.width,
      height: version.height,
      sourceName: version.sourceName,
    });
    copies.push({ from: version.file, to: packFile });
    keyByVersion.set(version.id, key);
    return key;
  };

  let baseImageKey: string | null = null;
  if (page.base) {
    baseImageKey = addVersion(page.base, `${page.name} · 底稿`);
  }

  const byId = new Map(cards.map((card) => [card.id, card]));
  const refs: PagePackRef[] = [];
  for (const card of cards) {
    if (!isRefCard(card) || card.pageId !== page.id) continue;
    const source = byId.get(card.imageCardId);
    if (!source || !isImageCard(source)) continue;
    const version = refDisplayVersion(card, source);
    if (!version) continue;
    const imageKey = addVersion(version, source.name);
    refs.push({
      imageKey,
      x: card.x - page.x,
      y: card.y - page.y,
      width: card.width,
      height: card.height,
    });
  }

  const blocks: PagePackBlock[] = cards
    .filter((card): card is BlockCard => isBlockCard(card) && card.pageId === page.id)
    .map((card) => ({
      name: card.name,
      blockType: card.blockType,
      group: card.group,
      x: card.x - page.x,
      y: card.y - page.y,
      width: card.width,
      height: card.height,
    }));

  const decors: PagePackDecor[] = cards
    .filter((card): card is DecorCard => isDecorCard(card) && card.pageId === page.id)
    .map((card) => ({
      fill: card.fill,
      cornerRadius: card.cornerRadius,
      x: card.x - page.x,
      y: card.y - page.y,
      width: card.width,
      height: card.height,
    }));

  return {
    document: {
      schemaVersion: PAGE_PACK_SCHEMA,
      kind: PAGE_PACK_KIND,
      exportedAt: new Date().toISOString(),
      page: {
        name: page.name,
        width: page.width,
        height: page.height,
        background: page.background,
        devicePreset: page.devicePreset,
        exportScale: page.exportScale,
        baseSource: page.baseSource,
        exportIncludeBase: page.exportIncludeBase,
        baseImageKey,
      },
      images,
      refs,
      blocks,
      decors,
    },
    copies,
  };
}

export function parsePagePack(raw: unknown): PagePackDocument {
  if (!raw || typeof raw !== 'object') throw new Error('页面包无效');
  const doc = raw as PagePackDocument;
  if (doc.kind !== PAGE_PACK_KIND) throw new Error('这不是暗夜精灵页面包（缺 kind）');
  if (doc.schemaVersion !== PAGE_PACK_SCHEMA) throw new Error(`不支持的页面包版本：${String(doc.schemaVersion)}`);
  if (!doc.page?.name || !Array.isArray(doc.images)) throw new Error('页面包内容不完整');
  for (const image of doc.images) {
    assertProjectRelative(image.file);
    if (!image.file.startsWith('assets/')) throw new Error(`页面包图片路径必须在 assets/ 下：${image.file}`);
  }
  return doc;
}

/** 导入后主进程给出的已入库版本（key → Version） */
export type PagePackImportedImages = Record<string, Version>;
