import { describe, expect, it } from 'vitest';
import { defaultRegions, isPageCard, isPromptCard, type Version } from '../../../shared/project';
import {
  addCards,
  createStyleFromRefPrompt,
  duplicatePage,
  layoutNewCards,
  newPageCard,
  STYLE_REF_SENTENCE,
  type DocState,
} from './operations';

let n = 0;
const makeId = (): string => `s-${++n}`;

function empty(): DocState {
  return { cards: [], regions: defaultRegions(), activeThemeCardId: null, corpusBindings: { entryIds: [], summaries: {} } };
}

function version(id: string): Version {
  return {
    id,
    file: `assets/${id}.png`,
    width: 1024,
    height: 1024,
    createdAt: '2026-01-01T00:00:00.000Z',
    origin: 'import',
  };
}

describe('createStyleFromRefPrompt', () => {
  it('binds style ref on one element prompt without touching other list prompts', () => {
    const [image] = layoutNewCards([version('ref')], 100, 100, makeId);
    let state = addCards(empty(), [image]);
    const created = createStyleFromRefPrompt(state, image.id, '喝水图标', { useTheme: false }, makeId);
    expect(created).not.toBeNull();
    state = created!.state;
    const prompt = state.cards.find((c) => c.id === created!.promptId);
    expect(prompt && isPromptCard(prompt)).toBe(true);
    if (!prompt || !isPromptCard(prompt)) return;
    expect(prompt.purpose).toBe('element');
    expect(prompt.name).toBe('喝水图标');
    expect(prompt.styleRefCardId).toBe(image.id);
    expect(prompt.inputs[0]).toBe(image.id);
    expect(prompt.text.startsWith(STYLE_REF_SENTENCE)).toBe(true);
    expect(prompt.text).toContain('【内容】喝水图标');
    expect(prompt.settings.useTheme).toBe(false);
  });

  it('rejects empty content or missing image', () => {
    const [image] = layoutNewCards([version('ref')], 100, 100, makeId);
    const state = addCards(empty(), [image]);
    expect(createStyleFromRefPrompt(state, image.id, '  ', {}, makeId)).toBeNull();
    expect(createStyleFromRefPrompt(state, 'nope', '图标', {}, makeId)).toBeNull();
  });
});

describe('duplicatePage', () => {
  it('names with 副本 and places to the right', () => {
    let state = empty();
    const page = newPageCard(state, { id: makeId(), name: '首页', base: version('base') });
    state = addCards(state, [page]);
    const result = duplicatePage(state, page.id, makeId);
    expect(result).not.toBeNull();
    const copy = result!.state.cards.find((c) => c.id === result!.pageId);
    expect(copy && isPageCard(copy)).toBe(true);
    if (!copy || !isPageCard(copy)) return;
    expect(copy.name).toBe('首页 副本');
    expect(copy.x).toBeGreaterThan(page.x + page.width);
    expect(copy.y).toBe(page.y);
  });
});
