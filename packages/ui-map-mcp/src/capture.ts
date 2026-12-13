import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import sharp from 'sharp';
import { applyCrop, assertDeviceReady, captureDeviceScreen } from './deviceCapture.js';
import {
  assertCaptureReady,
  isWebCarrier,
  listScreens,
  loadUiMap,
  resolveOpenTarget,
  resolveScreenCrop,
  resolveScreenSticky,
  resolveScreenViewport,
  type StickyMode,
  type UiMap,
  type Viewport
} from './mapSchema.js';
import { writeOverview } from './overview.js';
import { ensureUiMapDirs, resolveUiMapPaths, type UiMapPaths } from './paths.js';
import { writeUiMapReadme } from './readme.js';

export type CaptureResult = {
  mapFile: string;
  overviewFile: string;
  carrier: string;
  device?: string;
  screens: Array<{ id: string; file: string; width: number; height: number }>;
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function measureSticky(
  page: Page,
  mode: StickyMode
): Promise<{ header: number; footer: number }> {
  if (mode === 'none') return { header: 0, footer: 0 };
  return page.evaluate((m) => {
    const isSticky = (el: Element) => {
      const s = getComputedStyle(el);
      return s.position === 'sticky' || s.position === 'fixed';
    };
    let header = 0;
    let footer = 0;
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!isSticky(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) continue;
      if ((m === 'header' || m === 'both') && r.top <= 1) {
        header = Math.max(header, Math.round(r.height));
      }
      if ((m === 'footer' || m === 'both') && r.bottom >= window.innerHeight - 1) {
        footer = Math.max(footer, Math.round(r.height));
      }
    }
    return { header, footer };
  }, mode);
}

/** 按视口步进滚动拼接；去掉与 sticky 重叠的重复带；禁止缩放。仅 Web。 */
export async function captureFullPage(
  page: Page,
  viewport: Viewport,
  sticky: StickyMode
): Promise<Buffer> {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });

  const metrics = await page.evaluate(() => {
    const de = document.documentElement;
    return {
      scrollHeight: Math.max(de.scrollHeight, document.body?.scrollHeight ?? 0),
      clientHeight: de.clientHeight
    };
  });

  const { header, footer } = await measureSticky(page, sticky);
  const dpr = viewport.deviceScaleFactor;
  const stepCss = Math.max(1, viewport.height - header - footer);
  const totalCss = metrics.scrollHeight;
  const slices: Buffer[] = [];

  let y = 0;
  let index = 0;
  while (y < totalCss - 0.5) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await sleep(80);
    const shot = await page.screenshot({
      type: 'png',
      scale: 'device',
      animations: 'disabled'
    });

    const meta = await sharp(shot).metadata();
    const w = meta.width ?? Math.round(viewport.width * dpr);
    const h = meta.height ?? Math.round(viewport.height * dpr);
    const headerPx = Math.round(header * dpr);
    const footerPx = Math.round(footer * dpr);

    let top = 0;
    let cropH = h;
    if (index > 0 && headerPx > 0) {
      top = headerPx;
      cropH -= headerPx;
    }
    const remainingCss = totalCss - y;
    if (remainingCss < viewport.height) {
      const keepCss = remainingCss - (index > 0 ? header : 0);
      const keepPx = Math.max(1, Math.round(keepCss * dpr));
      cropH = Math.min(cropH, keepPx);
    } else if (footerPx > 0 && y + viewport.height < totalCss) {
      cropH -= footerPx;
    }

    if (cropH > 0) {
      slices.push(
        await sharp(shot)
          .extract({
            left: 0,
            top,
            width: w,
            height: Math.min(cropH, h - top)
          })
          .png()
          .toBuffer()
      );
    }

    if (remainingCss <= viewport.height) break;
    y += stepCss;
    index += 1;
    if (index > 200) throw new Error('滚动拼接超过 200 步，中止');
  }

  if (slices.length === 0) {
    return page.screenshot({
      type: 'png',
      fullPage: true,
      scale: 'device',
      animations: 'disabled'
    });
  }
  if (slices.length === 1) return slices[0];

  const metas = await Promise.all(slices.map((b) => sharp(b).metadata()));
  const width = Math.max(...metas.map((m) => m.width ?? 0));
  const height = metas.reduce((sum, m) => sum + (m.height ?? 0), 0);
  let top = 0;
  const composites: sharp.OverlayOptions[] = [];
  for (let i = 0; i < slices.length; i++) {
    composites.push({ input: slices[i], top, left: 0 });
    top += metas[i].height ?? 0;
  }
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 255, g: 255, b: 255 }
    }
  })
    .composite(composites)
    .png()
    .toBuffer();
}

async function newPageForViewport(
  browser: Browser,
  map: UiMap,
  root: string,
  viewport: Viewport
): Promise<{ context: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
  const contextOpts: Parameters<Browser['newContext']>[0] = {
    deviceScaleFactor: viewport.deviceScaleFactor,
    viewport: { width: viewport.width, height: viewport.height }
  };
  if (map.storageState) {
    const statePath = join(root, map.storageState);
    if (!(await fileExists(statePath))) {
      throw new Error(`找不到 storageState: ${statePath}`);
    }
    contextOpts.storageState = statePath;
  }
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();
  return { context, page };
}

async function isPagePainted(page: Page): Promise<boolean> {
  const shot = await page.screenshot({ type: 'png', scale: 'device', animations: 'disabled' });
  const { data, info } = await sharp(shot)
    .resize(40, 40, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let nonWhite = 0;
  for (let p = 0; p < data.length; p += info.channels) {
    if (data[p] < 250 || data[p + 1] < 250 || data[p + 2] < 250) nonWhite += 1;
  }
  return nonWhite > 8;
}

async function waitForFlutterPaint(page: Page, url: string, rounds = 24): Promise<boolean> {
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
  await page
    .waitForSelector('flt-glass-pane, flt-scene-host, canvas, flutter-view', {
      timeout: 30_000
    })
    .catch(() => undefined);
  for (let i = 0; i < rounds; i++) {
    await sleep(350);
    if (await isPagePainted(page)) return true;
  }
  return false;
}

async function captureWebScreens(
  root: string,
  map: UiMap,
  paths: UiMapPaths
): Promise<CaptureResult['screens']> {
  if (!map.baseUrl) throw new Error('Web 载体需要 baseUrl');
  const browser = await chromium.launch({ headless: true });
  const screensOut: CaptureResult['screens'] = [];

  try {
    const probeContext = await browser.newContext();
    try {
      const probe = await probeContext.request.get(map.baseUrl, { timeout: 5000 });
      if (!probe.ok()) throw new Error(`HTTP ${probe.status()}`);
    } catch (err) {
      throw new Error(
        `预览未就绪：无法打开 ${map.baseUrl}。请先在源工程启动 Web 预览后再采集。(${err instanceof Error ? err.message : String(err)})`
      );
    } finally {
      await probeContext.close();
    }

    const screens = listScreens(map);
    // 复用同一 page：Flutter Web 子路由冷启动易白屏，先热到主壳再逐屏跳转
    const firstViewport = resolveScreenViewport(map, screens[0]!);
    const { context, page } = await newPageForViewport(browser, map, root, firstViewport);
    try {
      const warmUrl = new URL('#/main/', map.baseUrl).toString();
      await waitForFlutterPaint(page, warmUrl, 20);

      for (const screen of screens) {
        const viewport = resolveScreenViewport(map, screen);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const sticky = resolveScreenSticky(map, screen);
        const crop = resolveScreenCrop(map, screen);
        const url = resolveOpenTarget(map, screen);
        // Flutter Web 等会常驻 websocket，networkidle 永远等不到
        let painted = await waitForFlutterPaint(page, url, 24);
        if (!painted) {
          await waitForFlutterPaint(page, warmUrl, 12);
          painted = await waitForFlutterPaint(page, url, 16);
        }
        let png = await captureFullPage(page, viewport, sticky);
        png = await applyCrop(png, crop);
        const file = join(paths.screensDir, `${screen.id}.png`);
        await sharp(png).png({ compressionLevel: 6 }).toFile(file);
        const meta = await sharp(file).metadata();
        screensOut.push({
          id: screen.id,
          file,
          width: meta.width ?? 0,
          height: meta.height ?? 0
        });
      }
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return screensOut;
}

async function captureNativeScreens(
  map: UiMap,
  paths: UiMapPaths
): Promise<{ screens: CaptureResult['screens']; device?: string }> {
  const ready = await assertDeviceReady(map);
  const screensOut: CaptureResult['screens'] = [];
  const screenshotOnly = process.env.UI_MAP_SCREENSHOT_ONLY === '1';

  for (const screen of listScreens(map)) {
    const target = resolveOpenTarget(map, screen);
    const crop = resolveScreenCrop(map, screen);
    const png = await captureDeviceScreen({
      carrier: map.carrier,
      device: map.device,
      target,
      bundleId: map.bundleId,
      androidPackage: map.androidPackage,
      crop,
      screenshotOnly
    });
    const file = join(paths.screensDir, `${screen.id}.png`);
    await sharp(png).png().toFile(file);
    const meta = await sharp(file).metadata();
    screensOut.push({
      id: screen.id,
      file,
      width: meta.width ?? 0,
      height: meta.height ?? 0
    });
  }
  return { screens: screensOut, device: ready.device };
}

export async function captureUiMap(root: string): Promise<CaptureResult> {
  const paths = resolveUiMapPaths(root);
  if (!(await fileExists(paths.mapFile))) {
    throw new Error(`找不到 ${paths.mapFile}，请先 ui_map_draft`);
  }
  const map = await loadUiMap(paths.mapFile);
  assertCaptureReady(map);
  await ensureUiMapDirs(paths);

  let screensOut: CaptureResult['screens'];
  let device: string | undefined;
  if (isWebCarrier(map.carrier)) {
    screensOut = await captureWebScreens(root, map, paths);
  } else {
    const native = await captureNativeScreens(map, paths);
    screensOut = native.screens;
    device = native.device;
  }

  await writeOverview(map, paths);
  await writeUiMapReadme(map, paths, screensOut);

  return {
    mapFile: paths.mapFile,
    overviewFile: paths.overviewFile,
    carrier: map.carrier,
    device,
    screens: screensOut
  };
}

export async function listCaptured(root: string): Promise<{
  map: UiMap;
  paths: UiMapPaths;
  screens: Array<{
    id: string;
    title: string;
    groupTitle: string;
    file: string;
    exists: boolean;
  }>;
}> {
  const paths = resolveUiMapPaths(root);
  const map = await loadUiMap(paths.mapFile);
  const screens = [];
  for (const s of listScreens(map)) {
    const file = join(paths.screensDir, `${s.id}.png`);
    screens.push({
      id: s.id,
      title: s.title,
      groupTitle: s.groupTitle,
      file,
      exists: await fileExists(file)
    });
  }
  return { map, paths, screens };
}
