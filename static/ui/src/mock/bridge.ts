// The '@forge/bridge' the screenshot build sees (vite alias, STILLTRUE_MOCK=1; see vite.config.ts). It covers what the
// app and the vendored kit UI import: invoke, view and router. The data comes from ./backend.ts.
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import { mockInvoke, readParams } from './backend';

const params = readParams(window.location.search);

export function invoke(functionKey: string, payload?: Record<string, unknown>): Promise<unknown> {
  return mockInvoke(functionKey, payload ?? {}, params.state);
}

export const view = {
  theme: {
    // The theme follows the system light or dark setting, as view.theme.enable() does inside Jira.
    async enable(): Promise<void> {
      await setGlobalTheme({ colorMode: 'auto', light: 'light', dark: 'dark', spacing: 'spacing', typography: 'typography' });
    },
  },
  async getContext(): Promise<unknown> {
    return {
      moduleKey: params.module === 'panel' ? 'stilltrue-panel' : 'stilltrue-app',
      extension: { issue: { key: params.issue }, path: params.path },
    };
  },
};

export const router = {
  async navigate(): Promise<void> {},
  async open(): Promise<void> {},
};
