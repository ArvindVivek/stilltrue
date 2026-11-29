// WP-02: old-to-new section matcher against 14 storage-format fixture pairs, plus property runs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { MatchResult, Section } from '../../src/contracts';
import { MATCH_JACCARD } from '../../src/config';
import { splitSections, storageToText } from '../../src/index/split';
import { jaccard, matchSections, sentences } from '../../src/watch/match';
import { pick, rng } from '../fixtures/wp02/rng';

const TITLE = 'Encryption and Key Management Policy';
const fixture = (name: string, side: 'old' | 'new') =>
  readFileSync(fileURLToPath(new URL(`../fixtures/wp02/${name}.${side}.html`, import.meta.url)), 'utf8');
const split = (bodyStorage: string, pageVersion: number) =>
  splitSections({ pageId: '4242', pageTitle: TITLE, spaceKey: 'SEC', pageVersion, bodyStorage });
const run = (name: string): MatchResult => matchSections(split(fixture(name, 'old'), 1), split(fixture(name, 'new'), 2));
const kinds = (r: MatchResult) => r.changes.map((c) => ({ anchor: c.anchor, heading: c.heading, kind: c.kind }));
const same = (...anchors: string[]) => Object.fromEntries(anchors.map((a) => [a, a]));

describe('matchSections on fixture pairs', () => {
  it('rename heading, same text: no change, and the old anchor is re-found under the new one', () => {
    const r = run('rename-heading');
    expect(r.changes).toEqual([]);
    expect(r.reFound).toEqual({ intro: 'intro', encryption: 'encryption-at-rest', 'key-rotation': 'key-rotation' });
  });

  it('move section (plus reflowed whitespace): no change', () => {
    const r = run('move-section');
    expect(r.changes).toEqual([]);
    expect(r.reFound).toEqual(same('intro', 'backups', 'logging', 'access-reviews'));
  });

  it('add an "Exceptions" section: one added', () => {
    const r = run('add-exceptions');
    expect(r.changes).toEqual([{
      anchor: 'exceptions', heading: 'Exceptions', kind: 'added', oldText: null,
      newText: 'Legacy reporting replicas are not encrypted until the migration finishes in Q2 2027.',
    }]);
    expect(r.reFound).toEqual(same('encryption', 'key-management'));
  });

  it('delete a section: one removed, re-found as null', () => {
    const r = run('delete-section');
    expect(r.changes).toEqual([{
      anchor: 'vendor-access', heading: 'Vendor access', kind: 'removed',
      oldText: 'Vendors get time-boxed accounts that expire after 30 days. Every vendor session is recorded.', newText: null,
    }]);
    expect(r.reFound).toEqual({ 'employee-access': 'employee-access', 'vendor-access': null, offboarding: 'offboarding' });
  });

  it('duplicate headings with a new one inserted first: follows the text, not the shifted ordinal', () => {
    const r = run('duplicate-headings');
    // A naive anchor match would pair old "access-control" with the new Development section and report
    // two edits; the matcher sees one new section and one real edit.
    expect(kinds(r)).toEqual([
      { anchor: 'access-control', heading: 'Access control', kind: 'added' },
      { anchor: 'access-control-3', heading: 'Access control', kind: 'edited' },
    ]);
    expect(r.changes[1].oldText).toContain('Staging holds no customer data.');
    expect(r.changes[1].newText).toContain('Staging holds masked customer data.');
    expect(r.reFound).toEqual({ 'access-control': 'access-control-2', 'access-control-2': 'access-control-3' });
  });

  it('tables: a cell edit is one edited section; a table style change is nothing', () => {
    const r = run('tables');
    expect(kinds(r)).toEqual([{ anchor: 'access-reviews', heading: 'Access reviews', kind: 'edited' }]);
    expect(r.changes[0].newText).toBe('Each system has an owner who runs its review.\nSystem | Review cadence | Owner\n'
      + 'Production databases | Annually | Security team\nSource code | Twice a year | Engineering managers');
    expect(r.changes[0].oldText).toContain('Production databases | Quarterly | Security team');
  });

  it('macros: parameter, macro id and emoticon edits give no change', () => {
    const oldSections = split(fixture('macros-params-only', 'old'), 1);
    expect(oldSections.map((s) => [s.anchor, s.text])).toEqual([
      ['incident-response', 'Customers are told about a confirmed breach within 72 hours.\n'
        + 'The on-call engineer opens a SEV ticket and pages the incident lead.'],
      ['alerting', 'Alerts page the on-call engineer through PagerDuty.\nseverity: critical\nnotify: pagerduty'],
    ]);
    const r = run('macros-params-only');
    expect(r.changes).toEqual([]);
    expect(r.reFound).toEqual(same('incident-response', 'alerting'));
  });

  it('macros: an edit inside a note macro body is one edited section', () => {
    const r = run('macro-body-edit');
    expect(kinds(r)).toEqual([{ anchor: 'privileged-access', heading: 'Privileged access', kind: 'edited' }]);
    expect(r.changes[0].newText).toBe('Admin rights are granted per task and expire after 4 hours.\n'
      + 'Break-glass access is logged and reviewed within 24 hours.');
  });

  it('whitespace only (with nbsp, smart quotes, dashes, br, bold, comment markers): 0 changes', () => {
    const r = run('whitespace-only');
    expect(r.changes).toEqual([]);
    expect(r.reFound).toEqual(same('intro', 'passwords', 'devices'));
  });

  it('a number change inside a table cell (AES-256 to AES-128) is caught', () => {
    const r = run('number-in-table');
    expect(kinds(r)).toEqual([{ anchor: 'encryption-standards', heading: 'Encryption standards', kind: 'edited' }]);
    expect(r.changes[0].oldText).toContain('Data at rest | AES-256');
    expect(r.changes[0].newText).toContain('Data at rest | AES-128');
    expect(r.changes[0].newText).toContain('Backups | AES-256');
  });

  it('a limiting word ("all" to "all except") is caught', () => {
    const r = run('limiting-word');
    expect(r.changes).toEqual([{
      anchor: 'encryption-scope', heading: 'Encryption scope', kind: 'edited',
      oldText: 'We encrypt all customer databases at rest. Encryption is checked in every quarterly audit.',
      newText: 'We encrypt all customer databases at rest except legacy reporting replicas. '
        + 'Encryption is checked in every quarterly audit.',
    }]);
  });

  it('an intro edit is reported on the intro section, under the page title', () => {
    const r = run('intro-edit');
    expect(kinds(r)).toEqual([{ anchor: 'intro', heading: TITLE, kind: 'edited' }]);
    expect(r.changes[0].newText).toContain('Contractors follow their own agreement.');
  });

  it('a list reorder is reported as edited, because step order can change what a procedure says', () => {
    const r = run('list-reorder');
    expect(kinds(r)).toEqual([{ anchor: 'incident-steps', heading: 'Incident steps', kind: 'edited' }]);
    expect(r.changes[0].newText).toBe('When an incident is confirmed:\nContain the affected systems.\n'
      + 'Investigate the root cause.\nNotify affected customers.');
  });

  it('rename plus a one-sentence edit: matched by sentence overlap, one edit under the new anchor', () => {
    const r = run('rename-and-edit');
    expect(kinds(r)).toEqual([{ anchor: 'backup-and-restore', heading: 'Backup and restore', kind: 'edited' }]);
    expect(r.changes[0].oldText).toContain('Restores are tested every quarter.');
    expect(r.changes[0].newText).toContain('Restores are tested every year.');
    expect(r.reFound).toEqual({ overview: 'overview', backups: 'backup-and-restore' });
  });

  it('a task marked complete is an edit; unchanged links are not', () => {
    const r = run('tasks-and-links');
    expect(r.changes).toEqual([{
      anchor: 'open-items', heading: 'Open items', kind: 'edited',
      oldText: '[ ] Enable MFA for contractor accounts\n[x] Turn on audit logging for the billing database',
      newText: '[x] Enable MFA for contractor accounts\n[x] Turn on audit logging for the billing database',
    }]);
    expect(split(fixture('tasks-and-links', 'old'), 1)[1].text).toBe('See Backup Policy and our vendor rules.');
  });

  it('beats a whole-page diff: every fixture page text differs, but only real edits are reported', () => {
    const quiet = ['rename-heading', 'move-section', 'macros-params-only', 'whitespace-only'];
    for (const name of quiet) {
      expect(fixture(name, 'old')).not.toBe(fixture(name, 'new'));
      expect(run(name).changes).toHaveLength(0);
    }
    // Where a real edit happened, it is isolated to one section of the page.
    for (const name of ['tables', 'number-in-table', 'limiting-word', 'macro-body-edit', 'rename-and-edit']) {
      expect(storageToText(fixture(name, 'old'))).not.toBe(storageToText(fixture(name, 'new')));
      expect(run(name).changes).toHaveLength(1);
    }
  });
});

describe('matchSections edge cases', () => {
  const sec = (anchor: string, heading: string, text: string): Section =>
    split(`<h2>${heading}</h2><p>${text}</p>`, 1).map((s) => ({ ...s, anchor }))[0];

  it('empty inputs', () => {
    expect(matchSections([], [])).toEqual({ changes: [], reFound: {} });
    const a = sec('keys', 'Keys', 'Held in KMS.');
    expect(matchSections([], [a]).changes.map((c) => c.kind)).toEqual(['added']);
    expect(matchSections([a], [])).toEqual({
      changes: [{ anchor: 'keys', heading: 'Keys', kind: 'removed', oldText: 'Held in KMS.', newText: null }],
      reFound: { keys: null },
    });
  });

  it('a renamed section with low overlap is removed plus added, never silently paired', () => {
    const a = sec('backups', 'Backups', 'Backups run every 6 hours. They are kept 35 days.');
    const b = sec('recovery', 'Recovery', 'Restores are tested every quarter. Recovery time is 4 hours.');
    expect(matchSections([a], [b]).changes.map((c) => c.kind)).toEqual(['added', 'removed']);
  });

  it(`pairs by sentence overlap at ${MATCH_JACCARD} and not below`, () => {
    const base = ['One.', 'Two.', 'Three.', 'Four.'];
    const old = sec('a', 'Old name', base.join(' '));
    // 3 of 5 distinct sentences shared = 0.6: paired.
    const at = sec('b', 'New name', [...base.slice(0, 3), 'Five.'].join(' '));
    expect(jaccard(sentences(old.text), sentences(at.text))).toBeCloseTo(0.6);
    expect(matchSections([old], [at]).reFound).toEqual({ a: 'b' });
    // 2 of 6 = 0.33: not paired.
    const below = sec('c', 'New name', [...base.slice(0, 2), 'Five.', 'Six.'].join(' '));
    expect(matchSections([old], [below]).reFound).toEqual({ a: null });
  });
});

describe('sentences and jaccard', () => {
  it('splits lines and sentence ends, normalizes, lowercases and drops trailing punctuation', () => {
    expect(sentences('Keys rotate every 90 days.  Logs use TLS v1.2!\nSystem | AES–256\n\nWhy?')).toEqual(
      ['keys rotate every 90 days', 'logs use tls v1.2', 'system | aes-256', 'why']);
    expect(sentences('')).toEqual([]);
  });

  it('jaccard: 1 when both empty, 0 when disjoint, set based', () => {
    expect(jaccard([], [])).toBe(1);
    expect(jaccard(['a'], [])).toBe(0);
    expect(jaccard(['a', 'a', 'b'], ['b', 'a'])).toBe(1);
    expect(jaccard(['a', 'b'], ['b', 'c'])).toBeCloseTo(1 / 3);
  });

  it('property: jaccard is symmetric and within [0, 1], and 1 on itself', () => {
    const r = rng(17);
    const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let k = 0; k < 500; k++) {
      const a = Array.from({ length: Math.floor(r() * 7) }, () => pick(r, pool));
      const b = Array.from({ length: Math.floor(r() * 7) }, () => pick(r, pool));
      const ab = jaccard(a, b);
      expect(ab).toBe(jaccard(b, a));
      expect(ab).toBeGreaterThanOrEqual(0);
      expect(ab).toBeLessThanOrEqual(1);
      expect(jaccard(a, a)).toBe(1);
    }
  });
});

describe('property: matchSections(x, x)', () => {
  const headings = ['Access control', 'Backups', 'Encryption', 'Access control', 'Logging', 'Exceptions', 'Backups'];
  const words = ['data', 'is', 'kept', 'for', '35', 'days', 'AES-256', 'except', 'all', 'EU', 'keys', 'rotate'];

  it('gives no changes and re-finds every anchor as itself, on random pages', () => {
    const r = rng(23);
    for (let k = 0; k < 150; k++) {
      let body = r() < 0.5 ? `<p>${pick(r, words)} intro.</p>` : '';
      const n = Math.floor(r() * 8);
      for (let s = 0; s < n; s++) {
        const level = 1 + Math.floor(r() * 4);
        const text = Array.from({ length: Math.floor(r() * 12) }, () => pick(r, words)).join(' ');
        body += `<h${level}>${pick(r, headings)}</h${level}>${text ? `<p>${text}.</p>` : ''}`;
        if (r() < 0.3) body += `<table><tr><td>${pick(r, words)}</td><td>${pick(r, words)}</td></tr></table>`;
      }
      const x = split(body, 1);
      const result = matchSections(x, x);
      expect(result.changes).toEqual([]);
      expect(result.reFound).toEqual(Object.fromEntries(x.map((s) => [s.anchor, s.anchor])));
      // A re-split of the same body (a new version with no edits) matches the same way.
      expect(matchSections(x, split(body, 2)).changes).toEqual([]);
    }
  });
});
