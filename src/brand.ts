// The product's name, slug and accent live here and nowhere else in code. A rename (owner item U13:
// StillTrue or Aftersend) touches this file, manifest.yml (titles cannot import code) and the docs.
// Table prefixes (`st_`), KVS keys (`st:`) and job types (`st.`) are internal and do not change on a rename.
export const BRAND = {
  name: 'StillTrue',
  slug: 'stilltrue',
  tagline: 'Know when answers you already sent to customers go stale.',
  /**
   * Rust. Used only for the primary button, the selected tab and links, never for a state.
   * Contrast is pinned by test/brand.test.ts against the real @atlaskit/tokens surface values.
   * Light is #7C2D12, not the planned #9A3412: that one sat 11.4 Lab units from text-danger #AE2E24
   * and read as an error color. #7C2D12 is 20+ units from every warning and danger token.
   */
  accent: { light: '#7C2D12', dark: '#E8946A' },
  /** The seed tag the kit records sample objects under (kit removeAll). */
  seedTag: 'stilltrue-sample',
} as const;

/** Prefix for generated Jira task summaries, e.g. "StillTrue: 2 answers sent to Globex may no longer be true". */
export const TASK_PREFIX = `${BRAND.name}:`;
