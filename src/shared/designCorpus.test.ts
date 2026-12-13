import { describe, expect, it } from 'vitest';
import {
  appendSettledSpecSection,
  bindCorpusEntries,
  buildRefinePromptText,
  corpusSuffix,
  enforceEnableCaps,
  MAX_ENABLED_ENTRIES,
  parseDesignCorpus,
  resolveRefineWorkflow,
  type CorpusEntry,
  type CorpusSkill,
} from './designCorpus';

const entry = (id: string, enabled = false): CorpusEntry => ({
  id,
  title: id,
  summary: `摘要${id}`,
  tokens: { colors: '', typography: '', radius: '', spacing: '' },
  principles: [],
  donts: [],
  status: 'candidate',
  enabled,
  sourceExcerpt: '',
  createdAt: '2026-12-13T00:00:00.000Z',
});

const skill = (id: string, enabled = false): CorpusSkill => ({
  id,
  title: id,
  workflowMd: '流程',
  boundEntryIds: [],
  status: 'candidate',
  enabled,
  sourceExcerpt: '',
  createdAt: '2026-12-13T00:00:00.000Z',
});

describe('designCorpus', () => {
  it('启用超限时关掉多余的', () => {
    const file = enforceEnableCaps({
      entries: [entry('a', true), entry('b', true), entry('c', true), entry('d', true)],
      skills: [skill('s1', true), skill('s2', true)],
    });
    expect(file.entries.filter((e) => e.enabled)).toHaveLength(MAX_ENABLED_ENTRIES);
    expect(file.skills.filter((s) => s.enabled)).toHaveLength(1);
  });

  it('corpusSuffix 按绑定顺序拼接', () => {
    const bindings = bindCorpusEntries(null, ['b', 'a'], { a: '甲', b: '乙' });
    expect(corpusSuffix(bindings)).toContain('1. 乙');
    expect(corpusSuffix(bindings)).toContain('2. 甲');
  });

  it('无启用技能时用默认工作流', () => {
    const resolved = resolveRefineWorkflow([skill('s1', false)]);
    expect(resolved.skillId).toBeNull();
    expect(resolved.title).toBe('通用旗舰克制');
    expect(buildRefinePromptText(resolved.workflowMd, resolved.title)).toContain('{{Image 1}}');
  });

  it('晋升段追加到设计规范文稿', () => {
    const md = appendSettledSpecSection('# 规范', [entry('e1')], [skill('s1')], new Date('2026-12-13T00:00:00Z'));
    expect(md).toContain('## 沉淀采纳（2026-12-13）');
    expect(md).toContain('### e1');
    expect(md).toContain('重构技能 · s1');
  });

  it('解析损坏数据为空库', () => {
    expect(parseDesignCorpus(null)).toEqual({ entries: [], skills: [] });
  });
});
