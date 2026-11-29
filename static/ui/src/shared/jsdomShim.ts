import '@testing-library/jest-dom/vitest'; // also brings the matcher types into the UI typecheck
// jsdom has no matchMedia, and @atlaskit/tokens calls it when it loads. Import this module before any
// Atlaskit import in a UI test. (test/setup.ts is Main's; if it gains this shim, this file can go.)
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}
