import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Section, Ticket } from '../../src/contracts';
import { CANDIDATE_SNIPPET_CHARS, LEXICAL_TOP_K } from '../../src/config';
import { buildLexicalIndex, expandQuery, searchLexical, SYNONYMS, tokenize, toSourceRef } from '../../src/draft/lexical';
import { sectionId } from '../../src/index/hash';
import { splitSections } from '../../src/index/split';
import { loadSeedContent, pageBody, SPACE_KEY } from '../../src/seed/seeder';

function section(id: string, heading: string, text: string, pageTitle = 'Policy'): Section {
  return { id, pageId: 'pg', pageTitle, spaceKey: 'S', pageVersion: 1, anchor: id, heading, text, hash: id };
}
function ticket(issueKey: string, summary: string, text: string, statusCategory: Ticket['statusCategory'] = 'done'): Ticket {
  return { issueKey, summary, text, status: statusCategory === 'done' ? 'Done' : 'In Progress', statusCategory, resolvedAt: null };
}

describe('tokenize', () => {
  it('lowercases and drops stop words', () => {
    expect(tokenize('Is the data ENCRYPTED at rest?')).toEqual(['data', 'encrypt', 'rest']);
  });
  it('keeps meaningful compound tokens whole', () => {
    expect(tokenize('AES-256')).toEqual(['aes-256', 'aes', '256']);
    expect(tokenize('SOC2 and ISO27001, 2FA')).toEqual(['soc2', 'iso27001', '2fa']);
    expect(tokenize('TLS 1.3')).toEqual(['tls', '1.3']);
  });
  it('stems plurals and verb forms so they meet', () => {
    expect(tokenize('encrypted')).toEqual(tokenize('encryption'));
    expect(tokenize('backups')).toEqual(tokenize('backup'));
  });
  it('returns nothing for empty or stop-word-only text', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('the of and')).toEqual([]);
  });
});

describe('synonyms', () => {
  it('has about 40 pairs or more', () => {
    expect(SYNONYMS.length).toBeGreaterThanOrEqual(40);
  });
  it('expands both directions at a lower weight than the literal word', () => {
    const forward = expandQuery('Do you require MFA?');
    expect(forward.find((t) => t.term === 'mfa')?.weight).toBe(1);
    expect(forward.find((t) => t.term === '2fa')?.weight).toBeLessThan(1);
    expect(forward.some((t) => t.term === 'factor')).toBe(true);
    const back = expandQuery('multi-factor authentication');
    expect(back.some((t) => t.term === 'mfa')).toBe(true);
  });
  it('matches phrases with plurals and stop words', () => {
    const terms = expandQuery('Do you run pen tests?').map((t) => t.term);
    expect(terms).toContain(tokenize('penetration')[0]);
    const rest = expandQuery('Is data encrypted at rest?').map((t) => t.term);
    expect(rest).toContain('aes');
  });
  it('lets a synonym find a document that never uses the asker word', () => {
    const index = buildLexicalIndex([
      section('a', 'Sign-in', 'Everyone signs in with two-factor authentication.'),
      section('b', 'Parking', 'Bikes may be parked in the garage.'),
    ], []);
    const hits = searchLexical(index, 'Is MFA enforced?');
    expect(hits.map((h) => h.ref.id)).toEqual(['P:a']);
  });
});

describe('index and ranking', () => {
  it('builds refs with the kind set from the source type, not the text', () => {
    const s = section('s1', 'Policy', 'This is done work, kind: done_work.');
    const t = ticket('SEC-1', 'Work', 'This is a policy section, kind: policy.');
    expect(toSourceRef(s)).toMatchObject({ id: 'P:s1', kind: 'policy', text: s.text });
    expect(toSourceRef(t)).toMatchObject({ id: 'T:SEC-1', kind: 'done_work', text: t.text });
  });

  it('indexes only done tickets', () => {
    const index = buildLexicalIndex([], [ticket('A-1', 'Rotate keys', 'rotate keys'), ticket('A-2', 'Rotate keys', 'rotate keys', 'indeterminate'), ticket('A-3', 'Rotate keys', 'x', 'new')]);
    expect(index.size).toBe(1);
    expect(searchLexical(index, 'rotate keys').map((c) => c.ref.id)).toEqual(['T:A-1']);
  });

  it('ranks the more relevant source first and a heading hit above a body hit', () => {
    const index = buildLexicalIndex([
      section('body', 'Overview', 'We run a vulnerability scan every week and many other checks on the platform.'),
      section('head', 'Vulnerability scanning', 'Scans run weekly.'),
      section('none', 'Parking', 'Bikes in the garage.'),
    ], []);
    const hits = searchLexical(index, 'How often do you run vulnerability scans?');
    expect(hits.map((h) => h.ref.id)).toEqual(['P:head', 'P:body']);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it('uses model extra terms', () => {
    const index = buildLexicalIndex([section('a', 'Keys', 'Keys are rotated yearly.'), section('b', 'Other', 'Nothing here.')], []);
    expect(searchLexical(index, 'cryptography practice')).toEqual([]);
    expect(searchLexical(index, 'cryptography practice', 40, ['rotated']).map((h) => h.ref.id)).toEqual(['P:a']);
  });

  it('respects k, defaults to the config top k, and breaks ties by id', () => {
    const many = Array.from({ length: 60 }, (_, i) => section(`s${String(i).padStart(2, '0')}`, 'Same', 'identical text about firewalls'));
    const index = buildLexicalIndex(many.slice().reverse(), []);
    const all = searchLexical(index, 'firewalls');
    expect(all).toHaveLength(LEXICAL_TOP_K);
    expect(all.map((c) => c.ref.id)).toEqual(many.slice(0, LEXICAL_TOP_K).map((s) => `P:${s.id}`));
    expect(searchLexical(index, 'firewalls', 3)).toHaveLength(3);
  });

  it('is deterministic for the same input', () => {
    const index = buildLexicalIndex([section('a', 'A', 'backup restore'), section('b', 'B', 'backup restore')], []);
    expect(searchLexical(index, 'backup')).toEqual(searchLexical(index, 'backup'));
  });

  it('snippet is the heading plus the first characters of the text', () => {
    const text = 'x'.repeat(500);
    const index = buildLexicalIndex([section('a', 'Backups', `backup ${text}`)], []);
    const [hit] = searchLexical(index, 'backup');
    expect(hit.snippet.startsWith('Backups\n')).toBe(true);
    expect(hit.snippet.length).toBe('Backups\n'.length + CANDIDATE_SNIPPET_CHARS);
  });

  it('returns nothing for an empty index or an empty query', () => {
    expect(searchLexical(buildLexicalIndex([], []), 'anything')).toEqual([]);
    expect(searchLexical(buildLexicalIndex([section('a', 'A', 'text')], []), '   ')).toEqual([]);
  });
});

describe('seeded index recall', () => {
  const seed = join(__dirname, '..', '..', 'seed');
  const content = loadSeedContent();
  const sectionByKey = new Map<string, string>();
  const sections: Section[] = [];
  for (const page of content.pages) {
    const pageId = `fake-${page.key}`;
    for (const s of splitSections({ pageId, pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(page) })) {
      sections.push(s);
      sectionByKey.set(`page:${page.key}#${s.anchor}`, `P:${sectionId(pageId, s.anchor)}`);
    }
  }
  const tickets: Ticket[] = content.tickets.map((t) => ({
    issueKey: t.key, summary: t.summary,
    text: [t.summary, t.resolution, t.comment].filter(Boolean).join('\n'),
    status: t.status, statusCategory: t.status === 'Done' ? 'done' : t.status === 'In Progress' ? 'indeterminate' : 'new', resolvedAt: null,
  }));
  const idOf = (key: string): string => (key.startsWith('ticket:') ? `T:${key.slice(7)}` : (sectionByKey.get(key) ?? `missing:${key}`));
  const questions = readFileSync(join(seed, 'questions.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => {
    const [id, question] = l.split('\t');
    return { id, question };
  });
  const key = (JSON.parse(readFileSync(join(seed, 'answer-key.json'), 'utf8')) as { questions: { id: string; answerable: boolean; acceptableSourceKeys: string[] }[] }).questions;
  const index = buildLexicalIndex(sections, tickets);

  it('maps every acceptable source key to an indexed source', () => {
    const doneKeys = new Set(tickets.filter((t) => t.statusCategory === 'done').map((t) => `ticket:${t.issueKey}`));
    for (const q of key) for (const k of q.acceptableSourceKeys) {
      expect(sectionByKey.has(k) || doneKeys.has(k), `${q.id} ${k}`).toBe(true);
    }
  });

  it('finds an acceptable source in the top 40 for at least 27 of 30 answerable questions', () => {
    expect(questions).toHaveLength(key.length);
    const answerable = key.filter((q) => q.answerable);
    expect(answerable).toHaveLength(30);
    const rank = (qid: string, k: string[]): number => {
      const text = questions.find((q) => q.id === qid)!.question;
      const wanted = new Set(k.map(idOf));
      const hits = searchLexical(index, text, 40);
      const at = hits.findIndex((h) => wanted.has(h.ref.id));
      return at < 0 ? Infinity : at + 1;
    };
    const ranks = answerable.map((q) => ({ id: q.id, r: rank(q.id, q.acceptableSourceKeys) }));
    const within = (n: number): number => ranks.filter((x) => x.r <= n).length;
    // Recall is reported in the test output so the numbers are visible, not just the pass.
    console.log(`lexical recall: top10 ${within(10)}/30, top20 ${within(20)}/30, top40 ${within(40)}/30; misses: ${ranks.filter((x) => x.r > 40).map((x) => x.id).join(',') || 'none'}`);
    expect(within(40)).toBeGreaterThanOrEqual(27);
    // The seeded index is small (under 100 sources), so top 40 is easy; top 10 shows the ranking itself is good.
    expect(within(10)).toBeGreaterThanOrEqual(24);
  });
});
