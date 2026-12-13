import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { ImportSource, MenuCommand, ProjectFsChange, StartupInfo } from '../../shared/api';
import { PROJECT_HOST } from '../../shared/bench';
import { planPageExport, type ExportResult } from '../../shared/export';
import type { GenerationConfig, PromptSettings } from '../../shared/generation';
import {
  appendSettledSpecSection,
  bindCorpusEntries,
  buildRefinePromptText,
  CORPUS_SCORE_PROMOTE_MIN,
  resolveRefineWorkflow,
} from '../../shared/designCorpus';
import { isImageCard, isPageCard, type ImageCard, type PageCard, type RegionId } from '../../shared/project';
import { isTyping, type CanvasEngine, type EngineStatus } from './canvas/CanvasEngine';
import { AssistantPanel } from './components/AssistantPanel';
import { CanvasView } from './components/CanvasView';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { Inspector, type InspectorHandle } from './components/Inspector';
import { CorpusPanel } from './components/CorpusPanel';
import { DocsPanel } from './components/DocsPanel';
import { LayersPanel } from './components/LayersPanel';
import { Minimap } from './components/Minimap';
import { PerfPanel } from './components/PerfPanel';
import { ProjectTopBar } from './components/ProjectTopBar';
import { QueuePanel } from './components/QueuePanel';
import { SettingsDialog } from './components/SettingsDialog';
import { StyleFromRefDialog } from './components/StyleFromRefDialog';
import { Welcome } from './components/Welcome';
import {
  addBlock,
  addCards,
  addVersions,
  createPromptCard,
  createStyleFromRefPrompt,
  createCorpusRefinePrompt,
  createWireframePrompt,
  corpusRefineFromPage,
  corpusRefinePromptOf,
  duplicatePage,
  placePagePack,
  fitIntoPage,
  newPageFromImageCard,
  setCorpusBindings,
  setPageBaseFromCard,
  setStyleBenchmark,
  updateSketchText,
  wireframeFromPage,
  wireframeRelayPages,
  layoutNewCards,
  newPageCard,
  placeIntoPage,
  placeUiMapPages,
  setPagePreset,
  updatePage,
  movePromptInput,
  removePromptInput,
  renameCard,
  setActiveTheme,
  setCurrentVersion,
  setRefLockedVersion,
  nudgeSiblingOrder,
  setPageStackOrder,
  resizeRefLogical,
  updateBlock,
  updateDecor,
  updatePrompt,
  updateTheme,
} from './document/operations';
import { designSpecImagePromptFallback, designSpecSummarizeMessage } from '../../shared/projectDocs';
import { AssistantSession } from './project/AssistantSession';
import { GenerationTracker, type TrackedJob } from './project/GenerationTracker';
import { useCommittedDoc, useSelectionIds } from './project/hooks';
import { describeImportErrors, pickImageSources, sourcesFromFiles } from './project/importing';
import { runM1Check } from './project/m1Check';
import { runM2Check } from './project/m2Check';
import { runM3Check } from './project/m3Check';
import { runM4Check } from './project/m4Check';
import { runM5Check } from './project/m5Check';
import { runRealCheck } from './project/realCheck';
import { startSketchWireframe } from './project/sketch';
import { targetThemeId, themeMarkdownFor } from './project/themeMarkdown';
import { ProjectSession, type SaveState } from './project/ProjectSession';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

const TOAST_MS = { info: 1600, error: 7000 };

const PALETTE_COMMANDS: PaletteCommand[] = [
  { id: 'newProject', label: '新建项目…', hint: '⌘N' },
  { id: 'openProject', label: '打开项目…', hint: '⌘O' },
  { id: 'importImages', label: '导入图片…', hint: '⌘⇧K' },
  { id: 'importUiMap', label: '导入界面图谱…', hint: '⌘⇧U' },
  { id: 'undo', label: '撤销', hint: '⌘Z' },
  { id: 'redo', label: '重做', hint: '⌘⇧Z' },
  { id: 'generate', label: '生成', hint: '⌘↩' },
  { id: 'toggleAssistant', label: '助手', hint: '⌘J' },
  { id: 'openSettings', label: '设置…', hint: '⌘,' },
  { id: 'region:theme', label: '跳到视觉主题区', hint: '⌘1' },
  { id: 'region:assets', label: '跳到核心素材区', hint: '⌘2' },
  { id: 'region:pages', label: '跳到高保真页面区', hint: '⌘3' },
  { id: 'exportPage', label: '导出选中的页面', hint: '⌘⇧E' },
  { id: 'groupSelection', label: '编组', hint: '⌘G' },
  { id: 'ungroupSelection', label: '解组', hint: '⌘⇧G' },
  { id: 'alignLeft', label: '左对齐' },
  { id: 'alignCenterX', label: '水平居中对齐' },
  { id: 'alignRight', label: '右对齐' },
  { id: 'alignTop', label: '上对齐' },
  { id: 'alignCenterY', label: '垂直居中对齐' },
  { id: 'alignBottom', label: '下对齐' },
  { id: 'distributeX', label: '水平均分间距' },
  { id: 'distributeY', label: '垂直均分间距' },
  { id: 'newPrompt', label: '新建提示词卡', hint: 'P' },
  { id: 'selectAll', label: '全选', hint: '⌘A' },
  { id: 'duplicate', label: '创建副本', hint: '⌘D' },
  { id: 'fitAll', label: '缩放到全部', hint: '⇧1' },
  { id: 'zoomToSelection', label: '缩放到选中', hint: '⇧2' },
  { id: 'toggleFocus', label: '只看当前区域', hint: '⌘⇧F' },
  { id: 'newBlankPage', label: '新建空白页面框', hint: 'F' },
  { id: 'newPageFromLowFi', label: '从低保真原型新建页面框…', hint: '⌘⇧L' },
  { id: 'toWireframe', label: '转线框（选中的截图或页面框）' },
  { id: 'wireframeRelay', label: '转线框接力（选中的页面框）' },
  { id: 'styleFromRef', label: '按参考画风生素材…' },
  { id: 'copyPage', label: '复制此页' },
  { id: 'exportPagePack', label: '复制页面图（PNG）' },
  { id: 'copyThemeMarkdown', label: '复制主题说明（Markdown）' },
  { id: 'saveThemeMarkdown', label: '存为主题说明（themes/名字.md）' },
  { id: 'togglePerf', label: '性能面板' },
];

export function ProjectApp() {
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const [session, setSession] = useState<ProjectSession | null>(null);
  const [startup, setStartup] = useState<StartupInfo | null>(null);
  const [opening, setOpening] = useState(false);
  const [importing, setImporting] = useState(0);
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [showPerf, setShowPerf] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [styleFromRef, setStyleFromRef] = useState<{ imageCardId: string; imageName: string } | null>(null);
  const [config, setConfig] = useState<GenerationConfig | null>(null);
  const [jobs, setJobs] = useState<TrackedJob[]>([]);
  const [saveState, setSaveState] = useState<{ state: SaveState; error: string | null }>({ state: 'saved', error: null });
  const [cacheBust, setCacheBust] = useState<ReadonlyMap<string, number>>(new Map());
  const [dropActive, setDropActive] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [exports, setExports] = useState<ReadonlyMap<string, ExportResult | 'running' | { error: string }>>(new Map());
  const sessionRef = useRef<ProjectSession | null>(null);
  const engineRef = useRef<CanvasEngine | null>(null);
  const inspectorRef = useRef<InspectorHandle>(null);
  const checkStarted = useRef(false);
  const [externalProjectDirty, setExternalProjectDirty] = useState(false);
  const assetsRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tracker] = useState(() => new GenerationTracker(() => sessionRef.current));
  sessionRef.current = session;
  engineRef.current = engine;
  const assistant = useMemo(() => (session && engine ? new AssistantSession(session, engine) : null), [session, engine]);

  const handleEngine = useCallback((next: CanvasEngine | null) => setEngine(next), []);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), TOAST_MS[tone]);
  }, []);

  // ───────────── 项目 ─────────────

  const openDir = useCallback(
    async (dir: string): Promise<ProjectSession | null> => {
      setOpening(true);
      try {
        await sessionRef.current?.flush();
        if (tracker.hasActive()) {
          tracker.cancelAll();
          toast('切换项目，已取消还没完成的生成任务');
        }
        const opened = await window.anye.openProject(dir);
        const next = new ProjectSession(opened);
        sessionRef.current?.dispose();
        setSession(next);
        setExternalProjectDirty(false);
        setCacheBust(new Map());
        for (const warning of opened.warnings) toast(warning, 'error');
        if (opened.missingVersionIds.length > 0) {
          toast(`${opened.missingVersionIds.length} 个版本的原图文件不见了，对应的图像卡显示为“缺失”`, 'error');
        }
        return next;
      } catch (error) {
        toast(`打开项目失败：${error instanceof Error ? error.message : String(error)}`, 'error');
        return null;
      } finally {
        setOpening(false);
      }
    },
    [toast, tracker],
  );

  useEffect(() => {
    void window.anye.getStartupInfo().then((info) => {
      setStartup(info);
      const target = info.checkDir ?? info.reopen;
      if (target) void openDir(target);
    });
    void window.anye.getGenerationConfig().then(setConfig);
  }, [openDir]);

  useEffect(() => {
    if (!engine || !session) return;
    engine.attach(session.doc, session.selection, {
      assetHost: PROJECT_HOST,
      missingVersionIds: session.missingVersionIds,
      viewport: session.initialViewport(),
    });
    engine.setJobViews(tracker.views());
    const offViewport = engine.onViewportChange((viewport) => session.updateViewport(viewport));
    const offSave = session.onSaveState((state, error) => setSaveState({ state, error }));
    const offEdit = engine.onEditRequest((cardId) => {
      setRightTab('inspector');
      const isBlock = session.doc.get().cards.some((card) => card.id === cardId && (card.kind === 'block' || card.kind === 'sketchText'));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => (isBlock ? inspectorRef.current?.focusName() : inspectorRef.current?.focusPrompt())),
      );
    });
    return () => {
      offViewport();
      offSave();
      offEdit();
    };
  }, [engine, session, tracker]);

  useEffect(() => engine?.onStatus(setStatus), [engine]);

  useEffect(() => {
    const sync = (): void => {
      setJobs(tracker.list());
      engineRef.current?.setJobViews(tracker.views());
    };
    const offJobs = tracker.subscribe(sync);
    const offFailure = tracker.onFailure((job) => toast(`「${job.promptName}」生成失败：${job.update.error}`, 'error'));
    // 失败状态过一段时间后从提示词卡上消失
    const timer = setInterval(() => engineRef.current?.setJobViews(tracker.views()), 5000);
    return () => {
      offJobs();
      offFailure();
      clearInterval(timer);
    };
  }, [tracker, toast]);

  useEffect(() => window.anye.onFlushRequest(async () => sessionRef.current?.flush()), []);

  useEffect(
    () =>
      window.anye.onCacheReady((versionId) => {
        engineRef.current?.retryTexture(versionId);
        setCacheBust((map) => new Map(map).set(versionId, (map.get(versionId) ?? 0) + 1));
      }),
    [],
  );

  const reloadFromDisk = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    setExternalProjectDirty(false);
    try {
      await openDir(current.dir);
    } catch (error) {
      toast(`重新加载失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  }, [openDir, toast]);

  const refreshAssets = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    try {
      const before = current.missingVersionIds.size;
      const missing = await window.anye.refreshMissingVersions();
      current.missingVersionIds = new Set(missing);
      engineRef.current?.setMissingVersionIds(current.missingVersionIds);
      setCacheBust(new Map());
      if (missing.length !== before) {
        if (missing.length > 0) toast(`${missing.length} 个版本的原图文件不见了`, 'error');
        else toast('缺失的原图已恢复');
      }
    } catch (error) {
      toast(`刷新素材失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  }, [toast]);

  useEffect(
    () =>
      window.anye.onProjectFsChange((change: ProjectFsChange) => {
        const current = sessionRef.current;
        if (!current) return;
        if (change.kind === 'assets') {
          if (assetsRefreshTimer.current) clearTimeout(assetsRefreshTimer.current);
          assetsRefreshTimer.current = setTimeout(() => {
            assetsRefreshTimer.current = null;
            void refreshAssets();
          }, 400);
          return;
        }
        // project.json：无未保存则静默重载；有未保存则顶栏横幅，不再用阻塞弹框
        if (!current.isDirty()) {
          void reloadFromDisk();
          return;
        }
        setExternalProjectDirty(true);
      }),
    [refreshAssets, reloadFromDisk],
  );

  // ───────────── 导入 ─────────────

  const importInto = useCallback(
    async (sources: ImportSource[], at?: { x: number; y: number }) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      if (!current || !canvas || sources.length === 0) return;
      setImporting((n) => n + sources.length);
      try {
        const result = await window.anye.importImages(sources);
        const center = at ?? canvas.viewCenterWorld();
        const cards = layoutNewCards(result.versions, center.x, center.y, () => crypto.randomUUID());
        if (cards.length > 0) {
          current.doc.apply('导入图片', addCards(current.doc.get(), cards));
          current.selection.set(cards.map((card) => card.id));
        }
        const errors = describeImportErrors(result);
        if (errors) toast(errors, 'error');
      } catch (error) {
        toast(`导入失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally {
        setImporting((n) => n - sources.length);
      }
    },
    [toast],
  );

  /** 从源工程 design/ui-map 导入：按分组建页面框；返回新建页面框 id（供转线框接力） */
  const importUiMap = useCallback(async (): Promise<string[] | null> => {
    const current = sessionRef.current;
    const canvas = engineRef.current;
    if (!current || !canvas) return null;
    let plan;
    try {
      plan = await window.anye.pickUiMap();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
      return null;
    }
    if (!plan) return null;
    const sources: ImportSource[] = plan.screens.map((s) => ({ kind: 'path', path: s.file }));
    if (plan.overviewFile) sources.push({ kind: 'path', path: plan.overviewFile });
    setImporting((n) => n + sources.length);
    try {
      const result = await window.anye.importImages(sources);
      const screenCount = plan.screens.length;
      const screenVersions = result.versions.slice(0, screenCount);
      if (screenVersions.length === 0) {
        toast(describeImportErrors(result) ?? '没有导入任何屏图', 'error');
        return null;
      }
      const items = plan.screens.slice(0, screenVersions.length).map((screen, i) => ({
        version: screenVersions[i],
        title: screen.title,
        relation: screen.relation,
        groupId: screen.groupId,
        groupTitle: screen.groupTitle,
      }));
      let state = current.doc.get();
      const placed = placeUiMapPages(state, items, () => crypto.randomUUID());
      state = placed.state;
      const overviewVersion = plan.overviewFile ? result.versions[screenCount] : null;
      if (overviewVersion) {
        const assets = state.regions.find((r) => r.id === 'assets');
        const center = assets
          ? { x: assets.x + Math.min(600, assets.width / 3), y: assets.y + 200 }
          : canvas.viewCenterWorld();
        const [overviewCard] = layoutNewCards([overviewVersion], center.x, center.y, () => crypto.randomUUID());
        if (overviewCard) {
          overviewCard.name = '图谱总览';
          state = addCards(state, [overviewCard]);
        }
      }
      current.doc.apply('导入界面图谱', state);
      current.selection.set(placed.pageIds);
      canvas.flyToRegion('pages');
      if (placed.pageIds[0]) canvas.zoomToCard(placed.pageIds[0]);
      const missingNote = plan.missing.length ? `；缺图跳过 ${plan.missing.length} 屏` : '';
      const err = describeImportErrors(result);
      toast(
        err
          ? `已导入 ${placed.pageIds.length} 个页面框；${err}${missingNote}`
          : `已导入界面图谱：${placed.pageIds.length} 个页面框${missingNote}`,
        err ? 'error' : undefined,
      );
      return placed.pageIds;
    } catch (error) {
      toast(`导入界面图谱失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      return null;
    } finally {
      setImporting((n) => n - sources.length);
    }
  }, [toast]);

  const importAsVersion = useCallback(
    async (cardId: string) => {
      const current = sessionRef.current;
      if (!current) return;
      const sources = await pickImageSources();
      if (sources.length === 0) return;
      setImporting((n) => n + sources.length);
      try {
        const result = await window.anye.importImages(sources);
        current.doc.apply('导入新版本', addVersions(current.doc.get(), cardId, result.versions));
        const errors = describeImportErrors(result);
        if (errors) toast(errors, 'error');
      } finally {
        setImporting((n) => n - sources.length);
      }
    },
    [toast],
  );

  const onDrop = (event: DragEvent): void => {
    event.preventDefault();
    setDropActive(false);
    const canvas = engineRef.current;
    if (!canvas || !sessionRef.current) return;
    const at = canvas.clientToWorld(event.clientX, event.clientY);
    void sourcesFromFiles(event.dataTransfer.files).then((sources) => importInto(sources, at));
  };

  // ───────────── 生成 ─────────────

  const generate = useCallback(
    async (promptId: string) => {
      const current = sessionRef.current;
      if (!current) return;
      if (current.doc.isGestureActive()) current.doc.commitGesture();
      try {
        await tracker.submit(current, promptId);
      } catch (error) {
        toast(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error), 'error');
      }
    },
    [toast, tracker],
  );

  const [generatingDesignSpec, setGeneratingDesignSpec] = useState(false);
  const generateDesignSpecImage = useCallback(
    async (markdown: string) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      if (!current || !canvas) return;
      setGeneratingDesignSpec(true);
      try {
        let promptText = designSpecImagePromptFallback(markdown);
        try {
          const response = await window.anye.askAssistant({
            projectDir: current.dir,
            projectName: current.name,
            message: designSpecSummarizeMessage(markdown),
            history: [],
            images: [],
            activeTheme: null,
            selectedPrompts: [],
            task: 'chat',
          });
          const fromDraft = response.prompts[0]?.text?.trim();
          const fromReply = response.reply?.trim();
          if (fromDraft) promptText = fromDraft;
          else if (fromReply && fromReply.length > 40) promptText = fromReply;
        } catch {
          // 助手失败则用本地截断模板
        }
        const assets = current.doc.get().regions.find((region) => region.id === 'assets');
        const center = assets
          ? { x: assets.x + assets.width / 2, y: assets.y + Math.min(800, assets.height / 3) }
          : canvas.viewCenterWorld();
        const { state, card } = createPromptCard(current.doc.get(), [], center, () => crypto.randomUUID());
        const named = updatePrompt(state, card.id, {
          name: '设计规范图',
          text: promptText,
          settings: { count: 1 },
        });
        current.doc.apply('从设计规范生成提示词', named);
        current.selection.set([card.id]);
        canvas.zoomToCard(card.id);
        await generate(card.id);
        toast('已提交「设计规范图」生成');
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        setGeneratingDesignSpec(false);
      }
    },
    [generate, toast],
  );

  /** 按拓扑顺序依次提交；前一个完成后再发下一个，保证下游吃到新版本 */
  const regenDownstream = useCallback(
    async (promptIds: string[]) => {
      for (const id of promptIds) await generate(id);
    },
    [generate],
  );

  /** 打开「按参考画风生素材」对话框；无选中图时先导入一张 */
  const openStyleFromRef = useCallback(
    async (preferImageId?: string) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      if (!current || !canvas) return;
      const state = current.doc.get();
      if (preferImageId) {
        const card = state.cards.find((c) => c.id === preferImageId && isImageCard(c));
        if (!card || !isImageCard(card)) {
          toast('找不到这张图像卡', 'error');
          return;
        }
        setStyleFromRef({ imageCardId: card.id, imageName: card.name });
        return;
      }
      const selected = state.cards.filter((card): card is ImageCard => current.selection.has(card.id) && isImageCard(card));
      if (selected.length > 1) {
        toast('按参考画风生素材一次只用一张图，请只选中一张');
        return;
      }
      if (selected.length === 1) {
        setStyleFromRef({ imageCardId: selected[0].id, imageName: selected[0].name });
        return;
      }
      const paths = await window.anye.pickImages();
      if (paths.length === 0) return;
      const result = await window.anye.importImages([{ kind: 'path', path: paths[0] }]);
      if (result.versions.length === 0) {
        toast('没有导入成图片', 'error');
        return;
      }
      const center = canvas.viewCenterWorld();
      const cards = layoutNewCards(result.versions, center.x, center.y, () => crypto.randomUUID());
      current.doc.apply('导入画风输入', addCards(current.doc.get(), cards));
      const [image] = cards;
      current.selection.set([image.id]);
      canvas.zoomToCard(image.id);
      setStyleFromRef({ imageCardId: image.id, imageName: image.name });
    },
    [toast],
  );

  const confirmStyleFromRef = useCallback(
    async (content: string, useTheme: boolean) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      const pending = styleFromRef;
      setStyleFromRef(null);
      if (!current || !canvas || !pending) return;
      const created = createStyleFromRefPrompt(
        current.doc.get(),
        pending.imageCardId,
        content,
        { useTheme },
        () => crypto.randomUUID(),
      );
      if (!created) {
        toast('无法创建提示词卡', 'error');
        return;
      }
      current.doc.apply('按参考画风生素材', created.state);
      current.selection.set([created.promptId]);
      canvas.zoomToCard(created.promptId);
      toast(`已提交「${content.trim()}」生成`);
      await generate(created.promptId);
    },
    [generate, styleFromRef, toast],
  );

  const copySelectedPage = useCallback((pageId?: string) => {
    const current = sessionRef.current;
    if (!current) return;
    const state = current.doc.get();
    const targetId =
      pageId ??
      state.cards.find((card): card is PageCard => current.selection.has(card.id) && isPageCard(card))?.id;
    if (!targetId) {
      toast('请先选中一个页面框');
      return;
    }
    const source = state.cards.find((card): card is PageCard => card.id === targetId && isPageCard(card));
    const result = duplicatePage(state, targetId, () => crypto.randomUUID());
    if (!result || !source) {
      toast('复制此页失败', 'error');
      return;
    }
    current.doc.apply('复制此页', result.state);
    // 与 ⌘D 一致：只改选中，不 zoomToCard，避免视口「跳走」像没复制
    current.selection.set([result.pageId]);
    toast(`已复制「${source.name} 副本」`);
  }, [toast]);

  const exportSelectedPagePack = useCallback(
    async (pageId?: string) => {
      const current = sessionRef.current;
      if (!current) return;
      const state = current.doc.get();
      const page =
        (pageId ? state.cards.find((card): card is PageCard => card.id === pageId && isPageCard(card)) : null) ??
        state.cards.find((card): card is PageCard => current.selection.has(card.id) && isPageCard(card));
      if (!page) {
        toast('请先选中一个页面框');
        return;
      }
      try {
        const plan = planPageExport(page, state.cards);
        // 剪贴板要看得见画面：始终带上底稿（与「导出」默认可不带低保真不同）
        if (page.base) plan.base = { file: page.base.file };
        const result = await window.anye.copyPagePng(current.dir, plan);
        toast(`「${page.name}」PNG 已复制到剪贴板（${result.width}×${result.height}）`);
      } catch (error) {
        toast(`复制页面图失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      }
    },
    [toast],
  );

  const placeImportedPagePack = useCallback(
    async (result: { pack: import('../../shared/pagePack').PagePackDocument; images: import('../../shared/pagePack').PagePackImportedImages }) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      if (!current || !canvas) return;
      const placed = placePagePack(current.doc.get(), result.pack, result.images, () => crypto.randomUUID());
      current.doc.apply('导入页面包', placed.state);
      current.selection.set([placed.pageId]);
      canvas.zoomToCard(placed.pageId);
      toast(`已导入页面包「${result.pack.page.name}」`);
    },
    [toast],
  );

  const importPagePackIntoProject = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    try {
      const result = await window.anye.importPagePack(current.dir);
      if (!result) return;
      await placeImportedPagePack(result);
    } catch (error) {
      toast(`导入页面包失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  }, [placeImportedPagePack, toast]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      if (isTyping(event.target) || !event.clipboardData || event.clipboardData.files.length === 0) return;
      const files = event.clipboardData.files;
      const packCandidates: string[] = [];
      for (const file of Array.from(files)) {
        try {
          const path = window.anye.getPathForFile(file);
          if (path) packCandidates.push(path);
        } catch {
          // 无磁盘路径的截图等走普通导入
        }
      }
      event.preventDefault();
      void (async () => {
        const current = sessionRef.current;
        if (current && packCandidates.length > 0) {
          for (const candidate of packCandidates) {
            try {
              const result = await window.anye.importPagePackFromPath(current.dir, candidate);
              await placeImportedPagePack(result);
              return;
            } catch {
              // 不是页面包则继续
            }
          }
        }
        const sources = await sourcesFromFiles(files);
        if (sources.length > 0) await importInto(sources);
      })();
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [importInto, placeImportedPagePack]);

  /** 对一批页面框建转线框链并顺序生成 */
  const runWireframeRelay = useCallback(
    async (pageIds: string[], undoLabel = '转线框接力') => {
      const current = sessionRef.current;
      if (!current || pageIds.length === 0) return 0;
      const relayed = wireframeRelayPages(current.doc.get(), pageIds, () => crypto.randomUUID());
      if (relayed.promptIds.length === 0) {
        toast('没有可转线框的页面框（需要有底稿，且未在转线框中）');
        return 0;
      }
      current.doc.apply(undoLabel, relayed.state);
      current.selection.set(relayed.startedPageIds);
      toast(`转线框接力：${relayed.promptIds.length} 页排队生成`);
      await regenDownstream(relayed.promptIds);
      return relayed.promptIds.length;
    },
    [regenDownstream, toast],
  );

  // ───────────── 页面 ─────────────

  /** 新建页面框；传了图片就用第一张作为低保真原型（导入流程和普通图片一样） */
  const createPage = useCallback(
    async (sources: ImportSource[] | null): Promise<PageCard | null> => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      if (!current || !canvas) return null;
      let base = null;
      if (sources) {
        if (sources.length === 0) return null;
        const result = await window.anye.importImages(sources.slice(0, 1));
        base = result.versions[0] ?? null;
        if (!base) {
          toast(describeImportErrors(result) ?? '低保真原型导入失败', 'error');
          return null;
        }
      }
      const pages = current.doc.get().cards.filter(isPageCard).length;
      const name = base?.sourceName?.replace(/\.[^.]+$/, '') || (pages === 0 ? '首页' : `页面 ${pages + 1}`);
      const page = newPageCard(current.doc.get(), { id: crypto.randomUUID(), name, base });
      current.doc.apply('新建页面框', addCards(current.doc.get(), [page]));
      current.selection.set([page.id]);
      canvas.zoomToCard(page.id);
      return page;
    },
    [toast],
  );

  const replaceLowFi = useCallback(
    async (pageId: string) => {
      const current = sessionRef.current;
      if (!current) return;
      const sources = await pickImageSources();
      if (sources.length === 0) return;
      const result = await window.anye.importImages(sources.slice(0, 1));
      const base = result.versions[0];
      if (!base) {
        toast(describeImportErrors(result) ?? '低保真原型导入失败', 'error');
        return;
      }
      current.doc.apply('替换低保真原型', updatePage(current.doc.get(), pageId, { base, baseCardId: null, wireframePromptId: null }));
    },
    [toast],
  );

  const exportPage = useCallback(
    async (pageId: string): Promise<ExportResult | null> => {
      const current = sessionRef.current;
      if (!current) return null;
      const state = current.doc.get();
      const page = state.cards.find((card) => card.id === pageId);
      if (!page || !isPageCard(page)) return null;
      const plan = planPageExport(page, state.cards);
      const missing = plan.layers.find((layer) => current.missingVersionIds.has(layer.versionId));
      if (missing) {
        toast(`素材「${missing.name}」的原图不见了，无法导出`, 'error');
        return null;
      }
      setExports((map) => new Map(map).set(pageId, 'running'));
      try {
        const result = await window.anye.exportPage(current.dir, plan);
        setExports((map) => new Map(map).set(pageId, result));
        toast(`「${page.name}」已导出到 ${result.folder}`);
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error);
        setExports((map) => new Map(map).set(pageId, { error: message }));
        toast(`导出失败：${message}`, 'error');
        return null;
      }
    },
    [toast],
  );

  const placeInPage = useCallback((imageCardId: string, pageId: string) => {
    const current = sessionRef.current;
    if (!current) return;
    const state = current.doc.get();
    const page = state.cards.find((card) => card.id === pageId);
    const card = state.cards.find((c) => c.id === imageCardId);
    if (!page || !card) return;
    const rect = fitIntoPage(page, card, page.x + page.width / 2, page.y + page.height / 2);
    const placed = placeIntoPage(state, pageId, [{ imageCardId, rect }], () => crypto.randomUUID());
    current.doc.apply('放入页面', placed.state);
    current.selection.set(placed.refIds);
  }, []);

  // ───────────── 菜单命令 ─────────────

  const handleCommand = useCallback(
    async (command: MenuCommand) => {
      const current = sessionRef.current;
      const canvas = engineRef.current;
      const typing = isTyping(document.activeElement);
      // ⌘↩ 在助手输入框里不触发生成
      if (command === 'generate' && document.activeElement?.classList.contains('assistant-input')) return;

      if (command === 'newProject' || command === 'openProject') {
        const dir = command === 'newProject' ? await window.anye.chooseNewProjectDir() : await window.anye.chooseProjectDir();
        if (dir) await openDir(dir);
        return;
      }
      if (command.startsWith('openRecent:')) {
        await openDir(command.slice('openRecent:'.length));
        return;
      }
      if (command === 'togglePerf') {
        setShowPerf((value) => !value);
        return;
      }
      if (command === 'openSettings') {
        setShowSettings(true);
        return;
      }
      if (command === 'commandPalette') {
        setShowPalette(true);
        return;
      }
      if (command === 'toggleAssistant') {
        setRightTab((tab) => (tab === 'assistant' ? 'inspector' : 'assistant'));
        return;
      }
      if (!current || !canvas) return;

      switch (command) {
        case 'importImages':
          await importInto(await pickImageSources());
          break;
        case 'importUiMap': {
          const pageIds = await importUiMap();
          if (pageIds?.length) await runWireframeRelay(pageIds);
          break;
        }
        case 'wireframeRelay': {
          if (typing) break;
          const pageIds = current.doc
            .get()
            .cards.filter((card) => current.selection.has(card.id) && isPageCard(card))
            .map((card) => card.id);
          if (pageIds.length === 0) {
            toast('先选中一个或多个有底稿的页面框');
            break;
          }
          await runWireframeRelay(pageIds);
          break;
        }
        case 'undo':
        case 'redo': {
          if (typing) {
            document.execCommand(command);
            break;
          }
          const label = command === 'undo' ? current.doc.undo() : current.doc.redo();
          if (label) toast(`${command === 'undo' ? '撤销' : '重做'}：${label}`);
          break;
        }
        case 'selectAll':
          if (typing) document.execCommand('selectAll');
          else canvas.selectAll();
          break;
        case 'duplicate':
          if (!typing) canvas.duplicateSelection();
          break;
        case 'groupSelection':
          if (!typing) canvas.groupSelection();
          break;
        case 'ungroupSelection':
          if (!typing) canvas.ungroupSelection();
          break;
        case 'alignLeft':
          if (!typing) canvas.alignSelection('left');
          break;
        case 'alignCenterX':
          if (!typing) canvas.alignSelection('centerX');
          break;
        case 'alignRight':
          if (!typing) canvas.alignSelection('right');
          break;
        case 'alignTop':
          if (!typing) canvas.alignSelection('top');
          break;
        case 'alignCenterY':
          if (!typing) canvas.alignSelection('centerY');
          break;
        case 'alignBottom':
          if (!typing) canvas.alignSelection('bottom');
          break;
        case 'distributeX':
          if (!typing) canvas.alignSelection('distributeX');
          break;
        case 'distributeY':
          if (!typing) canvas.alignSelection('distributeY');
          break;
        case 'bringToFront':
          canvas.reorderSelection('front');
          break;
        case 'sendToBack':
          canvas.reorderSelection('back');
          break;
        case 'fitAll':
          canvas.fitAll();
          break;
        case 'zoomToSelection':
          canvas.zoomToSelection();
          break;
        case 'zoomIn':
          canvas.zoomBy(2);
          break;
        case 'zoomOut':
          canvas.zoomBy(0.5);
          break;
        case 'zoomReset':
          canvas.setZoom(1);
          break;
        case 'region:theme':
        case 'region:assets':
        case 'region:pages':
          canvas.flyToRegion(command.slice('region:'.length) as RegionId);
          break;
        case 'toggleFocus':
          canvas.setFocusRegion(canvas.getFocusRegion() ? null : canvas.regionAtViewCenter());
          break;
        case 'newPrompt':
          if (!typing) canvas.createPromptFromSelection();
          break;
        case 'newPageFromLowFi':
          await createPage(await pickImageSources());
          break;
        case 'newBlankPage':
          if (!typing) await createPage(null);
          break;
        case 'exportPage': {
          const pages = current.doc.get().cards.filter((card) => isPageCard(card) && current.selection.has(card.id));
          if (pages.length === 0) toast('先选中一个页面框');
          for (const page of pages) await exportPage(page.id);
          break;
        }
        case 'generate': {
          const prompts = current.doc.get().cards.filter((card) => card.kind === 'prompt' && current.selection.has(card.id));
          if (prompts.length === 0) toast('先选中一张提示词卡');
          for (const prompt of prompts) await generate(prompt.id);
          break;
        }
        case 'copyThemeMarkdown':
        case 'saveThemeMarkdown': {
          const themeId = targetThemeId(current.doc.get(), current.selection.get());
          const md = themeId ? themeMarkdownFor(current.doc.get(), themeId, current.name, command === 'saveThemeMarkdown') : null;
          if (!md) {
            toast('先选中一张主题卡，或设一张生效主题卡');
            break;
          }
          try {
            if (command === 'copyThemeMarkdown') {
              await window.anye.copyText(md.markdown);
              toast(`已复制「${md.name}」的主题说明`);
            } else {
              const path = await window.anye.saveThemeMarkdown(md.name, md.markdown);
              toast(`已存到 themes/${path.split('/').pop()}`);
            }
          } catch (error) {
            toast(error instanceof Error ? error.message : String(error), 'error');
          }
          break;
        }
        case 'toWireframe': {
          const state = current.doc.get();
          const selected = state.cards.filter((card) => current.selection.has(card.id));
          const [only] = selected;
          const created =
            selected.length === 1 && isImageCard(only)
              ? createWireframePrompt(state, only.id, () => crypto.randomUUID())
              : selected.length === 1 && isPageCard(only)
                ? wireframeFromPage(state, only.id, () => crypto.randomUUID())
                : null;
          if (!created) {
            toast('先选中一张截图或一个有低保真原型的页面框');
            break;
          }
          current.doc.apply('转线框', created.state);
          await generate(created.promptId);
          break;
        }
        case 'styleFromRef':
          await openStyleFromRef();
          break;
        case 'copyPage':
          copySelectedPage();
          break;
        case 'exportPagePack':
          await exportSelectedPagePack();
          break;
        case 'importPagePack':
          await importPagePackIntoProject();
          break; // 仍保留菜单能力，属性栏不再强调
      }
    },
    [
      copySelectedPage,
      createPage,
      exportPage,
      exportSelectedPagePack,
      generate,
      importInto,
      importPagePackIntoProject,
      importUiMap,
      openDir,
      openStyleFromRef,
      runWireframeRelay,
      toast,
    ],
  );

  useEffect(() => window.anye.onMenuCommand((command) => void handleCommand(command)), [handleCommand]);

  // ───────────── 验收自检 ─────────────

  useEffect(() => {
    const { m1Check, m2Check, m3Check, m4Check, m5Check, realCheck } = window.anye.flags;
    if ((!m1Check && !m2Check && !m3Check && !m4Check && !m5Check && !realCheck) || !engine || !session || !assistant || checkStarted.current) return;
    checkStarted.current = true;
    const run = m1Check
      ? runM1Check(m1Check, { engine, session, importInto })
      : m2Check
        ? runM2Check(m2Check, { engine, session, importInto, tracker })
        : m3Check
          ? runM3Check(m3Check, { engine, session, importInto, tracker, assistant, setRightTab })
          : m4Check
            ? runM4Check(m4Check, { engine, session, importInto, tracker, assistant, setRightTab, createPage, exportPage })
            : m5Check
              ? runM5Check(m5Check, { engine, session, tracker, assistant, createPage, exportPage })
              : runRealCheck({ engine, session, importInto, tracker, assistant, createPage });
    void run
      .catch((error: unknown) => console.error(`[check] 异常 ${error instanceof Error ? error.stack : String(error)}`))
      .finally(() => window.anye.quit());
  }, [engine, session, importInto, tracker, assistant, createPage, exportPage]);

  const providerLabel = !config
    ? ''
    : config.provider === 'mock'
      ? '本地模拟'
      : config.provider === 'siliconflow'
        ? config.hasSiliconflowKey ? '硅基流动' : '硅基流动 · 未设置 Key'
        : config.provider === 'newapi'
          ? config.hasNewapiKey ? 'NewAPI 中转' : 'NewAPI · 未设置 Key'
          : config.hasApiKey ? 'OpenAI' : 'OpenAI · 未设置 Key';

  const assistantLabel = !config
    ? ''
    : config.assistantProvider === 'mock'
      ? '助手 · 本地模拟'
      : config.assistantProvider === 'newapi'
        ? config.hasNewapiKey ? `助手 · ${config.newapiAssistantModel}` : '助手 · NewAPI 未设置 Key'
        : config.hasApiKey ? `助手 · ${config.assistantModel}` : '助手 · OpenAI 未设置 Key';

  return (
    <div className="app">
      {session ? (
        <ProjectTopBar
          projectName={session.name}
          saveState={saveState.state}
          saveError={saveState.error}
          tool={status?.tool ?? 'select'}
          penWidth={status?.penWidth ?? 'thin'}
          onPenWidth={(width) => engine?.setPenWidth(width)}
          zoom={status?.zoom ?? 1}
          focusRegion={status?.focusRegion ?? null}
          onRegion={(id) => engine?.flyToRegion(id)}
          onToggleFocus={() => void handleCommand('toggleFocus')}
          onTool={(tool) => engine?.setTool(tool)}
          onFit={() => engine?.fitAll()}
          onImport={() => void handleCommand('importImages')}
          providerLabel={providerLabel}
          onSettings={() => setShowSettings(true)}
        />
      ) : (
        <div className="top-bar top-bar-empty" />
      )}

      <div className="workspace-row">
        {session && engine && (
          <LeftPanel
            session={session}
            engine={engine}
            cacheBust={cacheBust}
            onGenerateDesignSpec={(markdown) => generateDesignSpecImage(markdown)}
            generatingDesignSpec={generatingDesignSpec}
            onToast={toast}
          />
        )}

        <main
          className={`workspace ${dropActive ? 'drop-active' : ''}`}
          onDragOver={(event) => {
            if (!session) return;
            event.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={onDrop}
        >
          {externalProjectDirty && (
            <div className="external-reload-banner" role="status">
              <span>磁盘上的项目已更新</span>
              <div className="external-reload-actions">
                <button type="button" className="primary small" onClick={() => void reloadFromDisk()}>
                  重载
                </button>
                <button type="button" className="small" onClick={() => setExternalProjectDirty(false)}>
                  保留本地
                </button>
                <button type="button" className="icon-close" aria-label="关闭" onClick={() => setExternalProjectDirty(false)}>
                  ×
                </button>
              </div>
            </div>
          )}
          <CanvasView onEngine={handleEngine} />
          {session && engine && <Minimap engine={engine} doc={session.doc} selection={session.selection} />}
          {showPerf && status && <PerfPanel status={status} uncapped={false} firstPaintMs={null} />}
          {session && status?.itemCount === 0 && importing === 0 && (
            <div className="empty-hint">
              <div className="empty-title">把图片拖进来</div>
              <div className="empty-body">也可以直接粘贴，或者按 ⌘⇧K 导入</div>
            </div>
          )}
          {importing > 0 && <div className="status-pill">正在导入 {importing} 张图片…</div>}
          {session && (
            <QueuePanel
              jobs={jobs}
              onCancel={(jobId) => tracker.cancel(jobId)}
              onDismiss={(jobId) => tracker.dismiss(jobId)}
              onRetryDownload={(jobId) =>
                void window.anye.retryDownload(jobId).catch((error: unknown) =>
                  toast(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error), 'error'),
                )
              }
              onSelectPrompt={(id) => {
                session.selection.set([id]);
                engine?.zoomToCard(id);
              }}
            />
          )}
          <div className="toasts">
            {toasts.map((item) => (
              <div key={item.id} className={`toast ${item.tone}`}>
                {item.text}
              </div>
            ))}
          </div>
        </main>

        {session && engine && assistant && (
          <RightPanel
            ref={inspectorRef}
            tab={rightTab}
            onTab={setRightTab}
            assistant={assistant}
            assistantLabel={assistantLabel}
            session={session}
            engine={engine}
            cacheBust={cacheBust}
            config={config}
            jobs={jobs}
            onImportVersion={importAsVersion}
            onGenerate={generate}
            onRegenDownstream={regenDownstream}
            exports={exports}
            onReplaceLowFi={replaceLowFi}
            onExportPage={exportPage}
            onPlaceInPage={placeInPage}
            onToast={toast}
            onStyleFromRef={(imageCardId) => void openStyleFromRef(imageCardId)}
            onCopyPage={copySelectedPage}
            onExportPagePack={(pageId) => void exportSelectedPagePack(pageId)}
            onImportPagePack={() => void importPagePackIntoProject()}
          />
        )}
      </div>

      {!session && startup && (
        <Welcome
          recent={startup.recent}
          busy={opening}
          onNew={() => void handleCommand('newProject')}
          onOpen={() => void handleCommand('openProject')}
          onOpenRecent={(dir) => void openDir(dir)}
        />
      )}
      {showSettings && config && <SettingsDialog config={config} onChange={setConfig} onClose={() => setShowSettings(false)} />}
      {styleFromRef && (
        <StyleFromRefDialog
          imageName={styleFromRef.imageName}
          onCancel={() => setStyleFromRef(null)}
          onConfirm={({ content, useTheme }) => void confirmStyleFromRef(content, useTheme)}
        />
      )}
      <CommandPalette
        open={showPalette}
        commands={PALETTE_COMMANDS}
        onClose={() => setShowPalette(false)}
        onRun={(command) => void handleCommand(command)}
      />
    </div>
  );
}

interface PanelProps {
  session: ProjectSession;
  engine: CanvasEngine;
  cacheBust: ReadonlyMap<string, number>;
}

interface LeftPanelProps extends PanelProps {
  onGenerateDesignSpec(markdown: string): Promise<void>;
  generatingDesignSpec: boolean;
  onToast(text: string, tone?: 'info' | 'error'): void;
}

/**
 * 面板只订阅提交后的文档，拖动过程中不会重渲染；
 * 用 memo 隔开 ProjectApp 每秒 4 次的状态刷新，否则图层列表会跟着整体重渲染、挤占画布的帧。
 */
const LeftPanel = memo(function LeftPanel({
  session,
  engine,
  cacheBust,
  onGenerateDesignSpec,
  generatingDesignSpec,
  onToast,
}: LeftPanelProps) {
  const [leftTab, setLeftTab] = useState<'layers' | 'docs' | 'corpus'>('layers');
  const state = useCommittedDoc(session.doc);
  const selectedIds = useSelectionIds(session.selection);
  const onSelect = useCallback(
    (id: string, additive: boolean) => {
      if (additive) session.selection.toggle(id);
      else session.selection.set([id]);
      engine.revealCard(id);
    },
    [session, engine],
  );
  const onFocusCard = useCallback(
    (id: string) => {
      session.selection.set([id]);
      engine.zoomToCard(id);
    },
    [session, engine],
  );
  const onReorderPageStack = useCallback(
    (pageId: string, orderedIds: string[]) => {
      session.doc.apply('调整层序', setPageStackOrder(session.doc.get(), pageId, orderedIds));
    },
    [session],
  );
  return (
    <aside className="side-panel left-shell">
      <div className="left-tabs segmented small">
        <button type="button" className={leftTab === 'layers' ? 'active' : ''} onClick={() => setLeftTab('layers')}>
          图层
        </button>
        <button type="button" className={leftTab === 'docs' ? 'active' : ''} onClick={() => setLeftTab('docs')}>
          文稿
        </button>
        <button type="button" className={leftTab === 'corpus' ? 'active' : ''} onClick={() => setLeftTab('corpus')}>
          沉淀
        </button>
      </div>
      {leftTab === 'layers' ? (
        <LayersPanel
          state={state}
          projectDir={session.dir}
          selectedIds={selectedIds}
          missingVersionIds={session.missingVersionIds}
          cacheBust={cacheBust}
          onSelect={onSelect}
          onFocusCard={onFocusCard}
          onReorderPageStack={onReorderPageStack}
          embedded
        />
      ) : leftTab === 'docs' ? (
        <DocsPanel onGenerateDesignSpec={onGenerateDesignSpec} generating={generatingDesignSpec} />
      ) : (
        <CorpusPanel
          boundEntryIds={state.corpusBindings.entryIds}
          onBindEntries={(entryIds, summaries) => {
            session.doc.apply('更新沉淀附加绑定', setCorpusBindings(session.doc.get(), { entryIds, summaries }));
          }}
          onToast={(message) => onToast(message)}
        />
      )}
    </aside>
  );
});

export type RightTab = 'inspector' | 'assistant';

interface RightPanelProps extends PanelProps {
  tab: RightTab;
  onTab(tab: RightTab): void;
  assistant: AssistantSession;
  assistantLabel: string;
  config: GenerationConfig | null;
  jobs: TrackedJob[];
  onImportVersion(cardId: string): void;
  onGenerate(promptId: string): void;
  onRegenDownstream(promptIds: string[]): void;
  exports: ReadonlyMap<string, ExportResult | 'running' | { error: string }>;
  onReplaceLowFi(pageId: string): void;
  onExportPage(pageId: string): void;
  onPlaceInPage(imageCardId: string, pageId: string): void;
  onToast(text: string, tone?: 'info' | 'error'): void;
  onStyleFromRef(imageCardId: string): void;
  onCopyPage(pageId?: string): void;
  onExportPagePack(pageId?: string): void;
  onImportPagePack(): void;
}

const ASSISTANT_WIDTH_KEY = 'anye.assistantWidth';
const ASSISTANT_WIDTH_DEFAULT = 420;
const ASSISTANT_WIDTH_MIN = 320;
const ASSISTANT_WIDTH_MAX = 560;

function readAssistantWidth(): number {
  const raw = Number(localStorage.getItem(ASSISTANT_WIDTH_KEY));
  if (!Number.isFinite(raw)) return ASSISTANT_WIDTH_DEFAULT;
  return Math.min(ASSISTANT_WIDTH_MAX, Math.max(ASSISTANT_WIDTH_MIN, Math.round(raw)));
}

const RightPanel = memo(forwardRef<InspectorHandle, RightPanelProps>(function RightPanel(
  {
    tab,
    onTab,
    assistant,
    assistantLabel,
    session,
    engine,
    cacheBust,
    config,
    jobs,
    onImportVersion,
    onGenerate,
    onRegenDownstream,
    exports,
    onReplaceLowFi,
    onExportPage,
    onPlaceInPage,
    onToast,
    onStyleFromRef,
    onCopyPage,
    onExportPagePack,
    onImportPagePack,
  },
  ref,
) {
  const state = useCommittedDoc(session.doc);
  const selectedIds = useSelectionIds(session.selection);
  const [assistantWidth, setAssistantWidth] = useState(readAssistantWidth);
  const assistantBusy = useSyncExternalStore(
    (listener) => assistant.subscribe(listener),
    () => assistant.isBusy(),
  );
  const doc = session.doc;
  const tabs = (
    <div className="panel-tabs">
      <button className={tab === 'inspector' ? 'active' : ''} onClick={() => onTab('inspector')}>
        属性
      </button>
      <button className={tab === 'assistant' ? 'active' : ''} onClick={() => onTab('assistant')} title="助手（⌘J）">
        助手
      </button>
    </div>
  );

  const onResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = assistantWidth;
    const onMove = (move: PointerEvent): void => {
      const next = Math.min(ASSISTANT_WIDTH_MAX, Math.max(ASSISTANT_WIDTH_MIN, Math.round(startWidth - (move.clientX - startX))));
      setAssistantWidth(next);
    };
    const onUp = (up: PointerEvent): void => {
      handle.releasePointerCapture(up.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      setAssistantWidth((width) => {
        localStorage.setItem(ASSISTANT_WIDTH_KEY, String(width));
        return width;
      });
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
  };

  if (tab === 'assistant') {
    return (
      <aside className="side-panel assistant-side" style={{ width: assistantWidth }}>
        <div className="assistant-resize" onPointerDown={onResizePointerDown} title="拖拽调整助手宽度" />
        {tabs}
        <AssistantPanel
          assistant={assistant}
          state={state}
          selectedIds={selectedIds}
          projectName={session.name}
          providerLabel={assistantLabel}
          onSelectCards={(ids) => session.selection.set(ids)}
        />
      </aside>
    );
  }
  return (
    <Inspector
      tabs={tabs}
      ref={ref}
      state={state}
      doc={doc}
      selectedIds={selectedIds}
      projectName={session.name}
      projectDir={session.dir}
      missingVersionIds={session.missingVersionIds}
      cacheBust={cacheBust}
      config={config}
      jobs={jobs}
      onRename={(id, name) => doc.apply('重命名', renameCard(doc.get(), id, name))}
      onSetCurrentVersion={(id, versionId) => doc.apply('切换当前版本', setCurrentVersion(doc.get(), id, versionId))}
      onImportVersion={onImportVersion}
      onDuplicate={() => engine.duplicateSelection()}
      onDelete={() => engine.deleteSelection()}
      onBringToFront={() => engine.reorderSelection('front')}
      onAlign={(action) => engine.alignSelection(action)}
      onReveal={(path) => window.anye.revealInFinder(path)}
      onGenerate={onGenerate}
      onRegenDownstream={onRegenDownstream}
      onLockRef={(refId, lockedVersionId) =>
        doc.apply(lockedVersionId ? '锁定版本' : '解锁版本', setRefLockedVersion(doc.get(), refId, lockedVersionId))
      }
      onResizeRef={(refId, logical, lockAspect) =>
        doc.apply('调整引用尺寸', resizeRefLogical(doc.get(), refId, logical, lockAspect))
      }
      onUpdateDecor={(id, patch) => doc.apply('编辑页面装饰', updateDecor(doc.get(), id, patch))}
      onNudgeSiblingOrder={(id, direction) =>
        doc.apply(direction === 'forward' ? '上移一层' : '下移一层', nudgeSiblingOrder(doc.get(), id, direction))
      }
      onRemoveInput={(id, index) => doc.apply('解除绑定', removePromptInput(doc.get(), id, index))}
      onMoveInput={(id, index, delta) => doc.apply('调整输入顺序', movePromptInput(doc.get(), id, index, delta))}
      onSettings={(id, settings: Partial<PromptSettings>) => doc.apply('修改生成参数', updatePrompt(doc.get(), id, { settings }))}
      onSelectCard={(id) => {
        session.selection.set([id]);
        engine.zoomToCard(id);
      }}
      onNewPrompt={() => engine.createPromptFromSelection()}
      onCreatePromptFromTemplate={(template) => engine.createPromptFromTemplate(template)}
      onUpdateTheme={(id, patch) => doc.apply('编辑主题卡', updateTheme(doc.get(), id, patch))}
      onSetActiveTheme={(id) => doc.apply(id ? '设为生效主题卡' : '取消生效主题卡', setActiveTheme(doc.get(), id))}
      onUpdatePage={(id, patch) => doc.apply('编辑页面框', updatePage(doc.get(), id, patch))}
      onSetPagePreset={(id, presetId) => doc.apply('更换设备', setPagePreset(doc.get(), id, presetId))}
      exports={exports}
      onReplaceLowFi={onReplaceLowFi}
      onExportPage={onExportPage}
      onPlaceInPage={onPlaceInPage}
      onStyleFromRef={onStyleFromRef}
      onCopyPage={onCopyPage}
      onExportPagePack={onExportPagePack}
      onImportPagePack={onImportPagePack}
      blockActions={{
        busy: assistantBusy,
        decompose: (pageId) => void assistant.decomposePage(pageId),
        writePrompts: (pageId) => void assistant.writeBlockPrompts(pageId),
        addBlock: (pageId) => {
          const added = addBlock(doc.get(), pageId, () => crypto.randomUUID());
          if (!added) return;
          doc.apply('新增区块', added.state);
          session.selection.set([added.blockId]);
        },
        update: (id, patch) => doc.apply('编辑区块', updateBlock(doc.get(), id, patch)),
        refreshCrop: (blockId) => void assistant.refreshBlockCrop(blockId),
        updateSketchText: (id, patch) => doc.apply('编辑草图文字', updateSketchText(doc.get(), id, patch)),
        sketchToWireframe: (pageId) =>
          void startSketchWireframe(session, pageId)
            .then((promptId) => onGenerate(promptId))
            .catch((error: unknown) => onToast(error instanceof Error ? error.message : String(error), 'error')),
      }}
      elementActions={{
        busy: assistantBusy,
        list: (themeId) => void assistant.listElements('', themeId),
        setBenchmark: (imageCardId) =>
          doc.apply(imageCardId ? '设为风格基准' : '取消风格基准', setStyleBenchmark(doc.get(), imageCardId)),
      }}
      themeMarkdownActions={{
        copy: async (themeId) => {
          const md = themeMarkdownFor(doc.get(), themeId, session.name, false);
          if (!md) throw new Error('找不到这张主题卡');
          await window.anye.copyText(md.markdown);
        },
        save: async (themeId) => {
          const md = themeMarkdownFor(doc.get(), themeId, session.name, true);
          if (!md) throw new Error('找不到这张主题卡');
          return window.anye.saveThemeMarkdown(md.name, md.markdown);
        },
      }}
      wireframeActions={{
        fromImage: (imageCardId) => {
          const created = createWireframePrompt(doc.get(), imageCardId, () => crypto.randomUUID());
          if (!created) return;
          doc.apply('转线框', created.state);
          session.selection.set([created.promptId]);
          onGenerate(created.promptId);
        },
        fromPage: (pageId) => {
          const created = wireframeFromPage(doc.get(), pageId, () => crypto.randomUUID());
          if (!created) return;
          doc.apply('转线框', created.state);
          onGenerate(created.promptId);
        },
        newPage: (imageCardId) => {
          const created = newPageFromImageCard(doc.get(), imageCardId, () => crypto.randomUUID());
          if (!created) return;
          doc.apply('用图像卡新建页面框', created.state);
          session.selection.set([created.pageId]);
          engine.zoomToCard(created.pageId);
        },
        useBaseCard: (pageId) => {
          const page = doc.get().cards.find((c): c is PageCard => c.id === pageId && isPageCard(c));
          if (page?.baseCardId) doc.apply('换低保真原型', setPageBaseFromCard(doc.get(), pageId, page.baseCardId));
        },
      }}
      corpusActions={{
        refineImage: (imageCardId) => {
          void (async () => {
            try {
              const skills = await window.anye.enabledCorpusSkills();
              const entries = await window.anye.enabledCorpusEntries();
              const resolved = resolveRefineWorkflow(skills);
              const text = buildRefinePromptText(resolved.workflowMd, resolved.title);
              const created = createCorpusRefinePrompt(
                doc.get(),
                imageCardId,
                text,
                { entryIds: entries.map((entry) => entry.id), skillId: resolved.skillId },
                () => crypto.randomUUID(),
              );
              if (!created) return;
              doc.apply('按沉淀重构', created.state);
              session.selection.set([created.promptId]);
              onGenerate(created.promptId);
            } catch (error) {
              onToast(error instanceof Error ? error.message : String(error), 'error');
            }
          })();
        },
        refinePage: (pageId) => {
          void (async () => {
            try {
              const skills = await window.anye.enabledCorpusSkills();
              const entries = await window.anye.enabledCorpusEntries();
              const resolved = resolveRefineWorkflow(skills);
              const text = buildRefinePromptText(resolved.workflowMd, resolved.title);
              const created = corpusRefineFromPage(
                doc.get(),
                pageId,
                text,
                { entryIds: entries.map((entry) => entry.id), skillId: resolved.skillId },
                () => crypto.randomUUID(),
              );
              if (!created) {
                onToast('页面需要有低保真原型才能按沉淀重构', 'error');
                return;
              }
              doc.apply('按沉淀重构', created.state);
              session.selection.set([created.promptId]);
              onGenerate(created.promptId);
            } catch (error) {
              onToast(error instanceof Error ? error.message : String(error), 'error');
            }
          })();
        },
        scoreAndMaybePromote: (imageCardId, score) => {
          void (async () => {
            try {
              const prompt = corpusRefinePromptOf(doc.get(), imageCardId);
              if (!prompt?.corpusRun) {
                onToast('只有「按沉淀重构」的结果可以打分晋升', 'error');
                return;
              }
              if (score < CORPUS_SCORE_PROMOTE_MIN) {
                onToast(`已记 ${score} 分（未达 ${CORPUS_SCORE_PROMOTE_MIN}，不晋升）`);
                return;
              }
              const ok = window.confirm(`打分 ${score} ≥ ${CORPUS_SCORE_PROMOTE_MIN}。是否把本次用到的规范条目/技能晋升为已沉淀，并写入设计规范文稿？`);
              if (!ok) return;
              const entryIds = prompt.corpusRun.entryIds;
              const skillIds = prompt.corpusRun.skillId ? [prompt.corpusRun.skillId] : [];
              const next = await window.anye.settleDesignCorpus(entryIds, skillIds);
              const settledEntries = next.entries.filter((entry) => entryIds.includes(entry.id));
              const settledSkills = next.skills.filter((skill) => skillIds.includes(skill.id));
              const spec = await window.anye.readProjectDoc('designSpec');
              await window.anye.writeProjectDoc('designSpec', appendSettledSpecSection(spec.content, settledEntries, settledSkills));
              const summaries: Record<string, string> = { ...doc.get().corpusBindings.summaries };
              for (const entry of settledEntries) summaries[entry.id] = entry.summary;
              const enabledIds = next.entries.filter((entry) => entry.enabled).map((entry) => entry.id);
              doc.apply(
                '晋升设计沉淀',
                setCorpusBindings(doc.get(), bindCorpusEntries(doc.get().corpusBindings, enabledIds, summaries)),
              );
              onToast(`已晋升 ${settledEntries.length} 条规范、${settledSkills.length} 个技能`);
            } catch (error) {
              onToast(error instanceof Error ? error.message : String(error), 'error');
            }
          })();
        },
      }}
    />
  );
}));
