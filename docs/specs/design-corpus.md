# 规格：设计沉淀库（自进化规范）

> 术语以 [`CONTEXT.md`](../../CONTEXT.md) 为准：**设计沉淀库、规范条目、重构技能、规范原料、沉淀附加绑定、按沉淀重构**。  
> 决策来自 2026-12-13 grill-with-docs（Q1–Q20 全部采纳推荐项）。

## 0. 一句话

粘贴或回灌 UI 规范原料 → 助手结晶成规范条目与重构技能 → 项目绑定后日常生图吃条目摘要；显式「按沉淀重构」改图出新版本 → 仅对该结果打 1–10 分 → ≥6 确认后晋升沉淀并写回设计规范文稿。

## 1. 已锁定的决策

| # | 决策 | 选择 |
|---|---|---|
| Q1 | 落点 | 双层：全局设计沉淀库 + 可推入项目设计规范文稿 / 项目绑定 |
| Q2 | 原子 | 规范条目 + 重构技能 |
| Q3 | 打分 | 先打结果，再确认是否晋升对应条目/技能 |
| Q4 | 接入 | 日常注入条目摘要 + 显式按沉淀重构 |
| Q5 | 第一刀 | 完整最小环（不爬网） |
| Q6 | 存储 | `userData/design-corpus.json` |
| Q7 | 分数 | 1–10 整数，≥6 弹晋升 |
| Q8 | 晋升双写 | 设计规范文稿「沉淀采纳」段 + 项目绑定（不改主题卡四规则） |
| Q9 | 日常注入 | 仅条目 summary；技能只在显式重构用 |
| Q10 | 结晶 | 助手对话模型 |
| Q11 | 入口 | 左栏「沉淀」面板 + 粘贴原料框 + 属性栏打分 + 选中图/页重构 |
| Q12 | 重构落成 | 新建改图提示词卡并提交；无启用技能时用内置默认技能 |
| Q13 | 字段 | 见 §2 |
| Q14 | 主题卡 | 不改统一规则；用项目 `corpusBindings` |
| Q15 | 启用上限 | ≤3 条规范条目 + 1 个重构技能 |
| Q16 | 打分时机 | 仅「按沉淀重构」产出 |
| Q17 | 自学边界 | 手动粘贴 + 从设计规范文稿回灌；不爬网 |
| Q18 | 默认技能 | 内置「通用旗舰克制」 |
| Q19 | 配置备份 | 进导出/导入配置 |
| Q20 | 项目绑定 | `corpusBindings.entryIds` + 摘要缓存 |

## 2. 数据模型

### 全局 `design-corpus.json`

- **规范条目**：`id, title, summary, tokens, principles[], donts[], status(candidate\|settled), enabled, sourceExcerpt, createdAt, settledAt?`
- **重构技能**：`id, title, workflowMd, boundEntryIds[], status, enabled, sourceExcerpt, createdAt, settledAt?`
- 同时 `enabled` 的条目 ≤3、技能 ≤1

### 项目 `project.json`

```ts
corpusBindings: {
  entryIds: string[];
  /** 绑定时缓存的 summary，生成/过期检测不依赖全局库是否在 */
  summaries: Record<string, string>;
}
```

### 提示词卡

- `purpose: 'corpusRefine'`：按沉淀重构
- `corpusRun: { entryIds, skillId }`：本次用到的条目/技能，供打分晋升

## 3. 操作

- `corpus:list / upsert / setEnabled / settle / remove / importMany`
- `crystallizeCorpus(raw)`：助手 task=`crystallizeCorpus` → 写入候选
- `bindCorpusEntries(state, entryIds, summaries)`：更新项目绑定（≤3）
- `corpusSuffix(bindings)`：拼进生图全文（主题后缀与界面感觉之后）
- `createCorpusRefinePrompt`：图像卡右侧建卡并提交；页面框则先复制底稿为图
- 打分 ≥6 → 确认 → `settle` + 追加 `docs/设计规范.md`「沉淀采纳」+ 更新绑定

## 4. UI

- 左栏第三页签「沉淀」：列表、启用、粘贴原料、从设计规范回灌、删除
- 图像卡：「按沉淀重构」；若是重构产出则显示 1–10 打分
- 页面框：有底稿时可「按沉淀重构」
- 配置导出/导入含设计沉淀库

## 5. 验收

- [x] 粘贴原料 → 库中出现候选条目与技能
- [x] 启用 ≤3+1；超限拒绝或自动关掉旧的并提示
- [x] 绑定后生图提示词含条目摘要；改绑定后相关图可标过期
- [x] 按沉淀重构 → 出新版本 → 打分 ≥6 可晋升并写入设计规范文稿
- [x] 配置进出带走沉淀库
- [x] `npm test` / `typecheck` 通过
