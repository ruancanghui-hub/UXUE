import { useEffect, useRef, useState } from 'react';

export interface StyleFromRefDialogProps {
  imageName: string;
  onCancel(): void;
  onConfirm(result: { content: string; useTheme: boolean }): void;
}

/** 按参考画风生素材：必填内容一句话；主题规则默认关 */
export function StyleFromRefDialog({ imageName, onCancel, onConfirm }: StyleFromRefDialogProps) {
  const [content, setContent] = useState('');
  const [useTheme, setUseTheme] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = content.trim();
  const submit = () => {
    if (!trimmed) return;
    onConfirm({ content: trimmed, useTheme });
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <div className="dialog" role="dialog" aria-labelledby="style-from-ref-title">
        <div className="dialog-title" id="style-from-ref-title">
          按参考画风生素材
        </div>
        <p className="hint">画风输入：{imageName}。生成内容不同、画风一致的核心素材；不会改整份素材清单的风格基准。</p>
        <div className="field">
          <span className="field-label">要生成什么（必填）</span>
          <input
            ref={inputRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="例如：金刚位·喝水图标"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
              if (e.key === 'Escape') onCancel();
            }}
          />
        </div>
        <label className="radio-row">
          <input type="checkbox" checked={useTheme} onChange={(e) => setUseTheme(e.target.checked)} />
          <span>附加生效主题卡规则</span>
        </label>
        <div className="button-row" style={{ marginTop: 16 }}>
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="primary" disabled={!trimmed} onClick={submit}>
            生成
          </button>
        </div>
      </div>
    </div>
  );
}
