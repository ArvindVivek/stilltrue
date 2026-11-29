// The accent as a CSS variable that follows the Atlassian color mode. Forge sets
// html[data-color-mode] once `view.theme.enable()` runs (main.tsx). Colors other than the accent come
// from @atlaskit/tokens only.
import { BRAND } from '../../../../src/brand';

export const ACCENT_VAR = '--st-accent';
/** Text on an accent-filled button: white on the light rust, the dark surface on the dark rust. */
export const ACCENT_TEXT_VAR = '--st-accent-text';

export const accent = `var(${ACCENT_VAR})`;
export const accentText = `var(${ACCENT_TEXT_VAR})`;

export function accentCss(): string {
  return [
    `:root { ${ACCENT_VAR}: ${BRAND.accent.light}; ${ACCENT_TEXT_VAR}: #FFFFFF; }`,
    `html[data-color-mode="dark"] { ${ACCENT_VAR}: ${BRAND.accent.dark}; ${ACCENT_TEXT_VAR}: #1F1F21; }`,
  ].join('\n');
}

export function installAccent(doc: Document = document): void {
  if (doc.getElementById('st-accent')) return;
  const style = doc.createElement('style');
  style.id = 'st-accent';
  style.textContent = accentCss();
  doc.head.appendChild(style);
}
