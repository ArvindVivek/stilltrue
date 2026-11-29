// Navigation helpers over @forge/bridge's router. Swappable so tests need no bridge.
export interface Navigator {
  /** Open the StillTrue app page, optionally at a path such as `/review/<id>` or `/setup`. */
  openApp: (path?: string) => Promise<void>;
  /** Open an external link (Confluence page, Jira issue) from inside the iframe. */
  openLink: (href: string) => Promise<void>;
}

const APP_MODULE_KEY = 'stilltrue-app'; // manifest.yml jira:globalPage key

const bridgeNavigator: Navigator = {
  async openApp(path) {
    const { router } = await import('@forge/bridge');
    await router.navigate({ target: 'module', moduleKey: APP_MODULE_KEY, ...(path ? { path } : {}) });
  },
  async openLink(href) {
    const { router } = await import('@forge/bridge');
    await router.open(href);
  },
};

let current: Navigator = bridgeNavigator;

export function setNavigator(n: Navigator | null): void {
  current = n ?? bridgeNavigator;
}

export function openApp(path?: string): void {
  current.openApp(path).catch((e: unknown) => console.error('openApp failed', e));
}

export function openLink(href: string): void {
  current.openLink(href).catch((e: unknown) => console.error('openLink failed', e));
}

/** The deep link the app page understands: `/review/<id>` opens that review's grid, `/setup` the Setup tab. */
export type AppRoute = { tab: 'reviews' | 'setup'; reviewId: string | null };

export function parseAppPath(path: string | null | undefined): AppRoute {
  const p = path ?? '';
  const m = /\/review\/([^/?#]+)/.exec(p);
  if (m) return { tab: 'reviews', reviewId: decodeURIComponent(m[1]) };
  if (/\/setup\b/.test(p)) return { tab: 'setup', reviewId: null };
  return { tab: 'reviews', reviewId: null };
}
