import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import type { CheckPhase, ImportSource, LaunchFlags, MenuCommand, StartupInfo } from '../shared/api';
import { BENCH_HOST, PROJECT_HOST, type BenchManifest, type BenchReport } from '../shared/bench';
import type { AssistantRequest } from '../shared/assistant';
import { safeFileName, type ExportResult, type PageExportPlan } from '../shared/export';
import { buildConfigExport, CONFIG_FILE_NAME, parseConfigExport, type ConfigImportResult } from '../shared/configTransfer';
import type { GenerationConfig, GenerationRequest } from '../shared/generation';
import { MockAssistant, NewApiAssistant, OpenAIAssistant } from './assistant/providers';
import { GenerationQueue } from './generation/GenerationQueue';
import { MockProvider, NewApiProvider, OpenAIProvider, SiliconFlowProvider } from './generation/providers';
import { GenerationSettingsStore, type KeyProvider, type SettingsPatch } from './generation/settingsStore';
import type { PromptSettings } from '../shared/generation';
import type { ProjectFile } from '../shared/project';
import type { PrepareBenchResult, SelfTestResult } from '../shared/workerProtocol';
import { handleAssetProtocol, registerAssetScheme } from './assetProtocol';
import { ImageWorkerClient } from './imageWorkerClient';
import { buildMenu } from './menu';
import { localCrystallizeFromRaw, type CorpusEntryDraft, type CorpusSkillDraft } from '../shared/designCorpus';
import { DesignCorpusStore } from './designCorpusStore';
import { PromptTemplatesStore } from './promptTemplatesStore';
import { ProjectService } from './projectService';

const hasFlag = (flag: string, env: string): boolean =>
  process.argv.includes(flag) || process.env[env] === '1';

const checkPhase = (name: string): CheckPhase | null => {
  const value = process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
  return value === 'write' || value === 'verify' ? value : null;
};
const flags: LaunchFlags = {
  uncapped: hasFlag('--uncapped', 'ANYE_UNCAPPED'),
  autoBench: hasFlag('--auto-bench', 'ANYE_AUTO_BENCH'),
  m1Check: checkPhase('m1-check'),
  m2Check: checkPhase('m2-check'),
  m3Check: checkPhase('m3-check'),
  m4Check: checkPhase('m4-check'),
  m5Check: checkPhase('m5-check'),
  realCheck: ((): LaunchFlags['realCheck'] => {
    const arg = process.argv.find((a) => a === '--real-check' || a.startsWith('--real-check='));
    if (!arg) return false;
    const value = arg.split('=')[1];
    return value === 'assistant' || value === 'image' || value === 'blocks' ? value : 'all';
  })(),
  checkImage: process.argv.find((arg) => arg.startsWith('--check-image='))?.slice('--check-image='.length) ?? null,
};
const checkName = flags.m1Check ? 'm1' : flags.m2Check ? 'm2' : flags.m3Check ? 'm3' : flags.m4Check ? 'm4' : flags.m5Check ? 'm5' : flags.realCheck ? 'real' : null;
const checkPhaseValue = flags.m1Check ?? flags.m2Check ?? flags.m3Check ?? flags.m4Check ?? flags.m5Check ?? (flags.realCheck ? 'write' : null);
/** 自检默认强制本地模拟；真实调用自检按用户设置走 */
const forceMock = checkName !== null && checkName !== 'real';
const selfTestMode = hasFlag('--self-test', 'ANYE_SELF_TEST');
/** 开发用：窗口加载完 1.5 秒后把界面截图存到这个路径并退出 */
const capturePath = process.argv.find((arg) => arg.startsWith('--capture='))?.slice('--capture='.length) ?? null;
const automated = flags.autoBench || checkName !== null || capturePath !== null;

if (flags.uncapped) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}

registerAssetScheme();

const worker = new ImageWorkerClient();
const assetRoots = new Map<string, string>();
const benchDir = (): string => join(app.getPath('userData'), 'bench-project');
const checkRoot = (): string => join(app.getPath('temp'), `anye-${checkName ?? 'm1'}-check`);
let mainWindow: BrowserWindow | null = null;

const sendMenuCommand = (command: MenuCommand): void => {
  mainWindow?.webContents.send('menu:command', command);
};

const generationSettings = new GenerationSettingsStore(app.getPath('userData'));
const promptTemplates = new PromptTemplatesStore(app.getPath('userData'));
const designCorpus = new DesignCorpusStore(app.getPath('userData'));
const openai = new OpenAIProvider(worker, () => generationSettings.getApiKey('openai'));
const siliconflow = new SiliconFlowProvider(worker, () => generationSettings.getApiKey('siliconflow'));
const newapi = new NewApiProvider(
  worker,
  () => generationSettings.getApiKey('newapi'),
  () => generationSettings.config().newapiBaseUrl,
);
const generationQueue = new GenerationQueue(
  worker,
  generationSettings,
  { openai, siliconflow, newapi, mock: new MockProvider(worker) },
  (update) => mainWindow?.webContents.send('gen:update', update),
  forceMock ? 'mock' : null,
);
const assistants = {
  openai: new OpenAIAssistant(worker, () => generationSettings.getApiKey('openai')),
  newapi: new NewApiAssistant(
    worker,
    () => generationSettings.getApiKey('newapi'),
    () => generationSettings.config().newapiBaseUrl,
  ),
  mock: new MockAssistant(),
};

const projects = new ProjectService(
  worker,
  join(app.getPath('userData'), 'recent.json'),
  {
    onCacheReady: (versionId) => mainWindow?.webContents.send('project:cache-ready', versionId),
    onRecentChanged: (recent) => buildMenu(recent, sendMenuCommand),
    onFsChange: (change) => mainWindow?.webContents.send('project:fs-change', change),
  },
  (dir) => assetRoots.set(PROJECT_HOST, dir),
  !automated,
);

app.whenReady().then(async () => {
  if (selfTestMode) {
    await runSelfTest();
    return;
  }

  await mkdir(benchDir(), { recursive: true });
  await generationSettings.load();
  await promptTemplates.load();
  await designCorpus.load();
  assetRoots.set(BENCH_HOST, benchDir());
  if (checkPhaseValue === 'write') await rm(checkRoot(), { recursive: true, force: true });
  if (checkName) await mkdir(join(checkRoot(), '项目'), { recursive: true });

  handleAssetProtocol(assetRoots);
  buildMenu(await projects.readRecent(), sendMenuCommand);
  registerIpc();
  applyMacDockIcon();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  worker.dispose();
  app.quit();
});

/** 开发 / 打包后都能找到的 PNG（Dock 必须用 PNG，icns 在 setIcon 上经常无效） */
function resolveIconPng(): string | undefined {
  const candidates = [
    join(process.resourcesPath, 'icon.png'),
    join(__dirname, '../../build/icon.png'),
    join(__dirname, '../../resources/icon.png'),
    join(app.getAppPath(), 'build', 'icon.png'),
    join(app.getAppPath(), 'resources', 'icon.png'),
  ];
  return candidates.find((path) => existsSync(path));
}

/** macOS 开发态 Dock 默认是 Electron 图标，必须显式 setIcon(PNG) */
function applyMacDockIcon(): void {
  if (process.platform !== 'darwin' || !app.dock) return;
  const png = resolveIconPng();
  if (!png) {
    console.warn('[anye] 找不到 build/icon.png，Dock 图标未替换');
    return;
  }
  const image = nativeImage.createFromPath(png);
  if (image.isEmpty()) {
    console.warn('[anye] Dock 图标读取失败:', png);
    return;
  }
  app.dock.setIcon(image);
}

function createWindow(): void {
  const iconPng = resolveIconPng();
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: '暗夜精灵',
    backgroundColor: '#0a0612',
    ...(iconPng ? { icon: iconPng } : {}),
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      // 自动测试时窗口可能被挡住；被遮挡的窗口会暂停 rAF，测试就会一直等下去
      backgroundThrottling: !automated,
      additionalArguments: [`--anye-flags=${JSON.stringify(flags)}`],
    },
  });
  mainWindow = window;
  // 再建一次，避免部分环境下窗口创建后 Dock 被重置
  applyMacDockIcon();
  window.once('ready-to-show', () => {
    applyMacDockIcon();
    window.show();
  });
  if (automated) {
    window.webContents.on('console-message', ({ level, message }) => console.log(`[renderer:${level}] ${message}`));
  }
  guardCloseUntilFlushed(window);
  if (capturePath) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        await writeFile(capturePath, (await window.webContents.capturePage()).toPNG());
        app.quit();
      }, 1500);
    });
  }
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(join(__dirname, '../renderer/index.html'));
}

/** 关窗前先让渲染进程把还没写盘的改动保存掉，最多等 3 秒 */
function guardCloseUntilFlushed(window: BrowserWindow): void {
  let flushed = false;
  window.on('close', (event) => {
    if (flushed) return;
    event.preventDefault();
    const finish = (): void => {
      if (flushed) return;
      flushed = true;
      clearTimeout(timer);
      ipcMain.removeListener('app:flushed', onFlushed);
      window.close();
    };
    const onFlushed = (flushEvent: Electron.IpcMainEvent): void => {
      if (flushEvent.sender === window.webContents) finish();
    };
    const timer = setTimeout(finish, 3000);
    ipcMain.on('app:flushed', onFlushed);
    window.webContents.send('app:flush');
  });
}

function registerIpc(): void {
  ipcMain.handle('app:startup', async (): Promise<StartupInfo> => ({
    recent: await projects.readRecent(),
    reopen: automated ? null : await projects.findReopen(),
    checkDir: checkName ? join(checkRoot(), '项目') : null,
  }));

  ipcMain.handle('gen:config', () => generationSettings.config());
  ipcMain.handle('gen:update-config', (_event, patch: SettingsPatch) => generationSettings.update(patch));
  ipcMain.handle('gen:set-key', (_event, provider: KeyProvider, key: string | null) => generationSettings.setApiKey(provider, key));
  ipcMain.handle('gen:test', (_event, provider: KeyProvider) => {
    const config = generationSettings.config();
    if (provider === 'siliconflow') {
      return siliconflow.testConnection([config.siliconflowEditModel, config.siliconflowT2iModel]);
    }
    if (provider === 'newapi') return newapi.testConnection(config.newapiModel);
    return openai.testConnection(config.model);
  });
  ipcMain.handle('gen:submit', (_event, request: GenerationRequest) => {
    if (request.projectDir !== projects.currentDir()) throw new Error('只能为当前打开的项目生成');
    if (request.inputs.some((input) => input.file.includes('..') || input.file.startsWith('/'))) {
      throw new Error('输入图路径不合法');
    }
    return generationQueue.submit(request);
  });
  ipcMain.on('gen:cancel', (_event, jobId: string) => generationQueue.cancel(jobId));
  ipcMain.on('gen:cancel-all', () => generationQueue.cancelAll());
  ipcMain.handle('gen:retry-download', (_event, jobId: string) => generationQueue.retryDownload(jobId));
  ipcMain.handle('export:page', async (_event, projectDir: string, plan: PageExportPlan) => {
    if (projectDir !== projects.currentDir()) throw new Error('只能导出当前打开的项目');
    const files = [plan.base?.file, ...plan.layers.map((layer) => layer.file)].filter((f): f is string => !!f);
    if (files.some((file) => file.includes('..') || file.startsWith('/'))) throw new Error('图片路径不合法');
    return worker.request<ExportResult>({ type: 'exportPage', dir: projectDir, folder: `exports/${safeFileName(plan.pageName)}`, plan });
  });
  ipcMain.handle('page:copy-png', async (_event, projectDir: string, plan: PageExportPlan) => {
    if (projectDir !== projects.currentDir()) throw new Error('只能操作当前打开的项目');
    const { copyPagePngToClipboard } = await import('./copyPagePng');
    return copyPagePngToClipboard(worker, projectDir, plan);
  });
  ipcMain.handle('page-pack:import', async (_event, projectDir: string) => {
    if (projectDir !== projects.currentDir()) throw new Error('只能导入到当前打开的项目');
    const { importPagePackSmart } = await import('./pagePackIO');
    return importPagePackSmart(projectDir);
  });
  ipcMain.handle('page-pack:import-path', async (_event, projectDir: string, candidate: string) => {
    if (projectDir !== projects.currentDir()) throw new Error('只能导入到当前打开的项目');
    if (!candidate || candidate.includes('..')) throw new Error('路径不合法');
    const { importPagePackFromPath } = await import('./pagePackIO');
    return importPagePackFromPath(projectDir, candidate);
  });
  ipcMain.handle('dev:sample-lowfi', async () => {
    const result = await worker.request<{ path: string }>({ type: 'sampleLowFi', path: join(benchDir(), 'lowfi-home.png') });
    return result.path;
  });
  ipcMain.handle('assistant:ask', (_event, request: AssistantRequest) => {
    if (request.projectDir !== projects.currentDir()) throw new Error('只能为当前打开的项目提问');
    if (request.images.some((image) => image.file.includes('..') || image.file.startsWith('/'))) throw new Error('图片路径不合法');
    const config = generationSettings.config();
    const provider = forceMock ? 'mock' : config.assistantProvider;
    const model = provider === 'newapi' ? config.newapiAssistantModel : config.assistantModel;
    return assistants[provider].ask(request, model, new AbortController().signal);
  });

  ipcMain.handle('project:choose-new', async () => {
    const result = await dialog.showOpenDialog({
      title: '新建项目',
      message: '选择或新建一个空文件夹，暗夜精灵会把这个项目的全部内容放在里面',
      buttonLabel: '在这里新建项目',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('project:choose-open', async () => {
    const result = await dialog.showOpenDialog({
      title: '打开项目',
      buttonLabel: '打开项目',
      properties: ['openDirectory'],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('project:open', (_event, dir: string) => projects.open(dir));
  ipcMain.handle('project:save', (_event, dir: string, file: ProjectFile) => projects.save(dir, file));
  ipcMain.handle('project:refresh-missing', () => projects.refreshMissing());

  ipcMain.handle('templates:list', () => promptTemplates.list());
  ipcMain.handle('templates:create', (_event, name: string, text: string, settings?: PromptSettings) =>
    promptTemplates.create(name, text, settings),
  );
  ipcMain.handle(
    'templates:update',
    (_event, id: string, patch: Partial<{ name: string; text: string; defaultSettings: PromptSettings }>) =>
      promptTemplates.update(id, patch),
  );
  ipcMain.handle('templates:remove', (_event, id: string) => promptTemplates.remove(id));

  ipcMain.handle('corpus:list', () => designCorpus.snapshot());
  ipcMain.handle('corpus:set-entry-enabled', (_event, id: string, enabled: boolean) => designCorpus.setEntryEnabled(id, enabled));
  ipcMain.handle('corpus:set-skill-enabled', (_event, id: string, enabled: boolean) => designCorpus.setSkillEnabled(id, enabled));
  ipcMain.handle('corpus:settle', (_event, entryIds: string[], skillIds: string[]) => designCorpus.settle(entryIds, skillIds));
  ipcMain.handle('corpus:remove-entry', (_event, id: string) => designCorpus.removeEntry(id));
  ipcMain.handle('corpus:remove-skill', (_event, id: string) => designCorpus.removeSkill(id));
  ipcMain.handle('corpus:enabled-entries', () => designCorpus.snapshot().entries.filter((entry) => entry.enabled));
  ipcMain.handle('corpus:enabled-skills', () => designCorpus.snapshot().skills.filter((skill) => skill.enabled));
  ipcMain.handle('corpus:crystallize', async (_event, raw: string) => {
    const text = String(raw ?? '').trim();
    if (!text) throw new Error('请先粘贴规范原料');
    const config = generationSettings.config();
    const providerId = forceMock ? 'mock' : config.assistantProvider;
    // 与 assistant:ask 一致：NewAPI 必须用 newapiAssistantModel，否则会拿 OpenAI 模型名去打中转而报错
    const model = forceMock ? 'local-mock' : providerId === 'newapi' ? config.newapiAssistantModel : config.assistantModel;
    const request: AssistantRequest = {
      projectDir: '',
      projectName: '设计沉淀',
      message: text.slice(0, 24_000),
      history: [],
      images: [],
      activeTheme: null,
      selectedPrompts: [],
      task: 'crystallizeCorpus',
    };
    let reply: string;
    let entries: CorpusEntryDraft[] = [];
    let skills: CorpusSkillDraft[] = [];
    try {
      const response = await assistants[providerId].ask(request, model, new AbortController().signal);
      entries = response.corpusEntries ?? [];
      skills = response.corpusSkills ?? [];
      reply = response.reply;
      if (entries.length === 0 && skills.length === 0) {
        const fallback = localCrystallizeFromRaw(text);
        entries = fallback.entries;
        skills = fallback.skills;
        reply = `${reply}（模型未抽出结构化结果，已改用本地结晶）`;
      }
    } catch (error) {
      const fallback = localCrystallizeFromRaw(text);
      entries = fallback.entries;
      skills = fallback.skills;
      const reason = error instanceof Error ? error.message : String(error);
      reply = `${fallback.reply} 助手不可用时已本地兜底（${reason}）`;
    }
    const corpus = await designCorpus.addFromDrafts(entries, skills, text);
    return { reply, corpus };
  });

  ipcMain.handle('images:pick', async () => {
    const result = await dialog.showOpenDialog({
      title: '导入图片',
      buttonLabel: '导入',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'tif', 'tiff', 'svg', 'heic'] }],
    });
    return result.canceled ? [] : result.filePaths;
  });
  ipcMain.handle('ui-map:pick', async () => {
    const result = await dialog.showOpenDialog({
      title: '导入界面图谱',
      message: '选择 design/ui-map 文件夹，或源工程根目录',
      buttonLabel: '导入图谱',
      properties: ['openDirectory'],
    });
    const selected = result.filePaths[0];
    if (result.canceled || !selected) return null;
    const { buildUiMapImportPlan, resolveUiMapDir } = await import('./uiMapPlan');
    const uiMapDir = await resolveUiMapDir(selected);
    return buildUiMapImportPlan(uiMapDir);
  });
  ipcMain.handle('config:export', async (): Promise<string | null> => {
    const result = await dialog.showSaveDialog({
      title: '导出模型配置',
      defaultPath: join(app.getPath('documents'), CONFIG_FILE_NAME),
      filters: [{ name: '暗夜精灵配置', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const { settings, keys } = generationSettings.exportSnapshot();
    await writeFile(
      result.filePath,
      JSON.stringify(buildConfigExport(settings, keys, promptTemplates.list(), designCorpus.snapshot()), null, 2),
    );
    return result.filePath;
  });
  ipcMain.handle('config:import', async (): Promise<(ConfigImportResult & { config: GenerationConfig }) | null> => {
    const result = await dialog.showOpenDialog({
      title: '导入模型配置',
      properties: ['openFile'],
      filters: [{ name: '暗夜精灵配置', extensions: ['json'] }],
    });
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      throw new Error('读不了这个文件，或者它不是 JSON');
    }
    const data = parseConfigExport(raw);
    const imported = await generationSettings.importSnapshot(data.settings, data.keys);
    const templateCount = await promptTemplates.importMany(data.templates);
    const corpusCount = await designCorpus.importMany(data.corpus);
    return { config: imported.config, keyCount: imported.keyCount, templateCount, corpusCount };
  });
  ipcMain.handle('clipboard:write', (_event, text: string) => clipboard.writeText(String(text)));
  ipcMain.handle('theme:save-markdown', (_event, name: string, markdown: string) => projects.saveThemeMarkdown(name, markdown));
  ipcMain.handle('docs:list', () => projects.listProjectDocs());
  ipcMain.handle('docs:read', (_event, role: import('../shared/projectDocs').ProjectDocRole) => projects.readProjectDoc(role));
  ipcMain.handle('docs:write', (_event, role: import('../shared/projectDocs').ProjectDocRole, content: string) =>
    projects.writeProjectDoc(role, content),
  );
  ipcMain.handle('images:import', (_event, sources: ImportSource[]) => projects.importImages(sources));

  ipcMain.on('shell:reveal', (_event, path: string) => shell.showItemInFolder(path));

  ipcMain.handle('check:write', async (_event, name: string, content: string) => {
    const file = join(checkRoot(), name.replace(/[^\w.-]/g, '_'));
    await writeFile(file, content);
    return file;
  });
  ipcMain.handle('check:read', async (_event, name: string) =>
    readFile(join(checkRoot(), name.replace(/[^\w.-]/g, '_')), 'utf8').catch(() => null),
  );

  ipcMain.handle('bench:prepare', async (event, count: number): Promise<BenchManifest> => {
    const startedAt = performance.now();
    const result = await worker.request<PrepareBenchResult>(
      { type: 'prepareBench', dir: benchDir(), count },
      (progress) => event.sender.send('bench:progress', progress),
    );
    return {
      images: result.images.map((image) => ({
        key: image.key,
        width: image.width,
        height: image.height,
        originalPath: join(benchDir(), image.original),
      })),
      reused: result.reused,
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  });

  ipcMain.handle('bench:report', async (_event, report: BenchReport): Promise<string> => {
    const file = join(benchDir(), 'bench-report.json');
    await writeFile(file, JSON.stringify(report, null, 2));
    console.log(`[bench] report saved: ${file}`);
    return file;
  });

  ipcMain.on('app:quit', async (event) => {
    if (automated) {
      const image = await event.sender.capturePage();
      const target = checkName
        ? join(checkRoot(), `screenshot-${checkPhaseValue}.png`)
        : join(benchDir(), 'bench-screenshot.png');
      await writeFile(target, image.toPNG());
    }
    app.quit();
  });
}

async function runSelfTest(): Promise<void> {
  const dir = join(app.getPath('temp'), 'anye-selftest');
  try {
    const result = await worker.request<SelfTestResult>({ type: 'selfTest', dir });
    console.log(`[self-test] ok ${JSON.stringify(result)}`);
    worker.dispose();
    app.exit(0);
  } catch (error) {
    console.error('[self-test] failed', error);
    worker.dispose();
    app.exit(1);
  }
}
