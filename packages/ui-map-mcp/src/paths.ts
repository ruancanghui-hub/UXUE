import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export const UI_MAP_DIR = 'design/ui-map';
export const MAP_FILE = 'map.yaml';
export const OVERVIEW_FILE = 'overview.png';
export const README_FILE = 'README.md';
export const SCREENS_DIR = 'screens';

export type UiMapPaths = {
  root: string;
  uiMapDir: string;
  mapFile: string;
  screensDir: string;
  overviewFile: string;
  readmeFile: string;
};

export function resolveUiMapPaths(root: string): UiMapPaths {
  const uiMapDir = join(root, UI_MAP_DIR);
  return {
    root,
    uiMapDir,
    mapFile: join(uiMapDir, MAP_FILE),
    screensDir: join(uiMapDir, SCREENS_DIR),
    overviewFile: join(uiMapDir, OVERVIEW_FILE),
    readmeFile: join(uiMapDir, README_FILE)
  };
}

export async function ensureUiMapDirs(paths: UiMapPaths): Promise<void> {
  await mkdir(paths.screensDir, { recursive: true });
}
