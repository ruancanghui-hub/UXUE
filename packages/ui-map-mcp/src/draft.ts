import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Group, UiMap } from './mapSchema.js';

const IGNORE_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  '.git',
  'out',
  'coverage',
  '.next',
  'design'
]);

async function walkFiles(root: string, dir: string, acc: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name)) continue;
      await walkFiles(root, full, acc);
    } else if (/\.(tsx?|jsx?|vue|html|mjs|cjs)$/.test(e.name)) {
      acc.push(full);
    }
  }
}

type RouteHit = { path: string; title: string; source: string };

function titleFromPath(path: string): string {
  if (path === '/' || path === '') return '首页';
  const last = path.split('/').filter(Boolean).pop() ?? path;
  return last
    .replace(/\[|\]|\(|\)/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function collectRoutesFromText(text: string, source: string): RouteHit[] {
  const hits: RouteHit[] = [];
  const patterns = [
    /path\s*:\s*['"`](\/[^'"`]*)['"`]/g,
    /(?:to|href)\s*=\s*\{?\s*['"`](\/[^'"`]*)['"`]/g,
    /createBrowserRouter\(\s*\[([\s\S]*?)\]\s*\)/g,
    /Route\s+[^>]*path\s*=\s*['"`](\/[^'"`]*)['"`]/g,
    /['"`](\/(?:[a-zA-Z0-9._\-{}\[\]/]*))['"`]\s*:\s*(?:\{|lazy|component|element)/g
  ];

  for (const re of patterns) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const path = m[1];
      if (!path || path.includes('${') || path.includes('*')) continue;
      if (path.length > 120) continue;
      if (/\.(css|js|mjs|ts|tsx|map|png|jpe?g|svg|ico|woff2?)$/i.test(path)) continue;
      hits.push({ path, title: titleFromPath(path), source });
    }
  }

  // Next.js app router: app/orders/page.tsx → /orders
  const appPage = source.match(/(?:^|\/)app(\/.*)\/page\.(?:tsx|jsx|js)$/);
  if (appPage) {
    const seg = appPage[1].replace(/\/\([^)]+\)/g, ''); // drop route groups
    const path = seg === '' ? '/' : seg;
    hits.push({ path, title: titleFromPath(path), source });
  }

  return hits;
}

function guessBaseUrl(root: string, packageJson: string | null): string {
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson) as { scripts?: Record<string, string> };
      const scripts = Object.values(pkg.scripts ?? {}).join('\n');
      const port = scripts.match(/--port\s+(\d+)/)?.[1]
        ?? scripts.match(/PORT=(\d+)/)?.[1]
        ?? scripts.match(/localhost:(\d+)/)?.[1];
      if (port) return `http://127.0.0.1:${port}`;
    } catch {
      /* ignore */
    }
  }
  void root;
  return 'http://127.0.0.1:4177';
}

function groupRoutes(routes: RouteHit[]): Group[] {
  const unique = new Map<string, RouteHit>();
  for (const r of routes) {
    const key = r.path.replace(/\/$/, '') || '/';
    if (!unique.has(key)) unique.set(key, { ...r, path: key === '' ? '/' : key });
  }

  const byPrefix = new Map<string, RouteHit[]>();
  for (const r of unique.values()) {
    const parts = r.path.split('/').filter(Boolean);
    const bucket = parts.length === 0 ? 'home' : parts[0];
    const list = byPrefix.get(bucket) ?? [];
    list.push(r);
    byPrefix.set(bucket, list);
  }

  const groups: Group[] = [];
  for (const [id, list] of byPrefix) {
    list.sort((a, b) => a.path.localeCompare(b.path));
    groups.push({
      id,
      title: id === 'home' ? '首页' : titleFromPath(id),
      screens: list.map((r, i) => ({
        id: `${id}-${i + 1}-${r.path.replace(/\W+/g, '_').replace(/^_|_$/g, '') || 'root'}`,
        title: r.title,
        path: r.path,
        relation: i === 0 ? undefined : `${list[0].title} → ${r.title}`,
        confirmed: false
      }))
    });
  }

  groups.sort((a, b) => a.id.localeCompare(b.id));
  return groups;
}

/** 半自动起草：扫源工程常见路由写法，生成 draft 清单（全部未确认）。 */
export async function draftUiMap(root: string, baseUrl?: string): Promise<UiMap> {
  const files: string[] = [];
  await walkFiles(root, root, files);

  let packageJson: string | null = null;
  try {
    packageJson = await readFile(join(root, 'package.json'), 'utf8');
  } catch {
    packageJson = null;
  }

  const hits: RouteHit[] = [];
  for (const file of files.slice(0, 400)) {
    let text: string;
    try {
      const st = await stat(file);
      if (st.size > 512_000) continue;
      text = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    const rel = relative(root, file);
    hits.push(...collectRoutesFromText(text, rel));
  }

  // HTML 直链
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    try {
      const text = await readFile(file, 'utf8');
      const rel = relative(root, file);
      const hrefRe = /href\s*=\s*['"](\/[^'"]*|[^'"]+\.html)['"]/g;
      let m: RegExpExecArray | null;
      while ((m = hrefRe.exec(text))) {
        let path = m[1];
        if (!path.startsWith('/')) path = '/' + path;
        if (/\.(css|js|mjs|ts|tsx|map|png|jpe?g|svg|ico|woff2?)$/i.test(path)) continue;
        hits.push({ path, title: titleFromPath(path), source: rel });
      }
    } catch {
      /* ignore */
    }
  }

  let groups = groupRoutes(hits);
  if (groups.length === 0) {
    groups = [
      {
        id: 'home',
        title: '首页',
        screens: [
          {
            id: 'home',
            title: '首页',
            path: '/',
            confirmed: false
          }
        ]
      }
    ];
  }

  return {
    version: 1,
    carrier: 'web',
    baseUrl: baseUrl ?? guessBaseUrl(root, packageJson),
    defaults: {
      viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
      sticky: 'header',
      crop: { top: 0, right: 0, bottom: 0, left: 0 }
    },
    groups,
    status: 'draft'
  };
}
