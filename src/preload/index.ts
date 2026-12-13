import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { AnyeApi, LaunchFlags, MenuCommand, ProjectFsChange } from '../shared/api';
import type { BenchProgress } from '../shared/bench';
import type { JobUpdate } from '../shared/generation';

const flagArg = process.argv.find((arg) => arg.startsWith('--anye-flags='));
const flags: LaunchFlags = flagArg
  ? (JSON.parse(flagArg.slice('--anye-flags='.length)) as LaunchFlags)
  : { uncapped: false, autoBench: false, m1Check: null, m2Check: null, m3Check: null, m4Check: null, m5Check: null, realCheck: false, checkImage: null };

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T): void => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: AnyeApi = {
  flags,

  getStartupInfo: () => ipcRenderer.invoke('app:startup'),
  chooseNewProjectDir: () => ipcRenderer.invoke('project:choose-new'),
  chooseProjectDir: () => ipcRenderer.invoke('project:choose-open'),
  openProject: (dir) => ipcRenderer.invoke('project:open', dir),
  saveProject: (dir, file) => ipcRenderer.invoke('project:save', dir, file),
  pickImages: () => ipcRenderer.invoke('images:pick'),
  importImages: (sources) => ipcRenderer.invoke('images:import', sources),
  pickUiMap: () => ipcRenderer.invoke('ui-map:pick'),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  revealInFinder: (path) => ipcRenderer.send('shell:reveal', path),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  saveThemeMarkdown: (name, markdown) => ipcRenderer.invoke('theme:save-markdown', name, markdown),
  listProjectDocs: () => ipcRenderer.invoke('docs:list'),
  readProjectDoc: (role) => ipcRenderer.invoke('docs:read', role),
  writeProjectDoc: (role, content) => ipcRenderer.invoke('docs:write', role, content),
  onCacheReady: (listener) => subscribe<string>('project:cache-ready', listener),
  onMenuCommand: (listener) => subscribe<MenuCommand>('menu:command', listener),
  onProjectFsChange: (listener) => subscribe<ProjectFsChange>('project:fs-change', listener),
  onFlushRequest: (handler) =>
    subscribe<void>('app:flush', () => {
      void handler().finally(() => ipcRenderer.send('app:flushed'));
    }),
  writeCheckFile: (name, content) => ipcRenderer.invoke('check:write', name, content),
  readCheckFile: (name) => ipcRenderer.invoke('check:read', name),

  getGenerationConfig: () => ipcRenderer.invoke('gen:config'),
  updateGenerationConfig: (patch) => ipcRenderer.invoke('gen:update-config', patch),
  setApiKey: (provider, key) => ipcRenderer.invoke('gen:set-key', provider, key),
  testConnection: (provider) => ipcRenderer.invoke('gen:test', provider),
  submitGeneration: (request) => ipcRenderer.invoke('gen:submit', request),
  cancelGeneration: (jobId) => ipcRenderer.send('gen:cancel', jobId),
  cancelAllGenerations: () => ipcRenderer.send('gen:cancel-all'),
  retryDownload: (jobId) => ipcRenderer.invoke('gen:retry-download', jobId),
  onGenerationUpdate: (listener) => subscribe<JobUpdate>('gen:update', listener),
  askAssistant: (request) => ipcRenderer.invoke('assistant:ask', request),
  exportPage: (projectDir, plan) => ipcRenderer.invoke('export:page', projectDir, plan),
  copyPagePng: (projectDir, plan) => ipcRenderer.invoke('page:copy-png', projectDir, plan),
  importPagePack: (projectDir) => ipcRenderer.invoke('page-pack:import', projectDir),
  importPagePackFromPath: (projectDir, candidate) => ipcRenderer.invoke('page-pack:import-path', projectDir, candidate),
  sampleLowFi: () => ipcRenderer.invoke('dev:sample-lowfi'),

  listPromptTemplates: () => ipcRenderer.invoke('templates:list'),
  exportConfig: () => ipcRenderer.invoke('config:export'),
  importConfig: () => ipcRenderer.invoke('config:import'),
  createPromptTemplate: (name, text, settings) => ipcRenderer.invoke('templates:create', name, text, settings),
  updatePromptTemplate: (id, patch) => ipcRenderer.invoke('templates:update', id, patch),
  removePromptTemplate: (id) => ipcRenderer.invoke('templates:remove', id),
  listDesignCorpus: () => ipcRenderer.invoke('corpus:list'),
  crystallizeDesignCorpus: (raw) => ipcRenderer.invoke('corpus:crystallize', raw),
  setCorpusEntryEnabled: (id, enabled) => ipcRenderer.invoke('corpus:set-entry-enabled', id, enabled),
  setCorpusSkillEnabled: (id, enabled) => ipcRenderer.invoke('corpus:set-skill-enabled', id, enabled),
  settleDesignCorpus: (entryIds, skillIds) => ipcRenderer.invoke('corpus:settle', entryIds, skillIds),
  removeCorpusEntry: (id) => ipcRenderer.invoke('corpus:remove-entry', id),
  removeCorpusSkill: (id) => ipcRenderer.invoke('corpus:remove-skill', id),
  enabledCorpusEntries: () => ipcRenderer.invoke('corpus:enabled-entries'),
  enabledCorpusSkills: () => ipcRenderer.invoke('corpus:enabled-skills'),
  refreshMissingVersions: () => ipcRenderer.invoke('project:refresh-missing'),

  prepareBench: (count) => ipcRenderer.invoke('bench:prepare', count),
  onBenchProgress: (listener) => subscribe<BenchProgress>('bench:progress', listener),
  saveBenchReport: (report) => ipcRenderer.invoke('bench:report', report),
  quit: () => ipcRenderer.send('app:quit'),
};

contextBridge.exposeInMainWorld('anye', api);
