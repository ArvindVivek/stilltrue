import { describe, expect, it } from 'vitest';
import type { CitationKind } from '../../src/contracts';
import { computeStatus, rebuildAnswer, statusFromSourceKinds } from '../../src/draft/status';

const kinds: Record<string, CitationKind> = { 'P:a': 'policy', 'P:b': 'policy', 'T:SEC-1': 'done_work' };
const kindOf = (id: string): CitationKind | null => kinds[id] ?? null;

describe('computeStatus', () => {
  it('is no_evidence on abstain, even with claims', () => {
    expect(computeStatus(true, [{ text: 'x', citeIds: ['T:SEC-1'] }], kindOf)).toBe('no_evidence');
  });

  it('is no_evidence with no kept claims', () => {
    expect(computeStatus(false, [], kindOf)).toBe('no_evidence');
  });

  it('is policy_only when every kept claim cites only policy', () => {
    expect(computeStatus(false, [{ text: 'a', citeIds: ['P:a'] }, { text: 'b', citeIds: ['P:a', 'P:b'] }], kindOf)).toBe('policy_only');
  });

  it('is supported when any kept claim cites done work', () => {
    expect(computeStatus(false, [{ text: 'a', citeIds: ['P:a'] }, { text: 'b', citeIds: ['P:b', 'T:SEC-1'] }], kindOf)).toBe('supported');
  });

  it('counts nothing for ids the kind lookup does not know', () => {
    expect(computeStatus(false, [{ text: 'a', citeIds: ['T:SEC-999'] }], kindOf)).toBe('no_evidence');
    expect(computeStatus(false, [{ text: 'a', citeIds: ['P:a', 'T:SEC-999'] }], kindOf)).toBe('policy_only');
  });

  it('takes the kind from the lookup, never from what the id looks like', () => {
    // A "T:" id the lookup calls policy stays policy: kind comes from the source type stored in code.
    expect(computeStatus(false, [{ text: 'a', citeIds: ['T:SEC-1'] }], () => 'policy')).toBe('policy_only');
  });
});

describe('statusFromSourceKinds', () => {
  it('maps confirmed source kinds to a status', () => {
    expect(statusFromSourceKinds([])).toBe('no_evidence');
    expect(statusFromSourceKinds(['policy', 'policy'])).toBe('policy_only');
    expect(statusFromSourceKinds(['policy', 'done_work'])).toBe('supported');
    expect(statusFromSourceKinds(['done_work'])).toBe('supported');
  });
});

describe('rebuildAnswer', () => {
  it('joins kept claims as sentences', () => {
    expect(rebuildAnswer([{ text: 'Backups are encrypted', citeIds: ['P:a'] }, { text: ' Keys rotate yearly. ', citeIds: ['P:a'] }]))
      .toBe('Backups are encrypted. Keys rotate yearly.');
  });

  it('keeps existing end punctuation and drops repeats and empty claims', () => {
    expect(rebuildAnswer([
      { text: 'Is it "on"?', citeIds: [] }, { text: 'is it "on"?', citeIds: [] }, { text: '  ', citeIds: [] }, { text: 'Yes (always).', citeIds: [] },
    ])).toBe('Is it "on"? Yes (always).');
  });

  it('is empty with no claims', () => {
    expect(rebuildAnswer([])).toBe('');
  });
});
