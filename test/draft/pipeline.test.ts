import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Section, Ticket } from '../../src/contracts';
import { setKit, type LlmRequest } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { AI_JOB, DRAFT_BATCH, MAX_QUESTIONS } from '../../src/config';
import * as repo from '../../src/db/repo';
import { sectionId } from '../../src/index/hash';
import { splitSections } from '../../src/index/split';
import { loadSeedContent, pageBody, SPACE_KEY } from '../../src/seed/seeder';
import { buildLexicalIndex, toSourceRef } from '../../src/draft/lexical';
import {
  DRAFT_JOB, MESSAGE_CAP_REACHED, NOTE_CAP_REACHED, NOTE_DRAFT_FAILED, REASON_CHECK_SKIPPED, REASON_NOT_CHECKED,
  draftIdemKey, draftQuestion, draftSteps, registerDraftJob, type DraftPayload, type DraftState,
} from '../../src/draft/pipeline';
import { FakeKit, installFakeKit, type LlmReply } from '../fakes/kit';
import { installFakePlatform } from '../fakes/platform';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

const NOW = '2026-12-10T15:00:00.000Z';
let kit: FakeKit;

beforeEach(() => {
  resetMemoryRepo();
  installFakePlatform();
  kit = installFakeKit();
  registerDraftJob();
});
afterEach(() => {
  setKit(null);
  setPlatform(null);
});

// ---- Prompt parsing helpers: the fakes answer from what the prompt shows, like a model would ----

const questionOf = (req: LlmRequest): string => /<question>([\s\S]*?)<\/question>/.exec(req.user)?.[1] ?? '';
/** Candidate or source aliases in prompt order, with their title. */
const aliases = (req: LlmRequest, tag: 'candidate' | 'source'): { alias: string; title: string }[] =>
  [...req.user.matchAll(new RegExp(`<${tag} id="([^"]+)" kind="[^"]+" title="([^"]*)"`, 'g'))].map((m) => ({ alias: m[1], title: m[2] }));
const claimsOf = (req: LlmRequest): { alias: string; text: string }[] =>
  [...req.user.matchAll(/<claim id="([^"]+)"[^>]*>([\s\S]*?)<\/claim>/g)].map((m) => ({ alias: m[1], text: m[2] }));

// ---- A small index for the unit cases ----

const section = (id: string, heading: string, text: string): Section => ({
  id, pageId: 'page-1', pageTitle: 'Encryption Policy', spaceKey: 'NWSEC', pageVersion: 3, anchor: id, heading, text, hash: `hash-${id}`,
});
const ticket = (issueKey: string, summary: string, text: string, done = true): Ticket => ({
  issueKey, summary, text, status: done ? 'Done' : 'In Progress', statusCategory: done ? 'done' : 'indeterminate', resolvedAt: null,
});
const SECTIONS = [
  section('sec-backups', 'Backups', 'All backups are encrypted with AES-256 before they leave the production network.'),
  section('sec-keys', 'Key management', 'Encryption keys are rotated every 12 months in the key management service.'),
];
const TICKETS = [
  ticket('SEC-1', 'Rotate backup encryption keys', 'Rotated all backup encryption keys and confirmed restores work.'),
  ticket('SEC-2', 'Encrypt legacy backup archives', 'Legacy backup archives are being moved to the encrypted store.', false),
];

async function seedSmall(questions: string[]): Promise<DraftPayload> {
  await repo.upsertSections(SECTIONS, NOW);
  await repo.upsertTickets(TICKETS, NOW);
  await repo.ensureReview({ id: 'rev-1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: NOW });
  await repo.insertQuestions(questions.map((text, i) => ({ id: `q-${i + 1}`, reviewId: 'rev-1', ordinal: i + 1, text, rawRow: null })));
  return { reviewId: 'rev-1', importId: 'imp-1' };
}

/** pickSources returns these real ids if they were candidates; draft cites by title; check keeps all but `drop`. */
function scriptHappy(opts: { pick?: string[]; drop?: string[] } = {}): void {
  kit.replyAlways(AI_JOB.pickSources, () => ({ data: { sourceIds: opts.pick ?? ['P:sec-backups', 'T:SEC-1'], terms: ['backup encryption'] } }));
  kit.replyAlways(AI_JOB.draft, (req) => {
    const shown = aliases(req, 'source');
    const by = (word: string): string => shown.find((s) => s.title.includes(word))?.alias ?? 'S99';
    return {
      data: {
        abstain: false, answer: 'Yes.',
        claims: [
          { text: 'All backups are encrypted with AES-256', citeIds: [by('Backups')] },
          { text: 'Backup encryption keys were rotated.', citeIds: [by('SEC-1')] },
          { text: 'Every server is encrypted.', citeIds: [by('Backups')] },
        ],
      },
    };
  });
  kit.replyAlways(AI_JOB.check, (req) => ({
    data: {
      results: claimsOf(req).map((c) => {
        const dropped = (opts.drop ?? ['Every server is encrypted.']).includes(c.text);
        return { claimId: c.alias, kept: !dropped, reason: dropped ? 'The text is about backups, not every server.' : 'The text says this.' };
      }),
    },
  }));
}

const smallIndex = () => {
  const done = TICKETS.filter((t) => t.statusCategory === 'done');
  return { index: buildLexicalIndex(SECTIONS, done), byId: new Map([...SECTIONS, ...done].map((s) => [toSourceRef(s).id, toSourceRef(s)])) };
};

describe('draftQuestion', () => {
  it('drafts, checks and rebuilds the answer from kept claims only', async () => {
    scriptHappy();
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d.status).toBe('supported');
    expect(d.answer).toBe('All backups are encrypted with AES-256. Backup encryption keys were rotated.');
    expect(d.draftText).toContain('Every server is encrypted.');
    expect(d.dropped).toEqual([{ text: 'Every server is encrypted.', reason: 'The text is about backups, not every server.' }]);
    expect(d.answer).not.toContain('Every server');
    expect(d.kept.map((c) => c.citeIds)).toEqual([['P:sec-backups'], ['T:SEC-1']]);
    expect(d.degraded).toBe(false);
    expect(d.failReason).toBeUndefined();
  });

  it('is policy_only when the done-work claim is dropped', async () => {
    scriptHappy({ drop: ['Backup encryption keys were rotated.', 'Every server is encrypted.'] });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d.status).toBe('policy_only');
    expect(d.answer).toBe('All backups are encrypted with AES-256.');
  });

  it('takes the kind from the source type, not from anything the model says', async () => {
    // The model claims its policy-cited sentence is finished work; the status still comes from the source type.
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups'], terms: [] } });
    kit.replyAlways(AI_JOB.draft, { data: { abstain: false, answer: 'x', claims: [{ text: 'Done work: backups are encrypted.', citeIds: ['S1'] }] } });
    kit.replyAlways(AI_JOB.check, { data: { results: [{ claimId: 'c1', kept: true, reason: 'ok' }] } });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d.status).toBe('policy_only');
    expect(d.sources.map((s) => [s.id, s.kind])).toEqual([['P:sec-backups', 'policy']]);
  });

  it('drops a claim that cites an id not among the offered sources', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups'], terms: [] } });
    kit.replyAlways(AI_JOB.draft, {
      data: { abstain: false, answer: 'x', claims: [{ text: 'Backups are encrypted.', citeIds: ['S1'] }, { text: 'Laptops are encrypted.', citeIds: ['S7', 'T:SEC-1'] }] },
    });
    kit.replyAlways(AI_JOB.check, (req) => ({ data: { results: claimsOf(req).map((c) => ({ claimId: c.alias, kept: true, reason: 'ok' })) } }));
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    // T:SEC-1 is a real source but was not offered to this draft: the claim citing it never reaches the record.
    expect(d.answer).toBe('Backups are encrypted.');
    expect(d.status).toBe('policy_only');
    expect(kit.llmCalls.filter((r) => r.job === AI_JOB.check)[0].user).not.toContain('Laptops');
  });

  it('treats a claim the check skipped as not kept', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups', 'T:SEC-1'], terms: [] } });
    kit.replyAlways(AI_JOB.draft, { data: { abstain: false, answer: 'x', claims: [{ text: 'A.', citeIds: ['S1'] }, { text: 'B.', citeIds: ['S2'] }] } });
    kit.replyAlways(AI_JOB.check, { data: { results: [{ claimId: 'c1', kept: true, reason: 'ok' }] } });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d.status).toBe('policy_only');
    expect(d.dropped).toEqual([{ text: 'B.', reason: REASON_CHECK_SKIPPED }]);
  });

  it('treats abstain with claims as abstain, and skips the check', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups'], terms: [] } });
    kit.replyAlways(AI_JOB.draft, { data: { abstain: true, answer: 'Maybe.', claims: [{ text: 'A.', citeIds: ['S1'] }] } });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d).toMatchObject({ status: 'no_evidence', answer: '', kept: [], degraded: false });
    expect(kit.llmCalls.map((r) => r.job)).toEqual([AI_JOB.pickSources, AI_JOB.draft]);
  });

  it('abstains without a draft call when the model picks nothing', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: [], terms: [] } });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Do you carry cyber insurance?' }, index, byId);
    expect(d.status).toBe('no_evidence');
    expect(kit.llmCalls.map((r) => r.job)).toEqual([AI_JOB.pickSources]);
  });

  it('falls back to the top lexical hits when pickSources fails', async () => {
    kit.replyAlways(AI_JOB.pickSources, { fail: 'timeout' });
    kit.replyAlways(AI_JOB.draft, (req) => ({ data: { abstain: false, answer: 'x', claims: [{ text: 'Backups are encrypted.', citeIds: [aliases(req, 'source')[0].alias] }] } }));
    kit.replyAlways(AI_JOB.check, { data: { results: [{ claimId: 'c1', kept: true, reason: 'ok' }] } });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d.degraded).toBe(true);
    expect(d.failReason).toBe('timeout');
    expect(d.sources.length).toBeGreaterThan(0);
    expect(d.answer).toBe('Backups are encrypted.');
    // Not-done tickets are never offered as finished work.
    expect(d.sources.map((s) => s.id)).not.toContain('T:SEC-2');
  });

  for (const reason of ['refused', 'invalid_output', 'timeout', 'provider_error', 'ai_off', 'cap_reached'] as const) {
    it(`gives no_evidence with a plain note when the draft call fails (${reason})`, async () => {
      kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups'], terms: [] } });
      kit.replyAlways(AI_JOB.draft, { fail: reason });
      const { index, byId } = smallIndex();
      const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
      expect(d).toMatchObject({ status: 'no_evidence', answer: '', kept: [], degraded: true, failReason: reason });
      expect(d.note).toBe(reason === 'cap_reached' ? NOTE_CAP_REACHED : NOTE_DRAFT_FAILED);
    });
  }

  it('keeps nothing when the check call fails, and says the claims were not checked', async () => {
    scriptHappy();
    kit.replyAlways(AI_JOB.check, { fail: 'refused' });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d).toMatchObject({ status: 'no_evidence', answer: '', degraded: true, failReason: 'refused' });
    expect(d.dropped.map((c) => c.reason)).toEqual([REASON_NOT_CHECKED, REASON_NOT_CHECKED, REASON_NOT_CHECKED]);
  });

  it('stops at once when pickSources hits the cap', async () => {
    kit.replyAlways(AI_JOB.pickSources, { fail: 'cap_reached' });
    const { index, byId } = smallIndex();
    const d = await draftQuestion({ id: 'q-1', text: 'Are backups encrypted?' }, index, byId);
    expect(d).toMatchObject({ status: 'no_evidence', failReason: 'cap_reached', note: NOTE_CAP_REACHED });
    expect(kit.llmCalls).toHaveLength(1);
  });
});

describe('st.draft job', () => {
  it('declares enough fixed steps for the import cap and the build-plan idempotency key', () => {
    expect(draftSteps).toHaveLength(MAX_QUESTIONS / DRAFT_BATCH);
    expect(draftIdemKey({ reviewId: 'r', importId: 'i' })).toBe('draft:r:i');
  });

  it('writes answers, kept and dropped claims, and citations with the values at cite time', async () => {
    scriptHappy();
    const payload = await seedSmall(['Are backups encrypted?', 'Are backup keys rotated?']);
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status, state } = await kit.run(jobId);
    expect(status.status).toBe('done');
    expect(status.message).toBe('Drafted 2 answers.');
    expect(state).toEqual({ done: 2, total: 2 });
    const t = memoryTables();
    expect(t.answers).toHaveLength(2);
    const a = t.answers.find((x) => x.questionId === 'q-1')!;
    expect(a).toMatchObject({ status: 'supported', finalText: 'All backups are encrypted with AES-256. Backup encryption keys were rotated.', origin: 'draft', expertTaskKey: null, approvedBy: null });
    expect(a.id.length).toBeLessThanOrEqual(36);
    const claims = t.claims.filter((c) => c.answerId === a.id);
    expect(claims.map((c) => [c.kept, c.dropReason])).toEqual([[true, null], [true, null], [false, 'The text is about backups, not every server.']]);
    const cites = t.citations.filter((c) => claims.some((x) => x.id === c.claimId));
    expect(cites.map((c) => [c.kind, c.sectionId, c.issueKey, c.hashAtCite, c.pageVersionAtCite, c.statusAtCite])).toEqual([
      ['policy', 'sec-backups', null, 'hash-sec-backups', 3, null],
      ['done_work', null, 'SEC-1', null, null, 'Done'],
    ]);
    // Dropped claims carry no citations, so the change watch never treats them as sent.
    expect(t.citations.every((c) => t.claims.find((x) => x.id === c.claimId)?.kept)).toBe(true);
    for (const row of [...t.claims, ...t.citations]) expect(row.id.length).toBeLessThanOrEqual(36);
  });

  it('resumes after a crash mid-batch with no duplicate answer, claim or citation rows', async () => {
    scriptHappy();
    const questions = Array.from({ length: 12 }, (_, i) => `Are backups encrypted? (${i + 1})`);
    const payload = await seedSmall(questions);
    // Question 3 of the second batch throws on its first try: the kit retries the whole step.
    let crashed = false;
    const draftReply = (kit as unknown as { defaults: Map<string, (r: LlmRequest) => LlmReply> }).defaults.get(AI_JOB.draft)!;
    kit.replyAlways(AI_JOB.draft, (req) => {
      if (!crashed && questionOf(req).includes('(8)')) {
        crashed = true;
        throw new Error('consumer crashed');
      }
      return draftReply(req);
    });
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status } = await kit.run(jobId);
    expect(crashed).toBe(true);
    expect(status.status).toBe('done');
    const t = memoryTables();
    expect(t.answers).toHaveLength(12);
    expect(new Set(t.answers.map((a) => a.questionId)).size).toBe(12);
    expect(t.claims).toHaveLength(12 * 3);
    expect(new Set(t.claims.map((c) => c.id)).size).toBe(t.claims.length);
    expect(t.citations).toHaveLength(12 * 2);
    expect(new Set(t.citations.map((c) => c.id)).size).toBe(t.citations.length);
    // Questions 6 and 7 were drafted twice (first attempt and retry); the rows are the same, not doubled.
    expect(kit.llmCalls.filter((r) => r.job === AI_JOB.draft && /\((6|7)\)/.test(questionOf(r)))).toHaveLength(4);
  });

  it('skips a question recorded through screen G and leaves the recorded answer as sent', async () => {
    scriptHappy();
    const payload = await seedSmall(['Are backups encrypted?', 'Are backup keys rotated?']);
    const recorded = { id: 'a-rec', questionId: 'q-2', draftText: null, finalText: 'Sent from a sheet.', status: 'supported' as const,
      approvedBy: 'acc-1', approvedAt: NOW, origin: 'recorded' as const, expertTaskKey: null };
    await repo.upsertAnswer(recorded);
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status } = await kit.run(jobId);
    expect(status.message).toBe('Drafted 1 answer.');
    expect(status.progress).toEqual({ done: 1, total: 1 }); // the bar counts questions, not the padded steps
    expect(memoryTables().answers.find((a) => a.questionId === 'q-2')).toMatchObject({ id: 'a-rec', finalText: 'Sent from a sheet.', origin: 'recorded' });
    expect(kit.llmCalls.filter((r) => r.job === AI_JOB.draft && questionOf(r).includes('rotated'))).toHaveLength(0);
  });

  it('re-running a finished step writes the same rows', async () => {
    scriptHappy();
    const payload = await seedSmall(['Are backups encrypted?']);
    const ctx = { jobId: 'j', payload, state: undefined as DraftState | undefined, step: 0, attempt: 1, progress: async () => undefined };
    await draftSteps[0].run(ctx);
    const first = memoryTables();
    await draftSteps[0].run({ ...ctx, attempt: 2 });
    const second = memoryTables();
    expect(second.answers).toEqual(first.answers);
    expect(second.claims).toEqual(first.claims);
    expect(second.citations).toEqual(first.citations);
  });

  it('stops the batch at the cap, makes no further calls and finishes with a plain message', async () => {
    scriptHappy();
    let drafts = 0;
    const draftReply = (kit as unknown as { defaults: Map<string, (r: LlmRequest) => LlmReply> }).defaults.get(AI_JOB.draft)!;
    kit.replyAlways(AI_JOB.draft, (req) => (++drafts === 3 ? { fail: 'cap_reached' } : draftReply(req)));
    const payload = await seedSmall(Array.from({ length: 8 }, (_, i) => `Are backups encrypted? (${i + 1})`));
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status, state } = await kit.run(jobId);
    expect(status.status).toBe('done');
    expect(status.message).toBe(`${MESSAGE_CAP_REACHED} 2 of 8 answers were drafted.`);
    expect(status.progress).toEqual({ done: 2, total: 8 });
    expect(state).toEqual({ done: 3, total: 8, stopped: 'cap_reached' });
    const t = memoryTables();
    expect(t.answers.map((a) => a.status)).toEqual(['supported', 'supported', 'no_evidence']);
    // After the cap: no call of any kind.
    expect(kit.llmCalls.filter((r) => r.job === AI_JOB.pickSources)).toHaveLength(3);
  });

  it('never errors when AI is off: every question is No evidence', async () => {
    const payload = await seedSmall(['Are backups encrypted?', 'Are keys rotated?']);
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status } = await kit.run(jobId);
    expect(status.status).toBe('done');
    expect(memoryTables().answers.map((a) => [a.status, a.finalText])).toEqual([['no_evidence', ''], ['no_evidence', '']]);
  });

  it('a review with no questions finishes at once', async () => {
    await repo.ensureReview({ id: 'rev-1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: NOW });
    const { jobId } = await kit.enqueue(DRAFT_JOB, { reviewId: 'rev-1', importId: 'x' }, 'draft:rev-1:x');
    const { status, state } = await kit.run(jobId);
    expect(status.status).toBe('done');
    expect(state).toEqual({ done: 0, total: 0 });
    expect(kit.llmCalls).toHaveLength(0);
  });
});

// ---- Gold set: the 40 seed questions with recorded replies (test/fixtures/wp07/gold.json) ----
// These replies are scripted to model the realistic behavior the answer key expects. They test the
// pipeline logic (real lexical prefilter, id mapping, check drops, status in code, the stored rows),
// not model quality; the real models are measured by the proof run and `npm run eval:draft`.

interface GoldClaim { text: string; cites: string[]; kept: boolean; reason?: string }
interface GoldEntry { pick: string[]; terms: string[]; draft: { abstain: boolean; claims: GoldClaim[] } }
interface KeyEntry { id: string; answerable: boolean; expectedStatus: string; abstain: boolean; mustNotClaim: string[] }

describe('gold set (40 seed questions)', () => {
  const root = join(__dirname, '..', '..');
  const gold = (JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'wp07', 'gold.json'), 'utf8')) as { questions: Record<string, GoldEntry> }).questions;
  const answerKey = (JSON.parse(readFileSync(join(root, 'seed', 'answer-key.json'), 'utf8')) as { questions: KeyEntry[] }).questions;
  const questions = readFileSync(join(root, 'seed', 'questions.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => {
    const [id, text] = l.split('\t');
    return { id, text };
  });

  // The seeded index, built the way the indexer would (WP-05's recall test does the same).
  const content = loadSeedContent();
  const sections: Section[] = [];
  const idByKey = new Map<string, string>();
  for (const page of content.pages) {
    const pageId = `fake-${page.key}`;
    for (const s of splitSections({ pageId, pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(page) })) {
      sections.push(s);
      idByKey.set(`page:${page.key}#${s.anchor}`, `P:${sectionId(pageId, s.anchor)}`);
    }
  }
  const tickets: Ticket[] = content.tickets.map((t) => ({
    issueKey: t.key, summary: t.summary, text: [t.summary, t.resolution, t.comment].filter(Boolean).join('\n'),
    status: t.status, statusCategory: t.status === 'Done' ? 'done' : t.status === 'In Progress' ? 'indeterminate' : 'new', resolvedAt: null,
  }));
  for (const t of tickets) idByKey.set(`ticket:${t.issueKey}`, `T:${t.issueKey}`);
  const idOf = (key: string): string => {
    const id = idByKey.get(key);
    if (!id) throw new Error(`gold.json names an unknown source ${key}`);
    return id;
  };
  const titleById = new Map([...sections, ...tickets].map((s) => [toSourceRef(s).id, toSourceRef(s).title]));
  const qidByText = new Map(questions.map((q) => [q.text, q.id]));

  function scriptGold(): void {
    let current: GoldEntry | null = null;
    const entryFor = (req: LlmRequest): GoldEntry => {
      const qid = qidByText.get(questionOf(req));
      if (!qid || !gold[qid]) throw new Error(`no gold entry for ${questionOf(req)}`);
      return gold[qid];
    };
    kit.replyAlways(AI_JOB.pickSources, (req) => {
      current = entryFor(req);
      // Real ids are accepted by the wrapper only when they were among the lexical candidates.
      return { data: { sourceIds: current.pick.map(idOf), terms: current.terms } };
    });
    kit.replyAlways(AI_JOB.draft, (req) => {
      current = entryFor(req);
      const shown = aliases(req, 'source');
      // Cite by the alias the prompt shows for the source's title; a source that was not offered gets an
      // alias the wrapper never handed out, so that cite is dropped like a model's invented id.
      const aliasFor = (key: string): string => shown.find((s) => s.title === titleById.get(idOf(key)))?.alias ?? 'S99';
      const d = current.draft;
      return {
        data: {
          abstain: d.abstain, answer: d.abstain ? '' : d.claims.map((c) => c.text).join(' '),
          claims: d.claims.map((c) => ({ text: c.text, citeIds: c.cites.map(aliasFor) })),
        },
      };
    });
    kit.replyAlways(AI_JOB.check, (req) => {
      const entry = current!;
      return {
        data: {
          results: claimsOf(req).map((c) => {
            const g = entry.draft.claims.find((x) => x.text === c.text);
            if (!g) throw new Error(`check saw a claim the draft did not write: ${c.text}`);
            return { claimId: c.alias, kept: g.kept, reason: g.reason ?? 'The cited text says this.' };
          }),
        },
      };
    });
  }

  it('covers every seed question and only names indexed sources', () => {
    expect(Object.keys(gold).sort()).toEqual(questions.map((q) => q.id));
    for (const e of Object.values(gold)) for (const k of [...e.pick, ...e.draft.claims.flatMap((c) => c.cites)]) expect(() => idOf(k)).not.toThrow();
  });

  it('meets the pass bar on the full st.draft job', async () => {
    await repo.upsertSections(sections, NOW);
    await repo.upsertTickets(tickets, NOW);
    await repo.ensureReview({ id: 'rev-gold', issueKey: 'DEAL-1', customer: 'Globex', createdAt: NOW });
    await repo.insertQuestions(questions.map((q, i) => ({ id: `gold-${q.id}`, reviewId: 'rev-gold', ordinal: i + 1, text: q.text, rawRow: null })));
    scriptGold();
    const payload = { reviewId: 'rev-gold', importId: 'imp-gold' };
    const { jobId } = await kit.enqueue(DRAFT_JOB, payload, draftIdemKey(payload));
    const { status } = await kit.run(jobId);
    expect(status.status).toBe('done');
    expect(status.message).toBe('Drafted 40 answers.');

    const t = memoryTables();
    expect(t.answers).toHaveLength(40);
    const answerOf = (qid: string) => t.answers.find((a) => a.questionId === `gold-${qid}`)!;
    const claimsOf = (answerId: string) => t.claims.filter((c) => c.answerId === answerId);

    // The MFA trap (design 4): the "all servers" claim citing the firewall ticket is dropped -> Policy only.
    const mfa = answerOf('Q06');
    expect(mfa.status).toBe('policy_only');
    expect(mfa.finalText).not.toMatch(/enforced on all servers/i);
    expect(claimsOf(mfa.id).some((c) => !c.kept && /all servers/.test(c.text))).toBe(true);

    // Unanswerable questions: at least 8 of 10 abstain (empty draft), and none ends with an answer.
    const unanswerable = answerKey.filter((q) => !q.answerable);
    expect(unanswerable).toHaveLength(10);
    const abstained = unanswerable.filter((q) => answerOf(q.id).draftText === null).length;
    expect(abstained).toBeGreaterThanOrEqual(8);
    expect(unanswerable.filter((q) => answerOf(q.id).status === 'no_evidence')).toHaveLength(10);

    // At least one claim dropped by check, and no final answer contains a dropped claim or a mustNotClaim.
    const dropped = t.claims.filter((c) => !c.kept);
    expect(dropped.length).toBeGreaterThanOrEqual(1);
    for (const a of t.answers) {
      for (const c of claimsOf(a.id).filter((x) => !x.kept)) expect(a.finalText ?? '').not.toContain(c.text.replace(/\.$/, ''));
    }
    for (const q of answerKey) {
      const final = (answerOf(q.id).finalText ?? '').toLowerCase();
      for (const bad of q.mustNotClaim) expect(final, `${q.id}: ${bad}`).not.toContain(bad.toLowerCase());
    }

    // Status agreement with the answer key, reported so the number is visible.
    const agree = answerKey.filter((q) => answerOf(q.id).status === q.expectedStatus);
    const misses = answerKey.filter((q) => answerOf(q.id).status !== q.expectedStatus).map((q) => `${q.id}:${answerOf(q.id).status}`);
    console.log(`gold: status agrees ${agree.length}/40, abstains ${abstained}/10, dropped claims ${dropped.length}; misses: ${misses.join(',') || 'none'}`);
    expect(agree.length).toBeGreaterThanOrEqual(36);
  });
});
