// Test helpers for the UI: a mocked bridge transport and sample payloads. Imported only by *.test.tsx files.
import './domShim'; // must stay first: it runs before any Atlaskit module loads
import type { GridRow, PanelData, SentRow } from '../../../../src/contracts';
import { fakeBridge } from '../../../../src/kit/testing/bridge';
import { setTransport } from './api';
import { setNavigator, type Navigator } from './nav';

export type Handler = (payload: unknown) => unknown;

/** The keys the kit UI invokes on the bridge itself. The kit's fake answers them by default; a test must say how. */
const KIT_BRIDGE_KEYS = ['kit.getJob', 'kit.limits'];

/**
 * Answers each resolver key from `handlers` and records every call, in order. It covers both the app's transport
 * and the bridge's own invoke (the kit's fake bridge, mocked in test/setup.ts), which the kit UI uses for
 * `kit.getJob` and `kit.limits`. A key with no handler rejects on either path.
 */
export function mockBridge(handlers: Record<string, Handler>): { calls: { key: string; payload: unknown }[] } {
  const calls: { key: string; payload: unknown }[] = [];
  const answer = async (key: string, payload: unknown): Promise<unknown> => {
    calls.push({ key, payload });
    const h = handlers[key];
    if (!h) throw new Error(`no mock for ${key}`);
    return h(payload);
  };
  setTransport(answer);
  fakeBridge.reset();
  for (const key of new Set([...KIT_BRIDGE_KEYS, ...Object.keys(handlers)])) {
    fakeBridge.on(key, (payload?: unknown) => answer(key, payload ?? {}));
  }
  return { calls };
}

export function mockNavigator(): { opened: string[]; links: string[] } {
  const log = { opened: [] as string[], links: [] as string[] };
  const nav: Navigator = {
    openApp: async (path) => void log.opened.push(path ?? ''),
    openLink: async (href) => void log.links.push(href),
  };
  setNavigator(nav);
  return log;
}

export function resetBridge(): void {
  setTransport(null);
  fakeBridge.reset();
  setNavigator(null);
}

/** A promise you resolve by hand, to hold a view in its loading state. */
export function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function panelData(over: Partial<PanelData> = {}): PanelData {
  return { setupDone: true, review: null, counts: null, jobId: null, sent: null, alerts: [], sample: false, ...over };
}

export function sentRow(over: Partial<SentRow> = {}): SentRow {
  return {
    sentAnswerId: 's1', question: 'Do you encrypt backups?', answer: 'Yes, all backups use AES-256.',
    chips: [{ kind: 'policy', label: 'Encryption Policy › Backups', href: 'https://example.atlassian.net/wiki/p/1#backups' }],
    state: 'ok', verdict: null, origin: 'export', sentOn: '2026-12-02', ...over,
  };
}

export function gridRow(over: Partial<GridRow> = {}): GridRow {
  return {
    answerId: 'a1', ordinal: 1, question: 'Do you encrypt backups?', draft: 'Backups are encrypted.', final: 'Backups are encrypted.',
    status: 'supported', dropped: [], approved: false, askExpert: null,
    chips: [{ kind: 'done_work', label: 'SEC-118 Rotate backup keys', href: 'https://example.atlassian.net/browse/SEC-118' }], ...over,
  };
}
