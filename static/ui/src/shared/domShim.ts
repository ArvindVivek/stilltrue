import '@testing-library/jest-dom/vitest'; // also brings the matcher types into the UI typecheck
// @atlaskit/tokens calls matchMedia when it loads; this guard adds it if the test DOM lacks it. Import this module before any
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
