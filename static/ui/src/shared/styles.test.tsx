// @vitest-environment happy-dom
import './domShim'; // first: it runs before any Atlaskit module loads
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AiLimitNote } from './AiLimitNote';
import { PrimaryButton, TAGLINE } from './kitUi';
import { appCss, installStyles } from './styles';
import { mockBridge, resetBridge } from './testing';
import { Banner, PanelSkeleton } from './ui';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
  document.getElementById('st-styles')?.remove();
});

describe('the app stylesheet', () => {
  it('is installed once, however often it is asked for', () => {
    installStyles();
    installStyles();
    expect(document.querySelectorAll('style#st-styles')).toHaveLength(1);
    expect(document.getElementById('st-styles')?.textContent).toBe(appCss());
  });

  it('makes every disabled button flat gray with gray text, not a faded live button', () => {
    const rules = appCss().split('\n').filter((l) => l.startsWith('button:disabled'));
    expect(rules.join('\n')).toMatch(/background: var\(--ds-background-disabled/);
    expect(rules.join('\n')).toMatch(/color: var\(--ds-text-disabled/);
    expect(rules.join('\n')).toMatch(/cursor: not-allowed/);
    expect(rules.join('\n')).not.toMatch(/opacity/);
  });

  it('stacks the answer grid, the reviews table and the change lines on a narrow page', () => {
    const css = appCss();
    const narrow = css.split('@media').slice(1).join('@media');
    expect(narrow).toMatch(/\.st-answers \.st-head \{ display: none; \}/);
    expect(narrow).toMatch(/grid-template-areas: "num question question" "status status approve" "answer answer answer" "sources sources sources"/);
    expect(narrow).toMatch(/\.st-reviews \.st-head \{ display: none; \}/);
    expect(narrow).toMatch(/\.st-reviews \.st-body > \[data-label\]::before \{ content: attr\(data-label\)/);
    expect(narrow).toMatch(/\.st-impact \{ grid-template-columns: minmax\(0, 1fr\)/);
  });

  it('tightens the grid header on a narrow page, so the first answer shows sooner, and hides none of it', () => {
    const css = appCss();
    // The rules inside the width queries, without the rules around them.
    const narrow = [...css.matchAll(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)].map((m) => m[1]).join('\n');
    expect(narrow).toMatch(/\.st-grid-frame \{ gap: var\(--ds-space-150/);
    expect(narrow).toMatch(/\.st-export \{ padding: 0; border: 0;/);
    expect(narrow).toMatch(/\.st-export \.st-export-text \{ order: 2; flex-basis: 100%; color: var\(--ds-text-subtle[^;]*; font: var\(--ds-font-body-small/);
    expect(narrow).toMatch(/\.st-legend \{ grid-template-columns: minmax\(0, 1fr\);/);
    expect(narrow).toMatch(/\.st-legend li \{ grid-template-columns: 112px minmax\(0, 1fr\);/);
    // On a narrow page the only things hidden are the column headers, which a card per row does not need.
    const hidden = [...narrow.matchAll(/([^{}]+)\{[^{}]*display: none;[^{}]*\}/g)].map((m) => m[1]!.trim());
    expect(hidden).toEqual(['.st-answers .st-head', '.st-reviews .st-head', '.st-cases .st-head']);
    // A wide page keeps the bordered export box and the three legend columns.
    expect(css).toMatch(/\.st-export \{ display: flex; [^}]*border: 1px solid var\(--ds-border/);
    expect(css).toMatch(/\.st-legend \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
    expect(css).toMatch(/\.st-legend li \{ display: grid; [^}]*justify-items: start; \}/);
  });

  it('gives the chosen person on Setup a field\'s hover and a focus ring', () => {
    const css = appCss();
    expect(css).toMatch(/\.st-person-field:hover \{ background: var\(--ds-background-input-hovered/);
    expect(css).toMatch(/\.st-person-field:focus-visible \{ outline: 2px solid var\(--ds-border-focused/);
  });

  it('gives each proof case its name and result, then labeled expected and got lines, on a phone', () => {
    const narrow = appCss().split('@media').slice(1).join('@media');
    expect(narrow).toMatch(/\.st-cases \.st-head \{ display: none; \}/);
    expect(narrow).toMatch(/grid-template-areas: "case result" "expected expected" "got got"/);
    expect(narrow).toMatch(/\.st-cases \.st-body > \[data-label\]::before \{ content: attr\(data-label\); display: inline-block; width: 72px;/);
  });

  it('gives the kit retry button the accent, with tokens as the colors, and leaves the shell header to the kit', () => {
    const css = appCss();
    expect(css).not.toMatch(/kit-app-shell/);
    expect(css).toMatch(/\[data-testid="kit-error-state"\] button \{ background: var\(--st-accent\) !important; \}/);
    expect(css).toMatch(/:root \{ --app-accent: var\(--st-accent\); \}/);
    expect(css.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, '')).not.toMatch(/#[0-9a-fA-F]{3,8}\b/); // no color outside a token
  });
});

describe('shared building blocks', () => {
  it('shows the primary button in the accent, and flat gray with no accent when it is disabled', () => {
    render(
      <div>
        <PrimaryButton onClick={() => undefined}>Go</PrimaryButton>
        <PrimaryButton onClick={() => undefined} disabled>Wait</PrimaryButton>
      </div>,
    );
    const go = screen.getByRole('button', { name: 'Go' });
    const wait = screen.getByRole('button', { name: 'Wait' });
    expect(go.getAttribute('style')).toContain('--st-accent');
    expect(wait).toBeDisabled();
    expect(wait.getAttribute('style')).not.toContain('--st-accent');
    expect(wait.getAttribute('style')).toContain('--ds-background-disabled');
    expect(wait.getAttribute('style')).toContain('--ds-text-disabled');
    expect(wait.style.opacity).toBe('');
  });

  it('keeps a banner message in the normal text color, with its tone on the icon and background', () => {
    render(<Banner tone="danger" role="alert" action={<button type="button">Try again</button>}>It did not save.</Banner>);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('It did not save.');
    expect(alert.getAttribute('style')).toContain('--ds-background-danger');
    expect(alert.getAttribute('style')).toMatch(/(^|; )color: var\(--ds-text[,)]/);
    expect(alert.getAttribute('style')).not.toContain('--st-accent');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('names the panel skeleton Loading and the tagline in the copy rules', () => {
    render(<PanelSkeleton />);
    expect(screen.getByRole('status', { name: 'Loading' }).children.length).toBeGreaterThan(3);
    expect(TAGLINE).toBe('Know when answers you already sent to customers go stale.');
  });
});

describe('AiLimitNote', () => {
  it('says when the limit resets, in the viewer\'s time, and what still works here', async () => {
    const resetsAt = '2026-12-11T00:00:00.000Z';
    const time = new Date(resetsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    mockBridge({ 'kit.limits': () => ({ aiOn: true, usedTokens: 9, dailyLimit: 9, resetsAt }) });
    render(<AiLimitNote stillWorks="Recording still works." />);
    expect(screen.queryByText(/AI limit/)).toBeNull(); // nothing shows until the time is known, so the sentence never changes
    expect(await screen.findByText(`This sample has used today's AI limit. Everything else still works. The limit resets at ${time}.`)).toBeInTheDocument();
    expect(screen.getByText('Recording still works.')).toBeInTheDocument();
  });

  it('falls back to "resets every day" when the limits cannot be read, and shows no raw error', async () => {
    mockBridge({ 'kit.limits': () => { throw new Error('KVS timeout st:limits'); } });
    render(<AiLimitNote />);
    expect(await screen.findByText("This sample has used today's AI limit. Everything else still works. The limit resets every day.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/KVS|st:limits/);
  });
});
