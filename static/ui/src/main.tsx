// Entry for both Custom UI modules. Picks the issue panel or the global page by module key, each as its
// own code-split chunk. Shows a skeleton in the panel layout until the context is known.
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { LoadingState } from './shared/kitUi';
import { parseAppPath } from './shared/nav';
import { installAccent } from './shared/theme';

const PanelRoot = lazy(() => import('./panel/PanelRoot'));
const AppRoot = lazy(() => import('./app/AppRoot'));

async function start(): Promise<void> {
  installAccent();
  const root = createRoot(document.getElementById('root')!);
  root.render(<LoadingState layout="list" rows={4} />);
  let moduleKey = 'stilltrue-panel';
  let issueKey: string | null = null;
  let appPath: string | null = null;
  try {
    const { view } = await import('@forge/bridge');
    await view.theme.enable();
    const ctx = (await view.getContext()) as { moduleKey?: string; extension?: { issue?: { key?: string }; path?: string } };
    moduleKey = ctx.moduleKey ?? moduleKey;
    issueKey = ctx.extension?.issue?.key ?? null;
    appPath = ctx.extension?.path ?? null; // INFERRED: the path passed to router.navigate({ target: 'module', path })
  } catch (e) {
    console.error('Forge context unavailable', e);
  }
  root.render(
    <StrictMode>
      <Suspense fallback={<LoadingState layout="list" rows={4} />}>
        {moduleKey === 'stilltrue-app' ? <AppRoot initialRoute={parseAppPath(appPath)} /> : <PanelRoot issueKey={issueKey ?? ''} />}
      </Suspense>
    </StrictMode>,
  );
}

void start();
