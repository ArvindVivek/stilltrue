// Shared test setup. The jest-dom matchers only matter in happy-dom tests, but are harmless in node.
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';

// The kit UI and the app call `@forge/bridge`, which needs a Forge host. Every test gets the kit's fake;
// mockBridge (static/ui/src/shared/testing.ts) registers its handlers on it.
vi.mock('@forge/bridge', async () => (await import('../src/kit/testing/bridge')).bridgeModule());

afterEach(async () => {
  if ('document' in globalThis) {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
  }
});
