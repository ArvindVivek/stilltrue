// Shared test setup. The jest-dom matchers only matter in happy-dom tests, but are harmless in node.
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

afterEach(async () => {
  if ('document' in globalThis) {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
  }
});
