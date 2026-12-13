import { describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DesignCorpusStore } from '../designCorpusStore';
import { MockAssistant } from './providers';
import { localCrystallizeFromRaw } from '../../shared/designCorpus';
import { sanitizeCorpusCrystallize, CORPUS_CRYSTALLIZE_SCHEMA } from '../../shared/assistant';

const HIG_RAW = `# 角色与目标
你是一位拥有 10 年经验的 Apple Human Interface Guidelines (HIG) 资深设计总监。请基于我提供的【现有界面截图/代码】，在保留所有核心功能与信息的前提下，对 UI 进行彻底重构，使其达到 iOS 原生旗舰应用的审美与体验水准。

# 核心设计原则（Apple 风格拆解）
1. **克制与呼吸感（Deference & Whitespace）**：
   - 剔除所有装饰性边框、多余分割线和重阴影。
   - 用“留白”和“背景色差”代替分割线来区分信息层级：页面底层使用系统浅灰（#F2F2F7），内容容器使用纯白卡片（#FFFFFF），大圆角（16pt - 20pt）。
2. **明确的视觉层级（Clarity & Typography）**：
   - 采用 iOS 经典大标题导航（Large Title，34pt Bold），向下滚动时平滑收起。
   - 建立严格的字号与字重对比：核心数据用超大号加粗并开启等宽数字（Tabular Figures），标题用 17pt Semi-bold，辅助说明用 13pt 系统次级灰（#8E8E93）。
   - 每个屏幕只保留 1 个高饱和度的主行动按钮（Primary CTA），其余操作弱化为文字链或半透明胶囊按钮。
3. **材质与光影（Depth & Materials）**：
   - 底部导航栏、顶部悬浮栏使用半透明毛玻璃材质（Blur + 80% 透明度），让底层内容滚动时隐约透出。
   - 图标统一使用 SF Symbols 风格的线性/双色极简图标，线条粗细保持一致。
4. **拇指友好交互（Ergonomics）**：
   - 核心高频操作集中在屏幕下半部分；次要设置项折叠进右上角“更多（...）”菜单或二级 Sheet 弹窗中。

# 业务背景补充（请根据你的 App 修改）
- **App 类型**：[例如：智能硬件健康监测 / 效率工具 / 社交]
- **品牌主色**：[例如：活力橙 #FF6B00 / 苹果蓝 #007AFF]
- **希望重点优化的痛点**：[例如：目前首页信息太拥挤、按钮太多、缺乏高级感]

# 输出要求
1. 先指出我现有界面中“最不苹果”的 3 个具体问题。
2. 输出一套完整的新版设计规范（色值、字号、圆角、间距的 Token 表）。
3. 给出重构后的高保真界面方案（或可直接运行的前端/移动端代码）。`;

describe('结晶 HIG 原料', () => {
  it('本地模拟助手 + store 能吸收整段 HIG 提示', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'anye-corpus-'));
    try {
      const store = new DesignCorpusStore(dir);
      await store.load();
      const assistant = new MockAssistant();
      const response = await assistant.ask(
        {
          projectDir: '',
          projectName: '设计沉淀',
          message: HIG_RAW,
          history: [],
          images: [],
          activeTheme: null,
          selectedPrompts: [],
          task: 'crystallizeCorpus',
        },
        'local-mock',
        new AbortController().signal,
      );
      expect(response.corpusEntries.length).toBeGreaterThan(0);
      expect(response.corpusSkills.length).toBeGreaterThan(0);
      const corpus = await store.addFromDrafts(response.corpusEntries, response.corpusSkills, HIG_RAW);
      expect(corpus.entries.length).toBeGreaterThan(0);
      expect(corpus.skills.length).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('CORPUS schema 可 JSON 序列化（供 OpenAI / NewAPI）', () => {
    const json = JSON.stringify(CORPUS_CRYSTALLIZE_SCHEMA);
    expect(json).toContain('"entries"');
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it('sanitize 容忍缺字段', () => {
    const out = sanitizeCorpusCrystallize({
      reply: 'ok',
      entries: [{ title: 'a', summary: 'b', tokens: null, principles: null, donts: ['x'] }],
      skills: [{ title: 's', workflowMd: 'do', boundEntryIndexes: [0] }],
    });
    expect(out.corpusEntries).toHaveLength(1);
    expect(out.corpusSkills).toHaveLength(1);
  });

  it('本地兜底能消化整段 HIG 提示', async () => {
    const fallback = localCrystallizeFromRaw(HIG_RAW);
    expect(fallback.entries[0]?.title).toContain('HIG');
    expect(fallback.entries[0]?.tokens.colors).toContain('#F2F2F7');
    expect(fallback.skills[0]?.workflowMd).toContain('主行动按钮');
    const dir = await mkdtemp(join(tmpdir(), 'anye-corpus-local-'));
    try {
      const store = new DesignCorpusStore(dir);
      await store.load();
      const corpus = await store.addFromDrafts(fallback.entries, fallback.skills, HIG_RAW);
      expect(corpus.entries).toHaveLength(1);
      expect(corpus.skills).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
