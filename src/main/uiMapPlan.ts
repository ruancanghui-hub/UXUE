import { access, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  listScreensFromRaw,
  parseUiMapYaml,
  type UiMapImportPlan,
  type UiMapScreenRef,
} from '../shared/uiMap';

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** 用户可能选 design/ui-map，或源工程根，或 design/ */
export async function resolveUiMapDir(selected: string): Promise<string> {
  const info = await stat(selected);
  if (!info.isDirectory()) throw new Error('请选择文件夹');
  if (await exists(join(selected, 'map.yaml'))) return selected;
  if (await exists(join(selected, 'design', 'ui-map', 'map.yaml'))) {
    return join(selected, 'design', 'ui-map');
  }
  if (await exists(join(selected, 'ui-map', 'map.yaml'))) {
    return join(selected, 'ui-map');
  }
  throw new Error('这里没有 map.yaml（请选 design/ui-map 或源工程根目录）');
}

export async function buildUiMapImportPlan(uiMapDir: string): Promise<UiMapImportPlan> {
  const text = await readFile(join(uiMapDir, 'map.yaml'), 'utf8');
  const raw = parseUiMapYaml(text);
  const screens: UiMapScreenRef[] = [];
  const missing: string[] = [];

  for (const screen of listScreensFromRaw(raw)) {
    const file = join(uiMapDir, 'screens', `${screen.id}.png`);
    if (!(await exists(file))) {
      missing.push(screen.id);
      continue;
    }
    screens.push({ ...screen, file });
  }

  if (screens.length === 0) {
    throw new Error(
      missing.length
        ? `没有可用的屏图（缺失：${missing.join(', ')}）`
        : 'map.yaml 里没有带屏图的屏',
    );
  }

  const overviewCandidate = join(uiMapDir, 'overview.png');
  return {
    uiMapDir,
    baseUrl: raw.baseUrl,
    status: raw.status,
    screens,
    overviewFile: (await exists(overviewCandidate)) ? overviewCandidate : null,
    missing,
  };
}
