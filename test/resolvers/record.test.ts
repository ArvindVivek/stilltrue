import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

import { AI_JOB, RECORD_BATCH } from '../../src/config';
import type { Chip, RecordProposal, RecordRowInput } from '../../src/contracts';
import * as repo from '../../src/db/repo';
import { parseRecorded } from '../../src/import/sent';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import {
  getRecordProposalsResolver, parseRecordedResolver, recordSteps, registerRecordJob, registerRecordResolvers, saveRecordedResolver,
  startRecordResolver,
} from '../../src/resolvers/record';
import { FakeKit, installFakeKit } from '../fakes/kit';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { FakePlatform, installFakePlatform } from '../fakes/platform';
import { INDEXED_AT, SECTIONS, TICKETS } from '../fixtures/wp23/rows';

let kit: FakeKit;
let platform: FakePlatform;

const ISSUE = 'DEAL-1';

beforeEach(async () => {
  resetMemoryRepo();
  platform = installFakePlatform();
  platform.route('jira', { match: /^\/rest\/api\/3\/issue\/DEAL-1/, reply: { key: ISSUE } });
  platform.route('jira', { match: /^\/rest\/api\/3\/issue\/SECRET-1/, reply: {}, status: 404 });
  kit = installFakeKit();
  registerRecordJob();
  await repo.upsertSections(SECTIONS, INDEXED_AT);
  await repo.upsertTickets(TICKETS, INDEXED_AT);
});
afterEach(() => {
  setPlatform(null);
  setKit(null);
});

/** A Sheets paste of `n` rows about backups. Row `blank` (1-based) has no answer. */
function paste(n: number, blank: number | null = null): string {
  const lines = ['Question\tAnswer\tCustomer\tDate sent'];
  for (let i = 1; i <= n; i += 1) {
    const answer = i === blank ? '' : `Backups are encrypted with AES-256 and copied nightly (item ${i}).`;
    lines.push(`Do you encrypt backups? (${i})\t${answer}\tGlobex\t11/20/2026`);
  }
  return lines.join('\n');
}

const rowsOf = (text: string): RecordRowInput[] => parseRecorded(text, null, null).rows;

async function propose(rows: RecordRowInput[]): Promise<{ jobId: string; proposals: RecordProposal[] }> {
  const { jobId } = await startRecordResolver({ issueKey: ISSUE, rows });
  const done = await kit.run(jobId);
  expect(done.status.status).toBe('done');
  return { jobId, proposals: await getRecordProposalsResolver({ jobId }) };
}

const MODEL_PICK = { data: { sourceIds: ['P:sec-backups', 'T:SEC-118', 'P:sec-mfa', 'T:SEC-300'], terms: [] } };

describe('parseRecorded resolver', () => {
  it('parses without any model call', async () => {
    const out = await parseRecordedResolver({ issueKey: ISSUE, text: paste(3), defaultCustomer: null, defaultSentOn: null });
    expect(out.rows).toHaveLength(3);
    expect(kit.llmCalls).toHaveLength(0);
  });
});

describe('st.record job', () => {
  it('gives 40 proposals for a 40-row Sheets block, 3 chips at most, parsed customer and date', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(40)));
    expect(proposals).toHaveLength(40);
    expect(proposals.map((p) => p.ordinal)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    for (const p of proposals) {
      expect(p.error).toBeNull();
      expect(p.suggestedBy).toBe('model');
      expect(p.customer).toBe('Globex');
      expect(p.sentOn).toBe('2026-11-20');
      expect(p.suggestions.length).toBeLessThanOrEqual(3);
    }
    // The model also named the MFA section and the open ticket SEC-300. Neither was a lexical candidate for a
    // backups answer (the open ticket is never Done work), so code drops them: the model can only pick from the list.
    expect(proposals[0]!.suggestions).toEqual([
      { kind: 'policy', label: 'Encryption Policy › Backups', href: '/wiki/pages/viewpage.action?pageId=p-enc#backups' },
      { kind: 'done_work', label: 'SEC-118 Rotate backup encryption keys', href: '/browse/SEC-118' },
    ]);
    expect(kit.llmCalls).toHaveLength(40);
    expect(kit.llmCalls.every((c) => c.job === AI_JOB.pickSources)).toBe(true);
  });

  it('saves nothing to the tables while proposing', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    await propose(rowsOf(paste(12)));
    const t = memoryTables();
    expect([t.reviews, t.questions, t.answers, t.claims, t.citations, t.sentAnswers].map((x) => x.length)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('says "Row N has no answer" and makes no model call for that row', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(5, 4)));
    expect(proposals[3]).toMatchObject({ ordinal: 4, error: 'Row 4 has no answer', suggestions: [], suggestedBy: 'text_match' });
    expect(proposals.filter((p) => p.error === null)).toHaveLength(4);
    expect(kit.llmCalls).toHaveLength(4);
  });

  it('at cap_reached the proposals are text match only, and no further call is made', async () => {
    kit.replyAlways(AI_JOB.pickSources, { fail: 'cap_reached' });
    const { proposals } = await propose(rowsOf(paste(25)));
    expect(proposals).toHaveLength(25);
    expect(proposals.every((p) => p.suggestedBy === 'text_match')).toBe(true);
    expect(proposals.every((p) => p.suggestions.length > 0)).toBe(true); // the top lexical hits
    expect(kit.llmCalls).toHaveLength(1); // the first call hit the cap; the other 24 rows and later batches made none
  });

  it('falls back to text match when the model is off or fails, without stopping later rows', async () => {
    kit.reply(AI_JOB.pickSources, { fail: 'timeout' });
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(3)));
    expect(proposals.map((p) => p.suggestedBy)).toEqual(['text_match', 'model', 'model']);
    expect(kit.llmCalls).toHaveLength(3);
  });

  it('offers only sources from the index: ids the model invents are dropped', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:made-up', 'T:SEC-999'], terms: [] } });
    const { proposals } = await propose(rowsOf(paste(1)));
    expect(proposals[0]!.suggestions).toEqual([]);
    expect(proposals[0]!.suggestedBy).toBe('model');
  });

  it('a retried step overwrites its own batch and adds nothing', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const payload = { issueKey: ISSUE, rows: rowsOf(paste(RECORD_BATCH + 2)) };
    const ctx = { jobId: 'job-x', payload, state: undefined, step: 0, attempt: 1, progress: async () => undefined };
    await recordSteps[0]!.run(ctx);
    await recordSteps[0]!.run({ ...ctx, attempt: 2 });
    await recordSteps[1]!.run({ ...ctx, step: 1 });
    const keys = [...platform.store.keys()].filter((k) => k.startsWith('st:record:job:job-x'));
    expect(keys.sort()).toEqual(['st:record:job:job-x:0', 'st:record:job:job-x:1']);
  });

  it('the same paste is the same job', async () => {
    const rows = rowsOf(paste(3));
    const a = await startRecordResolver({ issueKey: ISSUE, rows });
    const b = await startRecordResolver({ issueKey: ISSUE, rows });
    const c = await startRecordResolver({ issueKey: ISSUE, rows: rowsOf(paste(4)) });
    expect(b.jobId).toBe(a.jobId);
    expect(c.jobId).not.toBe(a.jobId);
  });

  it('refuses a user who cannot view the issue, for start, proposals and save', async () => {
    await expect(startRecordResolver({ issueKey: 'SECRET-1', rows: rowsOf(paste(1)) })).rejects.toThrow('You cannot view this issue.');
    await expect(startRecordResolver({ issueKey: 'not a key', rows: rowsOf(paste(1)) })).rejects.toThrow('You cannot view this issue.');
    await expect(saveRecordedResolver({ issueKey: 'SECRET-1', rows: [] }, 'u1')).rejects.toThrow('You cannot view this issue.');
    // Proposals of a job for another issue are not handed out.
    platform.store.set('st:record:job:j9:0', { issueKey: 'SECRET-1', proposals: [] });
    await expect(getRecordProposalsResolver({ jobId: 'j9' })).rejects.toThrow('You cannot view this issue.');
  });
});

describe('saveRecorded', () => {
  const confirmTop = (p: RecordProposal, n = 1): { ordinal: number; confirmed: Chip[] } => ({ ordinal: p.ordinal, confirmed: p.suggestions.slice(0, n) });

  it('saves 38 confirmed rows and 2 "do not watch" rows as 38 watched recorded answers', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(40)));
    const rows = proposals.map((p) => (p.ordinal > 38 ? { ordinal: p.ordinal, confirmed: [] } : confirmTop(p, p.ordinal % 2 === 0 ? 2 : 1)));
    const out = await saveRecordedResolver({ issueKey: ISSUE, rows }, 'user-7');
    expect(out).toEqual({ saved: 38, unwatched: 2 });

    const t = memoryTables();
    expect(t.sentAnswers).toHaveLength(38);
    expect(t.sentAnswers.every((s) => s.origin === 'recorded' && s.sentOn === '2026-11-20' && s.customer === 'Globex' && s.state === 'ok')).toBe(true);
    expect(t.sentAnswers[0]!.answerTextSent).toBe('Backups are encrypted with AES-256 and copied nightly (item 1).');
    expect(new Set(t.sentAnswers.map((s) => s.exportId)).size).toBe(1);
    expect(t.sentAnswers.every((s) => s.exportedAt === '2026-12-10T15:00:00.000Z')).toBe(true);

    expect(t.reviews).toHaveLength(1);
    expect(t.reviews[0]).toMatchObject({ issueKey: ISSUE, customer: 'Globex' });
    expect(t.questions).toHaveLength(38);
    expect(t.answers).toHaveLength(38);
    expect(t.answers.every((a) => a.origin === 'recorded' && a.approvedBy === 'user-7' && a.approvedAt !== null && a.draftText === null)).toBe(true);
    expect(t.claims).toHaveLength(38);
    expect(t.claims.every((c) => c.kept)).toBe(true);
    // Odd rows confirmed one policy chip; even rows confirmed a policy and a Done ticket.
    expect(t.citations).toHaveLength(19 + 19 * 2);
    const answerOf = (n: number) => t.answers.find((a) => a.questionId === t.questions.find((q) => q.text === `Do you encrypt backups? (${n})`)!.id)!;
    expect(answerOf(1).status).toBe('policy_only');
    expect(answerOf(2).status).toBe('supported');
  });

  it('writes the current hash, page version and ticket status into each citation', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(1)));
    await saveRecordedResolver({ issueKey: ISSUE, rows: [confirmTop(proposals[0]!, 2)] }, 'u1');
    const c = memoryTables().citations;
    expect(c.find((x) => x.kind === 'policy')).toMatchObject({ sectionId: 'sec-backups', hashAtCite: 'b'.repeat(64), pageVersionAtCite: 7, statusAtCite: null });
    expect(c.find((x) => x.kind === 'done_work')).toMatchObject({ issueKey: 'SEC-118', hashAtCite: null, statusAtCite: 'Done' });
  });

  it('is watched like an exported row: the change watch can find it through the cited page', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(2)));
    await saveRecordedResolver({ issueKey: ISSUE, rows: proposals.map((p) => confirmTop(p)) }, 'u1');
    const citing = await repo.listSentCitingPage('p-enc');
    expect(citing).toHaveLength(2);
    expect(citing[0]!.sent.origin).toBe('recorded');
  });

  it('writes nothing without a click: no confirmed chip means nothing is saved', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(5)));
    const out = await saveRecordedResolver({ issueKey: ISSUE, rows: proposals.map((p) => ({ ordinal: p.ordinal, confirmed: [] })) }, 'u1');
    expect(out).toEqual({ saved: 0, unwatched: 5 });
    const t = memoryTables();
    expect([t.reviews, t.questions, t.answers, t.claims, t.citations, t.sentAnswers].map((x) => x.length)).toEqual([0, 0, 0, 0, 0, 0]);
    // A row left out of the payload is not saved either.
    expect(await saveRecordedResolver({ issueKey: ISSUE, rows: [] }, 'u1')).toEqual({ saved: 0, unwatched: 0 });
    expect(memoryTables().sentAnswers).toHaveLength(0);
  });

  it('ignores a chip the job never suggested for that row, and a row with an error', async () => {
    kit.replyAlways(AI_JOB.pickSources, { data: { sourceIds: ['P:sec-backups'], terms: [] } });
    const { proposals } = await propose(rowsOf(paste(3, 2)));
    const forged: Chip = { kind: 'done_work', label: 'SEC-118 Rotate backup encryption keys', href: '/browse/SEC-118' };
    const out = await saveRecordedResolver({
      issueKey: ISSUE,
      rows: [{ ordinal: 1, confirmed: [forged] }, { ordinal: 2, confirmed: proposals[0]!.suggestions }, confirmTop(proposals[2]!)],
    }, 'u1');
    expect(out).toEqual({ saved: 1, unwatched: 1 }); // row 1: forged chip, so unwatched; row 2: error, skipped
    expect(memoryTables().sentAnswers).toHaveLength(1);
  });

  it('saving twice (a double click or a retry) adds no rows', async () => {
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(30)));
    const rows = proposals.map((p) => confirmTop(p));
    await saveRecordedResolver({ issueKey: ISSUE, rows }, 'u1');
    const before = memoryTables();
    await saveRecordedResolver({ issueKey: ISSUE, rows }, 'u1');
    const after = memoryTables();
    expect(after.sentAnswers).toEqual(before.sentAnswers);
    expect([after.reviews, after.questions, after.answers, after.claims, after.citations].map((x) => x.length))
      .toEqual([1, 30, 30, 30, 30]);
    expect(after.questions.map((q) => q.ordinal)).toEqual(before.questions.map((q) => q.ordinal));
  });

  it('puts recorded questions after the review\'s own, keeping an existing review and its customer', async () => {
    await repo.ensureReview({ id: 'rev-old', issueKey: ISSUE, customer: 'Acme', createdAt: INDEXED_AT });
    await repo.insertQuestions([{ id: 'q-old', reviewId: 'rev-old', ordinal: 7, text: 'Old question?', rawRow: null }]);
    kit.replyAlways(AI_JOB.pickSources, MODEL_PICK);
    const { proposals } = await propose(rowsOf(paste(2)));
    await saveRecordedResolver({ issueKey: ISSUE, rows: proposals.map((p) => confirmTop(p)) }, 'u1');
    const t = memoryTables();
    expect(t.reviews).toHaveLength(1);
    expect(t.reviews[0]!.customer).toBe('Acme');
    expect(t.questions.filter((q) => q.id !== 'q-old').map((q) => q.ordinal)).toEqual([8, 9]);
    expect(t.sentAnswers.every((s) => s.reviewId === 'rev-old')).toBe(true);
  });

  it('fails plainly when there is nothing to save', async () => {
    await expect(saveRecordedResolver({ issueKey: ISSUE, rows: [] }, 'u1')).rejects.toThrow('There is nothing to save. Start again.');
  });
});

describe('registration', () => {
  it('defines the four record keys and the job', () => {
    const keys: string[] = [];
    registerRecordResolvers({ define: (k: string) => void keys.push(k) } as never);
    expect(keys).toEqual(['parseRecorded', 'startRecord', 'getRecordProposals', 'saveRecorded']);
    expect(recordSteps).toHaveLength(10);
  });
});
