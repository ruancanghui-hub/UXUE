import { describe, expect, it } from 'vitest';
import { defaultRegions, isPageCard, isPromptCard, type Version } from '../../../shared/project';
import { placeUiMapPages, wireframeRelayPages, type DocState } from './operations';

function version(id: string, w: number, h: number): Version {
  return {
    id,
    file: `${id}.png`,
    width: w,
    height: h,
    createdAt: '2026-01-01T00:00:00.000Z',
    origin: 'import',
    sourceName: id,
  };
}

function empty(): DocState {
  return { cards: [], regions: defaultRegions(), activeThemeCardId: null, corpusBindings: { entryIds: [], summaries: {} } };
}

describe('placeUiMapPages', () => {
  it('lays out pages by group columns with borrowed base', () => {
    const { state: next, pageIds } = placeUiMapPages(
      empty(),
      [
        {
          version: version('a', 780, 1688),
          title: '首页',
          groupId: 'home',
          groupTitle: '首页',
        },
        {
          version: version('b', 780, 1688),
          title: '订单列表',
          groupId: 'orders',
          groupTitle: '订单',
        },
        {
          version: version('c', 780, 2600),
          title: '订单详情',
          relation: '订单列表 → 订单详情',
          groupId: 'orders',
          groupTitle: '订单',
        },
      ],
      () => crypto.randomUUID(),
    );
    expect(pageIds).toHaveLength(3);
    const pages = next.cards.filter(isPageCard);
    expect(pages.every((p) => p.baseSource === 'borrowed')).toBe(true);
    expect(pages[2].name).toContain('订单列表 → 订单详情');
    const home = pages.find((p) => p.name === '首页')!;
    const list = pages.find((p) => p.name === '订单列表')!;
    const detail = pages.find((p) => p.name.includes('订单详情'))!;
    expect(list.x).toBe(detail.x);
    expect(detail.y).toBeGreaterThan(list.y);
    expect(list.x).toBeGreaterThan(home.x);
  });

  it('wireframeRelayPages builds a chain per page and skips in-flight', () => {
    const placed = placeUiMapPages(
      empty(),
      [
        {
          version: version('a', 780, 1688),
          title: '首页',
          groupId: 'home',
          groupTitle: '首页',
        },
        {
          version: version('b', 780, 1688),
          title: '订单',
          groupId: 'orders',
          groupTitle: '订单',
        },
      ],
      () => crypto.randomUUID(),
    );
    const first = wireframeRelayPages(placed.state, placed.pageIds, () => crypto.randomUUID());
    expect(first.promptIds).toHaveLength(2);
    expect(first.startedPageIds).toHaveLength(2);
    expect(first.state.cards.filter(isPromptCard).every((p) => p.purpose === 'wireframe')).toBe(true);

    const again = wireframeRelayPages(first.state, placed.pageIds, () => crypto.randomUUID());
    expect(again.promptIds).toHaveLength(0);
    expect(again.skipped).toHaveLength(2);
  });
});
