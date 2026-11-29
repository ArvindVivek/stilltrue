// Loads async data and exposes loading / error / ready, so every view can show a skeleton in its final
// layout until the data is there. Errors go to the console only; views show a themed one-liner.
import { useCallback, useEffect, useRef, useState } from 'react';

export type Resource<T> =
  | { status: 'loading'; reload: () => void; refresh: () => void }
  | { status: 'error'; reload: () => void; refresh: () => void }
  | { status: 'ready'; data: T; reload: () => void; refresh: () => void };

/**
 * `reload` shows the skeleton again; `refresh` keeps the current data on screen while it re-fetches
 * (used after a save, so nothing flickers back to a skeleton).
 */
export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[]): Resource<T> {
  const [state, setState] = useState<{ status: 'loading' | 'error' | 'ready'; data?: T }>({ status: 'loading' });
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const seq = useRef(0);

  const run = useCallback((silent: boolean) => {
    const my = ++seq.current;
    if (!silent) setState({ status: 'loading' });
    loadRef.current().then(
      (data) => {
        if (my === seq.current) setState({ status: 'ready', data });
      },
      (e: unknown) => {
        console.error('StillTrue: load failed', e);
        if (my === seq.current) setState((prev) => (silent && prev.status === 'ready' ? prev : { status: 'error' }));
      },
    );
  }, []);

  useEffect(() => {
    run(false);
    return () => {
      seq.current += 1; // drop any in-flight result after unmount or a dependency change
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const reload = useCallback(() => run(false), [run]);
  const refresh = useCallback(() => run(true), [run]);
  if (state.status === 'ready') return { status: 'ready', data: state.data as T, reload, refresh };
  return { status: state.status, reload, refresh };
}
