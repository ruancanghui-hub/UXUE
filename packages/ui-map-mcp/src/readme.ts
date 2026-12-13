import { writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { listScreens, type UiMap } from './mapSchema.js';
import type { UiMapPaths } from './paths.js';

export async function writeUiMapReadme(
  map: UiMap,
  paths: UiMapPaths,
  screens: Array<{ id: string; file: string; width: number; height: number }>
): Promise<void> {
  const byId = new Map(screens.map((s) => [s.id, s]));
  const lines: string[] = [
    '# 界面图谱',
    '',
    `状态：\`${map.status}\` · baseUrl：\`${map.baseUrl}\``,
    '',
    '一比一屏图按信息架构分组。采集后可用 MCP `ui_map_list` / `ui_map_get_screen` 读取。',
    '',
    '## 总览',
    '',
    '![图谱总览](./overview.png)',
    '',
    '## 分组',
    ''
  ];

  for (const g of map.groups) {
    lines.push(`### ${g.title}`, '');
    for (const s of g.screens) {
      const hit = byId.get(s.id);
      const rel = hit ? relative(paths.uiMapDir, hit.file) : `screens/${s.id}.png`;
      const relLabel = s.relation ? `（${s.relation}）` : '';
      const size = hit ? ` · ${hit.width}×${hit.height}` : '';
      lines.push(`- **${s.title}**${relLabel} — [\`${s.id}\`](./${rel})${size}`);
    }
    lines.push('');
  }

  lines.push(
    '## 清单',
    '',
    '编辑 `map.yaml`：确认后设 `status: confirmed`（或每屏 `confirmed: true`），再跑采集。',
    '',
    '默认视口 390×844 @2x；屏级可覆写 `viewport` / `sticky`。',
    ''
  );

  void listScreens;
  await writeFile(paths.readmeFile, lines.join('\n'), 'utf8');
}
