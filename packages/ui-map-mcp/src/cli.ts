#!/usr/bin/env node
import { resolve } from 'node:path';
import { captureUiMap, listCaptured } from './capture.js';
import { draftUiMap } from './draft.js';
import { ensureUiMapDirs, resolveUiMapPaths } from './paths.js';
import { saveUiMap } from './mapSchema.js';
import { runStdioServer } from './server.js';

function print(data: unknown): void {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

async function once(argv: string[]): Promise<void> {
  const cmd = argv[0];
  const rootIdx = argv.indexOf('--root');
  const root = resolve(rootIdx >= 0 ? argv[rootIdx + 1] : process.cwd());
  const baseIdx = argv.indexOf('--base-url');
  const baseUrl = baseIdx >= 0 ? argv[baseIdx + 1] : undefined;

  if (cmd === 'draft') {
    const paths = resolveUiMapPaths(root);
    await ensureUiMapDirs(paths);
    const map = await draftUiMap(root, baseUrl);
    await saveUiMap(paths.mapFile, map);
    print({ ok: true, mapFile: paths.mapFile, status: map.status, baseUrl: map.baseUrl });
    return;
  }
  if (cmd === 'capture') {
    print({ ok: true, ...(await captureUiMap(root)) });
    return;
  }
  if (cmd === 'list') {
    print({ ok: true, ...(await listCaptured(root)) });
    return;
  }
  throw new Error(`未知命令: ${cmd}（draft|capture|list）`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv[0] === '--once') {
    await once(argv.slice(1));
    return;
  }
  await runStdioServer();
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
