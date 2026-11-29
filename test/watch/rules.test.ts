// WP-12: the rule that turns Wording only into Needs review when a number, a date, a unit or a
// limiting word changes. The model never clears a change by itself.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SectionChange } from '../../src/contracts';
import { REMOVED_REASON, RULE_REASON, applyRules, limitingChange } from '../../src/watch/rules';

interface Change {
  id: string;
  target: { type: string };
  edit: { oldText?: string; newText?: string };
  expected: { ruleTriggers: boolean };
}
const CHANGES = (JSON.parse(readFileSync(fileURLToPath(new URL('../../seed/changes.json', import.meta.url)), 'utf8')) as { changes: Change[] }).changes;

const edited = (oldText: string | null, newText: string | null, kind: SectionChange['kind'] = 'edited'): SectionChange => ({ anchor: 'a', heading: 'H', oldText, newText, kind });
const wording = { verdict: 'wording_only' as const, reason: 'Same meaning.' };

describe('limitingChange', () => {
  it.each([
    ['AES-256', 'AES-128'],
    ['All backups are encrypted.', 'All backups except legacy archives are encrypted.'],
    ['Kept for 90 days.', 'Kept for 30 days.'],
    ['Kept for 90 days.', 'Kept for 90 weeks.'],
    ['Reviewed by March 3.', 'Reviewed by April 3.'],
    ['Staff sign it.', 'Only staff sign it.'],
    ['Reviewed after release.', 'Reviewed before release.'],
    ['Customers are told.', "Customers aren't told."],
    ['A 99.9% target.', 'A 99.5% target.'],
  ])('%s -> %s is a limiting change', (a, b) => {
    expect(limitingChange(a, b)).toBe(true);
  });

  it.each([
    ['All backups are encrypted.', 'All of the backups are encrypted.'],
    ['Logs are sent to the store.', 'Logs are shipped to the store.'],
    ['Kept for 90 days.', 'Retained for 90 days.'],
    ['Staff cannot share keys.', 'Staff can not share keys.'],
    ['We review in May.', 'We review in may.'],
  ])('%s -> %s is not', (a, b) => {
    expect(limitingChange(a, b)).toBe(false);
  });

  it('matches ruleTriggers for all 24 scripted changes', () => {
    expect(CHANGES).toHaveLength(24);
    for (const c of CHANGES) {
      const fired = c.target.type === 'page' && limitingChange(c.edit.oldText ?? '', c.edit.newText ?? '');
      expect({ id: c.id, fired }).toEqual({ id: c.id, fired: c.expected.ruleTriggers });
    }
  });
});

describe('applyRules', () => {
  it('upgrades Wording only on a limiting change in a cited section', () => {
    expect(applyRules(wording, [edited('AES-256', 'AES-128')])).toEqual({ verdict: 'needs_review', reason: RULE_REASON, ruleUpgraded: true });
  });

  it('upgrades Wording only when a cited section was removed', () => {
    expect(applyRules(wording, [edited('All backups are encrypted.', null, 'removed')])).toEqual({ verdict: 'needs_review', reason: REMOVED_REASON, ruleUpgraded: true });
  });

  it('keeps Wording only on a pure rewording, or when no cited section changed', () => {
    expect(applyRules(wording, [edited('Logs are sent.', 'Logs are shipped.')])).toEqual({ ...wording, ruleUpgraded: false });
    expect(applyRules(wording, [])).toEqual({ ...wording, ruleUpgraded: false });
  });

  it('never lowers Needs review or No longer true', () => {
    for (const verdict of ['needs_review', 'no_longer_true'] as const) {
      expect(applyRules({ verdict, reason: 'r' }, [])).toEqual({ verdict, reason: 'r', ruleUpgraded: false });
      expect(applyRules({ verdict, reason: 'r' }, [edited('90 days', '30 days')])).toEqual({ verdict, reason: 'r', ruleUpgraded: false });
    }
  });
});
