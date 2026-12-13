import { describe, expect, it } from 'vitest';
import { listScreensFromRaw, pageNameForScreen, parseUiMapYaml } from './uiMap';

const SAMPLE = `
version: 1
baseUrl: http://127.0.0.1:4177
status: confirmed
groups:
  - id: orders
    title: 订单
    screens:
      - id: orders
        title: 订单列表
        path: /orders
      - id: order-detail
        title: 订单详情
        path: /orders/detail
        relation: 订单列表 → 订单详情
`;

describe('uiMap', () => {
  it('parses map.yaml groups and relations', () => {
    const raw = parseUiMapYaml(SAMPLE);
    const screens = listScreensFromRaw(raw);
    expect(screens).toHaveLength(2);
    expect(screens[1]).toMatchObject({
      id: 'order-detail',
      groupTitle: '订单',
      relation: '订单列表 → 订单详情',
    });
    expect(pageNameForScreen(screens[1])).toBe('订单详情（订单列表 → 订单详情）');
  });
});
