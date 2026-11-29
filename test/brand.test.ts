// WP-00: the rust accent must be readable, and must not read as a warning or danger state.
// Token values are the real @atlaskit/tokens 20.15.0 values (light and dark themes), read from the
// installed package so a token upgrade that moves them fails this test.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../src/brand';

const require = createRequire(import.meta.url);

/** `name` is the CSS variable without its --ds- prefix, e.g. 'text-danger'. */
function tokenValue(theme: 'light' | 'dark', name: string): string {
  const file = require.resolve(`@atlaskit/tokens/dist/cjs/artifacts/themes/atlassian-${theme}.js`);
  const src = readFileSync(file, 'utf8');
  const m = new RegExp(`--ds-${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(src);
  if (!m) throw new Error(`token ${name} not found in ${theme} theme`);
  return m[1].toUpperCase();
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** CIE76 distance in Lab (D65). About 2.3 is just noticeable; we want colors clearly apart. */
function deltaE(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, bl] = rgb(hex).map((c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const x = (r * 0.4124 + g * 0.3576 + bl * 0.1805) / 0.95047;
    const y = r * 0.2126 + g * 0.7152 + bl * 0.0722;
    const z = (r * 0.0193 + g * 0.1192 + bl * 0.9505) / 1.08883;
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** WCAG AA for normal text. The accent colors links, so it is held to the text bar, not the 3:1 UI bar. */
const AA_TEXT = 4.5;
/**
 * Minimum Lab distance from any warning or danger text token. 15 is "clearly a different color"
 * side by side; states also always carry an icon and a lozenge, so color is never the only signal.
 */
const MIN_STATE_DISTANCE = 15;

describe('brand', () => {
  it('keeps the product name, slug and accent in one place', () => {
    expect(BRAND.name).toBe('StillTrue');
    expect(BRAND.slug).toBe('stilltrue');
    expect(BRAND.accent).toEqual({ light: '#7C2D12', dark: '#E8946A' });
  });

  it('reads the real token surfaces', () => {
    expect(tokenValue('light', 'surface')).toBe('#FFFFFF');
    expect(tokenValue('dark', 'surface')).toBe('#1F1F21');
  });

  it.each([
    ['light', BRAND.accent.light, '#FFFFFF'],
    ['dark', BRAND.accent.dark, '#1F1F21'],
  ] as const)('%s accent passes AA as text on the surface and under button text', (theme, accent, buttonText) => {
    const surface = tokenValue(theme, 'surface');
    const sunken = tokenValue(theme, 'surface-sunken');
    expect(contrast(accent, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(accent, sunken)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(buttonText, accent)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each([
    ['light', BRAND.accent.light],
    ['dark', BRAND.accent.dark],
  ] as const)('%s accent is clearly apart from the warning and danger tokens', (theme, accent) => {
    for (const name of ['text-warning', 'text-danger', 'icon-warning', 'icon-danger', 'border-danger']) {
      expect(deltaE(accent, tokenValue(theme, name)), name).toBeGreaterThanOrEqual(MIN_STATE_DISTANCE);
    }
  });
});
