// Behavior suite for the repo interface. It runs against the in-memory twin (memoryRepo.test.ts); any other
// implementation of the same module can be passed to `repoContract` to prove it behaves the same.
import { beforeEach, describe, expect, it } from 'vitest';
import type * as RealRepo from '../../src/db/repo';
import { DuplicateKeyError } from '../../src/platform';
import { T0, T1, answer, chain, change, citation, claim, impact, proofRun, question, review, section, sent, ticket } from '../fixtures/wp01/rows';

type Repo = typeof RealRepo;

export function repoContract(name: string, repo: Repo, reset: () => void | Promise<void>): void {
  describe(`repo contract: ${name}`, () => {
    beforeEach(async () => {
      await reset();
    });

    describe('sections and tickets', () => {
      it('upserts sections by id and reads them by page, ids and all, in a fixed order', async () => {
        await repo.upsertSections([section({ id: 'b', anchor: 'z-1' }), section({ id: 'a', anchor: 'a-1' }), section({ id: 'c', pageId: 'p2', anchor: 'm-1' })], T0);
        expect((await repo.getSectionsByPage('p1')).map((s) => s.id)).toEqual(['a', 'b']);
        expect((await repo.getSectionsByIds(['c', 'a', 'missing'])).map((s) => s.id)).toEqual(['a', 'c']);
        expect((await repo.listSections()).map((s) => s.id)).toEqual(['a', 'b', 'c']);
        await repo.upsertSections([section({ id: 'a', anchor: 'a-1', text: 'changed', pageVersion: 4 })], T1);
        expect(await repo.getSectionsByIds(['a'])).toEqual([section({ id: 'a', anchor: 'a-1', text: 'changed', pageVersion: 4 })]);
        expect(await repo.listSections()).toHaveLength(3);
      });

      it('deletes only the page sections that are not kept, and reports the count', async () => {
        await repo.upsertSections([section({ id: 'a', anchor: 'a-1' }), section({ id: 'b', anchor: 'b-1' }), section({ id: 'x', pageId: 'p2' })], T0);
        expect(await repo.deleteSectionsNotIn('p1', ['a'])).toBe(1);
        expect((await repo.listSections()).map((s) => s.id)).toEqual(['a', 'x']);
        expect(await repo.deleteSectionsNotIn('p1', ['a'])).toBe(0);
        expect(await repo.deleteSectionsNotIn('p1', [])).toBe(1);
        expect((await repo.listSections()).map((s) => s.id)).toEqual(['x']);
      });

      it('prunes sections of pages the index no longer saw, but keeps cited ones', async () => {
        await repo.upsertSections([section({ id: 'a', anchor: 'a-1' }), section({ id: 'g', pageId: 'gone' }), section({ id: 'k', pageId: 'gone-cited' })], T0);
        await repo.replaceClaims('a-1', [claim({ id: 'c-1' })], [citation({ id: 'ci-1', claimId: 'c-1', sectionId: 'k' })]);
        expect(await repo.deleteSectionsOfPagesNotIn(['p1'])).toBe(1);
        expect((await repo.listSections()).map((s) => s.id).sort()).toEqual(['a', 'k']);
        expect(await repo.deleteSectionsOfPagesNotIn(['p1'])).toBe(0);
      });

      it('deletes the sample space sections and sample project tickets only', async () => {
        await repo.upsertSections([section({ id: 'a', spaceKey: 'NWSEC' }), section({ id: 'b', pageId: 'p2', spaceKey: 'OTHER' })], T0);
        await repo.upsertTickets([ticket({ issueKey: 'SEC-1' }), ticket({ issueKey: 'SECX-1' }), ticket({ issueKey: 'OPS-1' })], T0);
        expect(await repo.deleteSampleIndex('NWSEC', 'SEC')).toBe(2);
        expect((await repo.listSections()).map((s) => s.id)).toEqual(['b']);
        expect((await repo.listTickets()).map((x) => x.issueKey)).toEqual(['OPS-1', 'SECX-1']);
      });

      it('lists one row per indexed page with its version', async () => {
        await repo.upsertSections([
          section({ id: 'a', anchor: 'a-1', pageVersion: 3 }), section({ id: 'b', anchor: 'b-1', pageVersion: 3 }),
          section({ id: 'c', pageId: 'p0', pageTitle: 'Access', pageVersion: 9 }),
        ], T0);
        expect(await repo.listIndexedPages()).toEqual([
          { pageId: 'p0', pageTitle: 'Access', pageVersion: 9 }, { pageId: 'p1', pageTitle: 'Backup policy', pageVersion: 3 },
        ]);
      });

      it('upserts and reads tickets, with a null resolved time', async () => {
        await repo.upsertTickets([ticket({ issueKey: 'SEC-2', resolvedAt: null, statusCategory: 'new', status: 'To Do' }), ticket({ issueKey: 'SEC-1' })], T0);
        expect((await repo.listTickets()).map((x) => x.issueKey)).toEqual(['SEC-1', 'SEC-2']);
        expect(await repo.getTickets(['SEC-2', 'NOPE'])).toEqual([ticket({ issueKey: 'SEC-2', resolvedAt: null, statusCategory: 'new', status: 'To Do' })]);
        await repo.upsertTickets([ticket({ issueKey: 'SEC-1', summary: 'Renamed' })], T1);
        expect((await repo.getTickets(['SEC-1']))[0]!.summary).toBe('Renamed');
        expect(await repo.listTickets()).toHaveLength(2);
      });

      it('counts the index and reports the latest index time', async () => {
        expect(await repo.countIndex()).toEqual({ pages: 0, sections: 0, tickets: 0, at: null });
        await repo.upsertSections([section({ id: 'a', anchor: 'a-1' }), section({ id: 'b', pageId: 'p2' })], T0);
        await repo.upsertTickets([ticket()], T1);
        expect(await repo.countIndex()).toEqual({ pages: 2, sections: 2, tickets: 1, at: T1 });
      });
    });

    describe('reviews, questions, answers', () => {
      it('ensureReview inserts once per issue and returns the stored row', async () => {
        const first = await repo.ensureReview(review());
        expect(first).toEqual(review());
        const again = await repo.ensureReview(review({ id: 'rev-other', customer: 'Other' }));
        expect(again).toEqual(review());
        expect(await repo.listReviews()).toHaveLength(1);
        expect(await repo.getReviewByIssue('DEAL-1')).toEqual(review());
        expect(await repo.getReview('rev-1')).toEqual(review());
        expect(await repo.getReview('nope')).toBeNull();
        expect(await repo.getReviewByIssue('NOPE-1')).toBeNull();
      });

      it('lists reviews oldest first', async () => {
        await repo.ensureReview(review({ id: 'r2', issueKey: 'DEAL-2', createdAt: T1 }));
        await repo.ensureReview(review({ id: 'r1', issueKey: 'DEAL-1', createdAt: T0 }));
        expect((await repo.listReviews()).map((r) => r.id)).toEqual(['r1', 'r2']);
      });

      it('inserts questions once (a retry does not duplicate) and lists them by ordinal', async () => {
        const rows = [question({ id: 'q-2', ordinal: 2, rawRow: null }), question({ id: 'q-1', ordinal: 1 })];
        await repo.insertQuestions(rows);
        await repo.insertQuestions(rows);
        expect(await repo.listQuestions('rev-1')).toEqual([question({ id: 'q-1', ordinal: 1 }), question({ id: 'q-2', ordinal: 2, rawRow: null })]);
        expect(await repo.listQuestions('other')).toEqual([]);
      });

      it('upsertAnswer replaces by id and by question_id', async () => {
        await repo.upsertAnswer(answer());
        await repo.upsertAnswer(answer({ draftText: 'Edited.', status: 'policy_only' }));
        expect(await repo.getAnswer('a-1')).toEqual(answer({ draftText: 'Edited.', status: 'policy_only' }));
        await repo.upsertAnswer(answer({ id: 'a-new', draftText: 'Same question, new id.' }));
        expect(await repo.getAnswer('a-1')).toBeNull();
        expect((await repo.getAnswer('a-new'))!.draftText).toBe('Same question, new id.');
      });

      it('lists answers for a review in question order, sets final text and approves', async () => {
        await repo.insertQuestions([question({ id: 'q-1', ordinal: 2 }), question({ id: 'q-2', ordinal: 1 }), question({ id: 'q-3', reviewId: 'rev-2' })]);
        await repo.upsertAnswer(answer({ id: 'a-1', questionId: 'q-1' }));
        await repo.upsertAnswer(answer({ id: 'a-2', questionId: 'q-2' }));
        await repo.upsertAnswer(answer({ id: 'a-3', questionId: 'q-3' }));
        expect((await repo.listAnswersForReview('rev-1')).map((a) => a.id)).toEqual(['a-2', 'a-1']);
        await repo.setFinalText('a-1', 'Final words.');
        expect((await repo.getAnswer('a-1'))!.finalText).toBe('Final words.');
        expect(await repo.approveAnswers(['a-1', 'a-2', 'missing'], 'user-9', T1)).toBe(2);
        expect(await repo.getAnswer('a-2')).toMatchObject({ approvedBy: 'user-9', approvedAt: T1 });
        expect(await repo.getAnswer('a-3')).toMatchObject({ approvedBy: null, approvedAt: null });
        expect(await repo.approveAnswers([], 'user-9', T1)).toBe(0);
      });
    });

    describe('claims and citations', () => {
      it('replaceClaims swaps one answer claims and citations and leaves other answers alone', async () => {
        await repo.replaceClaims('a-1', [claim({ id: 'c-1' }), claim({ id: 'c-2', kept: false, dropReason: 'no source' })], [citation({ id: 'ci-1', claimId: 'c-1' })]);
        await repo.replaceClaims('a-2', [claim({ id: 'c-9', answerId: 'a-2' })], [citation({ id: 'ci-9', claimId: 'c-9' })]);
        expect(await repo.listClaims(['a-1'])).toEqual([claim({ id: 'c-1' }), claim({ id: 'c-2', kept: false, dropReason: 'no source' })]);
        await repo.replaceClaims('a-1', [claim({ id: 'c-3', text: 'New.' })], [citation({ id: 'ci-3', claimId: 'c-3', kind: 'done_work', sectionId: null, issueKey: 'SEC-1' })]);
        expect((await repo.listClaims(['a-1'])).map((c) => c.id)).toEqual(['c-3']);
        expect((await repo.listCitations(['c-1', 'c-2'])).length).toBe(0);
        expect(await repo.listCitations(['c-3'])).toEqual([citation({ id: 'ci-3', claimId: 'c-3', kind: 'done_work', sectionId: null, issueKey: 'SEC-1' })]);
        expect((await repo.listClaims(['a-1', 'a-2'])).map((c) => c.id)).toEqual(['c-3', 'c-9']);
        expect((await repo.listCitations(['c-9'])).map((c) => c.id)).toEqual(['ci-9']);
      });

      it('replaceClaims twice with the same rows leaves one copy (retry safe)', async () => {
        await repo.replaceClaims('a-1', [claim()], [citation()]);
        await repo.replaceClaims('a-1', [claim()], [citation()]);
        expect(await repo.listClaims(['a-1'])).toHaveLength(1);
        expect(await repo.listCitations(['c-1'])).toHaveLength(1);
      });

      it('refreshCitations updates only the three snapshot fields', async () => {
        await repo.replaceClaims('a-1', [claim()], [citation(), citation({ id: 'ci-2', pageVersionAtCite: null, hashAtCite: null })]);
        await repo.refreshCitations([{ id: 'ci-1', hashAtCite: 'b'.repeat(64), pageVersionAtCite: 7, statusAtCite: 'Done' }, { id: 'missing', hashAtCite: null, pageVersionAtCite: null, statusAtCite: null }]);
        const [one, two] = await repo.listCitations(['c-1']);
        expect(one).toEqual(citation({ hashAtCite: 'b'.repeat(64), pageVersionAtCite: 7, statusAtCite: 'Done' }));
        expect(two).toEqual(citation({ id: 'ci-2', pageVersionAtCite: null, hashAtCite: null }));
      });
    });

    describe('sent answers', () => {
      it('inserts sent answers once, keeps a later state on retry, and lists them', async () => {
        const rows = [sent({ id: 's-2', exportedAt: T1 }), sent({ id: 's-1' })];
        await repo.insertSentAnswers(rows);
        await repo.setSentState(['s-1'], 'at_risk');
        await repo.insertSentAnswers(rows);
        expect((await repo.listAllSent()).map((s) => s.id)).toEqual(['s-1', 's-2']);
        expect((await repo.getSentAnswers(['s-1']))[0]!.state).toBe('at_risk');
        expect((await repo.listSentForReview('rev-1')).map((s) => s.id)).toEqual(['s-1', 's-2']);
        expect(await repo.listSentForReview('other')).toEqual([]);
        expect(await repo.getSentAnswers(['s-2', 'nope'])).toEqual([sent({ id: 's-2', exportedAt: T1 })]);
      });

      it('lists at-risk sent answers, optionally for one customer', async () => {
        await repo.insertSentAnswers([sent({ id: 's-1', customer: 'Acme' }), sent({ id: 's-2', customer: 'Beta', exportedAt: T1 }), sent({ id: 's-3', customer: 'Acme', exportedAt: T1 })]);
        await repo.setSentState(['s-1', 's-2'], 'at_risk');
        await repo.setSentState(['s-3'], 'resolved');
        expect((await repo.listSentAtRisk()).map((s) => s.id)).toEqual(['s-1', 's-2']);
        expect((await repo.listSentAtRisk('Acme')).map((s) => s.id)).toEqual(['s-1']);
      });

      it('finds sent answers citing a page, and skips resolved ones, dropped claims and other pages', async () => {
        await repo.upsertSections([section({ id: 'sec-1', pageId: 'p1' }), section({ id: 'sec-2', pageId: 'p2', anchor: 'x-1' })], T0);
        const one = chain(1, 'Acme');
        const two = chain(2, 'Beta');
        const three = chain(3, 'Gamma');
        const four = chain(4, 'Delta');
        for (const c of [one, two, three, four]) {
          await repo.ensureReview(c.review);
          await repo.insertQuestions([c.question]);
          await repo.upsertAnswer(c.answer);
          await repo.insertSentAnswers([c.sent]);
        }
        await repo.replaceClaims('a-1', [one.claim], [one.citation]);
        await repo.replaceClaims('a-2', [two.claim], [{ ...two.citation, sectionId: 'sec-2' }]);
        await repo.replaceClaims('a-3', [{ ...three.claim, kept: false }], [three.citation]);
        await repo.replaceClaims('a-4', [four.claim], [four.citation]);
        await repo.setSentState(['s-4'], 'resolved');
        const hits = await repo.listSentCitingPage('p1');
        expect(hits).toHaveLength(1);
        expect(hits[0]).toEqual({ sent: one.sent, claim: one.claim, citation: one.citation, question: 'How often do you back up?' });
        expect(await repo.listSentCitingPage('p-none')).toEqual([]);
      });

      it('finds sent answers citing a ticket only through done_work citations', async () => {
        const one = chain(1);
        const two = chain(2);
        for (const c of [one, two]) {
          await repo.ensureReview(c.review);
          await repo.insertQuestions([c.question]);
          await repo.upsertAnswer(c.answer);
          await repo.insertSentAnswers([c.sent]);
        }
        await repo.replaceClaims('a-1', [one.claim], [{ ...one.citation, kind: 'done_work', sectionId: null, issueKey: 'SEC-10' }]);
        await repo.replaceClaims('a-2', [two.claim], [{ ...two.citation, kind: 'policy', issueKey: 'SEC-10' }]);
        const hits = await repo.listSentCitingTicket('SEC-10');
        expect(hits.map((h) => h.sent.id)).toEqual(['s-1']);
        expect(hits[0]!.citation.issueKey).toBe('SEC-10');
        expect(await repo.listSentCitingTicket('SEC-99')).toEqual([]);
      });
    });

    describe('change events', () => {
      it('uq_change: the same (source_ref, source_version) is not inserted twice and returns the stored row', async () => {
        const first = await repo.insertChangeEvent(change());
        expect(first).toEqual({ event: change(), inserted: true });
        const second = await repo.insertChangeEvent(change({ id: 'ce-2', detectedBy: 'sweep', delayMs: 1 }));
        expect(second.inserted).toBe(false);
        expect(second.event).toEqual(change());
        expect(await repo.listChangeEvents()).toHaveLength(1);
        const other = await repo.insertChangeEvent(change({ id: 'ce-3', sourceVersion: '5' }));
        expect(other.inserted).toBe(true);
        expect(await repo.getChangeEvent('ce-3')).toEqual(change({ id: 'ce-3', sourceVersion: '5' }));
        expect(await repo.getChangeEvent('nope')).toBeNull();
      });

      it('rejects a reused id for a different change instead of calling it a duplicate', async () => {
        await repo.insertChangeEvent(change());
        await expect(repo.insertChangeEvent(change({ sourceVersion: '9' }))).rejects.toBeInstanceOf(DuplicateKeyError);
      });

      it('lists change events by detection time and delays without proof events', async () => {
        await repo.insertChangeEvent(change({ id: 'ce-b', sourceVersion: '2', detectedAt: T1, detectedBy: 'sweep', delayMs: 300 }));
        await repo.insertChangeEvent(change({ id: 'ce-a', sourceVersion: '1', detectedAt: T0, detectedBy: 'event', delayMs: 100 }));
        await repo.insertChangeEvent(change({ id: 'ce-p', sourceVersion: '3', detectedAt: T1, detectedBy: 'proof', delayMs: 5 }));
        expect((await repo.listChangeEvents()).map((c) => c.id)).toEqual(['ce-a', 'ce-b', 'ce-p']);
        expect(await repo.listDelays()).toEqual([{ detectedBy: 'event', delayMs: 100 }, { detectedBy: 'sweep', delayMs: 300 }]);
      });
    });

    describe('impacts and review tasks', () => {
      it('uq_impact: a second impact for the same (change, sent answer) is skipped and counted out', async () => {
        expect(await repo.insertImpacts([impact(), impact({ id: 'im-2', sentAnswerId: 's-2' })])).toBe(2);
        expect(await repo.insertImpacts([impact({ id: 'im-3', verdict: 'no_longer_true' }), impact({ id: 'im-4', sentAnswerId: 's-3' })])).toBe(1);
        expect((await repo.listImpacts('ce-1')).map((i) => i.id)).toEqual(['im-1', 'im-2', 'im-4']);
        expect(await repo.getImpact('im-1')).toEqual(impact());
        expect(await repo.getImpact('im-3')).toBeNull();
        expect(await repo.insertImpacts([])).toBe(0);
      });

      it('lists impacts for sent answers and applies partial updates', async () => {
        await repo.insertImpacts([impact(), impact({ id: 'im-2', sentAnswerId: 's-2', changeEventId: 'ce-2' })]);
        expect((await repo.listImpactsForSent(['s-2', 's-1'])).map((i) => i.id)).toEqual(['im-1', 'im-2']);
        await repo.updateImpact('im-1', { verdict: 'wording_only', suggestedAnswer: 'Weekly.', reopenedBy: 'u1', reopenedAt: T1 });
        expect(await repo.getImpact('im-1')).toEqual(impact({ verdict: 'wording_only', suggestedAnswer: 'Weekly.', reopenedBy: 'u1', reopenedAt: T1 }));
        await repo.updateImpact('im-1', { suggestedAnswer: null, jiraTaskKey: 'DEAL-7' });
        expect(await repo.getImpact('im-1')).toMatchObject({ suggestedAnswer: null, jiraTaskKey: 'DEAL-7', verdict: 'wording_only' });
        await repo.updateImpact('im-1', {});
        await repo.updateImpact('missing', { reason: 'x' });
        expect(await repo.getImpact('im-2')).toEqual(impact({ id: 'im-2', sentAnswerId: 's-2', changeEventId: 'ce-2' }));
      });

      it('st_review_task primary key: the lock is taken once per (change, review)', async () => {
        expect(await repo.lockReviewTask('ce-1', 'rev-1', 'pending')).toBe(true);
        expect(await repo.lockReviewTask('ce-1', 'rev-1', 'other')).toBe(false);
        expect(await repo.lockReviewTask('ce-1', 'rev-2', 'pending')).toBe(true);
        expect(await repo.lockReviewTask('ce-2', 'rev-1', 'pending')).toBe(true);
        expect(await repo.getReviewTask('ce-1', 'rev-1')).toEqual({ changeEventId: 'ce-1', reviewId: 'rev-1', jiraTaskKey: 'pending' });
        await repo.setReviewTaskKey('ce-1', 'rev-1', 'DEAL-5');
        expect((await repo.getReviewTask('ce-1', 'rev-1'))!.jiraTaskKey).toBe('DEAL-5');
        await repo.unlockReviewTask('ce-1', 'rev-1');
        expect(await repo.getReviewTask('ce-1', 'rev-1')).toBeNull();
        expect(await repo.lockReviewTask('ce-1', 'rev-1', 'again')).toBe(true);
      });
    });

    describe('proof run', () => {
      it('inserts, finishes and returns the latest run with JSON results', async () => {
        expect(await repo.getLastProofRun()).toBeNull();
        await repo.insertProofRun(proofRun({ id: 'pr-1' }));
        await repo.insertProofRun(proofRun({ id: 'pr-2', startedAt: T1 }));
        expect(await repo.getLastProofRun()).toEqual(proofRun({ id: 'pr-2', startedAt: T1 }));
        await repo.finishProofRun('pr-2', '2026-12-02T11:45:00.000Z', { rows: [1, 2] }, { ok: 2 }, 41);
        expect(await repo.getLastProofRun()).toEqual(proofRun({
          id: 'pr-2', startedAt: T1, finishedAt: '2026-12-02T11:45:00.000Z', results: { rows: [1, 2] }, counts: { ok: 2 }, costCents: 41,
        }));
      });
    });

    describe('sample data removal', () => {
      it('deletes every row linked to the given reviews and nothing else', async () => {
        const one = chain(1);
        const two = chain(2);
        for (const c of [one, two]) {
          await repo.ensureReview(c.review);
          await repo.insertQuestions([c.question]);
          await repo.upsertAnswer(c.answer);
          await repo.replaceClaims(c.answer.id, [c.claim], [c.citation]);
          await repo.insertSentAnswers([c.sent]);
          await repo.insertImpacts([impact({ id: `im-${c.review.id}`, sentAnswerId: c.sent.id })]);
          await repo.lockReviewTask('ce-1', c.review.id, 'DEAL-9');
        }
        // review, question, answer, claim, citation, sent answer, impact, review task = 8 rows
        expect(await repo.deleteReviewData(['rev-1'])).toBe(8);
        expect(await repo.getReview('rev-1')).toBeNull();
        expect(await repo.listQuestions('rev-1')).toEqual([]);
        expect(await repo.getAnswer('a-1')).toBeNull();
        expect(await repo.listClaims(['a-1'])).toEqual([]);
        expect(await repo.listCitations(['c-1'])).toEqual([]);
        expect(await repo.listSentForReview('rev-1')).toEqual([]);
        expect(await repo.listImpactsForSent(['s-1'])).toEqual([]);
        expect(await repo.getReviewTask('ce-1', 'rev-1')).toBeNull();
        expect(await repo.getReview('rev-2')).not.toBeNull();
        expect(await repo.listClaims(['a-2'])).toHaveLength(1);
        expect(await repo.getReviewTask('ce-1', 'rev-2')).not.toBeNull();
        expect(await repo.deleteReviewData(['rev-1'])).toBe(0);
        expect(await repo.deleteReviewData([])).toBe(0);
      });
    });

    describe('personal data', () => {
      it('lists each stored account with its latest write, skips non-accounts, and erase blanks only those ids', async () => {
        await repo.upsertAnswer(answer({ id: 'a-1', approvedBy: 'acc-1', approvedAt: T0 }));
        await repo.upsertAnswer(answer({ id: 'a-2', questionId: 'q-2', approvedBy: 'acc-1', approvedAt: T1 }));
        await repo.upsertAnswer(answer({ id: 'a-3', questionId: 'q-3', approvedBy: 'sample-data', approvedAt: T1 }));
        await repo.upsertAnswer(answer({ id: 'a-4', questionId: 'q-4', approvedBy: 'acc-2', approvedAt: T0 }));
        await repo.insertImpacts([
          impact({ id: 'im-1', reopenedBy: 'acc-1', reopenedAt: T0 }),
          impact({ id: 'im-2', sentAnswerId: 's-2', reopenedBy: 'unknown', reopenedAt: T1 }),
        ]);
        const byKey = (xs: { accountId: string; at: string | null }[]) => [...xs].sort((a, b) => `${a.accountId}${a.at}`.localeCompare(`${b.accountId}${b.at}`));
        expect(byKey(await repo.listStoredAccounts())).toEqual([
          { accountId: 'acc-1', at: T0.replace(/\.\d+Z$/, '.000Z') },
          { accountId: 'acc-1', at: T1.replace(/\.\d+Z$/, '.000Z') },
          { accountId: 'acc-2', at: T0.replace(/\.\d+Z$/, '.000Z') },
        ]);

        expect(await repo.eraseAccounts(['acc-1', ''])).toBe(3);
        expect((await repo.getAnswer('a-2'))!.approvedBy).toBeNull();
        expect((await repo.getAnswer('a-2'))!.approvedAt).not.toBeNull(); // still approved
        expect((await repo.getImpact('im-1'))!.reopenedBy).toBeNull();
        expect((await repo.getImpact('im-1'))!.reopenedAt).not.toBeNull(); // still reopened
        expect((await repo.getAnswer('a-4'))!.approvedBy).toBe('acc-2');
        expect(await repo.listStoredAccounts()).toEqual([{ accountId: 'acc-2', at: T0.replace(/\.\d+Z$/, '.000Z') }]);
        expect(await repo.eraseAccounts(['acc-1'])).toBe(0);
        expect(await repo.eraseAccounts([])).toBe(0);
      });
    });
  });
}
