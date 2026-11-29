// What every test gets for `@forge/bridge` (vitest.config.ts aliases it here). The kit UI calls
// `invoke('kit.getJob')`, `invoke('kit.limits')` and `view.theme.enable()` straight from the bridge,
// not through the app's transport, so `mockBridge` (static/ui/src/shared/testing.ts) points this
// fake's invoke at the same handlers and call log. With no handler set, invoke rejects, like a
// bridge with no Forge host behind it.
type Invoke = (key: string, payload: unknown) => Promise<unknown>;

let handler: Invoke | null = null;

export function setBridgeInvoke(h: Invoke | null): void {
  handler = h;
}

export function invoke(key: string, payload?: unknown): Promise<unknown> {
  if (!handler) return Promise.reject(new Error(`fake bridge: nothing answers ${key}`));
  return handler(key, payload ?? {});
}

export const view = {
  theme: { enable: async (): Promise<void> => undefined },
  getContext: async (): Promise<Record<string, unknown>> => ({}),
};

export const router = {
  open: async (_url: string): Promise<void> => undefined,
  navigate: async (_url: unknown): Promise<void> => undefined,
};
