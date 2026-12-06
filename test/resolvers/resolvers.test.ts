// WP-09: every resolver key is registered, permission checks hold, and the screens' data builds from repo rows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelData, ResolverKey as ContractKey } from '../../src/contracts';
import { JOB_NOT_FOUND_MESSAGE } from '../../src/kit/config';
import { unwrapResult } from '../../src/kit/envelope';
import * as repo from '../../src/db/repo';
import { DRAFT_JOB, registerDraftJob } from '../../src/draft/pipeline';
import { setPlatform, type HttpResponse, type RequestOptions } from '../../src/platform';
import { registerResolvers, RECORD_KEYS, RESOLVER_KEYS, GENERIC_FAILURE, handlers } from '../../src/resolvers/index';
import { clearSetup, SETUP_KEYS } from '../../src/resolvers/setup';
import { createFollowups } from '../../src/tasks/followup';
import { getProofView, startProofRun } from '../../src/proof/proofRun';
import { getSweepStatus } from '../../src/watch/sweep';
import { FakePlatform, installFakePlatform, jsonResponse } from '../fakes/platform';
import { installFakeKit, type FakeKit } from '../fakes/kit';
import { resetMemoryRepo } from '../fakes/memoryRepo';
import { setKit } from '../../src/kitAdapter';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));
vi.mock('../../src/watch/sweep', () => ({ SWEEP_JOB: 'st.sweep', getSweepStatus: vi.fn() }));
vi.mock('../../src/tasks/followup', () => ({ createFollowups: vi.fn() }));
vi.mock('../../src/proof/proofRun', () => ({ PROOF_JOB: 'st.proof', startProofRun: vi.fn(), getProofView: vi.fn() }));

/** Jira as the tests need it: which issues the user can see, whether they are an admin, and a few users. */
class TestPlatform extends FakePlatform {
  visible = new Set(['DEAL-1', 'DEAL-2', 'SEC-118']);
  /** The Confluence pages the user can open (the v2 page list leaves out the rest). */
  pages = new Set(['p1']);
  pageListStatus = 200;
  /** The page list reads, in order (answered here, so `calls` never sees them). */
  readonly pageCalls: { path: string; opts: RequestOptions }[] = [];
  override confluence(path: string, opts: RequestOptions = {}): Promise<HttpResponse> {
    if (path.startsWith('/wiki/api/v2/pages?')) {
      this.pageCalls.push({ path, opts });
      if (this.pageListStatus !== 200) return Promise.resolve(jsonResponse({}, this.pageListStatus));
      const ids = (new URL(`https://x${path}`).searchParams.get('id') ?? '').split(',');
      return Promise.resolve(jsonResponse({ results: ids.filter((id) => this.pages.has(id)).map((id) => ({ id, title: 'Encryption Policy' })) }));
    }
    return super.confluence(path, opts);
  }
  admin = true;
  issueStatus: Record<string, string> = { 'DEAL-1': 'In Progress', 'DEAL-2': 'Done' };
  /** The accounts Jira knows by name (the bulk user read). */
  people: Record<string, string> = { 'acc-sam': 'Sam Security', 'acc-lead': 'Priya Lead' };
  bulkStatus = 200;
  /** What Jira's user search answers. */
  searchBody: unknown = [];
  searchStatus = 200;
  /** The bulk user reads and user searches, in order (this class answers them itself, so `calls` never sees them). */
  readonly userCalls: { path: string; opts: RequestOptions }[] = [];
  override jira(path: string, opts: RequestOptions = {}): Promise<HttpResponse> {
    const issue = /^\/rest\/api\/3\/issue\/([^?]+)/.exec(path);
    if (issue) {
      const key = decodeURIComponent(issue[1]!);
      if (!this.visible.has(key)) return Promise.resolve(jsonResponse({}, 404));
      return Promise.resolve(jsonResponse(this.issueBody(key)));
    }
    if (path.startsWith('/rest/api/3/search/jql')) {
      const jql = String((opts.body as { jql: string }).jql);
      const keys = [...jql.matchAll(/"([^"]+)"/g)].map((m) => m[1]!).filter((k) => this.visible.has(k));
      return Promise.resolve(jsonResponse({ issues: keys.map((k) => this.issueBody(k)) }));
    }
    if (path.startsWith('/rest/api/3/mypermissions')) return Promise.resolve(jsonResponse({ permissions: { ADMINISTER: { havePermission: this.admin } } }));
    if (path.startsWith('/rest/api/3/user/bulk')) {
      this.userCalls.push({ path, opts });
      if (this.bulkStatus !== 200) return Promise.resolve(jsonResponse({}, this.bulkStatus));
      const ids = new URL(`https://x${path}`).searchParams.getAll('accountId');
      return Promise.resolve(jsonResponse({ values: ids.filter((id) => id in this.people).map((id) => ({ accountId: id, displayName: this.people[id] })) }));
    }
    if (path.startsWith('/rest/api/3/user/search')) {
      this.userCalls.push({ path, opts });
      return Promise.resolve(jsonResponse(this.searchBody, this.searchStatus));
    }
    if (path.startsWith('/rest/api/3/user')) {
      const id = new URL(`https://x${path}`).searchParams.get('accountId');
      return Promise.resolve(jsonResponse({ displayName: id === 'acc-lead' ? 'Priya Lead' : 'Sam Security' }));
    }
    if (path.startsWith('/rest/api/3/project/')) return Promise.resolve(jsonResponse({ lead: { accountId: 'acc-lead' } }));
    return super.jira(path, opts);
  }
  private issueBody(key: string): unknown {
    const status = this.issueStatus[key] ?? 'To Do';
    return { key, fields: { summary: key === 'DEAL-1' ? 'Globex – Security questionnaire' : 'Initech – Review', status: { name: status, statusCategory: { key: status === 'Done' ? 'done' : 'indeterminate' } } } };
  }
}

class FakeResolver {
  readonly defs = new Map<string, (req: { payload: unknown; context: { accountId?: string } }) => Promise<unknown>>();
  define(key: string, fn: (req: { payload: unknown; context: { accountId?: string } }) => Promise<unknown>): this {
    this.defs.set(key, fn);
    return this;
  }
}

let p: TestPlatform;
let kitFake: FakeKit;
const resolver = new FakeResolver();
registerResolvers(resolver as never);
// Every key is defined through the kit's defineResolver, so its raw reply is the envelope the UI unwraps.
const raw = (key: string, payload: unknown = {}, accountId = 'acc-1'): Promise<unknown> => resolver.defs.get(key)!({ payload, context: { accountId } });
const call = async (key: string, payload: unknown = {}, accountId = 'acc-1'): Promise<unknown> => unwrapResult(await raw(key, payload, accountId));

const SETUP = { spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: 'DEAL', expertMap: [{ keyword: 'encryption', accountId: 'acc-sam' }] };

beforeEach(() => {
  resetMemoryRepo();
  p = installFakePlatform(new TestPlatform()) as TestPlatform;
  kitFake = installFakeKit();
  registerDraftJob();
  vi.mocked(getSweepStatus).mockResolvedValue({ lastAt: '2026-12-10T14:00:00.000Z', pagesChecked: 12, ticketsChecked: 30 });
  vi.mocked(createFollowups).mockImplementation(async (_e, _t, reviews) => Object.fromEntries(reviews.map((r) => [r.reviewId, 'DEAL-9'])));
  vi.mocked(startProofRun).mockResolvedValue({ jobId: 'job-proof' });
  vi.mocked(getProofView).mockResolvedValue(null);
});
afterEach(() => {
  setPlatform(null);
  setKit(null);
});

// ---- Repo rows: one review with two answers, one sent, one change event ----
const section = { id: 's-enc', pageId: 'p1', pageTitle: 'Encryption Policy', spaceKey: 'NWSEC', pageVersion: 1, anchor: 'backups', heading: 'Backups', text: 'Backups are encrypted.', hash: 'h1' };
const ticket = { issueKey: 'SEC-118', summary: 'Rotate backup keys', text: 'Rotated.', status: 'Done', statusCategory: 'done' as const, resolvedAt: null };

async function seedReview(opts: { sent?: boolean } = {}): Promise<void> {
  await repo.upsertSections([section], '2026-12-01T00:00:00.000Z');
  await repo.upsertTickets([ticket], '2026-12-01T00:00:00.000Z');
  await repo.ensureReview({ id: 'r1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-12-01T10:00:00.000Z' });
  await repo.insertQuestions([
    { id: 'q1', reviewId: 'r1', ordinal: 1, text: 'Are backups encrypted?', rawRow: null },
    { id: 'q2', reviewId: 'r1', ordinal: 2, text: 'Do you have a data encryption key policy?', rawRow: null },
    { id: 'q3', reviewId: 'r1', ordinal: 3, text: 'Is there a bug bounty?', rawRow: null },
  ]);
  const base = { draftText: null, approvedBy: null, approvedAt: null, origin: 'draft' as const, expertTaskKey: null };
  await repo.upsertAnswer({ ...base, id: 'a1', questionId: 'q1', draftText: 'Yes, backups are encrypted.', finalText: 'Yes, backups are encrypted.', status: 'supported' });
  await repo.upsertAnswer({ ...base, id: 'a2', questionId: 'q2', finalText: '', status: 'no_evidence' });
  await repo.upsertAnswer({ ...base, id: 'a3', questionId: 'q3', finalText: '', status: 'no_evidence' });
  await repo.replaceClaims('a1', [
    { id: 'c1', answerId: 'a1', text: 'Backups are encrypted.', kept: true, dropReason: null },
    { id: 'c2', answerId: 'a1', text: 'Keys rotate hourly.', kept: false, dropReason: 'Removed: the cited text does not say this.' },
  ], [
    { id: 'ci1', claimId: 'c1', kind: 'policy', sectionId: 's-enc', issueKey: null, quote: 'x', hashAtCite: 'h1', pageVersionAtCite: 1, statusAtCite: null },
    { id: 'ci2', claimId: 'c1', kind: 'done_work', sectionId: null, issueKey: 'SEC-118', quote: 'y', hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' },
  ]);
  if (opts.sent) {
    await repo.insertSentAnswers([{
      id: 'sent1', answerId: 'a1', reviewId: 'r1', customer: 'Globex', exportedAt: '2026-12-02T10:00:00.000Z', exportId: 'ex1',
      answerTextSent: 'Yes, backups are encrypted.', origin: 'export', sentOn: '2026-12-02', state: 'ok',
    }]);
  }
}

async function seedChange(verdict: 'needs_review' | 'wording_only' | 'no_longer_true', sentState: 'at_risk' | 'ok'): Promise<void> {
  await seedReview({ sent: true });
  await repo.setSentState(['sent1'], sentState);
  await repo.insertChangeEvent({
    id: 'e1', sourceKind: 'page', sourceRef: 'p1', sourceVersion: '2', detectedBy: 'event',
    changedSections: [{ anchor: 'backups', heading: 'Backups', kind: 'edited', oldText: 'Backups are encrypted.', newText: 'Backups are encrypted except archives.' }],
    sourceChangedAt: '2026-12-09T10:00:00.000Z', detectedAt: '2026-12-09T10:02:00.000Z', delayMs: 120000,
  });
  await repo.insertImpacts([{
    id: 'i1', changeEventId: 'e1', sentAnswerId: 'sent1', verdict, reason: 'The page now has an exception.', ruleUpgraded: false,
    suggestedAnswer: 'Yes, except archives.', jiraTaskKey: null, reopenedBy: null, reopenedAt: null,
  }]);
}

describe('registration', () => {
  it('registers every contract key except the four record keys', () => {
    // Typed against the contract: a key added to or removed from ResolverMap fails to compile here.
    const contract: Record<ContractKey, true> = {
      getPanel: true, importQuestions: true, startDraft: true, getJob: true, getGrid: true, saveAnswer: true, approve: true, exportReview: true,
      parseRecorded: true, startRecord: true, getRecordProposals: true, saveRecorded: true, listReviews: true, listChanges: true, getDiff: true,
      reopenImpact: true, markResolved: true, checkNow: true, getSweepStatus: true, startProofRun: true, getProofRun: true, getSetup: true,
      saveSetup: true, searchUsers: true, reindex: true, loadSample: true, removeSample: true, getUsage: true, resumeJob: true,
    };
    expect([...RESOLVER_KEYS].sort()).toEqual(Object.keys(contract).sort());
    const expected = RESOLVER_KEYS.filter((k) => !(RECORD_KEYS as readonly string[]).includes(k));
    expect(expected).toHaveLength(29 - 4); // 27 keys plus searchUsers (the Setup people picker) and resumeJob (kit C21)
    expect([...resolver.defs.keys()].sort()).toEqual([...expected].sort());
    expect(Object.keys(handlers).sort()).toEqual([...expected].sort());
  });

  it('logs an unexpected failure and returns one plain sentence', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(getSweepStatus).mockRejectedValue(new Error('SQL exploded: secret detail'));
    await expect(call('getSweepStatus')).rejects.toThrow(GENERIC_FAILURE);
    expect(spy).toHaveBeenCalled();
  });
});

describe('permissions', () => {
  beforeEach(async () => {
    await seedReview({ sent: true });
    p.visible = new Set();
  });

  it('getPanel gives the themed not-available result to a user who cannot view the issue', async () => {
    expect(await call('getPanel', { issueKey: 'DEAL-1' })).toEqual({ notAvailable: true });
    expect(p.calls.every((c) => c.opts.asUser === true)).toBe(true);
  });

  it('refuses every other issue-scoped key', async () => {
    await expect(call('importQuestions', { issueKey: 'DEAL-1', text: 'Q one?', format: 'auto' })).rejects.toThrow();
    await expect(call('startDraft', { reviewId: 'r1' })).rejects.toThrow();
    await expect(call('getGrid', { reviewId: 'r1' })).rejects.toThrow();
    await expect(call('saveAnswer', { answerId: 'a1', finalText: 'changed' })).rejects.toThrow();
    await expect(call('approve', { answerIds: ['a1'] })).rejects.toThrow();
    await expect(call('exportReview', { reviewId: 'r1', format: 'csv' })).rejects.toThrow();
    expect((await repo.getAnswer('a1'))?.finalText).toBe('Yes, backups are encrypted.');
  });

  it('lists only the reviews the user can open', async () => {
    expect(await call('listReviews')).toEqual([]);
    p.visible = new Set(['DEAL-1']);
    expect(await call('listReviews')).toHaveLength(1);
  });

  it('hides impacts on reviews the user cannot open and refuses the diff of a page they cannot read', async () => {
    await seedChange('needs_review', 'at_risk');
    expect(await call('listChanges', { list: 'at_risk' })).toEqual([]);
    p.route('confluence', { match: /\/wiki\/api\/v2\/pages\/p1/, reply: {}, status: 404 });
    await expect(call('getDiff', { changeEventId: 'e1' })).rejects.toThrow();
    await expect(call('reopenImpact', { impactId: 'i1' })).rejects.toThrow();
    await expect(call('markResolved', { changeEventId: 'e1' })).rejects.toThrow();
  });
});

describe('Setup', () => {
  it('refuses a save from a user who is not a Jira admin', async () => {
    p.admin = false;
    await expect(call('saveSetup', SETUP)).rejects.toThrow(/administrator/);
    expect(p.store.has('st:setup')).toBe(false);
    for (const key of ['reindex', 'loadSample', 'removeSample']) await expect(call(key)).rejects.toThrow(/administrator/);
  });

  it('saves for an admin, cleans the input, and returns the screen data', async () => {
    await repo.upsertTickets([ticket], '2026-12-10T14:00:00.000Z');
    const out = (await call('saveSetup', { spaces: [' NWSEC ', 'NWSEC', ''], projectKey: 'sec', dealProjectKey: null, expertMap: [{ keyword: ' encryption ', accountId: 'acc-sam' }, { keyword: '', accountId: 'x' }] })) as Record<string, unknown>;
    expect(out).toMatchObject({ spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: null, expertMap: [{ keyword: 'encryption', accountId: 'acc-sam' }], sampleLoaded: false, provider: 'claude' });
    expect(out.index).toMatchObject({ tickets: 1 });
    expect(await call('getSetup')).toEqual(out);
  });

  it('refuses keys that are not keys', async () => {
    await expect(call('saveSetup', { ...SETUP, projectKey: 'not a key!' })).rejects.toThrow(/project keys/);
    await expect(call('saveSetup', { ...SETUP, spaces: ['a b'] })).rejects.toThrow(/project keys/);
  });

  it('returns each person by name, stores account ids and nothing else, and reads the names in one call', async () => {
    const input = { ...SETUP, expertMap: [
      { keyword: 'encryption', accountId: 'acc-sam', displayName: 'A name the screen sent' },
      { keyword: 'backups', accountId: 'acc-lead' },
      { keyword: 'hosting', accountId: 'acc-gone' },
      { keyword: 'keys', accountId: 'acc-sam' },
    ] };
    const out = (await call('saveSetup', input)) as { expertMap: unknown[] };
    expect(out.expertMap).toEqual([
      { keyword: 'encryption', accountId: 'acc-sam', displayName: 'Sam Security' },
      { keyword: 'backups', accountId: 'acc-lead', displayName: 'Priya Lead' },
      { keyword: 'hosting', accountId: 'acc-gone', displayName: null }, // Jira no longer knows this account
      { keyword: 'keys', accountId: 'acc-sam', displayName: 'Sam Security' },
    ]);
    expect((p.store.get('st:setup') as { expertMap: unknown[] }).expertMap).toEqual([
      { keyword: 'encryption', accountId: 'acc-sam' }, { keyword: 'backups', accountId: 'acc-lead' },
      { keyword: 'hosting', accountId: 'acc-gone' }, { keyword: 'keys', accountId: 'acc-sam' },
    ]);
    const bulk = p.userCalls.filter((c) => c.path.startsWith('/rest/api/3/user/bulk'));
    expect(bulk).toHaveLength(1);
    expect(bulk[0]!.path).toBe('/rest/api/3/user/bulk?maxResults=3&accountId=acc-sam&accountId=acc-lead&accountId=acc-gone');
  });

  it('still loads Setup, with no names, when the name lookup fails, and asks Jira nothing when no one is mapped', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await call('saveSetup', { ...SETUP, expertMap: [] });
    expect(p.userCalls.some((c) => c.path.startsWith('/rest/api/3/user/bulk'))).toBe(false);
    await call('saveSetup', SETUP);
    p.bulkStatus = 500;
    expect(await call('getSetup')).toMatchObject({ spaces: ['NWSEC'], expertMap: [{ keyword: 'encryption', accountId: 'acc-sam', displayName: null }] });
    expect(spy).toHaveBeenCalled();
  });
});

describe('searchUsers (the Setup people picker)', () => {
  const person = (n: number, over: Record<string, unknown> = {}): Record<string, unknown> => (
    { accountId: `acc-${n}`, displayName: `Person ${n}`, active: true, accountType: 'atlassian', emailAddress: `p${n}@example.com`, ...over }
  );

  it('searches Jira as the calling user and returns names and account ids, nothing else', async () => {
    p.searchBody = [person(1, { displayName: ' Dana Lee ' }), person(2, { displayName: 'Dan Ortiz' })];
    expect(await call('searchUsers', { query: '  dan & co ' })).toEqual([
      { accountId: 'acc-1', displayName: 'Dana Lee' }, { accountId: 'acc-2', displayName: 'Dan Ortiz' },
    ]);
    const search = p.userCalls.filter((c) => c.path.startsWith('/rest/api/3/user/search'));
    expect(search).toHaveLength(1);
    expect(search[0]!.path).toBe('/rest/api/3/user/search?query=dan%20%26%20co&maxResults=20');
    expect(search[0]!.opts.asUser).toBe(true);
  });

  it('leaves out apps, customers, switched-off accounts, nameless accounts and repeats, and shows at most 8 people', async () => {
    p.searchBody = [
      person(1, { accountType: 'app', displayName: 'Automation for Jira' }),
      person(2, { accountType: 'customer' }),
      person(3, { active: false }),
      person(4, { displayName: '  ' }),
      { displayName: 'No account id' },
      'not a user',
      ...Array.from({ length: 12 }, (_, i) => person(10 + i)),
      person(10),
    ];
    const out = (await call('searchUsers', { query: 'person' })) as { accountId: string }[];
    expect(out.map((u) => u.accountId)).toEqual(['acc-10', 'acc-11', 'acc-12', 'acc-13', 'acc-14', 'acc-15', 'acc-16', 'acc-17']);
  });

  it('asks Jira nothing for a blank search, and cuts a pasted paragraph down to a name', async () => {
    expect(await call('searchUsers', { query: '   ' })).toEqual([]);
    expect(await call('searchUsers', {})).toEqual([]);
    expect(p.userCalls.some((c) => c.path.startsWith('/rest/api/3/user/search'))).toBe(false);
    await call('searchUsers', { query: 'x'.repeat(500) });
    expect(p.userCalls.at(-1)!.path).toBe(`/rest/api/3/user/search?query=${'x'.repeat(60)}&maxResults=20`);
  });

  it('turns a Jira failure into the one plain sentence, never the status', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    p.searchStatus = 403;
    await expect(call('searchUsers', { query: 'dana' })).rejects.toThrow(GENERIC_FAILURE);
    expect(spy).toHaveBeenCalled();
  });

  it('clearSetup deletes every Setup key', async () => {
    await call('saveSetup', SETUP);
    expect(SETUP_KEYS).toEqual(['st:setup']);
    await clearSetup();
    expect(p.store.has('st:setup')).toBe(false);
  });

  it('starts the index, sample and unseed jobs', async () => {
    kitFake.defineJob('st.index', []);
    kitFake.defineJob('st.seed', []);
    kitFake.defineJob('st.unseed', []);
    await expect(call('reindex')).rejects.toThrow(/Setup/);
    await call('saveSetup', SETUP);
    const index = (await call('reindex')) as { jobId: string };
    expect(kitFake.jobs.get(index.jobId)).toMatchObject({ type: 'st.index', payload: { spaces: ['NWSEC'], projectKey: 'SEC' } });
    expect(kitFake.jobs.get(((await call('loadSample')) as { jobId: string }).jobId)?.type).toBe('st.seed');
    expect(kitFake.jobs.get(((await call('removeSample')) as { jobId: string }).jobId)?.type).toBe('st.unseed');
  });

  it('loading the sample fills an empty Setup with the sample space and projects', async () => {
    kitFake.defineJob('st.seed', []);
    await call('loadSample');
    expect(await call('getSetup')).toMatchObject({ spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: 'DEAL' });
  });

  it('loading the sample reads the clicker as the user and hands them to the job, which cannot call as the user', async () => {
    kitFake.defineJob('st.seed', []);
    p.route('jira', { match: '/rest/api/3/myself', reply: { accountId: 'acc-1', timeZone: 'Europe/Berlin' } });
    const { jobId } = (await call('loadSample')) as { jobId: string };
    expect(kitFake.jobs.get(jobId)?.payload).toEqual({ accountId: 'acc-1', timeZone: 'Europe/Berlin' });
    expect(p.calls.find((c) => c.path === '/rest/api/3/myself')?.opts.asUser).toBe(true);
  });

  it('loading the sample falls back to the resolver account and UTC when the user read fails', async () => {
    kitFake.defineJob('st.seed', []);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { jobId } = (await call('loadSample', {}, 'acc-7')) as { jobId: string };
    expect(kitFake.jobs.get(jobId)?.payload).toEqual({ accountId: 'acc-7', timeZone: 'UTC' });
    warn.mockRestore();
  });

  it('reports sampleLoaded from the sample review ids', async () => {
    await repo.ensureReview({ id: 'st-sample-review-globex', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-12-01T10:00:00.000Z' });
    expect(await call('getSetup')).toMatchObject({ sampleLoaded: true });
  });

  it('getUsage reports the cap and the next reset', async () => {
    expect(await call('getUsage')).toMatchObject({ tokensUsedToday: 0, tokensPerDay: 1_300_000, resetsAt: '2026-12-11T00:00:00.000Z' });
  });
});

describe('getPanel states', () => {
  const panel = async (): Promise<PanelData> => (await call('getPanel', { issueKey: 'DEAL-1' })) as PanelData;

  it('not set up', async () => {
    expect(await panel()).toMatchObject({ setupDone: false, review: null, counts: null, jobId: null, sent: null, alerts: [], sample: false });
  });

  it('set up, no questionnaire yet', async () => {
    await call('saveSetup', SETUP);
    expect(await panel()).toMatchObject({ setupDone: true, review: null, counts: null });
  });

  it('drafting: the job id, no counts', async () => {
    await call('saveSetup', SETUP);
    await seedReview();
    p.store.set('st:draft:r1', { importId: 'i', attempt: 0, jobId: 'job-9' });
    kitFake.jobs.set('job-9', { id: 'job-9', type: DRAFT_JOB, payload: {}, state: undefined, status: { status: 'running', step: 1, total: 60, message: '' } });
    expect(await panel()).toMatchObject({ review: { id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' }, counts: null, jobId: 'job-9' });
  });

  it('a deleted draft job (kit "not found") reads as no job: counts, no retry', async () => {
    await call('saveSetup', SETUP);
    await seedReview();
    p.store.set('st:draft:r1', { importId: 'i', attempt: 0, jobId: 'job-gone' });
    kitFake.jobs.set('job-gone', { id: 'job-gone', type: DRAFT_JOB, payload: {}, state: undefined, status: { status: 'failed', step: 0, total: 0, message: JOB_NOT_FOUND_MESSAGE } });
    const d = await panel();
    expect(d.jobId).toBeNull();
    expect(d.counts).toEqual({ supported: 1, policy_only: 0, no_evidence: 2 });
  });

  it('a draft job that really failed keeps its id for the retry', async () => {
    await call('saveSetup', SETUP);
    await seedReview();
    p.store.set('st:draft:r1', { importId: 'i', attempt: 0, jobId: 'job-bad' });
    kitFake.jobs.set('job-bad', { id: 'job-bad', type: DRAFT_JOB, payload: {}, state: undefined, status: { status: 'failed', step: 2, total: 60, message: 'Something went wrong.' } });
    expect(await panel()).toMatchObject({ counts: null, jobId: 'job-bad' });
  });

  it('drafted: counts and who to ask', async () => {
    await call('saveSetup', SETUP);
    await seedReview();
    const d = await panel();
    expect(d.jobId).toBeNull();
    expect(d.counts).toEqual({ supported: 1, policy_only: 0, no_evidence: 2 });
    // "encryption" matches the second question (Sam); the bug bounty question falls back to the project lead.
    expect(d.askExperts).toEqual(expect.arrayContaining([{ name: 'Sam Security', topic: 'encryption', count: 1 }, { name: 'Priya Lead', topic: null, count: 1 }]));
    expect(d.sent).toBeNull();
  });

  it('sent: a ledger row with chips set from the source type', async () => {
    await call('saveSetup', SETUP);
    await seedReview({ sent: true });
    const d = await panel();
    expect(d.sent).toMatchObject({ exportedAt: '2026-12-02T10:00:00.000Z', count: 1 });
    const row = d.sent!.rows[0]!;
    expect(row).toMatchObject({ sentAnswerId: 'sent1', question: 'Are backups encrypted?', answer: 'Yes, backups are encrypted.', state: 'ok', verdict: null, origin: 'export', sentOn: '2026-12-02' });
    expect(row.chips.map((c) => c.label)).toEqual(['Policy: Encryption Policy › Backups', 'Done work: SEC-118 Rotate backup keys']);
    expect(row.chips[1]!.href).toBe('/browse/SEC-118');
    expect(d.alerts).toEqual([]);
    // Both checks ran as the user, in bulk: one page list read and one Jira search.
    expect(p.pageCalls).toEqual([{ path: '/wiki/api/v2/pages?id=p1&status=current&limit=100', opts: { asUser: true } }]);
  });

  // Found live on one-atlas-jjei (2026-12-05): a non-admin saw "Policy: Encryption Policy › Backups" for a page they
  // get 404 for, because the chips came from the index read as the app.
  it('sent: a cited page the viewer cannot open shows no title and no link', async () => {
    await call('saveSetup', SETUP);
    await seedReview({ sent: true });
    p.pages.clear();
    const row = (await panel()).sent!.rows[0]!;
    expect(row.chips).toEqual([
      { kind: 'policy', label: "Policy: a page you can't open", href: '' },
      { kind: 'done_work', label: 'Done work: SEC-118 Rotate backup keys', href: '/browse/SEC-118' },
    ]);
    expect(JSON.stringify(row.chips)).not.toContain('Encryption');
  });

  it('sent: a cited ticket the viewer cannot open shows no summary and no link', async () => {
    await call('saveSetup', SETUP);
    await seedReview({ sent: true });
    p.visible.delete('SEC-118');
    const row = (await panel()).sent!.rows[0]!;
    expect(row.chips).toEqual([
      { kind: 'policy', label: 'Policy: Encryption Policy › Backups', href: expect.stringContaining('pageId=p1') },
      { kind: 'done_work', label: "Done work: a ticket you can't open", href: '' },
    ]);
    expect(JSON.stringify(row.chips)).not.toMatch(/SEC-118|Rotate/);
  });

  it('sent: a failed access check hides every chip (fail closed) and logs the error', async () => {
    await call('saveSetup', SETUP);
    await seedReview({ sent: true });
    p.pageListStatus = 500;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const row = (await panel()).sent!.rows[0]!;
    expect(row.chips).toEqual([
      { kind: 'policy', label: "Policy: a page you can't open", href: '' },
      { kind: 'done_work', label: "Done work: a ticket you can't open", href: '' },
    ]);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('source access check failed'), expect.any(Error));
    err.mockRestore();
  });

  it('at risk: the alert card and the reason on the row', async () => {
    await call('saveSetup', SETUP);
    await seedChange('needs_review', 'at_risk');
    const d = await panel();
    expect(d.sent!.rows[0]).toMatchObject({ state: 'at_risk', verdict: 'needs_review', reason: 'The page now has an exception.' });
    expect(d.alerts).toEqual([{
      changeEventId: 'e1', sourceTitle: 'Encryption Policy', detectedAt: '2026-12-09T10:02:00.000Z', detectedBy: 'event', delayMs: 120000,
      affected: [{ customer: 'Globex', reviewIssueKey: 'DEAL-1', reviewDone: false, count: 1, taskKey: null }],
    }]);
  });

  it('resolved and re-sent: the new text with the old text kept, and a recorded row keeps its origin', async () => {
    await call('saveSetup', SETUP);
    await seedChange('needs_review', 'at_risk');
    await call('markResolved', { changeEventId: 'e1' });
    let d = await panel();
    expect(d.sent!.rows[0]).toMatchObject({ state: 'resolved', resolvedOn: '2026-12-10' });
    expect(d.alerts).toEqual([]);
    await repo.insertSentAnswers([{
      id: 'sent2', answerId: 'a1', reviewId: 'r1', customer: 'Globex', exportedAt: '2026-12-11T10:00:00.000Z', exportId: 'ex2',
      answerTextSent: 'Yes, except archives.', origin: 'export', sentOn: '2026-12-11', state: 'ok',
    }]);
    d = await panel();
    expect(d.sent!.count).toBe(1);
    expect(d.sent!.rows[0]).toMatchObject({ sentAnswerId: 'sent2', answer: 'Yes, except archives.', state: 'resolved', resolvedOn: '2026-12-11', oldAnswer: 'Yes, backups are encrypted.' });
  });

  it('marks sample reviews', async () => {
    await repo.ensureReview({ id: 'st-sample-review-globex', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-12-01T10:00:00.000Z' });
    expect((await panel()).sample).toBe(true);
  });
});

describe('import and draft', () => {
  beforeEach(async () => {
    await call('saveSetup', SETUP);
  });

  it('imports questions into a review named from the issue summary, once', async () => {
    const text = 'Are backups encrypted?\nDo you use MFA?\nIs there a bug bounty?';
    const out = (await call('importQuestions', { issueKey: 'DEAL-1', text, format: 'auto' })) as { reviewId: string; count: number };
    expect(out.count).toBe(3);
    expect(await repo.getReview(out.reviewId)).toMatchObject({ issueKey: 'DEAL-1', customer: 'Globex' });
    await call('importQuestions', { issueKey: 'DEAL-1', text, format: 'auto' });
    expect(await repo.listQuestions(out.reviewId)).toHaveLength(3);
    // A different paste on the same review is appended after the existing questions.
    await call('importQuestions', { issueKey: 'DEAL-1', text: 'Do you pen test?', format: 'auto' });
    const qs = await repo.listQuestions(out.reviewId);
    expect(qs.map((q) => q.ordinal)).toEqual([1, 2, 3, 4]);
  });

  it('refuses text with no questions', async () => {
    await expect(call('importQuestions', { issueKey: 'DEAL-1', text: '   \n  ', format: 'auto' })).rejects.toThrow();
  });

  it('startDraft enqueues once, returns the same job again, and restarts a failed one', async () => {
    const { reviewId } = (await call('importQuestions', { issueKey: 'DEAL-1', text: 'Are backups encrypted?', format: 'auto' })) as { reviewId: string };
    const first = (await call('startDraft', { reviewId })) as { jobId: string };
    expect(kitFake.jobs.get(first.jobId)?.type).toBe(DRAFT_JOB);
    expect(await call('startDraft', { reviewId })).toEqual(first);
    kitFake.jobs.get(first.jobId)!.status.status = 'failed';
    const retry = (await call('startDraft', { reviewId })) as { jobId: string };
    expect(retry.jobId).not.toBe(first.jobId);
    expect(await call('getJob', { jobId: retry.jobId })).toMatchObject({ status: 'queued' });
  });

  it('startDraft returns limit when today is used up, and makes no job', async () => {
    const { reviewId } = (await call('importQuestions', { issueKey: 'DEAL-1', text: 'Are backups encrypted?', format: 'auto' })) as { reviewId: string };
    kitFake.limitsInfo = { aiOn: true, usedTokens: 1_300_000, dailyLimit: 1_300_000, resetsAt: '2026-12-11T00:00:00.000Z' };
    expect(await call('startDraft', { reviewId })).toEqual({ limit: true });
    expect(kitFake.jobs.size).toBe(0);
    expect(await call('getUsage')).toMatchObject({ tokensUsedToday: 1_300_000, tokensPerDay: 1_300_000 });
  });
});

describe('grid', () => {
  beforeEach(async () => {
    await call('saveSetup', SETUP);
    await seedReview();
  });

  it('builds a row per answer with chips, removed claims and who to ask', async () => {
    const out = (await call('getGrid', { reviewId: 'r1' })) as { review: unknown; rows: { answerId: string; ordinal: number; dropped: unknown[]; chips: unknown[]; askExpert: string | null; approved: boolean; final: string }[] };
    expect(out.review).toEqual({ id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' });
    expect(out.rows.map((r) => r.answerId)).toEqual(['a1', 'a2', 'a3']);
    expect(out.rows[0]).toMatchObject({ ordinal: 1, chips: expect.any(Array), askExpert: null, approved: false, dropped: [{ text: 'Keys rotate hourly.', reason: 'Removed: the cited text does not say this.' }] });
    expect(out.rows[0]!.chips).toHaveLength(2);
    expect(out.rows[1]!.askExpert).toBe('Sam Security');
    expect(out.rows[2]!.askExpert).toBe('Priya Lead');
  });

  it('hides the sources the viewer cannot open, keeping their kind', async () => {
    p.pages.clear();
    p.visible.delete('SEC-118');
    const out = (await call('getGrid', { reviewId: 'r1' })) as { rows: { chips: { kind: string; label: string; href: string }[] }[] };
    expect(out.rows[0]!.chips).toEqual([
      { kind: 'policy', label: "Policy: a page you can't open", href: '' },
      { kind: 'done_work', label: "Done work: a ticket you can't open", href: '' },
    ]);
  });

  it('leaves answers recorded through screen G out of the grid and the review counts', async () => {
    await repo.insertQuestions([{ id: 'q4', reviewId: 'r1', ordinal: 4, text: 'Recorded question?', rawRow: null }]);
    await repo.upsertAnswer({ id: 'a4', questionId: 'q4', draftText: null, finalText: 'Sent from a sheet.', status: 'supported',
      approvedBy: 'acc-1', approvedAt: '2026-11-20T10:00:00.000Z', origin: 'recorded', expertTaskKey: null });
    const grid = (await call('getGrid', { reviewId: 'r1' })) as { rows: { answerId: string }[] };
    expect(grid.rows.map((r) => r.answerId)).toEqual(['a1', 'a2', 'a3']);
    const reviews = (await call('listReviews')) as { id: string; counts: unknown }[];
    expect(reviews.find((r) => r.id === 'r1')?.counts).toEqual({ supported: 1, policy_only: 0, no_evidence: 2 });
  });

  it('saves an edit and approves only answers that have text, recording the person', async () => {
    await call('saveAnswer', { answerId: 'a2', finalText: 'We encrypt keys with KMS.' });
    expect(await call('approve', { answerIds: ['a1', 'a2', 'a3'] }, 'acc-77')).toEqual({ approved: 2 });
    expect(await repo.getAnswer('a2')).toMatchObject({ finalText: 'We encrypt keys with KMS.', approvedBy: 'acc-77' });
    expect((await repo.getAnswer('a3'))?.approvedAt).toBeNull();
    await expect(call('approve', { answerIds: ['missing'] })).rejects.toThrow();
  });

  it('exports the approved answers and records them as sent', async () => {
    await call('approve', { answerIds: ['a1'] });
    const out = (await call('exportReview', { reviewId: 'r1', format: 'csv' })) as { fileName: string; content: string; sentCount: number };
    expect(out.sentCount).toBe(1);
    expect(out.content).toContain('Yes, backups are encrypted.');
    expect(await repo.listSentForReview('r1')).toHaveLength(1);
  });

  it('lists reviews with counts, status and the last export', async () => {
    await repo.ensureReview({ id: 'r2', issueKey: 'DEAL-2', customer: 'Initech', createdAt: '2026-11-01T10:00:00.000Z' });
    await repo.insertSentAnswers([{
      id: 'sent1', answerId: 'a1', reviewId: 'r1', customer: 'Globex', exportedAt: '2026-12-02T10:00:00.000Z', exportId: 'ex1',
      answerTextSent: 'Yes.', origin: 'export', sentOn: '2026-12-02', state: 'at_risk',
    }]);
    const out = (await call('listReviews')) as { id: string; counts: unknown; sentCount: number; atRisk: number; issueStatus: string; lastExportedAt: string | null }[];
    expect(out.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(out[0]).toMatchObject({ counts: { supported: 1, policy_only: 0, no_evidence: 2 }, sentCount: 1, atRisk: 1, issueStatus: 'In Progress', lastExportedAt: '2026-12-02T10:00:00.000Z' });
    expect(out[1]).toMatchObject({ issueStatus: 'Done', sentCount: 0, lastExportedAt: null });
  });
});

describe('changes', () => {
  it('lists an at-risk change with its impact rows, and keeps wording-only apart', async () => {
    await seedChange('needs_review', 'at_risk');
    const risk = (await call('listChanges', { list: 'at_risk' })) as { changeEventId: string; sourceKind: string; delayMs: number; impacts: { impactId: string; customer: string; question: string; verdict: string; suggested: string | null; taskKey: string | null }[] }[];
    expect(risk).toHaveLength(1);
    expect(risk[0]).toMatchObject({ changeEventId: 'e1', sourceKind: 'page', delayMs: 120000 });
    expect(risk[0]!.impacts[0]).toMatchObject({ impactId: 'i1', customer: 'Globex', question: 'Are backups encrypted?', verdict: 'needs_review', suggested: 'Yes, except archives.', taskKey: null });
    expect(await call('listChanges', { list: 'wording_only' })).toEqual([]);
  });

  it('shows a wording-only change in its own list, not in at risk', async () => {
    await seedChange('wording_only', 'ok');
    expect(await call('listChanges', { list: 'at_risk' })).toEqual([]);
    const cards = (await call('listChanges', { list: 'wording_only' })) as { impacts: { reason: string }[] }[];
    expect(cards).toHaveLength(1);
    expect(cards[0]!.impacts[0]!.reason).toBe('The page now has an exception.');
  });

  it('gets the diff with the changed sections and a link', async () => {
    await seedChange('needs_review', 'at_risk');
    p.route('confluence', { match: /\/wiki\/api\/v2\/pages\/p1/, reply: { id: 'p1' } });
    const diff = (await call('getDiff', { changeEventId: 'e1' })) as { sourceTitle: string; href: string; changes: { kind: string }[] };
    expect(diff.href).toBe('/wiki/pages/viewpage.action?pageId=p1');
    expect(diff.changes).toHaveLength(1);
    expect(diff.changes[0]!.kind).toBe('edited');
    await expect(call('getDiff', { changeEventId: 'nope' })).rejects.toThrow();
  });

  it('reopens a wording-only impact: Needs review, at risk, one task, no model call', async () => {
    await seedChange('wording_only', 'ok');
    expect(await call('reopenImpact', { impactId: 'i1' }, 'acc-5')).toEqual({ taskKey: 'DEAL-9' });
    expect(await repo.getImpact('i1')).toMatchObject({ verdict: 'needs_review', jiraTaskKey: 'DEAL-9', reopenedBy: 'acc-5' });
    expect((await repo.getImpact('i1'))?.reason).toMatch(/^Reopened after it was checked as wording only\./);
    expect((await repo.getSentAnswers(['sent1']))[0]!.state).toBe('at_risk');
    expect(vi.mocked(createFollowups)).toHaveBeenCalledWith('e1', 'Encryption Policy', [{ reviewId: 'r1', reviewIssueKey: 'DEAL-1', customer: 'Globex', impactIds: ['i1'] }]);
    expect(kitFake.llmCalls).toHaveLength(0);
    // Asking again returns the same task and makes no second one.
    expect(await call('reopenImpact', { impactId: 'i1' })).toEqual({ taskKey: 'DEAL-9' });
    expect(vi.mocked(createFollowups)).toHaveBeenCalledTimes(1);
    const risk = (await call('listChanges', { list: 'at_risk' })) as { impacts: { taskKey: string | null }[] }[];
    expect(risk[0]!.impacts[0]!.taskKey).toBe('DEAL-9');
  });

  /** A second open change, on ticket SEC-118, newer than the page change e1. */
  async function seedTicketChange(): Promise<void> {
    await repo.insertChangeEvent({
      id: 'e2', sourceKind: 'ticket', sourceRef: 'SEC-118', sourceVersion: 'In Progress', detectedBy: 'sweep',
      changedSections: [{ anchor: 'status', heading: 'Status', kind: 'edited', oldText: 'Done', newText: 'In Progress' }],
      sourceChangedAt: '2026-12-09T11:00:00.000Z', detectedAt: '2026-12-09T11:05:00.000Z', delayMs: 300000,
    });
    await repo.insertImpacts([{
      id: 'i2', changeEventId: 'e2', sentAnswerId: 'sent1', verdict: 'needs_review', reason: 'The ticket was reopened.', ruleUpgraded: false,
      suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null,
    }]);
  }
  /** The change titles on the Changes tab (at risk) and on the panel's alert cards, newest first. */
  async function changeTitles(): Promise<{ changes: string[]; alerts: string[] }> {
    await call('saveSetup', SETUP);
    const changes = (await call('listChanges', { list: 'at_risk' })) as { sourceTitle: string }[];
    const panelData = (await call('getPanel', { issueKey: 'DEAL-1' })) as PanelData;
    return { changes: changes.map((c) => c.sourceTitle), alerts: (panelData.alerts ?? []).map((a) => a.sourceTitle) };
  }

  it('titles: a source the viewer can open keeps its title, checked as the user', async () => {
    await seedChange('needs_review', 'at_risk');
    await seedTicketChange();
    const titles = await changeTitles();
    expect(titles.changes).toEqual(['SEC-118 Rotate backup keys', 'Encryption Policy']);
    expect(titles.alerts).toEqual(['SEC-118 Rotate backup keys', 'Encryption Policy']);
    // The Changes tab alone makes one page list read as the user (the panel's chips make their own).
    const before = p.pageCalls.length;
    await call('listChanges', { list: 'at_risk' });
    expect(p.pageCalls.slice(before)).toEqual([{ path: '/wiki/api/v2/pages?id=p1&status=current&limit=100', opts: { asUser: true } }]);
  });

  it('titles: a page the viewer cannot open shows the neutral words, never its title', async () => {
    await seedChange('needs_review', 'at_risk');
    await seedTicketChange();
    p.pages = new Set();
    const titles = await changeTitles();
    expect(titles.changes).toEqual(['SEC-118 Rotate backup keys', "A page you can't open"]);
    expect(titles.alerts).toEqual(['SEC-118 Rotate backup keys', "A page you can't open"]);
    expect(JSON.stringify(titles)).not.toMatch(/Encryption Policy/);
  });

  it('titles: a ticket the viewer cannot open shows the neutral words, never its key or summary', async () => {
    await seedChange('needs_review', 'at_risk');
    await seedTicketChange();
    p.visible = new Set(['DEAL-1', 'DEAL-2']);
    const titles = await changeTitles();
    expect(titles.changes).toEqual(["A ticket you can't open", 'Encryption Policy']);
    expect(titles.alerts).toEqual(["A ticket you can't open", 'Encryption Policy']);
    expect(JSON.stringify(titles)).not.toMatch(/SEC-118|Rotate/);
  });

  it('titles: a failed access check hides every title (fail closed) and logs the error', async () => {
    await seedChange('needs_review', 'at_risk');
    await seedTicketChange();
    p.pageListStatus = 500;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const titles = await changeTitles();
    expect(titles.changes).toEqual(["A ticket you can't open", "A page you can't open"]);
    expect(titles.alerts).toEqual(["A ticket you can't open", "A page you can't open"]);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('every change title is hidden'), expect.any(Error));
    err.mockRestore();
  });

  it('marks a change resolved, which clears it from at risk', async () => {
    await seedChange('no_longer_true', 'at_risk');
    expect(await call('markResolved', { changeEventId: 'e1' })).toEqual({ ok: true });
    expect((await repo.getSentAnswers(['sent1']))[0]!.state).toBe('resolved');
    expect(await call('listChanges', { list: 'at_risk' })).toEqual([]);
    expect(p.store.get('st:resolved:e1')).toBe('2026-12-10T15:00:00.000Z');
  });

  it('Check now enqueues the sweep job; the status, proof run and proof view pass through', async () => {
    kitFake.defineJob('st.sweep', []);
    const out = (await call('checkNow')) as { jobId: string };
    expect(kitFake.jobs.get(out.jobId)?.type).toBe('st.sweep');
    expect(await call('getSweepStatus')).toEqual({ lastAt: '2026-12-10T14:00:00.000Z', pagesChecked: 12, ticketsChecked: 30 });
    expect(await call('startProofRun')).toEqual({ jobId: 'job-proof' });
    vi.mocked(startProofRun).mockResolvedValue({ refused: 'daily_limit' });
    expect(await call('startProofRun')).toEqual({ refused: 'daily_limit' });
    // Forge delivers a bare null as {} (cg26-build), so "no run yet" travels inside the kit envelope.
    expect(await raw('getProofRun')).toEqual({ __kitResult: 1, value: null });
    expect(await call('getProofRun')).toBeNull();
  });

  it('after a reload, resumeJob finds only the caller\'s own running job, never one named in the payload', async () => {
    kitFake.defineJob('st.sweep', []);
    kitFake.defineJob('st.seed', []);
    expect(await call('resumeJob', { page: 'changes' })).toBeNull();
    const mine = (await call('checkNow')) as { jobId: string };
    expect(await call('resumeJob', { page: 'changes' })).toEqual({ jobId: mine.jobId, startedBy: 'checkNow' });
    // Another person sees nothing, even naming the owner in the payload: the owner comes from the context.
    expect(await call('resumeJob', { page: 'changes', owner: 'acc-1', accountId: 'acc-1' }, 'acc-2')).toBeNull();
    // Setup says which button started the job, so the progress shows in that section.
    const seed = await kitFake.enqueue('st.seed', {}, 'seed:1', { owner: 'acc-1' });
    expect(await call('resumeJob', { page: 'setup' })).toEqual({ jobId: seed.jobId, startedBy: 'loadSample' });
    // A finished job is not picked back up; an unknown page or no account gives null.
    await kitFake.drain();
    expect(await call('resumeJob', { page: 'changes' })).toBeNull();
    expect(await call('resumeJob', { page: 'toString' })).toBeNull();
    expect(await call('resumeJob', { page: 'changes' }, '')).toBeNull();
  });
});
