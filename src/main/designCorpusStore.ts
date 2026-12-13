import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CORPUS_FILE,
  emptyCorpus,
  enforceEnableCaps,
  MAX_ENABLED_ENTRIES,
  MAX_ENABLED_SKILLS,
  parseDesignCorpus,
  parseEntry,
  parseSkill,
  type CorpusEntry,
  type CorpusEntryDraft,
  type CorpusSkill,
  type CorpusSkillDraft,
  type DesignCorpusFile,
} from '../shared/designCorpus';

/**
 * 全局设计沉淀库，存在 userData/design-corpus.json。
 */
export class DesignCorpusStore {
  private file: DesignCorpusFile = emptyCorpus();
  private loaded = false;

  constructor(private readonly dir: string) {}

  async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = JSON.parse(await readFile(join(this.dir, CORPUS_FILE), 'utf8')) as unknown;
      this.file = parseDesignCorpus(raw);
    } catch {
      this.file = emptyCorpus();
    }
  }

  snapshot(): DesignCorpusFile {
    return cloneFile(this.file);
  }

  async addFromDrafts(
    entryDrafts: readonly CorpusEntryDraft[],
    skillDrafts: readonly CorpusSkillDraft[],
    sourceExcerpt: string,
  ): Promise<DesignCorpusFile> {
    const now = new Date().toISOString();
    const excerpt = sourceExcerpt.trim().slice(0, 2000);
    const createdEntries: CorpusEntry[] = entryDrafts.map((draft) => ({
      id: randomUUID(),
      title: draft.title.trim() || '未命名条目',
      summary: draft.summary.trim(),
      tokens: draft.tokens,
      principles: draft.principles,
      donts: draft.donts,
      status: 'candidate',
      enabled: false,
      sourceExcerpt: (draft.sourceExcerpt ?? excerpt).slice(0, 2000),
      createdAt: now,
    }));
    const createdSkills: CorpusSkill[] = skillDrafts.map((draft) => {
      const bound = (draft.boundEntryIndexes ?? [])
        .map((index) => createdEntries[index]?.id)
        .filter((id): id is string => !!id);
      return {
        id: randomUUID(),
        title: draft.title.trim() || '未命名技能',
        workflowMd: draft.workflowMd.trim(),
        boundEntryIds: bound,
        status: 'candidate',
        enabled: false,
        sourceExcerpt: (draft.sourceExcerpt ?? excerpt).slice(0, 2000),
        createdAt: now,
      };
    });
    this.file = {
      entries: [...this.file.entries, ...createdEntries],
      skills: [...this.file.skills, ...createdSkills],
    };
    await this.persist();
    return this.snapshot();
  }

  async setEntryEnabled(id: string, enabled: boolean): Promise<DesignCorpusFile> {
    const index = this.file.entries.findIndex((entry) => entry.id === id);
    if (index < 0) throw new Error('找不到这条规范条目');
    if (enabled) {
      const enabledCount = this.file.entries.filter((entry) => entry.enabled && entry.id !== id).length;
      if (enabledCount >= MAX_ENABLED_ENTRIES) {
        throw new Error(`同时最多启用 ${MAX_ENABLED_ENTRIES} 条规范条目`);
      }
    }
    this.file = {
      ...this.file,
      entries: this.file.entries.map((entry) => (entry.id === id ? { ...entry, enabled } : entry)),
    };
    await this.persist();
    return this.snapshot();
  }

  async setSkillEnabled(id: string, enabled: boolean): Promise<DesignCorpusFile> {
    const index = this.file.skills.findIndex((skill) => skill.id === id);
    if (index < 0) throw new Error('找不到这个重构技能');
    if (enabled) {
      const enabledCount = this.file.skills.filter((skill) => skill.enabled && skill.id !== id).length;
      if (enabledCount >= MAX_ENABLED_SKILLS) {
        throw new Error(`同时最多启用 ${MAX_ENABLED_SKILLS} 个重构技能`);
      }
    }
    this.file = {
      ...this.file,
      skills: this.file.skills.map((skill) => (skill.id === id ? { ...skill, enabled } : skill)),
    };
    await this.persist();
    return this.snapshot();
  }

  async settle(entryIds: readonly string[], skillIds: readonly string[]): Promise<DesignCorpusFile> {
    const now = new Date().toISOString();
    const entrySet = new Set(entryIds);
    const skillSet = new Set(skillIds);
    this.file = {
      entries: this.file.entries.map((entry) =>
        entrySet.has(entry.id) ? { ...entry, status: 'settled', settledAt: now, enabled: true } : entry,
      ),
      skills: this.file.skills.map((skill) =>
        skillSet.has(skill.id) ? { ...skill, status: 'settled', settledAt: now, enabled: true } : skill,
      ),
    };
    this.file = enforceEnableCaps(this.file);
    // 晋升的条目尽量保住 enabled：若被 cap 关掉，再优先打开本次 settle 的
    this.file = preferEnabled(this.file, entryIds, skillIds);
    await this.persist();
    return this.snapshot();
  }

  async removeEntry(id: string): Promise<DesignCorpusFile> {
    this.file = {
      entries: this.file.entries.filter((entry) => entry.id !== id),
      skills: this.file.skills.map((skill) => ({
        ...skill,
        boundEntryIds: skill.boundEntryIds.filter((bound) => bound !== id),
      })),
    };
    await this.persist();
    return this.snapshot();
  }

  async removeSkill(id: string): Promise<DesignCorpusFile> {
    this.file = {
      entries: this.file.entries,
      skills: this.file.skills.filter((skill) => skill.id !== id),
    };
    await this.persist();
    return this.snapshot();
  }

  /** 导入：同 id 覆盖，新的追加 */
  async importMany(incoming: DesignCorpusFile): Promise<number> {
    const entries = (incoming.entries ?? []).map(parseEntry).filter((item): item is CorpusEntry => item !== null);
    const skills = (incoming.skills ?? []).map(parseSkill).filter((item): item is CorpusSkill => item !== null);
    if (entries.length === 0 && skills.length === 0) return 0;
    const entryById = new Map(entries.map((item) => [item.id, item]));
    const skillById = new Map(skills.map((item) => [item.id, item]));
    const keptEntries = this.file.entries.map((item) => entryById.get(item.id) ?? item);
    const keptSkills = this.file.skills.map((item) => skillById.get(item.id) ?? item);
    const addedEntries = entries.filter((item) => !this.file.entries.some((existing) => existing.id === item.id));
    const addedSkills = skills.filter((item) => !this.file.skills.some((existing) => existing.id === item.id));
    this.file = enforceEnableCaps({
      entries: [...keptEntries, ...addedEntries],
      skills: [...keptSkills, ...addedSkills],
    });
    await this.persist();
    return entries.length + skills.length;
  }

  private async persist(): Promise<void> {
    await writeFile(join(this.dir, CORPUS_FILE), JSON.stringify(this.file, null, 2));
  }
}

function cloneFile(file: DesignCorpusFile): DesignCorpusFile {
  return {
    entries: file.entries.map((entry) => ({ ...entry, tokens: { ...entry.tokens }, principles: [...entry.principles], donts: [...entry.donts] })),
    skills: file.skills.map((skill) => ({ ...skill, boundEntryIds: [...skill.boundEntryIds] })),
  };
}

function preferEnabled(file: DesignCorpusFile, entryIds: readonly string[], skillIds: readonly string[]): DesignCorpusFile {
  const wantEntries = new Set(entryIds);
  const wantSkills = new Set(skillIds);
  let entries = file.entries.map((entry) => ({ ...entry, enabled: wantEntries.has(entry.id) ? true : entry.enabled }));
  let skills = file.skills.map((skill) => ({ ...skill, enabled: wantSkills.has(skill.id) ? true : skill.enabled }));
  return enforceEnableCaps({ entries, skills });
}
