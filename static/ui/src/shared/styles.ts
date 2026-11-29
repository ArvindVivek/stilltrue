// The app's one stylesheet, installed once by main.tsx. Inline styles cannot do media queries, hover or
// focus rings, so the few rules that need them live here. The page is a Forge iframe that holds only
// StillTrue, so plain selectors are safe. Every color is a token or the accent variable.
import { token } from '@atlaskit/tokens';
import { ACCENT_TEXT_VAR, ACCENT_VAR } from './theme';

/** Below this width the Reviews table turns into one card per review (its 8 columns need about 900 px). */
const REVIEWS_STACK = 900;
/** Below this width the answer grid and the proof cases stack (6 columns need about 760 px). */
const GRID_STACK = 760;
/** Phone width: tighter page padding and stacked change lines. */
const PHONE = 600;

export function appCss(): string {
  const border = token('color.border');
  const subtle = token('color.text.subtle');
  const focus = `outline: 2px solid ${token('color.border.focused')}; outline-offset: 2px;`;
  return `
/* The kit state icons (empty, error) pick up StillTrue's accent on the panel too, where there is no shell. */
:root { --app-accent: var(${ACCENT_VAR}); }

/* One primary color: the kit's retry button uses the accent like every other primary button. */
[data-testid="kit-error-state"] button { background: var(${ACCENT_VAR}) !important; }
[data-testid="kit-error-state"] button, [data-testid="kit-error-state"] button * { color: var(${ACCENT_TEXT_VAR}) !important; }

/* Disabled buttons: a flat gray fill with gray text and no outline, so none reads as a faded live button. */
button:disabled, button[aria-disabled="true"] { background: ${token('color.background.disabled')} !important; cursor: not-allowed !important; box-shadow: none !important; }
button:disabled, button:disabled *, button[aria-disabled="true"], button[aria-disabled="true"] * { color: ${token('color.text.disabled')} !important; }
button:disabled::after, button[aria-disabled="true"]::after { border-color: transparent !important; }

.st-primary:hover:not(:disabled) { filter: brightness(1.1); }
.st-primary:focus-visible, .st-link:focus-visible, .st-tab:focus-visible, .st-chip:focus-visible { ${focus} }
.st-tab:hover { color: ${token('color.text')} !important; }
.st-chip:hover { background: ${token('color.background.neutral.hovered')} !important; }

/* Answer grid (screen B): a six-column table on a wide page, one card per answer on a narrow one. */
.st-answers .st-row { display: grid; grid-template-columns: 48px minmax(0, 1.1fr) minmax(0, 2fr) 124px minmax(0, 1.2fr) 96px; gap: ${token('space.100')} ${token('space.200')}; align-items: start; }
.st-answers .st-body { padding: ${token('space.150')} 0; border-top: 1px solid ${border}; }
.st-answers .st-head { padding-bottom: ${token('space.100')}; }
/* Every cell's first line centers on the 32px line the checkbox and the Approve button make. */
.st-answers .st-c-num { min-height: 32px; }
.st-answers .st-c-question, .st-answers .st-c-status, .st-answers .st-c-sources { padding-top: ${token('space.075')}; }
.st-answers .st-c-approve { display: flex; align-items: center; min-height: 32px; }
@media (max-width: ${GRID_STACK}px) {
  .st-answers .st-head { display: none; }
  .st-answers .st-body {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: "num question question" "status status approve" "answer answer answer" "sources sources sources";
    border: 1px solid ${border}; border-radius: ${token('radius.medium')}; padding: ${token('space.150')}; margin-bottom: ${token('space.150')};
  }
  .st-answers .st-c-num { grid-area: num; min-height: 0; }
  .st-answers .st-c-question { grid-area: question; font-weight: 600; padding-top: 0; }
  .st-answers .st-c-answer { grid-area: answer; }
  .st-answers .st-c-status { grid-area: status; align-self: center; padding-top: 0; }
  .st-answers .st-c-sources { grid-area: sources; flex-direction: row !important; flex-wrap: wrap; align-items: center !important; padding-top: 0; }
  .st-answers .st-c-sources::before { content: "Sources"; color: ${subtle}; font: ${token('font.body.small')}; margin-right: ${token('space.050')}; }
  .st-answers .st-c-approve { grid-area: approve; justify-self: end; }
}

/* Grid header (screen B): the export box, then the three status words, each over its meaning, side by side.
   On a narrow page everything above the answers is tightened, because a phone shows about 660 px at a time
   and the first answer has to be in it: the export box drops its border and its sentence becomes a small line
   under the buttons, each status word sits beside its meaning instead of over it, and the gaps shrink. Nothing
   is hidden. On a 390 px phone the first answer starts about 130 px higher than before. */
.st-grid-frame { display: grid; gap: ${token('space.200')}; }
.st-export { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${token('space.100')} ${token('space.200')}; padding: ${token('space.150')} ${token('space.200')}; border: 1px solid ${border}; border-radius: ${token('radius.medium')}; }
.st-export .st-export-text { flex: 1 1 320px; min-width: 0; }
.st-legend { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: ${token('space.150')} ${token('space.300')}; }
.st-legend li { display: grid; gap: ${token('space.050')}; align-content: start; justify-items: start; }
.st-narrow-only { display: none; }
@media (max-width: ${GRID_STACK}px) {
  .st-grid-frame { gap: ${token('space.150')}; }
  .st-export { padding: 0; border: 0; border-radius: 0; gap: ${token('space.075')}; }
  .st-export .st-export-text { order: 2; flex-basis: 100%; color: ${subtle}; font: ${token('font.body.small')}; }
  .st-legend { grid-template-columns: minmax(0, 1fr); gap: ${token('space.100')}; }
  /* 112px holds the widest status word with its icon ("No evidence"), so the three meanings start on one line. */
  .st-legend li { grid-template-columns: 112px minmax(0, 1fr); gap: ${token('space.100')}; align-items: start; }
  .st-narrow-only { display: block; }
}

/* Reviews (screen C): an eight-column ledger on a wide page, one labeled card per review on a narrow one. */
.st-reviews .st-row { display: grid; grid-template-columns: minmax(0, 1.3fr) 76px minmax(0, 0.9fr) minmax(0, 2fr) 92px 100px minmax(0, 1.2fr) 84px; gap: ${token('space.150')}; align-items: center; }
.st-reviews .st-body { padding: ${token('space.150')} 0; border-top: 1px solid ${border}; }
.st-reviews .st-head { padding-bottom: ${token('space.100')}; }
@media (max-width: ${REVIEWS_STACK}px) {
  .st-reviews { display: grid; gap: ${token('space.150')}; }
  .st-reviews .st-head { display: none; }
  .st-reviews .st-body { grid-template-columns: minmax(0, 1fr); gap: ${token('space.075')}; border: 1px solid ${border}; border-radius: ${token('radius.medium')}; padding: ${token('space.150')}; }
  .st-reviews .st-body > [data-label] { display: grid !important; grid-template-columns: 116px minmax(0, 1fr); gap: ${token('space.100')}; align-items: center; }
  .st-reviews .st-body > [data-label]::before { content: attr(data-label); color: ${subtle}; font: ${token('font.body.small')}; }
  .st-reviews .st-c-open { padding-top: ${token('space.050')}; }
}

/* One affected sent answer on a change card: customer, the answer, then the verdict and its action. */
.st-impact { display: grid; grid-template-columns: minmax(80px, 150px) minmax(0, 1fr) auto; gap: ${token('space.150')}; align-items: start; }
.st-impact .st-impact-side { display: grid; gap: ${token('space.075')}; justify-items: end; }
@media (max-width: ${PHONE}px) {
  .st-impact { grid-template-columns: minmax(0, 1fr); gap: ${token('space.075')}; }
  .st-impact .st-impact-side { display: flex; flex-wrap: wrap; align-items: center; gap: ${token('space.100')}; }
}

/* Proof run receipt: header and rows share one template, so the columns line up. On a phone four columns
   squeeze the case name into a ribbon, so each case is its name with the result, then a labeled line each for
   expected and got. The labels share one width, so the two verdicts line up under each other. */
.st-cases .st-row { display: grid; grid-template-columns: minmax(120px, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) 84px; gap: ${token('space.150')}; align-items: center; }
@media (max-width: ${PHONE}px) {
  .st-cases .st-head { display: none; }
  .st-cases .st-body { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "case result" "expected expected" "got got"; gap: ${token('space.025')} ${token('space.150')}; align-items: start; }
  .st-cases .st-c-case { grid-area: case; font-weight: 600; }
  .st-cases .st-c-result { grid-area: result; }
  .st-cases .st-c-expected { grid-area: expected; }
  .st-cases .st-c-got { grid-area: got; }
  .st-cases .st-body > [data-label]::before { content: attr(data-label); display: inline-block; width: 72px; color: ${subtle}; }
}

/* Setup: one who-to-ask row is a topic word, the person and Remove. The last column is a fixed width so the
   column labels, which have no Remove, still sit over their fields. */
.st-expert { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) 64px; gap: ${token('space.100')}; align-items: center; }
/* The chosen person is a button that looks like a field, so it gets a field's hover and a focus ring. */
.st-person-field:hover { background: ${token('color.background.input.hovered')} !important; }
.st-person-field:focus-visible { ${focus} }
`;
}

export function installStyles(doc: Document = document): void {
  if (doc.getElementById('st-styles')) return;
  const style = doc.createElement('style');
  style.id = 'st-styles';
  style.textContent = appCss();
  doc.head.appendChild(style);
}
