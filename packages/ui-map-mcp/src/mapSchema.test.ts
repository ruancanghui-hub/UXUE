import { describe, expect, it } from 'vitest';
import {
  assertCaptureReady,
  parseUiMap,
  resolveOpenTarget,
  resolveScreenCrop,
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
    expect(map.carrier).toBe('web');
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

  it('resolves native deep links and crop', () => {
    const map = parseUiMap({
      version: 1,
      carrier: 'ios-simulator',
      deepLinkBase: 'myapp://',
      status: 'confirmed',
      defaults: { crop: { top: 90, right: 0, bottom: 0, left: 0 } },
      groups: [
        {
          id: 'home',
          title: '首页',
          screens: [
            { id: 'home', title: '首页', path: '/home', confirmed: true },
            {
              id: 'full',
              title: '完整',
              path: 'myapp://orders/1',
              confirmed: true,
              crop: { top: 0 }
            }
          ]
        }
      ]
    });
    expect(() => assertCaptureReady(map)).not.toThrow();
    const [home, full] = map.groups[0].screens;
    expect(resolveOpenTarget(map, home)).toBe('myapp://home');
    expect(resolveOpenTarget(map, full)).toBe('myapp://orders/1');
    expect(resolveScreenCrop(map, home).top).toBe(90);
    expect(resolveScreenCrop(map, full).top).toBe(0);
  });

  it('requires baseUrl for web and deep link base for native', () => {
    expect(() =>
      assertCaptureReady(
        parseUiMap({
          version: 1,
          status: 'confirmed',
          groups: [{ id: 'h', title: 'h', screens: [{ id: 'a', title: 'a', path: '/' }] }]
        })
      )
    ).toThrow(/baseUrl/);

    expect(() =>
      assertCaptureReady(
        parseUiMap({
          version: 1,
          carrier: 'android-emulator',
          status: 'confirmed',
          groups: [{ id: 'h', title: 'h', screens: [{ id: 'a', title: 'a', path: '/x' }] }]
        })
      )
    ).toThrow(/deepLinkBase/);
  });
});
