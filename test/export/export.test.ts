import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

import { RECORD_SAVE_CHUNK } from '../../src/config';
import * as repo from '../../src/db/repo';
import { exportReview, sentAnswerId, writeSentRecord } from '../../src/export/export';
import { formulaSafe, parseQuestions } from '../../src/import/csv';
import { BOM } from '../../src/import/paste';
import { setPlatform } from '../../src/platform';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { installFakePlatform } from '../fakes/platform';
import { answer, citation, claim, question, review, section, sent, ticket } from '../fixtures/wp01/rows';

const TRICKY = JSON.parse(readFileSync(new URL('../fixtures/wp08/tricky-cells.json', import.meta.url), 'utf8')) as string[];
const REVIEW = 'rev-1';
const N = 40;

/**
 * Seeds one review with N questions. Question i has answer text TRICKY[i % length] (padded to be unique), one kept
 * claim and one citation: a policy section for even i, a Done ticket for odd i. The first `approved` are approved.
 */
async function seed(approved: number): Promise<{ answerText: string[] }> {
  await repo.ensureReview(review({ id: REVIEW, customer: 'Globex' }));
  await repo.upsertSections([section({ id: 'sec-1', pageTitle: 'Encryption Policy', heading: 'Backups', hash: 'b'.repeat(64), pageVersion: 7 })], '2026-12-01T10:00:00.000Z');
  await repo.upsertTickets([ticket({ issueKey: 'SEC-412', status: 'Done' })], '2026-12-01T10:00:00.000Z');
  const answerText: string[] = [];
  for (let i = 1; i <= N; i += 1) {
    const text = `${TRICKY[(i - 1) % TRICKY.length]!}${i > TRICKY.length ? ` #${i}` : ''}`;
    answerText.push(text);
    await repo.insertQuestions([question({ id: `q-${i}`, reviewId: REVIEW, ordinal: i, text: i === 6 ? '=Question six' : `Question ${i}, "quoted"?` })]);
    await repo.upsertAnswer(answer({ id: `a-${i}`, questionId: `q-${i}`, draftText: 'old draft', finalText: text, status: i % 2 === 0 ? 'policy_only' : 'supported' }));
    await repo.replaceClaims(`a-${i}`, [
      claim({ id: `c-${i}`, answerId: `a-${i}`, kept: true }),
      claim({ id: `cd-${i}`, answerId: `a-${i}`, kept: false, dropReason: 'x' }),
    ], [
      i % 2 === 0
        ? citation({ id: `ci-${i}`, claimId: `c-${i}`, sectionId: 'sec-1', hashAtCite: 'old', pageVersionAtCite: 1 })
        : citation({ id: `ci-${i}`, claimId: `c-${i}`, kind: 'done_work', sectionId: null, issueKey: 'SEC-412', hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'In Progress' }),
      citation({ id: `cid-${i}`, claimId: `cd-${i}`, sectionId: 'sec-1' }), // a dropped claim's citation is not a source
    ]);
  }
  await repo.approveAnswers(Array.from({ length: approved }, (_, i) => `a-${i + 1}`), 'user-1', '2026-12-09T09:00:00.000Z');
  return { answerText };
}

beforeEach(() => {
  resetMemoryRepo();
  installFakePlatform();
});
afterEach(() => setPlatform(null));

describe('exportReview', () => {
  it('round trip: 40 answers come back exactly through the WP-03 parser', async () => {
    const { answerText } = await seed(N);
    const out = await exportReview(REVIEW, 'csv');
    expect(out.sentCount).toBe(N);
    expect(out.content.startsWith(BOM)).toBe(true);

    const parsed = parseQuestions(out.content, 'csv');
    expect(parsed.warnings).toEqual([]);
    expect(parsed.questions).toHaveLength(N);
    parsed.questions.forEach((q, i) => {
      // Columns: #, Question, Answer, Status, Sources. Only cells that start with = + - @ tab or CR differ, by one leading quote.
      expect(q.raw[0]).toBe(String(i + 1));
      expect(q.raw[2]).toBe(formulaSafe(answerText[i]!));
    });
    // The special cells survive: quote, comma, LF, CRLF and the formula.
    const cells = parsed.questions.map((q) => q.raw[2]);
    expect(cells).toContain('He said "yes", then "no".');
    expect(cells).toContain('Line one\nLine two\nLine three');
    expect(cells).toContain('Windows line one\r\nWindows line two');
    expect(cells).toContain("'=SUM(A1:A9)");
    expect(parsed.questions[5]!.raw[1]).toBe("'=Question six");
  });

  it('round trips as TSV too', async () => {
    const { answerText } = await seed(N);
    const out = await exportReview(REVIEW, 'tsv');
    expect(out.content.startsWith(BOM)).toBe(false);
    const parsed = parseQuestions(out.content, 'auto');
    expect(parsed.questions.map((q) => q.raw[2])).toEqual(answerText.map(formulaSafe));
  });

  it('38 approved answers give 38 sent rows; the 2 unapproved are neither exported nor recorded', async () => {
    await seed(38);
    const out = await exportReview(REVIEW, 'csv');
    expect(out.sentCount).toBe(38);
    const rows = memoryTables().sentAnswers;
    expect(rows).toHaveLength(38);
    expect(rows.some((r) => r.answerId === 'a-39' || r.answerId === 'a-40')).toBe(false);
    expect(parseQuestions(out.content, 'csv').questions).toHaveLength(38);
  });

  it('leaves out answers recorded through screen G: they were already sent and already recorded', async () => {
    await seed(38);
    await repo.insertQuestions([question({ id: 'q-rec', reviewId: REVIEW, ordinal: 41, text: 'Recorded question?' })]);
    await repo.upsertAnswer(answer({ id: 'a-rec', questionId: 'q-rec', finalText: 'Sent from a sheet.', status: 'supported', origin: 'recorded' }));
    await repo.approveAnswers(['a-rec'], 'user-1', '2026-12-09T09:00:00.000Z');
    const out = await exportReview(REVIEW, 'csv');
    expect(out.sentCount).toBe(38);
    expect(memoryTables().sentAnswers.some((r) => r.answerId === 'a-rec')).toBe(false);
  });

  it('writes the record fields: customer, answer text, origin, state, today from the platform clock', async () => {
    await seed(N);
    const { fileName } = await exportReview(REVIEW, 'csv');
    expect(fileName).toBe('Globex-security-review-2026-12-10.csv');
    const row = memoryTables().sentAnswers.find((r) => r.answerId === 'a-3')!;
    expect(row).toMatchObject({
      reviewId: REVIEW, customer: 'Globex', answerTextSent: TRICKY[2]!, origin: 'export',
      sentOn: '2026-12-10', state: 'ok', exportedAt: '2026-12-10T15:00:00.000Z',
    });
    expect(row.exportId).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.id).toBe(sentAnswerId(row.exportId, 'a-3'));
    expect(row.id).toHaveLength(36);
  });

  it('re-export gives a new export_id and a second set of sent rows', async () => {
    await seed(N);
    await exportReview(REVIEW, 'csv');
    await exportReview(REVIEW, 'tsv');
    const rows = memoryTables().sentAnswers;
    expect(rows).toHaveLength(2 * N);
    const ids = new Set(rows.map((r) => r.exportId));
    expect(ids.size).toBe(2);
    for (const id of ids) expect(rows.filter((r) => r.exportId === id)).toHaveLength(N);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2 * N);
  });

  it('uses final text, else the draft; and the status word and source titles per line', async () => {
    await seed(N);
    await repo.upsertAnswer(answer({ id: 'a-1', questionId: 'q-1', draftText: 'Draft only.', finalText: null, status: 'supported', approvedAt: '2026-12-09T09:00:00.000Z' }));
    const out = await exportReview(REVIEW, 'csv');
    const q = parseQuestions(out.content, 'csv').questions;
    expect(q[0]!.raw).toEqual(['1', 'Question 1, "quoted"?', 'Draft only.', 'Supported', 'SEC-412']);
    expect(q[1]!.raw[3]).toBe('Policy only');
    expect(q[1]!.raw[4]).toBe('Encryption Policy › Backups');
  });

  it('refreshes the citations of kept claims to the current index values', async () => {
    await seed(N);
    await exportReview(REVIEW, 'csv');
    const cites = memoryTables().citations;
    expect(cites.find((c) => c.id === 'ci-2')).toMatchObject({ hashAtCite: 'b'.repeat(64), pageVersionAtCite: 7, statusAtCite: null });
    expect(cites.find((c) => c.id === 'ci-1')).toMatchObject({ hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' });
    expect(cites.find((c) => c.id === 'cid-2')!.hashAtCite).toBe('a'.repeat(64)); // dropped claim: untouched
  });

  it('keeps draft-time values for a source that is no longer indexed', async () => {
    await seed(N);
    await repo.deleteSectionsNotIn('p1', []);
    await exportReview(REVIEW, 'csv');
    expect(memoryTables().citations.find((c) => c.id === 'ci-2')).toMatchObject({ hashAtCite: 'old', pageVersionAtCite: 1 });
  });

  it('with nothing approved: header-only file, nothing recorded', async () => {
    await seed(0);
    const out = await exportReview(REVIEW, 'tsv');
    expect(out.sentCount).toBe(0);
    expect(out.content).toBe('#\tQuestion\tAnswer\tStatus\tSources\r\n');
    expect(memoryTables().sentAnswers).toHaveLength(0);
  });

  it('throws for an unknown review', async () => {
    await expect(exportReview('nope', 'csv')).rejects.toThrow(/not found/);
  });
});

describe('writeSentRecord', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => sent({ id: `s-${i}`, answerId: `a-${i}`, exportId: 'x-1' }));

  it('writes in chunks of RECORD_SAVE_CHUNK', async () => {
    const spy = vi.spyOn(repo, 'insertSentAnswers');
    await writeSentRecord(rows(RECORD_SAVE_CHUNK * 2 + 3));
    expect(spy.mock.calls.map((c) => c[0].length)).toEqual([RECORD_SAVE_CHUNK, RECORD_SAVE_CHUNK, 3]);
    expect(memoryTables().sentAnswers).toHaveLength(RECORD_SAVE_CHUNK * 2 + 3);
    spy.mockRestore();
  });

  it('a retried write gives no duplicates, and never resets a state the change watch set', async () => {
    const batch = rows(30);
    await writeSentRecord(batch);
    await repo.setSentState(['s-0'], 'at_risk');
    await writeSentRecord(batch); // the retry
    const stored = memoryTables().sentAnswers;
    expect(stored).toHaveLength(30);
    expect(stored.find((r) => r.id === 's-0')!.state).toBe('at_risk');
  });

  it('a retry after a partial failure writes only what is missing', async () => {
    const batch = rows(30);
    const real = repo.insertSentAnswers;
    const spy = vi.spyOn(repo, 'insertSentAnswers').mockImplementationOnce(real).mockRejectedValueOnce(new Error('timeout'));
    await expect(writeSentRecord(batch)).rejects.toThrow('timeout');
    expect(memoryTables().sentAnswers).toHaveLength(RECORD_SAVE_CHUNK);
    spy.mockRestore();
    await writeSentRecord(batch);
    expect(memoryTables().sentAnswers).toHaveLength(30);
  });

  it('collapses a repeated id inside one call and accepts an empty list', async () => {
    await writeSentRecord([sent({ id: 's-1' }), sent({ id: 's-1' })]);
    await writeSentRecord([]);
    expect(memoryTables().sentAnswers).toHaveLength(1);
  });

  it('keeps origin recorded for WP-23', async () => {
    await writeSentRecord([sent({ id: 's-9', origin: 'recorded', sentOn: '2026-11-20' })]);
    expect(memoryTables().sentAnswers[0]).toMatchObject({ origin: 'recorded', sentOn: '2026-11-20' });
  });
});

describe('sentAnswerId', () => {
  it('is stable for a pair and differs between exports and answers', () => {
    expect(sentAnswerId('x1', 'a1')).toBe(sentAnswerId('x1', 'a1'));
    expect(sentAnswerId('x1', 'a1')).not.toBe(sentAnswerId('x2', 'a1'));
    expect(sentAnswerId('x1', 'a1')).not.toBe(sentAnswerId('x1', 'a2'));
  });
});
