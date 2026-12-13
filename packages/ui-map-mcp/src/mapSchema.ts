import { readFile, writeFile } from 'node:fs/promises';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';

export const StickyMode = z.enum(['header', 'footer', 'both', 'none']);
export type StickyMode = z.infer<typeof StickyMode>;

export const ViewportSchema = z.object({
  width: z.number().int().positive().default(390),
  height: z.number().int().positive().default(844),
  deviceScaleFactor: z.number().positive().default(2)
});
export type Viewport = z.infer<typeof ViewportSchema>;

export const ScreenSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  path: z.string().min(1),
  relation: z.string().optional(),
  sticky: StickyMode.optional(),
  viewport: ViewportSchema.partial().optional(),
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
  baseUrl: z.string().url(),
  storageState: z.string().optional(),
  defaults: z
    .object({
      viewport: ViewportSchema.default({
        width: 390,
        height: 844,
        deviceScaleFactor: 2
      }),
      sticky: StickyMode.default('header')
    })
    .default({
      viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
      sticky: 'header'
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
  await writeFile(filePath, `# 界面图谱清单 — status=${map.status}\n# draft 时请确认各屏后把 status 改为 confirmed，或把屏的 confirmed: true\n${doc}`, 'utf8');
}

export function listScreens(map: UiMap): Array<Screen & { groupId: string; groupTitle: string }> {
  return map.groups.flatMap((g) =>
    g.screens.map((s) => ({ ...s, groupId: g.id, groupTitle: g.title }))
  );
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
