import { describe, expect, it } from 'vitest';
import {
  assertCaptureReady,
  parseUiMap,
  resolveScreenSticky,
  resolveScreenViewport
} from './mapSchema.js';

describe('mapSchema', () => {
  it('parses defaults and rejects unconfirmed capture', () => {
    const map = parseUiMap({
      version: 1,
      baseUrl: 'http://127.0.0.1:4177',
      groups: [
        {
          id: 'home',
          title: '首页',
          screens: [{ id: 'home', title: '首页', path: '/', confirmed: false }]
        }
      ]
    });
    expect(map.defaults.viewport.width).toBe(390);
    expect(map.status).toBe('draft');
    expect(() => assertCaptureReady(map)).toThrow(/尚未确认/);
  });

  it('allows capture when status confirmed', () => {
    const map = parseUiMap({
      version: 1,
      baseUrl: 'http://127.0.0.1:4177',
      status: 'confirmed',
      groups: [
        {
          id: 'home',
          title: '首页',
          screens: [
            {
              id: 'home',
              title: '首页',
              path: '/',
              viewport: { width: 400 },
              sticky: 'none'
            }
          ]
        }
      ]
    });
    expect(() => assertCaptureReady(map)).not.toThrow();
    const screen = map.groups[0].screens[0];
    expect(resolveScreenViewport(map, screen).width).toBe(400);
    expect(resolveScreenSticky(map, screen)).toBe('none');
  });
});
