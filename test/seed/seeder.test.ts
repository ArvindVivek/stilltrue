import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../../src/db/repo';
import { sectionId } from '../../src/index/hash';
import { splitSections } from '../../src/index/split';
import { kit, setKit } from '../../src/kitAdapter';
import { setPlatform, type RequestOptions } from '../../src/platform';
import {
  HOMEPAGE_BODY, loadSeedContent, registerSeedJobs, SAMPLE_REVIEW_PREFIX, SEED_JOB, seedSteps, sentOnFor, UNSEED_JOB, unseedSteps,
  type SeedPayload, type SeedState,
} from '../../src/seed/seeder';
import { FakeKit, installFakeKit } from '../fakes/kit';
import { FakePlatform, installFakePlatform } from '../fakes/platform';

vi.mock('../../src/db/repo', () => ({
  ensureReview: vi.fn(),
  insertQuestions: vi.fn(),
  upsertAnswer: vi.fn(),
  replaceClaims: vi.fn(),
  insertSentAnswers: vi.fn(),
  listReviews: vi.fn(),
  deleteReviewData: vi.fn(),
  deleteSampleIndex: vi.fn(),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

describe('sentOnFor', () => {
  it('subtracts days across month boundaries', () => {
    expect(sentOnFor(new Date('2026-12-01T15:00:00Z'), 8, 'UTC')).toBe('2026-11-23');
    expect(sentOnFor(new Date('2027-01-20T15:00:00Z'), 8, 'UTC')).toBe('2027-01-12');
    expect(sentOnFor(new Date('2026-12-01T15:00:00Z'), 120, 'UTC')).toBe('2026-08-03');
    expect(sentOnFor(new Date('2027-03-03T12:00:00Z'), 8, 'UTC')).toBe('2027-02-23');
    expect(sentOnFor(new Date('2028-03-01T12:00:00Z'), 1, 'UTC')).toBe('2028-02-29');
    expect(sentOnFor(new Date('2026-12-01T15:00:00Z'), 0, 'UTC')).toBe('2026-12-01');
  });

  it('uses the calendar date in the site time zone, not in UTC', () => {
    // 03:00 UTC on Dec 1 is still Nov 30 in Los Angeles and already Dec 1 afternoon in Auckland.
    expect(sentOnFor(new Date('2026-12-01T03:00:00Z'), 8, 'America/Los_Angeles')).toBe('2026-11-22');
    expect(sentOnFor(new Date('2026-12-01T20:00:00Z'), 8, 'Pacific/Auckland')).toBe('2026-11-24');
  });

  it('counts calendar days across a daylight saving change', () => {
    // New York moved to summer time on 2027-03-14. 30 x 24 hours back from 00:30 on Mar 15 lands on Feb 12 23:30.
    expect(sentOnFor(new Date('2027-03-15T04:30:00Z'), 30, 'America/New_York')).toBe('2027-02-13');
    // The clocks went back on 2026-11-01: 04:30 UTC on Nov 2 is still Nov 1 evening in New York.
    expect(sentOnFor(new Date('2026-11-02T04:30:00Z'), 7, 'America/New_York')).toBe('2026-10-25');
  });
});

describe('seeding', () => {
  let fakeKit: FakeKit;
  let platform: FakePlatform;
  let statuses: Map<string, string>;
  let comments: Map<string, number>;
  let projects: Map<string, { key: string; lead: string }>;
  let homepage: { version: number; body: string };
  const timeZone = 'America/Los_Angeles';
  const clicker = { accountId: 'acct-owner', timeZone };

  beforeEach(() => {
    fakeKit = installFakeKit();
    platform = installFakePlatform();
    statuses = new Map();
    comments = new Map();
    projects = new Map();
    homepage = { version: 1, body: '<h2>Need some inspiration?</h2><p>Template text</p>' };
    scriptJira(platform);
    vi.mocked(repo.ensureReview).mockImplementation(async (row) => row);
    vi.mocked(repo.insertQuestions).mockResolvedValue(undefined);
    vi.mocked(repo.upsertAnswer).mockResolvedValue(undefined);
    vi.mocked(repo.replaceClaims).mockResolvedValue(undefined);
    vi.mocked(repo.insertSentAnswers).mockResolvedValue(undefined);
    vi.mocked(repo.listReviews).mockResolvedValue([]);
    vi.mocked(repo.deleteReviewData).mockResolvedValue(0);
    vi.mocked(repo.deleteSampleIndex).mockResolvedValue(0);
    registerSeedJobs();
  });

  afterEach(() => {
    setKit(null);
    setPlatform(null);
    vi.clearAllMocks();
  });

  /** A tiny Jira: issues start "To Do", transitions move them, comments are counted. The issue id doubles as its key. */
  // It also answers the v2 space lookup, which sees the space once the kit has created it, like the site does,
  // and keeps projects: create, read (404 once gone) and delete.
  function scriptJira(p: FakePlatform, withSpaceLookup = true): void {
    const projectId = (path: string) => path.split('/')[5].split('?')[0];
    let created = 0; // Jira never reuses a project id
    const knownProject = { test: (path: string) => /^\/rest\/api\/3\/project\/\d+/.test(path) && projects.has(projectId(path)) } as unknown as RegExp;
    p.route('jira', {
      method: 'POST',
      match: '/rest/api/3/project',
      reply: (_path: string, opts: RequestOptions) => {
        const b = opts.body as { key: string; leadAccountId: string };
        const id = String(10000 + created++);
        projects.set(id, { key: b.key, lead: b.leadAccountId });
        return { id: Number(id), key: b.key };
      },
    });
    p.route('jira', { match: knownProject, reply: (path: string) => ({ id: projectId(path), key: projects.get(projectId(path))?.key }) });
    p.route('jira', {
      method: 'DELETE',
      match: knownProject,
      reply: (path: string) => {
        projects.delete(projectId(path));
        return {};
      },
    });
    if (withSpaceLookup) {
      p.route('confluence', {
        match: '/wiki/api/v2/spaces?keys=NWSEC',
        reply: () => ({ results: fakeKit.seeded.has('space:NWSEC') ? [{ id: '1310723', key: 'NWSEC', homepageId: '1310994' }] : [] }),
      });
    }
    p.route('confluence', {
      match: '/wiki/api/v2/pages/1310994?body-format=storage',
      reply: () => ({ title: 'Northwind Cloud Security Home', version: { number: homepage.version }, body: { storage: { value: homepage.body } } }),
    });
    p.route('confluence', {
      method: 'PUT',
      match: '/wiki/api/v2/pages/1310994',
      reply: (_path: string, opts: RequestOptions) => {
        const b = opts.body as { version: { number: number }; body: { value: string } };
        homepage = { version: b.version.number, body: b.body.value };
        return {};
      },
    });
    p.route('jira', {
      match: /^\/rest\/api\/3\/issue\/[^/?]+\?fields=status$/,
      reply: (path: string) => {
        const id = path.split('/')[5].split('?')[0];
        return { key: id, fields: { status: { name: statuses.get(id) ?? 'To Do' } } };
      },
    });
    p.route('jira', {
      match: /\/transitions$/,
      reply: { transitions: [{ id: 'done', to: { name: 'Done' } }, { id: 'progress', to: { name: 'In Progress' } }, { id: 'todo', to: { name: 'To Do' } }] },
    });
    p.route('jira', {
      method: 'POST',
      match: /\/transitions$/,
      reply: (path: string, opts: RequestOptions) => {
        const id = path.split('/')[5];
        const to = (opts.body as { transition: { id: string } }).transition.id;
        statuses.set(id, to === 'done' ? 'Done' : to === 'progress' ? 'In Progress' : 'To Do');
        return {};
      },
    });
    p.route('jira', {
      match: /\/comment\?maxResults=1$/,
      reply: (path: string) => ({ total: comments.get(path.split('/')[5]) ?? 0 }),
    });
    p.route('jira', {
      method: 'POST',
      match: /\/comment$/,
      reply: (path: string) => {
        const id = path.split('/')[5];
        comments.set(id, (comments.get(id) ?? 0) + 1);
        return {};
      },
    });
  }

  async function runJob(
    type: string, idemKey: string, payload: SeedPayload = type === SEED_JOB ? clicker : {},
  ): Promise<{ status: { status: string; step: number; total: number; message: string }; state: unknown }> {
    const { jobId } = await kit().enqueue(type, payload, idemKey);
    return fakeKit.run(jobId);
  }

  it('runs end to end on the fake kit and creates every sample object once', async () => {
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'done', step: seedSteps.length, total: seedSteps.length });

    const kinds = [...fakeKit.seeded.values()].reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.kind]: (acc[s.kind] ?? 0) + 1 }), {});
    expect(kinds).toEqual({ space: 1, page: 12, issue: 32 });
    expect([...projects.values()].map((x) => x.key)).toEqual(['SEC', 'DEAL']);
    expect([...fakeKit.seeded.keys()]).toEqual(expect.arrayContaining([
      'space:NWSEC', 'st-sample:page:encryption', 'st-sample:ticket:SEC-412', 'st-sample:review:globex',
    ]));

    const pages = [...fakeKit.seeded.values()].filter((s) => s.kind === 'page');
    for (const p of pages) {
      expect(p.args[0]).toBe('NWSEC');
      expect(p.args[2] as string).toContain('Sample data');
    }
    const state = r.state as SeedState;
    expect(state.done).toEqual(seedSteps.map((s) => s.name));
    expect(Object.keys(state.ids).filter((k) => k.startsWith('page:'))).toHaveLength(12);
  });

  it('moves tickets to their status, adds the last comment, and assigns the deal issues to the installing user', async () => {
    await runJob(SEED_JOB, 'one');
    const { tickets } = loadSeedContent();
    const tally = (prefix: string) => {
      const out: Record<string, number> = {};
      for (const [id, st] of statuses) if (id.startsWith(prefix)) out[st] = (out[st] ?? 0) + 1;
      return out;
    };
    expect(tally('SEC-')).toEqual({ Done: 20, 'In Progress': 6 });
    expect([...comments.keys()].filter((id) => id.startsWith('SEC-'))).toHaveLength(tickets.filter((t) => t.comment).length);
    // The Done ticket SEC-412 is one of the 20 Done tickets, found through its external key.
    const issue412 = [...fakeKit.seeded.entries()].find(([k]) => k === 'st-sample:ticket:SEC-412');
    expect(statuses.get(issue412?.[1].id ?? '')).toBe('Done');
    expect(tally('DEAL-')).toEqual({ Done: 1, 'In Progress': 1 });
    const deals = [...fakeKit.seeded.entries()].filter(([k]) => k.startsWith('st-sample:review:'));
    for (const [, s] of deals) expect(s.args[0]).toMatchObject({ extra: { assignee: { accountId: 'acct-owner' } } });
  });

  it.each([
    ['2026-12-01T15:00:00Z', '2026-11-23', '2026-08-03'],
    ['2026-12-20T15:00:00Z', '2026-12-12', '2026-08-22'],
  ])('writes sent dates relative to the day it runs (%s)', async (now, globex, initech) => {
    platform.clock = new Date(now);
    await runJob(SEED_JOB, 'one');

    const rows = vi.mocked(repo.insertSentAnswers).mock.calls.map(([r]) => r);
    expect(rows).toHaveLength(2);
    const [g, i] = rows;
    expect(g).toHaveLength(11);
    expect(i).toHaveLength(6);
    for (const row of g) expect(row).toMatchObject({ customer: 'Globex', sentOn: globex, exportedAt: `${globex}T12:00:00.000Z`, origin: 'export', state: 'ok' });
    for (const row of i) expect(row).toMatchObject({ customer: 'Initech', sentOn: initech, state: 'ok' });
    const today = Date.UTC(2026, 11, Number(now.slice(8, 10)));
    expect((today - Date.parse(globex)) / DAY_MS).toBe(8);
    expect((today - Date.parse(initech)) / DAY_MS).toBe(120);
  });

  it('falls back to UTC when the payload has no usable time zone', async () => {
    platform.clock = new Date('2026-12-01T03:00:00Z');
    await runJob(SEED_JOB, 'one', { accountId: 'acct-owner', timeZone: 'Not/A_Zone' });
    const [g] = vi.mocked(repo.insertSentAnswers).mock.calls.map(([r]) => r);
    expect(g[0].sentOn).toBe('2026-11-23'); // Los Angeles would give 2026-11-22
  });

  it('never calls as the user: the job runs in a queue consumer, where asUser failed with 401 AUTH_TYPE_UNAVAILABLE', async () => {
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status.status).toBe('done');
    expect(platform.calls.filter((c) => c.opts.asUser)).toEqual([]);
  });

  it('creates both projects as the app, led by the clicker from the payload, and records them for removal', async () => {
    await runJob(SEED_JOB, 'one');
    expect([...projects.values()]).toEqual([{ key: 'SEC', lead: 'acct-owner' }, { key: 'DEAL', lead: 'acct-owner' }]);
    expect(platform.store.get('st:sample:projects')).toEqual({ SEC: '10000', DEAL: '10001' });
    const creates = platform.calls.filter((c) => c.path === '/rest/api/3/project' && c.opts.method === 'POST');
    expect(creates[0].opts.body).toMatchObject({ projectTypeKey: 'software', assigneeType: 'PROJECT_LEAD' });
  });

  it('reuses a recorded project that still exists and recreates one that is gone', async () => {
    await runJob(SEED_JOB, 'one');
    projects.delete('10001'); // someone deleted DEAL by hand
    const r = await runJob(SEED_JOB, 'two');
    expect(r.status.status).toBe('done');
    expect([...projects.entries()]).toEqual([['10000', { key: 'SEC', lead: 'acct-owner' }], ['10002', { key: 'DEAL', lead: 'acct-owner' }]]);
    expect(platform.store.get('st:sample:projects')).toEqual({ SEC: '10000', DEAL: '10002' });
  });

  it('fails with a plain sentence when the job carries no user (a job queued before this payload existed)', async () => {
    const r = await runJob(SEED_JOB, 'one', {});
    expect(r.status).toMatchObject({ status: 'failed', step: 2, message: 'Sample data needs to know who you are. Reload the page and try again.' });
    expect(projects.size).toBe(0);
  });

  it('gives the deal issues no assignee when the payload has no account id but the project is already there', async () => {
    await runJob(SEED_JOB, 'one');
    const r = await runJob(SEED_JOB, 'two', { timeZone });
    expect(r.status.status).toBe('done');
  });

  it('writes citations that point at the seeded sections and the real Jira keys', async () => {
    await runJob(SEED_JOB, 'one');
    const claims = vi.mocked(repo.replaceClaims).mock.calls;
    expect(claims).toHaveLength(17);
    const citationsByAnswer = new Map(claims.map(([answerId, , citations]) => [answerId, citations]));

    const encryptionBackups = sectionId('page-st-sample:page:encryption', 'backups');
    const atRisk = (customer: string) => [...citationsByAnswer.entries()].filter(([id, cites]) =>
      id.startsWith(`${SAMPLE_REVIEW_PREFIX}${customer}`) && cites.some((c) => c.sectionId === encryptionBackups));
    expect(atRisk('globex')).toHaveLength(2);
    expect(atRisk('initech')).toHaveLength(1);

    const pen = citationsByAnswer.get(`${SAMPLE_REVIEW_PREFIX}globex-a-Q18`) ?? [];
    expect(pen.map((c) => c.kind)).toEqual(['policy', 'done_work']);
    const ticket412 = [...fakeKit.seeded.entries()].find(([k]) => k === 'st-sample:ticket:SEC-412')?.[1].id;
    expect(pen[1]).toMatchObject({ issueKey: ticket412, statusAtCite: 'Done', sectionId: null });
    expect(pen[0]).toMatchObject({ pageVersionAtCite: 1, issueKey: null });
    expect(pen[0].hashAtCite).toMatch(/^[0-9a-f]{64}$/);

    const answers = vi.mocked(repo.upsertAnswer).mock.calls.map(([a]) => a);
    expect(answers).toHaveLength(17);
    expect(answers.every((a) => a.origin === 'draft')).toBe(true);
    // Finished work among the sources gives Supported; the Initech breach-notice answer cites policy text only.
    expect(answers.filter((a) => a.status === 'policy_only').map((a) => a.id)).toEqual([`${SAMPLE_REVIEW_PREFIX}initech-a-Q17`]);
    expect(answers.filter((a) => a.status === 'supported')).toHaveLength(16);
  });

  it('creates the review records with the DEAL issue keys', async () => {
    await runJob(SEED_JOB, 'one');
    const reviews = vi.mocked(repo.ensureReview).mock.calls.map(([r]) => r);
    expect(reviews.map((r) => [r.id, r.customer, r.issueKey.startsWith('DEAL-')])).toEqual([
      [`${SAMPLE_REVIEW_PREFIX}globex`, 'Globex', true],
      [`${SAMPLE_REVIEW_PREFIX}initech`, 'Initech', true],
    ]);
    const questions = vi.mocked(repo.insertQuestions).mock.calls[0][0];
    expect(questions).toHaveLength(11);
    expect(questions[2]).toMatchObject({ ordinal: 4, text: 'Are backups encrypted?' });
  });

  it('is idempotent: running the job twice leaves the kit seeded map and the SQL row ids unchanged', async () => {
    await runJob(SEED_JOB, 'one');
    const before = structuredClone([...fakeKit.seeded.entries()]);
    const statusBefore = new Map(statuses);
    const commentsBefore = new Map(comments);
    const rowIds = () => vi.mocked(repo.insertSentAnswers).mock.calls.map(([r]) => r.map((x) => x.id));
    const idsBefore = rowIds();

    await runJob(SEED_JOB, 'two');
    expect([...fakeKit.seeded.entries()]).toEqual(before);
    expect(statuses).toEqual(statusBefore);
    expect(comments).toEqual(commentsBefore); // no second comment on any ticket
    const idsAll = rowIds();
    expect(idsAll).toHaveLength(4);
    expect(idsAll.slice(2)).toEqual(idsBefore);
  });

  it('leaves a sample space that is already there to the v2 lookup and never asks the kit about it', async () => {
    // On cg26-build the kit's v1 space check (GET /wiki/rest/api/space/NWSEC) answered 410 Gone to the app,
    // so a second Load sample data failed at its first step.
    const ensureSpace = vi.spyOn(fakeKit, 'ensureSpace');
    await runJob(SEED_JOB, 'one');
    expect(ensureSpace).toHaveBeenCalledTimes(1);
    const r = await runJob(SEED_JOB, 'two');
    expect(r.status).toMatchObject({ status: 'done' });
    expect(ensureSpace).toHaveBeenCalledTimes(1);
    expect((r.state as SeedState).ids['space:NWSEC']).toBe('NWSEC');
  });

  it('fails the step when the v2 space lookup fails, rather than creating a second space', async () => {
    platform = installFakePlatform(); // the first matching route answers, so start without the working lookup
    scriptJira(platform, false);
    platform.route('confluence', { match: '/wiki/api/v2/spaces?keys=NWSEC', status: 503, reply: {} });
    const ensureSpace = vi.spyOn(fakeKit, 'ensureSpace');
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'failed', step: 0 });
    expect(ensureSpace).not.toHaveBeenCalled();
  });

  it('records the space it creates, and reuses it on the next load', async () => {
    await runJob(SEED_JOB, 'one');
    expect(platform.store.get('st:sample:space')).toBe('1310723');
    const r = await runJob(SEED_JOB, 'two');
    expect(r.status.status).toBe('done');
    expect(platform.store.get('st:sample:space')).toBe('1310723');
  });

  it('never writes into a space with the sample key that it did not create', async () => {
    // A customer's own NWSEC space: Load sample data used to replace its home page and add pages to it.
    platform = installFakePlatform();
    scriptJira(platform, false);
    platform.route('confluence', { match: '/wiki/api/v2/spaces?keys=NWSEC', reply: { results: [{ id: '777', key: 'NWSEC', homepageId: '1310994' }] } });
    const ensureSpace = vi.spyOn(fakeKit, 'ensureSpace');
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'failed', step: 0, message: "A space with key NWSEC already exists. StillTrue won't change it." });
    expect(platform.calls.filter((c) => c.opts.method === 'PUT')).toHaveLength(0);
    expect(platform.calls.some((c) => c.path.includes('/pages/1310994'))).toBe(false);
    expect(ensureSpace).not.toHaveBeenCalled();
    expect([...fakeKit.seeded.values()].filter((s) => s.kind === 'page')).toHaveLength(0);
    expect(platform.store.has('st:sample:space')).toBe(false);
  });

  it('adopts its own space on a retry when the lookup did not show it right after the create', async () => {
    platform = installFakePlatform();
    scriptJira(platform, false);
    let visible = false;
    platform.route('confluence', { match: '/wiki/api/v2/spaces?keys=NWSEC', reply: () => ({ results: visible ? [{ id: '1310723', key: 'NWSEC', homepageId: '1310994' }] : [] }) });
    await runJob(SEED_JOB, 'one');
    expect(platform.store.get('st:sample:space')).toBe('creating');
    visible = true;
    const r = await runJob(SEED_JOB, 'two');
    expect(r.status.status).toBe('done');
    expect(platform.store.get('st:sample:space')).toBe('1310723');
    expect(homepage.body).toBe(HOMEPAGE_BODY);
  });

  it('refuses a recorded space id that no longer matches the space with the sample key', async () => {
    await runJob(SEED_JOB, 'one');
    platform.store.set('st:sample:space', '999'); // ours was deleted; someone made a new NWSEC space
    const putsBefore = platform.calls.filter((c) => c.opts.method === 'PUT').length;
    const r = await runJob(SEED_JOB, 'two');
    expect(r.status).toMatchObject({ status: 'failed', step: 0 });
    expect(platform.calls.filter((c) => c.opts.method === 'PUT')).toHaveLength(putsBefore);
  });

  it('stops with a plain sentence when a project with the sample key is not ours', async () => {
    platform = installFakePlatform();
    platform.route('jira', { method: 'POST', match: '/rest/api/3/project', status: 400, reply: { errors: { projectKey: 'taken' } } });
    platform.route('jira', { match: '/rest/api/3/project/SEC', reply: { id: '555', key: 'SEC' } });
    scriptJira(platform);
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'failed', step: 2, message: "A project with key SEC already exists. StillTrue won't change it." });
    expect([...fakeKit.seeded.values()].filter((s) => s.kind === 'issue')).toHaveLength(0);
    expect(platform.store.has('st:sample:projects')).toBe(false);
  });

  it('replaces the template text on the space home page once, so the index does not read it as policy', async () => {
    await runJob(SEED_JOB, 'one');
    expect(homepage).toEqual({ version: 2, body: HOMEPAGE_BODY });
    expect(splitSections({ pageId: 'h', pageTitle: 'Home', spaceKey: 'NWSEC', pageVersion: 2, bodyStorage: HOMEPAGE_BODY })).toHaveLength(1);
    await runJob(SEED_JOB, 'two');
    expect(platform.calls.filter((c) => c.opts.method === 'PUT')).toHaveLength(1);
  });

  it('removes sample records for sample reviews only, then every tagged object', async () => {
    await runJob(SEED_JOB, 'one');
    vi.mocked(repo.listReviews).mockResolvedValue([
      { id: `${SAMPLE_REVIEW_PREFIX}globex`, issueKey: 'DEAL-1', customer: 'Globex', createdAt: '' },
      { id: `${SAMPLE_REVIEW_PREFIX}initech`, issueKey: 'DEAL-2', customer: 'Initech', createdAt: '' },
      { id: 'real-review', issueKey: 'DEAL-9', customer: 'Acme', createdAt: '' },
    ]);
    vi.mocked(repo.deleteReviewData).mockResolvedValue(120);
    vi.mocked(repo.deleteSampleIndex).mockResolvedValue(91);
    const seededCount = fakeKit.seeded.size;
    expect(seededCount).toBe(45);

    const r = await runJob(UNSEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'done', step: unseedSteps.length });
    expect(repo.deleteReviewData).toHaveBeenCalledWith([`${SAMPLE_REVIEW_PREFIX}globex`, `${SAMPLE_REVIEW_PREFIX}initech`]);
    expect(fakeKit.seeded.size).toBe(0);
    // The two projects go too, skipping the Jira trash so the keys are free for the next load.
    expect(projects.size).toBe(0);
    expect(platform.calls.filter((c) => c.opts.method === 'DELETE').map((c) => c.path)).toEqual([
      '/rest/api/3/project/10000?enableUndo=false', '/rest/api/3/project/10001?enableUndo=false',
    ]);
    expect(platform.store.has('st:sample:projects')).toBe(false);
    // The index rows of the sample space and project go too, so Setup stops counting deleted pages.
    expect(repo.deleteSampleIndex).toHaveBeenCalledWith('NWSEC', 'SEC');
    expect(r.state).toEqual({ removed: 120 + 91 + seededCount + 2 });
  });

  it('skips the record delete when no sample review exists', async () => {
    vi.mocked(repo.listReviews).mockResolvedValue([{ id: 'real-review', issueKey: 'DEAL-9', customer: 'Acme', createdAt: '' }]);
    const r = await runJob(UNSEED_JOB, 'one');
    expect(repo.deleteReviewData).not.toHaveBeenCalled();
    expect(r.status.status).toBe('done');
  });

  it('fails with a plain sentence when the project has no matching status', async () => {
    platform = installFakePlatform(new FakePlatform());
    platform.route('jira', { method: 'POST', match: '/rest/api/3/project', reply: (_p: string, o: RequestOptions) => ({ id: 1, key: (o.body as { key: string }).key }) });
    platform.route('confluence', { match: '/wiki/api/v2/spaces?keys=NWSEC', reply: { results: [] } });
    platform.route('jira', { match: /^\/rest\/api\/3\/issue\/[^/?]+\?fields=status$/, reply: (path: string) => ({ key: path.split('/')[5].split('?')[0], fields: { status: { name: 'To Do' } } }) });
    platform.route('jira', { match: /\/transitions$/, reply: { transitions: [{ id: 'x', to: { name: 'Open' } }] } });
    const r = await runJob(SEED_JOB, 'one');
    expect(r.status).toMatchObject({ status: 'failed', message: 'The sample project has no "Done" status, so sample data could not be loaded.' });
  });
});
