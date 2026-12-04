// Fixtures and shared assertions for the hero screen tests.
import { expect } from 'vitest';
import type { AlertCard, ChangeCard, DiffData, ImpactRow, ProofView } from '../../../src/contracts';

export function alertCard(over: Partial<AlertCard> = {}): AlertCard {
  return {
    changeEventId: 'ce1', sourceTitle: 'Encryption Policy', detectedAt: '2026-12-10T15:00:00Z', detectedBy: 'sweep', delayMs: 8 * 60000,
    affected: [
      { customer: 'Globex', reviewIssueKey: 'DEAL-1', reviewDone: false, count: 1, taskKey: 'DEAL-9' },
      { customer: 'Initech', reviewIssueKey: 'DEAL-2', reviewDone: true, count: 1, taskKey: 'DEAL-12' },
    ],
    ...over,
  };
}

export function impact(over: Partial<ImpactRow> = {}): ImpactRow {
  return {
    impactId: 'i1', customer: 'Globex', question: 'Do you encrypt backups?', answerSent: 'Yes, all backups use AES-256.',
    verdict: 'needs_review', reason: 'Legacy archives are now excluded.', ruleUpgraded: false, suggested: null, taskKey: 'DEAL-9', ...over,
  };
}

export function changeCard(over: Partial<ChangeCard> = {}): ChangeCard {
  return {
    changeEventId: 'ce1', sourceTitle: 'Encryption Policy', sourceKind: 'page', detectedAt: '2026-12-10T15:00:00Z',
    detectedBy: 'sweep', delayMs: 2 * 60000, impacts: [impact()], ...over,
  };
}

export function wordingCard(over: Partial<ChangeCard> = {}): ChangeCard {
  return changeCard({
    changeEventId: 'ce2', sourceTitle: 'Access Control Policy', detectedBy: 'sweep', delayMs: 40 * 60000,
    impacts: [impact({ impactId: 'i2', customer: 'Initech', question: 'Do you enforce MFA?', answerSent: 'Yes, MFA is required.',
      verdict: 'wording_only', reason: 'A comma was added.', taskKey: null })],
    ...over,
  });
}

export function diffData(over: Partial<DiffData> = {}): DiffData {
  return {
    sourceTitle: 'Encryption Policy', href: 'https://example.atlassian.net/wiki/p/1',
    changes: [{
      anchor: 'backups', heading: 'Backups', kind: 'edited',
      oldText: 'All backups are encrypted with AES-256.',
      newText: 'Backups are encrypted with AES-256, except legacy archives created before 2024.',
    }],
    ...over,
  };
}

export function proofView(over: Partial<ProofView> = {}): ProofView {
  return {
    ranAt: '2026-12-10T15:00:00Z',
    counts: { claimsSupported: [112, 118], abstains: [9, 10], cosmeticCleared: [6, 6], realFlagged: [17, 18], outOfSection: [4, 4], reopens: [4, 4] },
    baselines: { flagAny: { real: [18, 18], cosmetic: [6, 6] }, citedOnly: { real: [14, 18], outOfSection: [0, 4] } },
    delay: [
      { by: 'event', medianMs: 130000, worstMs: 220000, n: 12 },
      { by: 'sweep', medianMs: 0, worstMs: 0, n: 0 },
    ],
    draftMsPerQuestion: 3100, costCents: 63,
    rows: [
      { caseId: 'c1', label: 'Exception added to Backups', expected: 'Needs review', got: 'Needs review', pass: true },
      { caseId: 'c2', label: 'Typo fix in Scope', expected: 'Wording only', got: 'Wording only', pass: true },
      { caseId: 'c3', label: 'Retention cut to 30 days', expected: 'Needs review', got: 'Wording only', pass: false },
    ],
    ...over,
  };
}

/** Elements whose inline style uses the accent variable. */
export function accentElements(root: ParentNode = document.body): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[style]')).filter((el) => (el.getAttribute('style') ?? '').includes('--st-accent'));
}

const STATE_WORDS = ['Needs review', 'No longer true', 'Wording only', 'Pass', 'Fail', 'Edited', 'New section', 'Removed section', 'Moved'];

/**
 * The accent is for the primary button, the selected tab and links only (CLAUDE.md conventions).
 * Every element carrying it must be a button or link (or the JobProgress fill); no state element (alert,
 * status, lozenge) or any of its ancestors may carry it.
 */
export function expectNoAccentOnStates(root: HTMLElement = document.body): void {
  for (const el of accentElements(root)) {
    const action = el.tagName === 'BUTTON' || el.tagName === 'A' || el.closest('[role="progressbar"]') !== null;
    expect(action, `accent on a non-action element: ${el.outerHTML.slice(0, 120)}`).toBe(true);
  }
  const states = Array.from(root.querySelectorAll<HTMLElement>('[role="alert"], [role="status"], [data-testid="at-risk-alert"]'));
  const lozenges = Array.from(root.querySelectorAll<HTMLElement>('span')).filter((s) => s.children.length === 0 && STATE_WORDS.includes(s.textContent ?? ''));
  for (const el of [...states, ...lozenges]) {
    for (let cur: HTMLElement | null = el; cur && cur !== root; cur = cur.parentElement) {
      expect(cur.getAttribute('style') ?? '', 'a state element uses the accent').not.toContain('--st-accent');
    }
  }
}

/** Design copy rules: banned words, and "only" outside "Policy only" / "Wording only". */
export function expectCopyRules(text: string = document.body.textContent ?? ''): void {
  expect(text).not.toMatch(/\b(secure|private|never leaves|promise|seconds|real time)\b/i);
  expect(text).not.toMatch(/\bfirst\b/i);
  expect(text.replace(/\b(Policy|Wording|wording)[ -]only\b/g, '')).not.toMatch(/\bonly\b/i);
}

/** No raw error text ever reaches the page. */
export function expectNoRawError(text: string = document.body.textContent ?? ''): void {
  expect(text).not.toMatch(/SQLSTATE|Error:|stack|undefined|boom/);
}
