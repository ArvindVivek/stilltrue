// @vitest-environment happy-dom
import './domShim'; // first: it runs before any Atlaskit module loads
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { countsLine, formatDate, plural, timeAgo } from './format';
import { parseAppPath } from './nav';
import { isNotAvailable } from './api';
import { chipText, SentStateLozenge, StatusLozenge } from './ui';

describe('format helpers', () => {
  it('reads a date-only string as UTC so it never slips a day', () => {
    expect(formatDate('2026-12-02')).toBe('Dec 2, 2026');
  });
  it('builds plain sentences', () => {
    expect(plural(1, 'answer', 'answers')).toBe('1 answer');
    expect(plural(38, 'answer', 'answers')).toBe('38 answers');
    expect(countsLine({ supported: 31, policy_only: 5, no_evidence: 4 })).toBe('31 supported · 5 policy only · 4 no evidence');
  });
  it('leaves a status with no answers out of the counts, so the line never prints a zero', () => {
    expect(countsLine({ supported: 9, policy_only: 1, no_evidence: 0 })).toBe('9 supported · 1 policy only');
    expect(countsLine({ supported: 0, policy_only: 0, no_evidence: 10 })).toBe('10 no evidence');
    expect(countsLine({ supported: 10, policy_only: 0, no_evidence: 3 })).toBe('10 supported · 3 no evidence');
    // No answers at all: never an empty line (the screens show "None drafted" before they get here).
    expect(countsLine({ supported: 0, policy_only: 0, no_evidence: 0 })).toBe('0 supported · 0 policy only · 0 no evidence');
  });
  it('says how long ago', () => {
    const now = Date.parse('2026-12-10T15:00:00Z');
    expect(timeAgo('2026-12-10T14:58:00Z', now)).toBe('2 min ago');
    expect(timeAgo('2026-12-10T12:00:00Z', now)).toBe('3 hours ago');
    expect(timeAgo('2026-12-05T15:00:00Z', now)).toBe('5 days ago');
  });
});

describe('deep links and results', () => {
  it('parses the app path', () => {
    expect(parseAppPath('/review/r1')).toEqual({ tab: 'reviews', reviewId: 'r1' });
    expect(parseAppPath('/setup')).toEqual({ tab: 'setup', reviewId: null });
    expect(parseAppPath(null)).toEqual({ tab: 'reviews', reviewId: null });
  });
  it('recognizes the not available result', () => {
    expect(isNotAvailable({ notAvailable: true })).toBe(true);
    expect(isNotAvailable({ setupDone: true })).toBe(false);
  });
});

describe('chips and lozenges', () => {
  it('sets the Policy or Done work word from the chip kind, once', () => {
    expect(chipText({ kind: 'policy', label: 'Encryption Policy › Backups', href: '#' })).toBe('Policy: Encryption Policy › Backups');
    expect(chipText({ kind: 'done_work', label: 'Done work: SEC-118', href: '#' })).toBe('Done work: SEC-118');
  });
  it('always renders a word next to the icon for every status and state', () => {
    render(
      <div>
        <StatusLozenge status="supported" />
        <StatusLozenge status="policy_only" />
        <StatusLozenge status="no_evidence" />
        <SentStateLozenge state="ok" verdict="wording_only" />
      </div>,
    );
    for (const w of ['Supported', 'Policy only', 'No evidence', 'Wording only']) expect(screen.getByText(w)).toBeInTheDocument();
  });
});
