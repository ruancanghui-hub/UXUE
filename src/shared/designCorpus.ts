/** 设计沉淀库：规范条目 + 重构技能（跨项目，userData/design-corpus.json） */

export const CORPUS_FILE = 'design-corpus.json';
export const MAX_ENABLED_ENTRIES = 3;
export const MAX_ENABLED_SKILLS = 1;
export const CORPUS_SCORE_PROMOTE_MIN = 6;

export type CorpusStatus = 'candidate' | 'settled';

export interface CorpusTokens {
  colors: string;
  typography: string;
  radius: string;
  spacing: string;
}

export interface CorpusEntry {
  id: string;
  title: string;
  /** 日常生图注入用的短摘要 */
  summary: string;
  tokens: CorpusTokens;
  principles: string[];
  donts: string[];
  status: CorpusStatus;
  enabled: boolean;
  sourceExcerpt: string;
  createdAt: string;
  settledAt?: string;
}

export interface CorpusSkill {
  id: string;
  title: string;
  workflowMd: string;
  boundEntryIds: string[];
  status: CorpusStatus;
  enabled: boolean;
  sourceExcerpt: string;
  createdAt: string;
  settledAt?: string;
}

export interface DesignCorpusFile {
  entries: CorpusEntry[];
  skills: CorpusSkill[];
}

export interface CorpusEntryDraft {
  title: string;
  summary: string;
  tokens: CorpusTokens;
  principles: string[];
  donts: string[];
  sourceExcerpt?: string;
}

export interface CorpusSkillDraft {
  title: string;
  workflowMd: string;
  /** 结晶批次内条目下标，写入时换成 id */
  boundEntryIndexes?: number[];
  sourceExcerpt?: string;
}

export interface CorpusCrystallizeResult {
  reply: string;
  entries: CorpusEntryDraft[];
  skills: CorpusSkillDraft[];
}

/**
 * 无助手时的本地兜底结晶：从规范原料里抽出一条条目 + 一条重构技能。
 * 特别适配 HIG / 旗舰克制类长提示（色值、字号、圆角、原则列表）。
 */
export function localCrystallizeFromRaw(raw: string): CorpusCrystallizeResult {
  const text = raw.trim();
  const apple = /Apple|HIG|iOS|SF Symbols|Large Title|#F2F2F7|#8E8E93/i.test(text);
  const title = apple ? 'Apple HIG · 旗舰克制' : '规范原料结晶';
  const colors =
    collectMatches(text, /#[0-9A-Fa-f]{6}\b/g).slice(0, 6).join(' · ') ||
    (apple ? '底 #F2F2F7 · 卡 #FFFFFF · 次级灰 #8E8E93 · 主色按品牌' : '');
  const typography = apple
    ? '大标题 34 Bold；标题 17 Semibold；辅助 13；核心数据超大加粗 + 等宽数字'
    : pickLine(text, /字号|字体|Typography|Large Title/i) || '';
  const radius = apple ? '16–20pt' : pickLine(text, /圆角|radius/i) || '';
  const spacing = apple ? '用留白与背景色差分层，忌密排与分割线堆叠' : pickLine(text, /间距|留白|Whitespace/i) || '';
  const principles = bulletish(text).slice(0, 8);
  const donts = apple
    ? ['装饰性边框与重阴影', '多主按钮抢视线', '细分割线堆叠', '图标线宽不一']
    : principles.slice(0, 3).map((p) => `避免违背：${p}`);
  const summary = apple
    ? '用留白与背景色差分层；大标题导航；每屏一个主 CTA；顶底栏毛玻璃；线性极简图标。'
    : (principles[0] || text.slice(0, 80)).replace(/\s+/g, ' ');
  const workflowMd = [
    '基于提供的界面截图，在保留全部核心功能与信息的前提下彻底重构 UI。',
    '',
    '1. 先指出最不达标的 3 个具体问题。',
    '2. 按下列 Token 与原则提升层级与呼吸感。',
    `   - 色：${colors || '按品牌主色 + 系统浅灰底'}`,
    `   - 字：${typography || '建立标题/正文/辅助三级对比'}`,
    `   - 圆角：${radius || '内容容器大圆角'}`,
    `   - 间距：${spacing || '用留白代替分割线'}`,
    '3. 每屏只保留 1 个高饱和主行动按钮；其余弱化为文字链或浅胶囊。',
    '4. 直接输出完整高保真界面，保留原文字，不要在图上叠解说。',
    '',
    '【原料摘要】',
    text.slice(0, 1800),
  ].join('\n');
  return {
    reply: `（本地结晶）已从原料抽出 1 条规范条目「${title}」和 1 个重构技能。`,
    entries: [
      {
        title,
        summary,
        tokens: { colors, typography, radius, spacing },
        principles: principles.length ? principles : ['克制留白', '明确层级', '单主 CTA'],
        donts,
      },
    ],
    skills: [{ title: `${title} · 重构`, workflowMd, boundEntryIndexes: [0] }],
  };
}

function collectMatches(text: string, re: RegExp): string[] {
  return [...text.matchAll(re)].map((m) => m[0]);
}

function pickLine(text: string, re: RegExp): string {
  const line = text.split('\n').find((row) => re.test(row));
  return line ? line.replace(/^[-*·\s]+/, '').trim().slice(0, 120) : '';
}

function bulletish(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[-*•]|\d+\.\s|\*\*.+\*\*/.test(line))
    .map((line) => line.replace(/^[-*•]\s*/, '').replace(/^\d+\.\s*/, '').replace(/\*\*/g, '').trim())
    .filter((line) => line.length >= 4 && line.length <= 80)
    .slice(0, 12);
}

/** 项目绑定：生成与过期检测用缓存摘要，不依赖全局库是否在 */
export interface CorpusBindings {
  entryIds: string[];
  summaries: Record<string, string>;
}

export interface CorpusRunMeta {
  entryIds: string[];
  skillId: string | null;
}

export function emptyCorpus(): DesignCorpusFile {
  return { entries: [], skills: [] };
}

export function emptyCorpusBindings(): CorpusBindings {
  return { entryIds: [], summaries: {} };
}

export function parseCorpusBindings(raw: unknown): CorpusBindings {
  if (!raw || typeof raw !== 'object') return emptyCorpusBindings();
  const value = raw as Record<string, unknown>;
  const entryIds = Array.isArray(value.entryIds)
    ? value.entryIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_ENABLED_ENTRIES)
    : [];
  const summaries: Record<string, string> = {};
  if (value.summaries && typeof value.summaries === 'object' && !Array.isArray(value.summaries)) {
    for (const [id, text] of Object.entries(value.summaries as Record<string, unknown>)) {
      if (typeof text === 'string' && text.trim()) summaries[id] = text.trim();
    }
  }
  return { entryIds, summaries };
}

/** 日常生图附加段：主题后缀与界面感觉之后 */
export function corpusSuffix(bindings: CorpusBindings | null | undefined): string {
  if (!bindings || bindings.entryIds.length === 0) return '';
  const parts = bindings.entryIds
    .map((id) => bindings.summaries[id]?.trim())
    .filter((text): text is string => !!text);
  if (parts.length === 0) return '';
  return `【设计沉淀 · 规范条目】\n${parts.map((text, i) => `${i + 1}. ${text}`).join('\n')}`;
}

export function bindCorpusEntries(
  prev: CorpusBindings | null | undefined,
  entryIds: readonly string[],
  summaries: Record<string, string>,
): CorpusBindings {
  const ids = [...new Set(entryIds)].slice(0, MAX_ENABLED_ENTRIES);
  const nextSummaries: Record<string, string> = {};
  for (const id of ids) {
    const text = (summaries[id] ?? prev?.summaries[id] ?? '').trim();
    if (text) nextSummaries[id] = text;
  }
  return { entryIds: ids, summaries: nextSummaries };
}

export function appendSettledSpecSection(existing: string, entries: readonly CorpusEntry[], skills: readonly CorpusSkill[], now = new Date()): string {
  const stamp = now.toISOString().slice(0, 10);
  const blocks: string[] = [`\n\n## 沉淀采纳（${stamp}）\n`];
  for (const entry of entries) {
    blocks.push(`### ${entry.title}\n`);
    blocks.push(`${entry.summary}\n`);
    if (entry.principles.length) blocks.push(`**原则**\n${entry.principles.map((p) => `- ${p}`).join('\n')}\n`);
    if (entry.donts.length) blocks.push(`**禁忌**\n${entry.donts.map((p) => `- ${p}`).join('\n')}\n`);
    const t = entry.tokens;
    if (t.colors || t.typography || t.radius || t.spacing) {
      blocks.push(
        `**Token**\n- 色：${t.colors || '—'}\n- 字：${t.typography || '—'}\n- 圆角：${t.radius || '—'}\n- 间距：${t.spacing || '—'}\n`,
      );
    }
  }
  for (const skill of skills) {
    blocks.push(`### 重构技能 · ${skill.title}\n`);
    blocks.push(`${skill.workflowMd.trim()}\n`);
  }
  return `${existing.trimEnd()}${blocks.join('\n')}`;
}

/** 内置默认重构技能（无启用技能时兜底） */
export const DEFAULT_CORPUS_SKILL_WORKFLOW = `你是资深产品视觉总监。请基于提供的界面截图，在保留全部核心功能与信息的前提下重构 UI，达到旗舰应用的克制与清晰。

# 原则
1. 克制与呼吸感：去掉装饰性边框、多余分割线与重阴影；用留白和背景色差分层；内容容器大圆角。
2. 明确层级：大标题导航；核心数据超大加粗；辅助说明用次级灰；每屏只保留 1 个高饱和主行动按钮，其余弱化为文字链或浅胶囊。
3. 材质：顶栏/底栏可用半透明毛玻璃；图标线性极简、线宽一致。
4. 拇指友好：高频操作靠下半屏；次要设置收入更多菜单或 Sheet。

# 输出到画面
直接画出重构后的高保真界面，保留原文字与信息架构，不要解说文字叠在图上。`;

export function resolveRefineWorkflow(skills: readonly CorpusSkill[]): { skillId: string | null; workflowMd: string; title: string } {
  const enabled = skills.find((skill) => skill.enabled);
  if (enabled) return { skillId: enabled.id, workflowMd: enabled.workflowMd, title: enabled.title };
  return { skillId: null, workflowMd: DEFAULT_CORPUS_SKILL_WORKFLOW, title: '通用旗舰克制' };
}

export function buildRefinePromptText(workflowMd: string, skillTitle: string): string {
  return [
    `【按沉淀重构 · ${skillTitle}】`,
    '以 {{Image 1}} 为底稿，保留全部核心功能、信息与文案可读性，按下列工作流彻底提升视觉品质与层级，输出一张完整高保真界面。',
    '',
    workflowMd.trim(),
  ].join('\n');
}

export function emptyTokens(): CorpusTokens {
  return { colors: '', typography: '', radius: '', spacing: '' };
}

export function parseTokens(raw: unknown): CorpusTokens {
  if (!raw || typeof raw !== 'object') return emptyTokens();
  const value = raw as Record<string, unknown>;
  const text = (input: unknown): string => (typeof input === 'string' ? input.trim() : '');
  return {
    colors: text(value.colors),
    typography: text(value.typography),
    radius: text(value.radius),
    spacing: text(value.spacing),
  };
}

export function parseEntry(value: unknown): CorpusEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.summary !== 'string') return null;
  const strings = (input: unknown): string[] =>
    Array.isArray(input) ? input.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean) : [];
  const status: CorpusStatus = raw.status === 'settled' ? 'settled' : 'candidate';
  return {
    id: raw.id,
    title: raw.title.trim() || '未命名条目',
    summary: raw.summary.trim(),
    tokens: parseTokens(raw.tokens),
    principles: strings(raw.principles),
    donts: strings(raw.donts),
    status,
    enabled: raw.enabled === true,
    sourceExcerpt: typeof raw.sourceExcerpt === 'string' ? raw.sourceExcerpt : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
    ...(typeof raw.settledAt === 'string' ? { settledAt: raw.settledAt } : {}),
  };
}

export function parseSkill(value: unknown): CorpusSkill | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.workflowMd !== 'string') return null;
  const status: CorpusStatus = raw.status === 'settled' ? 'settled' : 'candidate';
  const boundEntryIds = Array.isArray(raw.boundEntryIds)
    ? raw.boundEntryIds.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    id: raw.id,
    title: raw.title.trim() || '未命名技能',
    workflowMd: raw.workflowMd,
    boundEntryIds,
    status,
    enabled: raw.enabled === true,
    sourceExcerpt: typeof raw.sourceExcerpt === 'string' ? raw.sourceExcerpt : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
    ...(typeof raw.settledAt === 'string' ? { settledAt: raw.settledAt } : {}),
  };
}

export function parseDesignCorpus(raw: unknown): DesignCorpusFile {
  if (!raw || typeof raw !== 'object') return emptyCorpus();
  const value = raw as Record<string, unknown>;
  const entries = (Array.isArray(value.entries) ? value.entries : []).map(parseEntry).filter((item): item is CorpusEntry => item !== null);
  const skills = (Array.isArray(value.skills) ? value.skills : []).map(parseSkill).filter((item): item is CorpusSkill => item !== null);
  return enforceEnableCaps({ entries, skills });
}

/** 启用超限时保留先出现的，关掉多余的 */
export function enforceEnableCaps(file: DesignCorpusFile): DesignCorpusFile {
  let entryBudget = MAX_ENABLED_ENTRIES;
  const entries = file.entries.map((entry) => {
    if (!entry.enabled) return entry;
    if (entryBudget <= 0) return { ...entry, enabled: false };
    entryBudget -= 1;
    return entry;
  });
  let skillBudget = MAX_ENABLED_SKILLS;
  const skills = file.skills.map((skill) => {
    if (!skill.enabled) return skill;
    if (skillBudget <= 0) return { ...skill, enabled: false };
    skillBudget -= 1;
    return skill;
  });
  return { entries, skills };
}

export function parseCorpusRun(raw: unknown): CorpusRunMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const entryIds = Array.isArray(value.entryIds)
    ? value.entryIds.filter((id): id is string => typeof id === 'string')
    : [];
  const skillId = typeof value.skillId === 'string' ? value.skillId : null;
  return { entryIds, skillId };
}
