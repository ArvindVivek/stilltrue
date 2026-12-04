import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPlatform, type RequestOptions } from '../../src/platform';
import { setKit } from '../../src/kitAdapter';
import { AI_JOB } from '../../src/config';
import { sectionId } from '../../src/index/hash';
import { createFollowups, taskSummary, type ReviewImpacts } from '../../src/tasks/followup';
import { installFakePlatform, type FakePlatform, type Route } from '../fakes/platform';
import { installFakeKit, type FakeKit } from '../fakes/kit';
import * as repo from '../../src/db/repo';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import hero from '../fixtures/wp13/hero.json';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

let jira: FakePlatform;
let kit: FakeKit;
let created: { key: string; body: { fields: Record<string, unknown> } }[];
let links: unknown[];
let nextKey: number;
/** Jira answers the create with this status until the test changes it. */
let createStatus: number;

const EVENT = 'event-1';
const REVIEW: ReviewImpacts = { reviewId: 'review-globex', reviewIssueKey: 'DEAL-1', customer: 'Globex', impactIds: ['impact-1', 'impact-2'] };
const REVIEW_B: ReviewImpacts = { reviewId: 'review-initech', reviewIssueKey: 'DEAL-2', customer: 'Initech', impactIds: ['impact-3'] };

async function seedReview(r: ReviewImpacts, answerIndexes: number[], impactNumbers: string[]): Promise<void> {
  await repo.ensureReview({ id: r.reviewId, issueKey: r.reviewIssueKey, customer: r.customer, createdAt: '2026-12-01T10:00:00Z' });
  await repo.insertQuestions(answerIndexes.map((n, k) => ({ id: `${r.reviewId}-q${n}`, reviewId: r.reviewId, ordinal: k + 1, text: hero.answers[n].question, rawRow: null })));
  for (const [k, n] of answerIndexes.entries()) {
    const id = `${r.reviewId}-a${n}`;
    await repo.upsertAnswer({ id, questionId: `${r.reviewId}-q${n}`, draftText: null, finalText: hero.answers[n].answerSent, status: 'supported', approvedBy: null, approvedAt: null, origin: 'draft', expertTaskKey: null });
    await repo.replaceClaims(
      id,
      [{ id: `${id}-c`, answerId: id, text: 'claim', kept: true, dropReason: null }],
      [{ id: `${id}-cite`, claimId: `${id}-c`, kind: 'policy', sectionId: sectionId(hero.pageId, hero.change.anchor), issueKey: null, quote: 'q', hashAtCite: 'h', pageVersionAtCite: 1, statusAtCite: null }],
    );
    await repo.insertSentAnswers([{
      id: `${r.reviewId}-s${n}`, answerId: id, reviewId: r.reviewId, customer: r.customer, exportedAt: '2026-12-02T09:00:00Z', exportId: 'x1',
      answerTextSent: hero.answers[n].answerSent, origin: 'export', sentOn: '2026-12-02', state: 'at_risk',
    }]);
    await repo.insertImpacts([{
      id: impactNumbers[k], changeEventId: EVENT, sentAnswerId: `${r.reviewId}-s${n}`, verdict: hero.answers[n].verdict as repo.ImpactRecord['verdict'],
      reason: hero.answers[n].reason, ruleUpgraded: false, suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null,
    }]);
  }
}

/** Points one answer's single kept claim at another section. */
async function citeOnly(answerId: string, section: string): Promise<void> {
  await repo.replaceClaims(
    answerId,
    [{ id: `${answerId}-c`, answerId, text: 'claim', kept: true, dropReason: null }],
    [{ id: `${answerId}-cite`, claimId: `${answerId}-c`, kind: 'policy', sectionId: section, issueKey: null, quote: 'q', hashAtCite: 'h', pageVersionAtCite: 1, statusAtCite: null }],
  );
}

beforeEach(async () => {
  resetMemoryRepo();
  jira = installFakePlatform();
  kit = installFakeKit();
  kit.replyAlways(AI_JOB.suggestFix, { data: { answer: hero.suggestion } });
  created = [];
  links = [];
  nextKey = 100;
  createStatus = 201;
  const createRoute: Route = {
    method: 'POST',
    match: '/rest/api/3/issue',
    reply: (_p: string, opts: RequestOptions) => {
      if (createStatus >= 300) return { errorMessages: ['boom'] };
      const key = `DEAL-${nextKey++}`;
      created.push({ key, body: opts.body as { fields: Record<string, unknown> } });
      return { id: '1', key };
    },
    get status() {
      return createStatus;
    },
  };
  jira.route('jira', createRoute);
  jira.route('jira', { method: 'POST', match: '/rest/api/3/issueLink', reply: (_p: string, opts: RequestOptions) => { links.push(opts.body); return {}; }, status: 201 });
  jira.route('jira', {
    match: /^\/rest\/api\/3\/issue\/DEAL-\d\?/,
    reply: (p: string) => ({ self: `https://acme.atlassian.net/rest/api/3/issue/10001`, fields: { project: { key: 'DEAL' }, assignee: p.includes('DEAL-1') ? { accountId: 'owner-1' } : null, reporter: { accountId: 'reporter-1' } } }),
  });
  await repo.insertChangeEvent({
    id: EVENT, sourceKind: 'page', sourceRef: hero.pageId, sourceVersion: '7', detectedBy: 'event',
    changedSections: [hero.change as never], sourceChangedAt: '2026-12-10T14:55:00Z', detectedAt: '2026-12-10T15:00:00Z', delayMs: 300000,
  });
  await seedReview(REVIEW, [0, 1], ['impact-1', 'impact-2']);
  await seedReview(REVIEW_B, [0], ['impact-3']);
});

afterEach(() => {
  setPlatform(null);
  setKit(null);
  vi.restoreAllMocks();
});

describe('taskSummary', () => {
  it('uses plain words and the right plural', () => {
    expect(taskSummary(2, 'Globex', 'Encryption Policy')).toBe('StillTrue: Check 2 answers sent to Globex after Encryption Policy changed');
    expect(taskSummary(1, 'Globex', 'Encryption Policy')).toBe('StillTrue: Check 1 answer sent to Globex after Encryption Policy changed');
  });

  it('stays within the Jira summary limit and never says promise', () => {
    const s = taskSummary(3, 'Globex', 'x'.repeat(400));
    expect(s.length).toBeLessThanOrEqual(255);
    expect(taskSummary(2, 'Globex', 'Policy').toLowerCase()).not.toContain('promise');
  });
});

describe('createFollowups', () => {
  it('creates one task per review, assigned, linked, with the answers in the description', async () => {
    const keys = await createFollowups(EVENT, hero.sourceTitle, [REVIEW, REVIEW_B]);
    expect(keys).toEqual({ [REVIEW.reviewId]: 'DEAL-100', [REVIEW_B.reviewId]: 'DEAL-101' });
    expect(created).toHaveLength(2);
    const first = created[0].body.fields;
    expect(first.project).toEqual({ key: 'DEAL' });
    expect(first.issuetype).toEqual({ name: 'Task' });
    expect(first.summary).toBe('StillTrue: Check 2 answers sent to Globex after Encryption Policy changed');
    expect(first.assignee).toEqual({ accountId: 'owner-1' });
    const text = JSON.stringify(first.description);
    expect(text).toContain('Are backups encrypted?');
    expect(text).toContain('Which cipher protects backups?');
    expect(text).toContain(hero.suggestion);
    expect(text).toContain('https://acme.atlassian.net/browse/DEAL-1');
    expect(created[1].body.fields.assignee).toEqual({ accountId: 'reporter-1' }); // no assignee: falls back to the reporter
    expect(links).toEqual([
      { type: { name: 'Relates' }, inwardIssue: { key: 'DEAL-100' }, outwardIssue: { key: 'DEAL-1' } },
      { type: { name: 'Relates' }, inwardIssue: { key: 'DEAL-101' }, outwardIssue: { key: 'DEAL-2' } },
    ]);
    expect(memoryTables().reviewTasks.map((r) => [r.reviewId, r.jiraTaskKey])).toEqual([[REVIEW.reviewId, 'DEAL-100'], [REVIEW_B.reviewId, 'DEAL-101']]);
    expect((await repo.listImpacts(EVENT)).map((i) => i.jiraTaskKey)).toEqual(['DEAL-100', 'DEAL-100', 'DEAL-101']);
  });

  it('running twice gives one task per review', async () => {
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW, REVIEW_B]);
    const again = await createFollowups(EVENT, hero.sourceTitle, [REVIEW, REVIEW_B]);
    expect(created).toHaveLength(2);
    expect(again).toEqual({ [REVIEW.reviewId]: 'DEAL-100', [REVIEW_B.reviewId]: 'DEAL-101' });
    expect(links).toHaveLength(2);
  });

  it('two runs at the same time still make one task', async () => {
    await Promise.all([createFollowups(EVENT, hero.sourceTitle, [REVIEW]), createFollowups(EVENT, hero.sourceTitle, [REVIEW])]);
    expect(created).toHaveLength(1);
  });

  it('a failed create frees the lock and throws, and the retry succeeds', async () => {
    createStatus = 500;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(createFollowups(EVENT, hero.sourceTitle, [REVIEW])).rejects.toThrow(/HTTP 500/);
    expect(memoryTables().reviewTasks).toEqual([]);
    expect(created).toHaveLength(0);
    createStatus = 201;
    const keys = await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(keys).toEqual({ [REVIEW.reviewId]: 'DEAL-100' });
    expect(created).toHaveLength(1);
  });

  it('a failed link keeps the task and does not make a second one', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    jira = installFakePlatform();
    jira.route('jira', { method: 'POST', match: '/rest/api/3/issue', reply: () => { created.push({ key: 'DEAL-7', body: { fields: {} } }); return { key: 'DEAL-7' }; }, status: 201 });
    jira.route('jira', { method: 'POST', match: '/rest/api/3/issueLink', reply: {}, status: 500 });
    jira.route('jira', { match: /^\/rest\/api\/3\/issue\/DEAL-\d\?/, reply: { fields: { project: { key: 'DEAL' } } } });
    const keys = await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(keys).toEqual({ [REVIEW.reviewId]: 'DEAL-7' });
    expect(err).toHaveBeenCalled();
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(created).toHaveLength(1);
  });

  it('a different change event for the same review gets its own task', async () => {
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    await repo.insertChangeEvent({
      id: 'event-2', sourceKind: 'page', sourceRef: hero.pageId, sourceVersion: '8', detectedBy: 'sweep',
      changedSections: [hero.change as never], sourceChangedAt: '2026-12-11T10:00:00Z', detectedAt: '2026-12-11T10:05:00Z', delayMs: 1,
    });
    await repo.insertImpacts([{ id: 'impact-9', changeEventId: 'event-2', sentAnswerId: `${REVIEW.reviewId}-s0`, verdict: 'needs_review', reason: 'again', ruleUpgraded: false, suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null }]);
    const keys = await createFollowups('event-2', hero.sourceTitle, [{ ...REVIEW, impactIds: ['impact-9'] }]);
    expect(keys[REVIEW.reviewId]).toBe('DEAL-101');
    expect(created).toHaveLength(2);
  });

  it('retries without the assignee when Jira rejects it', async () => {
    let calls = 0;
    jira = installFakePlatform();
    jira.route('jira', {
      method: 'POST',
      match: '/rest/api/3/issue',
      reply: (_p: string, opts: RequestOptions) => {
        calls++;
        const f = (opts.body as { fields: Record<string, unknown> }).fields;
        if (f.assignee) return { errors: { assignee: 'not assignable' } };
        created.push({ key: 'DEAL-5', body: { fields: f } });
        return { key: 'DEAL-5' };
      },
      get status() {
        return calls === 1 ? 400 : 201;
      },
    });
    jira.route('jira', { method: 'POST', match: '/rest/api/3/issueLink', reply: {}, status: 201 });
    jira.route('jira', { match: /^\/rest\/api\/3\/issue\/DEAL-\d\?/, reply: { fields: { project: { key: 'DEAL' }, assignee: { accountId: 'owner-1' } } } });
    const keys = await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(keys[REVIEW.reviewId]).toBe('DEAL-5');
    expect(created[0].body.fields.assignee).toBeUndefined();
  });

  it('asks for a suggestion from the new source text and never sends the customer name', async () => {
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    const fix = kit.llmCalls.filter((c) => c.job === AI_JOB.suggestFix);
    expect(fix).toHaveLength(2);
    expect(fix[0].user).toContain(hero.change.newText);
    expect(fix[0].user).not.toContain('Globex');
    expect(fix[0].system).not.toContain('Globex');
  });

  it('a failed suggestion is left out with a plain line and does not block the task', async () => {
    kit.replyAlways(AI_JOB.suggestFix, { fail: 'provider_error' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const keys = await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(keys[REVIEW.reviewId]).toBe('DEAL-100');
    const text = JSON.stringify(created[0].body.fields.description);
    expect(text).toContain('Suggested answer: ');
    expect(text).toContain('none this time.');
  });

  it('keeps a stored suggestion and does not ask again; a retried step reuses a saved one', async () => {
    createStatus = 500;
    await expect(createFollowups(EVENT, hero.sourceTitle, [REVIEW])).rejects.toThrow();
    const asked = kit.llmCalls.length;
    expect(asked).toBe(2);
    createStatus = 201;
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(kit.llmCalls.length).toBe(asked);
    expect((await repo.listImpacts(EVENT)).find((i) => i.id === 'impact-1')?.suggestedAnswer).toBe(hero.suggestion);
  });

  it('asks no suggestion for an answer whose cited section did not change, and says why in the task', async () => {
    // On cg26-build the TLS answer (citing "Data in transit") was rewritten from the Backups text.
    const untouched = sectionId(hero.pageId, 'data-in-transit');
    await repo.upsertSections([{ id: untouched, pageId: hero.pageId, pageTitle: hero.sourceTitle, spaceKey: 'SEC', pageVersion: 6, anchor: 'data-in-transit', heading: 'Data in transit', text: 'TLS 1.2 or higher.', hash: 'b'.repeat(64) }], '2026-12-01T10:00:00Z');
    await citeOnly(`${REVIEW.reviewId}-a1`, untouched);
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    const fix = kit.llmCalls.filter((c) => c.job === AI_JOB.suggestFix);
    expect(fix).toHaveLength(1);
    expect((await repo.listImpacts(EVENT)).find((i) => i.id === 'impact-2')?.suggestedAnswer).toBeNull();
    expect(JSON.stringify(created[0].body.fields.description)).toContain('The sections this answer cites did not change');
  });

  it('finds a cited section that was renamed and edited by its old text', async () => {
    const old = sectionId(hero.pageId, 'old-heading');
    await repo.upsertSections([{ id: old, pageId: hero.pageId, pageTitle: hero.sourceTitle, spaceKey: 'SEC', pageVersion: 6, anchor: 'old-heading', heading: 'Old heading', text: hero.change.oldText!, hash: 'c'.repeat(64) }], '2026-12-01T10:00:00Z');
    await citeOnly(`${REVIEW.reviewId}-a0`, old);
    await citeOnly(`${REVIEW.reviewId}-a1`, old);
    expect(memoryTables().citations.filter((c) => c.claimId.startsWith(REVIEW.reviewId)).map((c) => c.sectionId)).toEqual([old, old]);
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    const fix = kit.llmCalls.filter((c) => c.job === AI_JOB.suggestFix);
    expect(fix).toHaveLength(2);
    expect(fix[0].user).toContain(hero.change.newText);
  });

  it('asks no suggestion for a reopened ticket and says to check the work instead', async () => {
    // On cg26-build a reopen of SEC-20 gave the suggested answer "In Progress": the ticket's new status was sent as the new source text.
    await repo.insertChangeEvent({
      id: 'event-reopen', sourceKind: 'ticket', sourceRef: 'SEC-20', sourceVersion: '2026-12-04T01:04:00Z', detectedBy: 'event',
      changedSections: [{ anchor: 'SEC-20', heading: 'Pen-test: fix critical finding', kind: 'edited', oldText: 'Done', newText: 'In Progress' }],
      sourceChangedAt: '2026-12-04T01:04:00Z', detectedAt: '2026-12-04T01:04:30Z', delayMs: 30000,
    });
    await repo.insertImpacts([{
      id: 'impact-r', changeEventId: 'event-reopen', sentAnswerId: `${REVIEW.reviewId}-s0`, verdict: 'needs_review',
      reason: 'SEC-20 was reopened.', ruleUpgraded: false, suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null,
    }]);
    await createFollowups('event-reopen', 'SEC-20 Pen-test: fix critical finding', [{ ...REVIEW, impactIds: ['impact-r'] }]);
    expect(kit.llmCalls.filter((c) => c.job === AI_JOB.suggestFix)).toHaveLength(0);
    expect((await repo.listImpacts('event-reopen'))[0].suggestedAnswer).toBeNull();
    const text = JSON.stringify(created[0].body.fields.description);
    expect(text).toContain('The finished work this answer relies on was reopened');
    expect(text).not.toContain('Write the new answer from the changed text above');
  });

  it('skips the suggestion for a wording-only impact', async () => {
    await repo.updateImpact('impact-2', { verdict: 'wording_only' });
    await repo.updateImpact('impact-1', { verdict: 'wording_only' });
    await createFollowups(EVENT, hero.sourceTitle, [REVIEW]);
    expect(kit.llmCalls.filter((c) => c.job === AI_JOB.suggestFix)).toHaveLength(0);
    expect(JSON.stringify(created[0].body.fields.description)).toContain('Wording only');
  });

  it('skips a review with no impacts', async () => {
    expect(await createFollowups(EVENT, hero.sourceTitle, [{ ...REVIEW, impactIds: [] }])).toEqual({});
    expect(created).toHaveLength(0);
    expect(memoryTables().reviewTasks).toEqual([]);
  });
});
