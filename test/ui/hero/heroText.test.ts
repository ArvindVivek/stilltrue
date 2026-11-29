import { describe, expect, it } from 'vitest';
import {
  afterEditText, alertCustomersLine, alertHeadline, dollars, durationText, foundText, joinAnd,
} from '../../../static/ui/src/hero/heroText';
import { MAX_DIFF_CELLS, wordDiff } from '../../../static/ui/src/hero/wordDiff';
import { alertCard } from './helpers';

describe('heroText', () => {
  it('turns a delay into words after the edit', () => {
    expect(afterEditText(0)).toBe('less than a minute after the edit');
    expect(afterEditText(59_999)).toBe('less than a minute after the edit');
    expect(afterEditText(60_000)).toBe('1 minute after the edit');
    expect(afterEditText(8 * 60_000)).toBe('8 minutes after the edit');
    expect(afterEditText(119 * 60_000)).toBe('119 minutes after the edit');
    expect(afterEditText(3 * 3_600_000)).toBe('3 hours after the edit');
    expect(afterEditText(72 * 3_600_000)).toBe('3 days after the edit');
  });

  it('names who found the change', () => {
    expect(foundText('event', 120_000, 'page')).toBe('Found by the page edit event, 2 minutes after the edit.');
    expect(foundText('event', 120_000, 'ticket')).toBe('Found by the ticket update event, 2 minutes after the edit.');
    expect(foundText('sweep', 120_000)).toBe('Found by the hourly check, 2 minutes after the edit.');
    expect(foundText('proof', 120_000)).toBe('Found by the proof run, 2 minutes after the edit.');
  });

  it('joins names in plain English', () => {
    expect(joinAnd([])).toBe('');
    expect(joinAnd(['Globex'])).toBe('Globex');
    expect(joinAnd(['Globex', 'Initech'])).toBe('Globex and Initech');
    expect(joinAnd(['Globex', 'Initech', 'Umbrella'])).toBe('Globex, Initech, and Umbrella');
  });

  it('writes the hero headline and customer line', () => {
    expect(alertHeadline(alertCard())).toBe('Encryption Policy changed. 2 sent answers may no longer be true.');
    expect(alertCustomersLine(alertCard())).toBe('Sent to Globex (review open) and Initech (review done).');
  });

  it('formats durations and money', () => {
    expect(durationText(40_000)).toBe('40 s');
    expect(durationText(130_000)).toBe('2 min 10 s');
    expect(durationText(120_000)).toBe('2 min');
    expect(durationText(3_900_000)).toBe('1 h 5 min');
    expect(dollars(63)).toBe('$0.63');
    expect(dollars(1250)).toBe('$12.50');
  });
});

describe('wordDiff', () => {
  it('marks removed and added words and keeps the rest', () => {
    const d = wordDiff('All backups are encrypted.', 'Backups are encrypted, except archives.');
    expect(d.before.map((s) => s.op)).toContain('del');
    expect(d.before.filter((s) => s.op === 'del').map((s) => s.text).join('')).toContain('All');
    expect(d.after.filter((s) => s.op === 'ins').map((s) => s.text).join('')).toContain('except archives.');
    expect(d.before.map((s) => s.text).join('')).toBe('All backups are encrypted.');
    expect(d.after.map((s) => s.text).join('')).toBe('Backups are encrypted, except archives.');
    expect(d.after.some((s) => s.op === 'same' && s.text.includes('are'))).toBe(true);
  });

  it('gives one kept segment for identical text and handles empty sides', () => {
    expect(wordDiff('Same text.', 'Same text.')).toEqual({ before: [{ op: 'same', text: 'Same text.' }], after: [{ op: 'same', text: 'Same text.' }] });
    expect(wordDiff('', 'New.')).toEqual({ before: [], after: [{ op: 'ins', text: 'New.' }] });
    expect(wordDiff('Old.', '')).toEqual({ before: [{ op: 'del', text: 'Old.' }], after: [] });
  });

  it('falls back to whole-text marks above the size cap', () => {
    const big = Array.from({ length: Math.ceil(Math.sqrt(MAX_DIFF_CELLS)) }, (_, i) => `w${i}`).join(' ');
    const d = wordDiff(big, `${big} more`);
    expect(d).toEqual({ before: [{ op: 'del', text: big }], after: [{ op: 'ins', text: `${big} more` }] });
  });
});
