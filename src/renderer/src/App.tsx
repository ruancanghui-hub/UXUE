import { useCallback, useState } from 'react';
import { BenchApp } from './BenchApp';
import { BootSplash, shouldSkipBootSplash } from './components/BootSplash';
import { ProjectApp } from './ProjectApp';

export function App() {
  const skipSplash = shouldSkipBootSplash();
  const [shellReady, setShellReady] = useState(skipSplash);
  const onSplashDone = useCallback(() => setShellReady(true), []);

  if (window.anye.flags.autoBench) return <BenchApp />;

  return (
    <>
      <BootSplash skip={skipSplash} onDone={onSplashDone} />
      <div className={shellReady ? 'app-shell app-shell--ready' : 'app-shell'}>
        <ProjectApp />
      </div>
    </>
  );
}
