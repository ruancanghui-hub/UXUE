import { parse as parseYaml } from 'yaml';

export type UiMapScreenRef = {
  id: string;
  title: string;
  path: string;
  relation?: string;
  groupId: string;
  groupTitle: string;
  file: string;
};

export type UiMapImportPlan = {
  uiMapDir: string;
  baseUrl?: string;
  status?: string;
  screens: UiMapScreenRef[];
  overviewFile: string | null;
  missing: string[];
};

export type RawUiMap = {
  version?: number;
  baseUrl?: string;
  status?: string;
  groups?: Array<{
    id?: string;
    title?: string;
    screens?: Array<{
      id?: string;
      title?: string;
      path?: string;
      relation?: string;
    }>;
  }>;
};

export function parseUiMapYaml(text: string): RawUiMap {
  const raw = parseYaml(text) as RawUiMap;
  if (!raw || typeof raw !== 'object') throw new Error('map.yaml 格式不对');
  return raw;
}

export function pageNameForScreen(screen: Pick<UiMapScreenRef, 'title' | 'relation'>): string {
  return screen.relation ? `${screen.title}（${screen.relation}）` : screen.title;
}

/** 按分组列出屏（不含文件是否存在） */
export function listScreensFromRaw(raw: RawUiMap): Array<Omit<UiMapScreenRef, 'file'>> {
  const screens: Array<Omit<UiMapScreenRef, 'file'>> = [];
  for (const group of raw.groups ?? []) {
    const groupId = String(group.id ?? group.title ?? 'group');
    const groupTitle = String(group.title ?? groupId);
    for (const screen of group.screens ?? []) {
      if (!screen?.id) continue;
      screens.push({
        id: String(screen.id),
        title: String(screen.title ?? screen.id),
        path: String(screen.path ?? '/'),
        relation: screen.relation ? String(screen.relation) : undefined,
        groupId,
        groupTitle,
      });
    }
  }
  return screens;
}
