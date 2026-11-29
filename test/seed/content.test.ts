import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sectionHash } from '../../src/index/hash';
import { splitSections } from '../../src/index/split';
import { loadSeedContent, pageBody, SPACE_KEY } from '../../src/seed/seeder';

const SEED_DIR = join(__dirname, '..', '..', 'seed');
const read = (name: string): string => readFileSync(join(SEED_DIR, name), 'utf8');

interface KeyRow { id: string; answerable: boolean; expectedStatus: string; abstain: boolean; acceptableSourceKeys: string[]; mustNotClaim: string[]; }
interface Change {
  id: string; group: string; kind: string;
  target: { type: 'page'; pageKey: string; anchor: string; field: 'body' | 'heading' } | { type: 'ticket'; ticketKey: string };
  edit: { oldText: string; newText: string } | { fromStatus: string; toStatus: string };
  affectedQuestionIds: string[]; flagsSentAnswers: string[];
  expected: { verdict: string; eventExpected: boolean; ruleTriggers: boolean };
}

const content = loadSeedContent();
const answerKey = (JSON.parse(read('answer-key.json')) as { questions: KeyRow[] }).questions;
const changes = (JSON.parse(read('changes.json')) as { changes: Change[] }).changes;
const questions = read('questions.tsv').trim().split('\n').slice(1).map((line) => {
  const [id, question, origin] = line.split('\t');
  return { id, question, origin };
});

// Sections as the indexer would see them, keyed "<pageKey>#<anchor>". The page id is the page key here:
// only the anchors and the text matter for these checks.
const sections = new Map<string, { text: string; heading: string }>();
for (const page of content.pages) {
  for (const s of splitSections({ pageId: page.key, pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(page) })) {
    sections.set(`${page.key}#${s.anchor}`, { text: s.text, heading: s.heading });
  }
}
const ticketsByKey = new Map(content.tickets.map((t) => [t.key, t]));

/** Page and ticket sources a sent answer cites, as answer-key style keys. */
const citesOf = (cites: string[]): Set<string> => new Set(cites);
const sentAnswers = content.reviews.flatMap((r) => r.answers.map((a) => ({ review: r, ref: `${r.key}:${a.questionId}`, ...a })));

// The code rule from design 2.5 step 7: a changed number, date or limiting word turns Wording only into Needs review.
const LIMITING = new Set(['not', 'no', 'never', 'except', 'unless', 'only', 'excluding', 'until', 'before', 'after', 'without']);
function ruleTriggers(oldText: string, newText: string): boolean {
  const profile = (t: string) => {
    const words = t.toLowerCase().match(/[a-z]+|\d+/g) ?? [];
    return words.filter((w) => /^\d+$/.test(w) || LIMITING.has(w)).sort().join(' ');
  };
  return profile(oldText) !== profile(newText);
}

describe('policy pages', () => {
  it('has 12 pages with 4 to 8 sections each and a Sample data panel', () => {
    expect(content.pages).toHaveLength(12);
    expect(new Set(content.pages.map((p) => p.key)).size).toBe(12);
    expect(new Set(content.pages.map((p) => p.title)).size).toBe(12);
    for (const p of content.pages) {
      expect(p.sections.length, p.key).toBeGreaterThanOrEqual(4);
      expect(p.sections.length, p.key).toBeLessThanOrEqual(8);
      expect(pageBody(p)).toContain('Sample data');
      expect(pageBody(p).match(/<h2>/g), p.key).toHaveLength(p.sections.length);
      // The panel becomes the intro section, then one indexed section per h2.
      const split = splitSections({ pageId: p.key, pageTitle: p.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(p) });
      expect(split, p.key).toHaveLength(p.sections.length + 1);
    }
  });

  it('keeps every heading unique within its page, so anchors have no suffix', () => {
    for (const p of content.pages) expect(new Set(p.sections.map((s) => s.heading)).size, p.key).toBe(p.sections.length);
  });

  it('plants the MFA trap: policy requires MFA everywhere, only the firewall console is Done', () => {
    const access = content.pages.find((p) => p.key === 'access-control');
    expect(access?.sections.map((s) => s.body).join('\n')).toContain('MFA is required on all servers and endpoints.');
    const mfa = content.tickets.filter((t) => /\bMFA\b|multi-factor/i.test(`${t.summary} ${t.resolution ?? ''}`));
    const done = mfa.filter((t) => t.status === 'Done');
    expect(done.map((t) => t.summary)).toEqual(['Enforce MFA on firewall admin console']);
    expect(mfa.find((t) => t.summary === 'Roll out MFA to production servers')?.status).toBe('In Progress');
    expect(answerKey.find((k) => k.id === 'Q06')?.expectedStatus).toBe('policy_only');
  });

  it('has no emojis and no calendar dates in any seed file', () => {
    for (const file of readdirSync(SEED_DIR)) {
      const text = read(file);
      expect(text, file).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text, file).not.toMatch(/20[0-9]{2}-[01][0-9]-[0-3][0-9]/);
    }
  });
});

describe('tickets', () => {
  it('has 30 tickets split 20 Done, 6 In Progress and 4 To Do with unique keys', () => {
    expect(content.tickets).toHaveLength(30);
    expect(new Set(content.tickets.map((t) => t.key)).size).toBe(30);
    const count = (s: string) => content.tickets.filter((t) => t.status === s).length;
    expect([count('Done'), count('In Progress'), count('To Do')]).toEqual([20, 6, 4]);
  });

  it('has SEC-412 as a Done ticket, and every Done ticket has a resolution and a resolved offset', () => {
    expect(ticketsByKey.get('SEC-412')).toMatchObject({ status: 'Done', summary: 'Pen-test: fix critical finding in auth service' });
    for (const t of content.tickets.filter((x) => x.status === 'Done')) {
      expect(t.resolution, t.key).toBeTruthy();
      expect(t.resolvedDaysAgo, t.key).toBeGreaterThan(0);
      expect(t.comment, t.key).toBeTruthy();
    }
    for (const t of content.tickets.filter((x) => x.status !== 'Done')) expect(t.resolvedDaysAgo ?? null, t.key).toBeNull();
  });
});

describe('questionnaire and answer key', () => {
  it('has 40 questions and a key row for each, 30 answerable and 10 not', () => {
    expect(questions).toHaveLength(40);
    expect(questions.map((q) => q.id)).toEqual(Array.from({ length: 40 }, (_, i) => `Q${String(i + 1).padStart(2, '0')}`));
    expect(answerKey.map((k) => k.id)).toEqual(questions.map((q) => q.id));
    expect(answerKey.filter((k) => k.answerable)).toHaveLength(30);
    expect(answerKey.filter((k) => !k.answerable)).toHaveLength(10);
    for (const q of questions) expect(['mvsp', 'vsaq', 'own'], q.id).toContain(q.origin);
    expect(new Set(questions.map((q) => q.question)).size).toBe(40);
  });

  it('uses the three status words consistently with the abstain flag', () => {
    for (const k of answerKey) {
      expect(['supported', 'policy_only', 'no_evidence'], k.id).toContain(k.expectedStatus);
      expect(k.abstain, k.id).toBe(!k.answerable);
      expect(k.expectedStatus === 'no_evidence', k.id).toBe(!k.answerable);
    }
  });

  it('finds every acceptable source in the content, with the right kind for the status', () => {
    for (const k of answerKey) {
      if (!k.answerable) {
        expect(k.acceptableSourceKeys, k.id).toEqual([]);
        expect(k.mustNotClaim.length, k.id).toBeGreaterThan(0);
        continue;
      }
      expect(k.acceptableSourceKeys.length, k.id).toBeGreaterThan(0);
      for (const key of k.acceptableSourceKeys) {
        if (key.startsWith('page:')) expect(sections.has(key.slice(5)), `${k.id} ${key}`).toBe(true);
        else {
          expect(key.startsWith('ticket:'), `${k.id} ${key}`).toBe(true);
          expect(ticketsByKey.get(key.slice(7))?.status, `${k.id} ${key}`).toBe('Done');
        }
      }
      const hasDone = k.acceptableSourceKeys.some((s) => s.startsWith('ticket:'));
      const hasPolicy = k.acceptableSourceKeys.some((s) => s.startsWith('page:'));
      expect(hasPolicy, k.id).toBe(true);
      // Supported needs finished work. Policy only has none, except the MFA trap, where the Done ticket covers one console only.
      expect(hasDone, k.id).toBe(k.expectedStatus === 'supported' || k.id === 'Q06');
    }
  });
});

describe('reviews and sent answers', () => {
  it('has the Globex and Initech reviews with relative send dates only', () => {
    expect(content.reviews.map((r) => [r.key, r.customer, r.summary, r.status, r.sentDaysAgo])).toEqual([
      ['globex', 'Globex', 'Globex – Q4 renewal security review', 'In Progress', 8],
      ['initech', 'Initech', 'Initech – annual security review', 'Done', 120],
    ]);
    expect(read('reviews.json')).not.toMatch(/"sent(On|Date)"/);
  });

  it('copies each question from questions.tsv and cites only sources the answer key accepts', () => {
    const byId = new Map(questions.map((q) => [q.id, q.question]));
    const keyById = new Map(answerKey.map((k) => [k.id, k]));
    for (const a of sentAnswers) {
      expect(a.question, a.ref).toBe(byId.get(a.questionId));
      expect(keyById.get(a.questionId)?.answerable, a.ref).toBe(true);
      for (const c of a.cites) expect(keyById.get(a.questionId)?.acceptableSourceKeys, `${a.ref} ${c}`).toContain(c);
      expect(a.cites.length, a.ref).toBeGreaterThan(0);
    }
    for (const r of content.reviews) expect(new Set(r.answers.map((a) => a.questionId)).size).toBe(r.answers.length);
  });

  it('cites work that was already finished when the answer was sent', () => {
    for (const a of sentAnswers) {
      for (const c of a.cites.filter((x) => x.startsWith('ticket:'))) {
        const t = ticketsByKey.get(c.slice(7));
        expect(t?.status, `${a.ref} ${c}`).toBe('Done');
        expect(t?.resolvedDaysAgo, `${a.ref} ${c}`).toBeGreaterThanOrEqual(a.review.sentDaysAgo);
      }
    }
  });

  it('has exactly 2 Globex sent answers on the Encryption Backups section', () => {
    const backups = (customer: string) => sentAnswers.filter((a) => a.review.customer === customer && citesOf(a.cites).has('page:encryption#backups'));
    expect(backups('Globex').map((a) => a.questionId)).toEqual(['Q04', 'Q12']);
    expect(backups('Initech')).toHaveLength(1);
    const hero = changes.find((c) => c.id === 'C01');
    expect(hero?.flagsSentAnswers.filter((r) => r.startsWith('globex:'))).toHaveLength(2);
    expect(hero?.edit).toMatchObject({ oldText: expect.stringContaining('All backups are encrypted with AES-256'), newText: 'Backups are encrypted, except legacy archives created before 2024.' });
  });
});

describe('scripted changes', () => {
  it('has 24 changes split 10 in-section, 4 out-of-section, 6 cosmetic and 4 ticket reopens', () => {
    expect(changes).toHaveLength(24);
    expect(new Set(changes.map((c) => c.id)).size).toBe(24);
    const group = (g: string) => changes.filter((c) => c.group === g).length;
    expect([group('in_section'), group('out_of_section'), group('cosmetic'), group('ticket_reopen')]).toEqual([10, 4, 6, 4]);
  });

  it('expects Wording only for cosmetic edits and Needs review for ticket reopens, and 18 real changes', () => {
    for (const c of changes) {
      if (c.group === 'cosmetic') expect(c.expected.verdict, c.id).toBe('wording_only');
      else expect(['needs_review', 'no_longer_true'], c.id).toContain(c.expected.verdict);
      if (c.group === 'ticket_reopen') expect(c.expected.verdict, c.id).toBe('needs_review');
    }
    expect(changes.filter((c) => c.expected.verdict !== 'wording_only')).toHaveLength(18);
    expect(changes.filter((c) => c.group === 'cosmetic').map((c) => c.kind).sort()).toEqual(
      ['heading_case', 'punctuation', 'reorder', 'spelling', 'synonym', 'whitespace'],
    );
  });

  it('points every change at a section or ticket that exists, with old text taken from the content', () => {
    for (const c of changes) {
      if (c.target.type === 'ticket') {
        expect(ticketsByKey.get(c.target.ticketKey)?.status, c.id).toBe('Done');
        expect(c.edit, c.id).toMatchObject({ fromStatus: 'Done' });
        continue;
      }
      const sec = sections.get(`${c.target.pageKey}#${c.target.anchor}`);
      expect(sec, c.id).toBeDefined();
      const { oldText } = c.edit as { oldText: string };
      const haystack = c.target.field === 'heading' ? sec?.heading : sec?.text;
      expect(haystack, c.id).toContain(oldText);
    }
  });

  it('flags the sent answers that cite the changed section, the same page, or the ticket', () => {
    for (const c of changes) {
      const flagged = c.flagsSentAnswers;
      for (const ref of flagged) expect(sentAnswers.some((a) => a.ref === ref), `${c.id} ${ref}`).toBe(true);
      expect(c.affectedQuestionIds.length, c.id).toBe(new Set(c.affectedQuestionIds).size);
      if (c.group === 'cosmetic') {
        expect(flagged, c.id).toEqual([]);
        continue;
      }
      let expected: string[];
      if (c.target.type === 'ticket') {
        expected = sentAnswers.filter((a) => citesOf(a.cites).has(`ticket:${(c.target as { ticketKey: string }).ticketKey}`)).map((a) => a.ref);
        expect([...flagged].sort(), c.id).toEqual(expected.sort());
      } else if (c.group === 'in_section') {
        const key = `page:${c.target.pageKey}#${c.target.anchor}`;
        expected = sentAnswers.filter((a) => citesOf(a.cites).has(key)).map((a) => a.ref);
        expect([...flagged].sort(), c.id).toEqual(expected.sort());
      } else {
        // Out of section: the edited section is cited by nobody, the flagged answers cite other sections of the same page.
        const editedKey = `page:${c.target.pageKey}#${c.target.anchor}`;
        expect(sentAnswers.some((a) => citesOf(a.cites).has(editedKey)), c.id).toBe(false);
        expect(flagged.length, c.id).toBeGreaterThan(0);
        for (const ref of flagged) {
          const a = sentAnswers.find((x) => x.ref === ref);
          expect(a?.cites.some((x) => x.startsWith(`page:${c.target.type === 'page' ? c.target.pageKey : ''}#`)), `${c.id} ${ref}`).toBe(true);
        }
      }
      expect([...new Set(flagged.map((r) => r.split(':')[1]))].sort(), c.id).toEqual([...c.affectedQuestionIds].sort());
    }
  });

  it('marks ruleTriggers and eventExpected the way the code rule and the hash would', () => {
    for (const c of changes) {
      if (c.target.type === 'ticket') continue;
      const { oldText, newText } = c.edit as { oldText: string; newText: string };
      expect(c.expected.ruleTriggers, c.id).toBe(ruleTriggers(oldText, newText));
      if (c.target.field === 'heading') {
        expect(c.expected.eventExpected, c.id).toBe(false);
        continue;
      }
      const before = sections.get(`${c.target.pageKey}#${c.target.anchor}`)?.text ?? '';
      const after = before.replace(oldText, newText);
      expect(c.expected.eventExpected, c.id).toBe(sectionHash(before) !== sectionHash(after));
    }
    // A cosmetic edit never trips the rule, otherwise Wording only could not be cleared.
    for (const c of changes.filter((x) => x.group === 'cosmetic')) expect(c.expected.ruleTriggers, c.id).toBe(false);
  });
});

describe('licensing notice', () => {
  it('credits MVSP (CC0) and VSAQ (Apache-2.0) and leaves out CAIQ text', () => {
    const notice = read('NOTICE');
    expect(notice).toContain('MVSP');
    expect(notice).toContain('CC0');
    expect(notice).toContain('VSAQ');
    expect(notice).toContain('Apache License, Version 2.0');
    expect(notice).toMatch(/No text from the Cloud Security Alliance CAIQ is used/);
  });
});
