import { readFile, writeFile } from 'node:fs/promises';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';

export const StickyMode = z.enum(['header', 'footer', 'both', 'none']);
export type StickyMode = z.infer<typeof StickyMode>;

/** web=Playwright；ios/android 模拟器或真机用系统截屏工具 */
export const CarrierSchema = z.enum([
  'web',
  'ios-simulator',
  'ios-device',
  'android-emulator',
  'android-device'
]);
export type Carrier = z.infer<typeof CarrierSchema>;

export const ViewportSchema = z.object({
  width: z.number().int().positive().default(390),
  height: z.number().int().positive().default(844),
  deviceScaleFactor: z.number().positive().default(2)
});
export type Viewport = z.infer<typeof ViewportSchema>;

/** 截屏后裁掉系统壳（状态栏等），单位是图上的像素，不做缩放 */
export const CropSchema = z.object({
  top: z.number().int().nonnegative().default(0),
  right: z.number().int().nonnegative().default(0),
  bottom: z.number().int().nonnegative().default(0),
  left: z.number().int().nonnegative().default(0)
});
export type Crop = z.infer<typeof CropSchema>;

export const ScreenSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** Web 为路径；原生可为路径（拼 deepLinkBase）或完整 deep link */
  path: z.string().min(1),
  relation: z.string().optional(),
  sticky: StickyMode.optional(),
  viewport: ViewportSchema.partial().optional(),
  crop: CropSchema.partial().optional(),
  confirmed: z.boolean().default(false)
});
export type Screen = z.infer<typeof ScreenSchema>;

export const GroupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  screens: z.array(ScreenSchema).min(1)
});
export type Group = z.infer<typeof GroupSchema>;

export const UiMapSchema = z.object({
  version: z.literal(1),
  /** Web 预览根 URL；原生也可借用为 deep link 前缀（推荐改用 deepLinkBase） */
  baseUrl: z.string().optional(),
  deepLinkBase: z.string().optional(),
  carrier: CarrierSchema.default('web'),
  /** ios: booted / UDID；android: 序列号或 emulator-5554；默认自动选 */
  device: z.string().optional(),
  /** iOS 可选：先 launch 再 openurl */
  bundleId: z.string().optional(),
  /** Android 可选：adb shell monkey -p <package> */
  androidPackage: z.string().optional(),
  storageState: z.string().optional(),
  defaults: z
    .object({
      viewport: ViewportSchema.default({
        width: 390,
        height: 844,
        deviceScaleFactor: 2
      }),
      sticky: StickyMode.default('header'),
      crop: CropSchema.default({ top: 0, right: 0, bottom: 0, left: 0 })
    })
    .default({
      viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
      sticky: 'header',
      crop: { top: 0, right: 0, bottom: 0, left: 0 }
    }),
  groups: z.array(GroupSchema).default([]),
  status: z.enum(['draft', 'confirmed']).default('draft')
});
export type UiMap = z.infer<typeof UiMapSchema>;

export function parseUiMap(raw: unknown): UiMap {
  return UiMapSchema.parse(raw);
}

export async function loadUiMap(filePath: string): Promise<UiMap> {
  const text = await readFile(filePath, 'utf8');
  return parseUiMap(parseYaml(text));
}

export async function saveUiMap(filePath: string, map: UiMap): Promise<void> {
  const doc = stringifyYaml(map, { lineWidth: 100 });
  await writeFile(
    filePath,
    `# 界面图谱清单 — status=${map.status} carrier=${map.carrier}\n# draft 时请确认各屏后把 status 改为 confirmed，或把屏的 confirmed: true\n${doc}`,
    'utf8'
  );
}

export function listScreens(map: UiMap): Array<Screen & { groupId: string; groupTitle: string }> {
  return map.groups.flatMap((g) =>
    g.screens.map((s) => ({ ...s, groupId: g.id, groupTitle: g.title }))
  );
}

export function isWebCarrier(carrier: Carrier): boolean {
  return carrier === 'web';
}

export function isIosCarrier(carrier: Carrier): boolean {
  return carrier === 'ios-simulator' || carrier === 'ios-device';
}

export function isAndroidCarrier(carrier: Carrier): boolean {
  return carrier === 'android-emulator' || carrier === 'android-device';
}

export function assertCaptureReady(map: UiMap): void {
  if (map.groups.length === 0) {
    throw new Error('图谱清单没有分组/屏，请先 draft 并确认');
  }
  const all = listScreens(map);
  const ready =
    map.status === 'confirmed' || all.every((s) => s.confirmed === true);
  if (!ready) {
    throw new Error(
      '清单尚未确认：把 map.yaml 的 status 设为 confirmed，或给每屏 confirmed: true'
    );
  }
  if (isWebCarrier(map.carrier)) {
    if (!map.baseUrl) throw new Error('Web 载体需要 baseUrl（如 http://127.0.0.1:5173）');
    try {
      // eslint-disable-next-line no-new
      new URL(map.baseUrl);
    } catch {
      throw new Error(`baseUrl 不是合法 URL: ${map.baseUrl}`);
    }
  } else {
    const hasBase = !!(map.deepLinkBase || map.baseUrl);
    const allAbsolute = all.every((s) => /:\/\//.test(s.path));
    if (!hasBase && !allAbsolute) {
      throw new Error(
        '原生载体请设 deepLinkBase（或 baseUrl）为 deep link 前缀，或给每屏写完整 deep link path'
      );
    }
  }
}

export function resolveScreenViewport(map: UiMap, screen: Screen): Viewport {
  return {
    width: screen.viewport?.width ?? map.defaults.viewport.width,
    height: screen.viewport?.height ?? map.defaults.viewport.height,
    deviceScaleFactor:
      screen.viewport?.deviceScaleFactor ?? map.defaults.viewport.deviceScaleFactor
  };
}

export function resolveScreenSticky(map: UiMap, screen: Screen): StickyMode {
  return screen.sticky ?? map.defaults.sticky;
}

export function resolveScreenCrop(map: UiMap, screen: Screen): Crop {
  return {
    top: screen.crop?.top ?? map.defaults.crop.top,
    right: screen.crop?.right ?? map.defaults.crop.right,
    bottom: screen.crop?.bottom ?? map.defaults.crop.bottom,
    left: screen.crop?.left ?? map.defaults.crop.left
  };
}

/** 解析要打开的地址：Web 为 http(s)；原生为 deep link */
export function resolveOpenTarget(map: UiMap, screen: Screen): string {
  if (isWebCarrier(map.carrier)) {
    return new URL(screen.path, map.baseUrl).toString();
  }
  if (/:\/\//.test(screen.path)) return screen.path;
  const base = (map.deepLinkBase ?? map.baseUrl ?? '').replace(/\/$/, '');
  if (!base) {
    throw new Error(`屏 ${screen.id} 的 path 不是完整 deep link，且未设 deepLinkBase`);
  }
  const path = screen.path.replace(/^\//, '');
  // myapp:// + home → myapp://home；myapp://app + home → myapp://app/home
  if (base.endsWith('://')) return `${base}${path}`;
  return `${base}/${path}`;
}
