import { useCallback, useEffect, useState } from 'react';
import {
  MAX_ENABLED_ENTRIES,
  MAX_ENABLED_SKILLS,
  type DesignCorpusFile,
} from '../../../shared/designCorpus';

interface CorpusPanelProps {
  boundEntryIds: readonly string[];
  onBindEntries(entryIds: string[], summaries: Record<string, string>): void;
  onToast(message: string): void;
}

/** 左栏：设计沉淀库管理 + 粘贴结晶 + 规范文稿回灌 */
export function CorpusPanel({ boundEntryIds, onBindEntries, onToast }: CorpusPanelProps) {
  const [corpus, setCorpus] = useState<DesignCorpusFile>({ entries: [], skills: [] });
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPaste, setShowPaste] = useState(false);

  const reload = useCallback(async () => {
    setCorpus(await window.anye.listDesignCorpus());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const crystallize = async (text: string) => {
    const body = text.trim();
    if (!body) {
      onToast('请先粘贴规范原料');
      return;
    }
    setBusy(true);
    try {
      const result = await window.anye.crystallizeDesignCorpus(body);
      setCorpus(result.corpus);
      setRaw('');
      setShowPaste(false);
      onToast(result.reply);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const fromDesignSpec = async () => {
    setBusy(true);
    try {
      const doc = await window.anye.readProjectDoc('designSpec');
      await crystallize(doc.content);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };

  const toggleEntry = async (id: string, enabled: boolean) => {
    try {
      const next = await window.anye.setCorpusEntryEnabled(id, enabled);
      setCorpus(next);
      const enabledEntries = next.entries.filter((entry) => entry.enabled);
      const summaries: Record<string, string> = {};
      for (const entry of enabledEntries) summaries[entry.id] = entry.summary;
      onBindEntries(
        enabledEntries.map((entry) => entry.id),
        summaries,
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    }
  };

  const toggleSkill = async (id: string, enabled: boolean) => {
    try {
      setCorpus(await window.anye.setCorpusSkillEnabled(id, enabled));
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    }
  };

  const enabledEntryCount = corpus.entries.filter((entry) => entry.enabled).length;
  const enabledSkillCount = corpus.skills.filter((skill) => skill.enabled).length;

  return (
    <div className="corpus-panel">
      <div className="corpus-toolbar">
        <button type="button" disabled={busy} onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? '收起粘贴' : '粘贴规范原料'}
        </button>
        <button type="button" disabled={busy} onClick={() => void fromDesignSpec()}>
          从设计规范回灌
        </button>
      </div>
      <p className="hint">
        启用上限：规范条目 {enabledEntryCount}/{MAX_ENABLED_ENTRIES}，重构技能 {enabledSkillCount}/{MAX_ENABLED_SKILLS}
        。启用条目会写入本项目沉淀附加绑定。
      </p>

      {showPaste && (
        <div className="corpus-paste">
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="粘贴高级 UI 规范提示或长文原料…"
            rows={10}
            disabled={busy}
          />
          <button type="button" className="primary" disabled={busy || !raw.trim()} onClick={() => void crystallize(raw)}>
            {busy ? '结晶中…' : '吸收并结晶'}
          </button>
        </div>
      )}

      <div className="panel-title">规范条目</div>
      {corpus.entries.length === 0 && <p className="hint">还没有条目。粘贴原料或从设计规范回灌。</p>}
      <ul className="corpus-list">
        {corpus.entries.map((entry) => (
          <li key={entry.id} className={boundEntryIds.includes(entry.id) ? 'bound' : ''}>
            <label className="corpus-row">
              <input
                type="checkbox"
                checked={entry.enabled}
                disabled={busy}
                onChange={(e) => void toggleEntry(entry.id, e.target.checked)}
              />
              <span className="corpus-title">{entry.title}</span>
              <span className={`corpus-status ${entry.status}`}>{entry.status === 'settled' ? '已沉淀' : '候选'}</span>
            </label>
            <p className="corpus-summary dim">{entry.summary}</p>
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={() => void window.anye.removeCorpusEntry(entry.id).then(setCorpus)}
            >
              删除
            </button>
          </li>
        ))}
      </ul>

      <div className="panel-title">重构技能</div>
      {corpus.skills.length === 0 && <p className="hint">还没有技能。结晶原料时通常会带一条。</p>}
      <ul className="corpus-list">
        {corpus.skills.map((skill) => (
          <li key={skill.id}>
            <label className="corpus-row">
              <input
                type="checkbox"
                checked={skill.enabled}
                disabled={busy}
                onChange={(e) => void toggleSkill(skill.id, e.target.checked)}
              />
              <span className="corpus-title">{skill.title}</span>
              <span className={`corpus-status ${skill.status}`}>{skill.status === 'settled' ? '已沉淀' : '候选'}</span>
            </label>
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={() => void window.anye.removeCorpusSkill(skill.id).then(setCorpus)}
            >
              删除
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
