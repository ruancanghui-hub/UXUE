import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { captureUiMap, listCaptured } from './capture.js';
import { draftUiMap } from './draft.js';
import { ensureUiMapDirs, resolveUiMapPaths } from './paths.js';
import { saveUiMap } from './mapSchema.js';

function rootFromArgs(root?: string): string {
  return resolve(root ?? process.env.UI_MAP_ROOT ?? process.cwd());
}

function textResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }]
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true as const
  };
}

export function createUiMapServer(): McpServer {
  const server = new McpServer({
    name: 'ui-map-mcp',
    version: '0.1.0'
  });

  server.registerTool(
    'ui_map_draft',
    {
      description:
        '扫描源工程常见路由写法，起草 design/ui-map/map.yaml（status=draft，各屏未确认）。不截屏。',
      inputSchema: {
        root: z.string().optional().describe('源工程根目录，默认 cwd 或 UI_MAP_ROOT'),
        baseUrl: z.string().url().optional().describe('覆盖推断的预览 baseUrl')
      }
    },
    async ({ root, baseUrl }) => {
      try {
        const abs = rootFromArgs(root);
        const paths = resolveUiMapPaths(abs);
        await ensureUiMapDirs(paths);
        const map = await draftUiMap(abs, baseUrl);
        await saveUiMap(paths.mapFile, map);
        return textResult({
          ok: true,
          mapFile: paths.mapFile,
          status: map.status,
          groupCount: map.groups.length,
          screenCount: map.groups.reduce((n, g) => n + g.screens.length, 0),
          baseUrl: map.baseUrl,
          next: '编辑 map.yaml，确认后设 status: confirmed，再调用 ui_map_capture'
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'ui_map_capture',
    {
      description:
        '按已确认的 map.yaml 一比一采集屏图、滚动拼接、写 overview.png 与 README。要求预览已在 baseUrl 运行。',
      inputSchema: {
        root: z.string().optional().describe('源工程根目录，默认 cwd 或 UI_MAP_ROOT')
      }
    },
    async ({ root }) => {
      try {
        const abs = rootFromArgs(root);
        const result = await captureUiMap(abs);
        return textResult({ ok: true, ...result });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'ui_map_list',
    {
      description: '列出界面图谱分组、屏与屏图是否已存在。',
      inputSchema: {
        root: z.string().optional().describe('源工程根目录，默认 cwd 或 UI_MAP_ROOT')
      }
    },
    async ({ root }) => {
      try {
        const abs = rootFromArgs(root);
        const { map, paths, screens } = await listCaptured(abs);
        return textResult({
          ok: true,
          status: map.status,
          baseUrl: map.baseUrl,
          mapFile: paths.mapFile,
          overviewFile: paths.overviewFile,
          overviewExists: await readFile(paths.overviewFile)
            .then(() => true)
            .catch(() => false),
          screens
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'ui_map_get_screen',
    {
      description: '按屏 id 返回屏图绝对路径与元数据（只读）。',
      inputSchema: {
        id: z.string().describe('屏 id（map.yaml 里的 screens[].id）'),
        root: z.string().optional().describe('源工程根目录，默认 cwd 或 UI_MAP_ROOT')
      }
    },
    async ({ id, root }) => {
      try {
        const abs = rootFromArgs(root);
        const { screens, map, paths } = await listCaptured(abs);
        const hit = screens.find((s) => s.id === id);
        if (!hit) {
          return errorResult(new Error(`没有屏 id=${id}`));
        }
        if (!hit.exists) {
          return errorResult(new Error(`屏图尚未采集: ${hit.file}`));
        }
        const screen = map.groups.flatMap((g) => g.screens).find((s) => s.id === id);
        return textResult({
          ok: true,
          ...hit,
          relation: screen?.relation,
          path: screen?.path,
          overviewFile: paths.overviewFile
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}

export async function runStdioServer(): Promise<void> {
  const server = createUiMapServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
