// Entry for both Custom UI modules. Picks the issue panel or the global page by module key, each as its
// own code-split chunk. Shows a skeleton in the panel layout until the context is known.
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { token } from '@atlaskit/tokens';
import { parseAppPath } from './shared/nav';
import { installStyles } from './shared/styles';
import { installAccent } from './shared/theme';

const PanelRoot = lazy(() => import('./panel/PanelRoot'));
const AppRoot = lazy(() => import('./app/AppRoot'));

/**
 * The first paint, before the page knows which module it is: a few gray lines in the panel's frame, the
 * same shape as the panel's own skeleton (shared/ui PanelSkeleton). Plain divs, so this chunk stays small.
 */
function FirstPaint() {
  const bar = (width: string, height: number) => (
    <div style={{ width, maxWidth: '100%', height, background: token('color.skeleton'), borderRadius: token('radius.small') }} />
  );
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: token('space.150'), padding: token('space.200') }}>
      {bar('96px', 16)}
      {bar('46%', 14)}
      {bar('78%', 18)}
      {bar('100%', 8)}
      {bar('88%', 16)}
      {bar('132px', 32)}
    </div>
  );
}

async function start(): Promise<void> {
  installAccent();
  installStyles();
  const root = createRoot(document.getElementById('root')!);
  root.render(<FirstPaint />);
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
      <Suspense fallback={<FirstPaint />}>
        {moduleKey === 'stilltrue-app' ? <AppRoot initialRoute={parseAppPath(appPath)} /> : <PanelRoot issueKey={issueKey ?? ''} />}
      </Suspense>
    </StrictMode>,
  );
}

void start();
