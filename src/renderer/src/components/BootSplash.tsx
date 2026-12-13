import { useEffect, useState } from 'react';
import appIcon from '../assets/app-icon.png';

interface BootSplashProps {
  /** 跳过动画（自检 / bench 等） */
  skip?: boolean;
  onDone(): void;
}

/**
 * 启动转场：图标呼吸发光 → 略放大 → 淡出，露出主界面。
 */
export function BootSplash({ skip = false, onDone }: BootSplashProps) {
  const [phase, setPhase] = useState<'enter' | 'hold' | 'exit' | 'gone'>(skip ? 'gone' : 'enter');

  useEffect(() => {
    if (skip) {
      onDone();
      return;
    }
    const hold = window.setTimeout(() => setPhase('hold'), 120);
    const exit = window.setTimeout(() => setPhase('exit'), 1400);
    const done = window.setTimeout(() => {
      setPhase('gone');
      onDone();
    }, 2100);
    return () => {
      window.clearTimeout(hold);
      window.clearTimeout(exit);
      window.clearTimeout(done);
    };
  }, [skip, onDone]);

  if (phase === 'gone') return null;

  return (
    <div className={`boot-splash boot-splash--${phase}`} aria-hidden>
      <div className="boot-splash-glow" />
      <div className="boot-splash-sparkles" />
      <div className="boot-splash-mark">
        <img className="boot-splash-icon" src={appIcon} alt="" draggable={false} />
      </div>
      <div className="boot-splash-title">暗夜精灵</div>
      <div className="boot-splash-sub">设计稿编排画布</div>
    </div>
  );
}

/** 自检 / 性能测试 / 截图等自动化启动时不要挡界面 */
export function shouldSkipBootSplash(): boolean {
  const flags = window.anye?.flags;
  if (!flags) return false;
  return !!(
    flags.autoBench ||
    flags.m1Check ||
    flags.m2Check ||
    flags.m3Check ||
    flags.m4Check ||
    flags.m5Check ||
    flags.realCheck ||
    flags.uncapped
  );
}
