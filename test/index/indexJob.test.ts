import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import * as repo from '../../src/db/repo';
import { DETECT_JOB } from '../../src/watch/detect';
import type { ConfluencePage } from '../../src/index/confluence';
import { INDEX_JOB, indexPage, indexSteps, registerIndexJob, type IndexPayload, type IndexState } from '../../src/index/indexJob';
import { splitSections } from '../../src/index/split';
import { setKit } from '../../src/kitAdapter';
import { setPlatform, type RequestOptions } from '../../src/platform';
import { loadSeedContent, pageBody } from '../../src/seed/seeder';
import { FakeKit, installFakeKit } from '../fakes/kit';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { FakePlatform, installFakePlatform, jsonResponse } from '../fakes/platform';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

type Json = { results?: { id: string; body: { storage: { value: string } }; version: { number: number } }[]; issues?: unknown[]; [k: string]: unknown };
const fixture = (name: string): Json => JSON.parse(readFileSync(new URL(`../fixtures/wp04/${name}`, import.meta.url), 'utf8'));

// What splitSections gives over the seed pages, computed from the seed itself and not from the fixture files.
// The recorded fixture holds the same 12 pages in the Confluence v2 shape (seed/pages.json through pageBody()).
const SEED_PAGES = loadSeedContent().pages;
const EXPECTED_SECTIONS = SEED_PAGES.reduce(
  (n, p, i) => n + splitSections({ pageId: String(10001 + i), pageTitle: p.title, spaceKey: 'NWSEC', pageVersion: 1, bodyStorage: pageBody(p) }).length, 0);

let kit: FakeKit;
let enqueueSpy: MockInstance<FakeKit['enqueue']>;
let platform: FakePlatform;

/** Confluence and Jira scripted from the recorded fixtures. `pages1` and `pages2` can be swapped to model an edit. */
function world(opts: { pages1?: () => Json; pages2?: () => Json; tickets1?: () => Json } = {}): void {
  platform.route('confluence', { match: /\/spaces\?keys=/, reply: () => fixture('spaces.json') });
  platform.route('confluence', { match: /\/spaces\/98304\/pages\?.*cursor=/, reply: opts.pages2 ?? (() => fixture('pages-2.json')) });
  platform.route('confluence', { match: /\/spaces\/98304\/pages\?/, reply: opts.pages1 ?? (() => fixture('pages-1.json')) });
  const tickets1 = opts.tickets1 ?? (() => fixture('jira-search-1.json'));
  platform.route('jira', {
    method: 'POST', match: '/rest/api/3/search/jql',
    reply: (_p: string, o: RequestOptions) =>((o.body as { nextPageToken?: string }).nextPageToken ? fixture('jira-search-2.json') : tickets1()),
  });
}

/** The [payload, idemKey] of every st.detect enqueue. The detect job is defined with no steps, so it never runs here. */
function detectCalls(): unknown[][] {
  return enqueueSpy.mock.calls.filter((c) => c[0] === DETECT_JOB).map((c) => [c[1], c[2]]);
}

/** One sent answer whose single claim cites the given section (a policy citation) and the given ticket (done work). */
async function sendAnswerCiting(sectionId: string, issueKey: string): Promise<void> {
  await repo.ensureReview({ id: 'r1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-11-01T12:00:00.000Z' });
  await repo.insertQuestions([{ id: 'r1-Q01', reviewId: 'r1', ordinal: 1, text: 'Do you encrypt data?', rawRow: ['Do you encrypt data?'] }]);
  await repo.upsertAnswer({ id: 'r1-a', questionId: 'r1-Q01', draftText: 'Yes.', finalText: 'Yes.', status: 'supported', approvedBy: 'u1', approvedAt: '2026-11-01T12:00:00.000Z', origin: 'draft', expertTaskKey: null });
  await repo.replaceClaims('r1-a', [{ id: 'r1-c1', answerId: 'r1-a', text: 'Yes.', kept: true, dropReason: null }], [
    { id: 'r1-c1-s1', claimId: 'r1-c1', kind: 'policy', sectionId, issueKey: null, quote: 'TLS', hashAtCite: 'h', pageVersionAtCite: 1, statusAtCite: null },
    { id: 'r1-c1-s2', claimId: 'r1-c1', kind: 'done_work', sectionId: null, issueKey, quote: 'KMS', hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' },
  ]);
  await repo.insertSentAnswers([{ id: 'r1-s', answerId: 'r1-a', reviewId: 'r1', customer: 'Globex', exportedAt: '2026-11-01T12:00:00.000Z', exportId: 'r1-x', answerTextSent: 'Yes.', origin: 'export', sentOn: '2026-11-01', state: 'ok' }]);
}

async function runJob(payload: IndexPayload, key: string): Promise<{ status: string; message: string; state: IndexState }> {
  const { jobId } = await kit.enqueue(INDEX_JOB, payload, key);
  const r = await kit.run(jobId);
  return { status: r.status.status, message: r.status.message, state: r.state as IndexState };
}

const PAYLOAD: IndexPayload = { spaces: ['NWSEC'], projectKey: 'SEC' };

beforeEach(() => {
  resetMemoryRepo();
  kit = installFakeKit();
  platform = installFakePlatform();
  registerIndexJob();
  kit.defineJob(DETECT_JOB, []);
  enqueueSpy = vi.spyOn(kit, 'enqueue');
});

afterEach(() => {
  setKit(null);
  setPlatform(null);
});

describe('st.index job', () => {
  it('has a fixed step list: spaces, page steps, ticket steps, finish', () => {
    expect(indexSteps[0].name).toBe('spaces');
    expect(indexSteps.at(-1)!.name).toBe('finish');
    expect(new Set(indexSteps.map((s) => s.name)).size).toBe(indexSteps.length);
  });

  it('indexes the recorded 12 pages into sections and the 30 tickets', async () => {
    world();
    const r = await runJob(PAYLOAD, 'a');
    expect(r.status).toBe('done');
    expect(r.state).toMatchObject({ pages: 12, sections: EXPECTED_SECTIONS, tickets: 30, skipped: 0, spaceCursor: null, ticketCursor: 'done' });
    expect(r.state.truncated).toBeUndefined();
    // The real number: 73 seed headings plus one intro section per page (the sample-data note sits before the first heading).
    expect(EXPECTED_SECTIONS).toBe(85);
    const t = memoryTables();
    expect(t.sections).toHaveLength(85);
    expect(new Set(t.sections.map((s) => s.pageId)).size).toBe(12);
    expect(t.tickets).toHaveLength(30);
    const sec147 = t.tickets.find((x) => x.issueKey === 'SEC-147')!;
    expect(sec147).toMatchObject({ status: 'Done', statusCategory: 'done' });
    expect(t.tickets.filter((x) => x.statusCategory === 'done')).toHaveLength(20);
    // 10 pages in the first list call and 2 in the second: the cursor was followed.
    const lists = platform.calls.filter((c) => /\/pages\?/.test(c.path));
    expect(lists).toHaveLength(2);
    expect(lists[0].path).toContain('limit=10');
    expect(lists[1].path).toContain('cursor=');
    // And the Jira token: two JQL calls.
    expect(platform.calls.filter((c) => c.product === 'jira')).toHaveLength(2);
  });

  it('is idempotent: a second run gives the same rows and no duplicates', async () => {
    world();
    await runJob(PAYLOAD, 'a');
    const first = memoryTables();
    const again = await runJob(PAYLOAD, 'b');
    expect(again.status).toBe('done');
    const second = memoryTables();
    expect(second.sections).toHaveLength(first.sections.length);
    expect(second.tickets).toHaveLength(first.tickets.length);
    expect(new Set(second.sections.map((s) => s.id)).size).toBe(second.sections.length);
    expect(second.sections.map((s) => [s.id, s.hash])).toEqual(first.sections.map((s) => [s.id, s.hash]));
  });

  it('a step that fails once is retried without double counting', async () => {
    world();
    let failed = false;
    const original = platform.confluence.bind(platform);
    platform.confluence = async (path, o) => {
      if (/\/pages\?.*cursor=/.test(path) && !failed) {
        failed = true;
        return jsonResponse({}, 503);
      }
      return original(path, o);
    };
    const r = await runJob(PAYLOAD, 'a');
    expect(failed).toBe(true);
    expect(r.status).toBe('done');
    expect(r.state).toMatchObject({ pages: 12, sections: EXPECTED_SECTIONS });
    expect(memoryTables().sections).toHaveLength(EXPECTED_SECTIONS);
  });

  it('fails the job when Confluence keeps answering 5xx or 429', async () => {
    platform.route('confluence', { match: /\/spaces\?keys=/, reply: () => fixture('spaces.json') });
    platform.route('confluence', { match: /pages\?/, reply: {}, status: 429 });
    const r = await runJob({ spaces: ['NWSEC'], projectKey: null }, 'a');
    expect(r.status).toBe('failed');
    expect(memoryTables().sections).toHaveLength(0);
  });

  it('skips a space the app cannot read (403), counts it and still indexes the others', async () => {
    const spaces = fixture('spaces.json') as { results: Record<string, unknown>[] };
    const two = { ...spaces, results: [...spaces.results, { id: '55555', key: 'HR', name: 'HR' }] };
    platform.route('confluence', { match: /\/spaces\?keys=/, reply: () => two });
    platform.route('confluence', { match: /\/spaces\/55555\/pages\?/, reply: {}, status: 403 });
    platform.route('confluence', { match: /\/spaces\/98304\/pages\?.*cursor=/, reply: () => fixture('pages-2.json') });
    platform.route('confluence', { match: /\/spaces\/98304\/pages\?/, reply: () => fixture('pages-1.json') });
    const r = await runJob({ spaces: ['HR', 'NWSEC'], projectKey: null }, 'a'); // HR first: the 403 comes before the real pages
    expect(r.status).toBe('done');
    expect(r.state).toMatchObject({ pages: 12, sections: EXPECTED_SECTIONS, tickets: 0, skipped: 1 });
    expect(memoryTables().sections).toHaveLength(EXPECTED_SECTIONS);
  });

  it('counts a space key that does not exist as skipped', async () => {
    world();
    const r = await runJob({ spaces: ['NWSEC', 'GONE'], projectKey: null }, 'a');
    expect(r.status).toBe('done');
    expect(r.state.skipped).toBe(1);
    expect(r.state.pages).toBe(12);
  });

  it('skips a Jira project it cannot search and does not call Jira when no project is set', async () => {
    world();
    const none = await runJob({ spaces: ['NWSEC'], projectKey: null }, 'a');
    expect(none.state.tickets).toBe(0);
    expect(platform.calls.some((c) => c.product === 'jira')).toBe(false);
    setPlatform(null);
    platform = installFakePlatform();
    platform.route('jira', { method: 'POST', match: '/rest/api/3/search/jql', reply: {}, status: 403 });
    const hidden = await runJob({ spaces: [], projectKey: 'SEC' }, 'b');
    expect(hidden.status).toBe('done');
    expect(hidden.state).toMatchObject({ tickets: 0, skipped: 1 });
  });

  it('drops the sections of a page that is gone on the next full run, but keeps one a sent answer cites', async () => {
    // cg26-build: Remove sample data, Load sample data and Re-index showed 26 pages for a 13-page space.
    world();
    await runJob(PAYLOAD, 'a');
    const t = memoryTables();
    const lastTwo = [...new Set(t.sections.map((s) => s.pageId))].sort().slice(-2);
    const cited = t.sections.find((s) => s.pageId === lastTwo[1])!;
    await sendAnswerCiting(cited.id, 'SEC-147');
    setPlatform(null);
    platform = installFakePlatform();
    world({ pages2: () => ({ results: [], _links: {} }) }); // the two pages of the second list call were deleted
    const r = await runJob(PAYLOAD, 'b');
    expect(r.state).toMatchObject({ pages: 10, pruned: t.sections.filter((s) => lastTwo.includes(s.pageId)).length - 1 });
    const left = memoryTables().sections;
    expect(left.filter((s) => s.pageId === lastTwo[0])).toEqual([]);
    expect(left.filter((s) => s.pageId === lastTwo[1]).map((s) => s.id)).toEqual([cited.id]);
  });

  it('prunes nothing when a space could not be read: its pages may still exist', async () => {
    world();
    await runJob(PAYLOAD, 'a');
    const before = memoryTables().sections.length;
    setPlatform(null);
    platform = installFakePlatform();
    platform.route('confluence', { match: /\/spaces\?keys=/, reply: () => fixture('spaces.json') });
    platform.route('confluence', { match: /\/spaces\/98304\/pages\?/, reply: {}, status: 403 });
    const r = await runJob({ spaces: ['NWSEC'], projectKey: null }, 'b');
    expect(r.state).toMatchObject({ skipped: 1 });
    expect(r.state.pruned).toBeUndefined();
    expect(memoryTables().sections).toHaveLength(before);
  });

  it('removes the row of a section that was deleted from a page, and updates the one that was edited', async () => {
    world();
    await runJob(PAYLOAD, 'a');
    const before = memoryTables().sections.filter((s) => s.pageId === '10001');
    expect(before.map((s) => s.anchor)).toContain('backups');

    // Page 10001 now has version 4: the Backups section is gone and Data in transit is edited.
    const edited = (): Json => {
      const p1 = fixture('pages-1.json');
      const page = p1.results![0];
      page.version.number = 4;
      page.body.storage.value = page.body.storage.value
        .replace(/<h2>Backups<\/h2><p>[^<]*<\/p>/, '')
        .replace('TLS 1.2 or higher', 'TLS 1.3 or higher');
      return p1;
    };
    setPlatform(null);
    platform = installFakePlatform();
    world({ pages1: edited });
    await runJob(PAYLOAD, 'b');

    const after = memoryTables().sections.filter((s) => s.pageId === '10001');
    expect(after).toHaveLength(before.length - 1);
    expect(after.map((s) => s.anchor)).not.toContain('backups');
    expect(after.every((s) => s.pageVersion === 4)).toBe(true);
    const transit = after.find((s) => s.anchor === 'data-in-transit')!;
    expect(transit.text).toContain('TLS 1.3 or higher');
    expect(transit.hash).not.toBe(before.find((s) => s.anchor === 'data-in-transit')!.hash);
    // The other 11 pages are untouched.
    expect(memoryTables().sections).toHaveLength(EXPECTED_SECTIONS - 1);
  });

  it('with the watch on, hands a changed page and ticket that a sent answer cites to st.detect instead of overwriting them', async () => {
    vi.stubEnv('M2_ENABLED', 'true');
    try {
      world();
      await runJob(PAYLOAD, 'a');
      const transitBefore = memoryTables().sections.find((s) => s.pageId === '10001' && s.anchor === 'data-in-transit')!;
      await sendAnswerCiting(transitBefore.id, 'SEC-147');

      // Page 10001 moves to version 4 with an edit, page 10002 to version 2 (cited by nothing), and SEC-147 is reopened.
      const edited = (): Json => {
        const p1 = fixture('pages-1.json');
        p1.results![0].version.number = 4;
        p1.results![0].body.storage.value = p1.results![0].body.storage.value.replace('TLS 1.2 or higher', 'TLS 1.3 or higher');
        p1.results![1].version.number = 2;
        return p1;
      };
      const reopened = (): Json => {
        const j = fixture('jira-search-1.json');
        const issue = (j.issues as { key: string; fields: { status: { name: string; statusCategory: { key: string } }; resolutiondate: string | null } }[])
          .find((i) => i.key === 'SEC-147')!;
        issue.fields.status = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };
        issue.fields.resolutiondate = null;
        return j;
      };
      setPlatform(null);
      platform = installFakePlatform();
      world({ pages1: edited, tickets1: reopened });
      const r = await runJob(PAYLOAD, 'b');
      expect(r.status).toBe('done');

      // The cited page and ticket keep their old stored state, so detect can still compare against it.
      const t = memoryTables();
      const transit = t.sections.find((s) => s.id === transitBefore.id)!;
      expect(transit).toMatchObject({ pageVersion: 1, hash: transitBefore.hash });
      expect(transit.text).toContain('TLS 1.2 or higher');
      expect(t.tickets.find((x) => x.issueKey === 'SEC-147')).toMatchObject({ status: 'Done', statusCategory: 'done' });
      // The uncited page is re-indexed here as before.
      expect(t.sections.filter((s) => s.pageId === '10002').every((s) => s.pageVersion === 2)).toBe(true);

      // Exactly two detect jobs, keyed like the sweep so a sweep finding the same change dedupes with them.
      expect(detectCalls()).toEqual([
        [{ sourceKind: 'page', sourceRef: '10001', detectedBy: 'check_now' }, 'detect:10001:4'],
        [{ sourceKind: 'ticket', sourceRef: 'SEC-147', detectedBy: 'check_now' }, 'detect:SEC-147:done-indeterminate@2026-04-24T15:00:00.000Z'],
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('with the watch off, re-indexes a changed cited page and ticket and queues no detect', async () => {
    world();
    await runJob(PAYLOAD, 'a');
    const transitBefore = memoryTables().sections.find((s) => s.pageId === '10001' && s.anchor === 'data-in-transit')!;
    await sendAnswerCiting(transitBefore.id, 'SEC-147');
    const edited = (): Json => {
      const p1 = fixture('pages-1.json');
      p1.results![0].version.number = 4;
      return p1;
    };
    setPlatform(null);
    platform = installFakePlatform();
    world({ pages1: edited });
    await runJob(PAYLOAD, 'b');
    expect(memoryTables().sections.find((s) => s.id === transitBefore.id)!.pageVersion).toBe(4);
    expect(detectCalls()).toHaveLength(0);
  });

  it('marks the state truncated when the step caps run out before the cursors do', async () => {
    const finish = indexSteps.at(-1)!;
    const base: IndexState = { spaceIds: [], spaceCursor: null, ticketCursor: 'done', pages: 1, sections: 2, tickets: 3 };
    const run = (state: IndexState) => finish.run({ jobId: 'j', payload: PAYLOAD, state, step: 0, attempt: 1, progress: async () => undefined });
    expect((await run(base)).truncated).toBeUndefined();
    expect((await run({ ...base, spaceCursor: { index: 0, cursor: 'x' } })).truncated).toBe(true);
    expect((await run({ ...base, ticketCursor: 'tok' })).truncated).toBe(true);
    // A truncated run never prunes: the pages it did not reach still exist.
    await repo.upsertSections([{ id: 's1', pageId: 'p1', pageTitle: 'P', spaceKey: 'NWSEC', pageVersion: 1, anchor: 'a', heading: 'A', text: 't', hash: 'h' }], '2026-12-01T00:00:00.000Z');
    expect((await run({ ...base, spaceCursor: { index: 0, cursor: 'x' } })).pruned).toBeUndefined();
    expect(memoryTables().sections).toHaveLength(1);
  });
});

describe('indexPage', () => {
  const page = (body: string, version = 1): ConfluencePage => ({
    id: '42', title: 'Backup Policy', spaceKey: 'NWSEC', version, versionCreatedAt: '2026-12-01T00:00:00.000Z', bodyStorage: body,
  });
  const AT = '2026-12-10T15:00:00.000Z';

  it('stores the sections and drops the ones that no longer exist', async () => {
    expect(await indexPage(page('<h2>Scope</h2><p>All systems.</p><h2>Retention</h2><p>Thirty days.</p>'), AT)).toEqual({ sections: 2 });
    expect(memoryTables().sections.map((s) => s.anchor).sort()).toEqual(['retention', 'scope']);
    expect(await indexPage(page('<h2>Scope</h2><p>All systems.</p>', 2), AT)).toEqual({ sections: 1 });
    const rows = memoryTables().sections;
    expect(rows.map((s) => [s.anchor, s.pageVersion])).toEqual([['scope', 2]]);
  });

  it('deletes every section when the page becomes empty, and leaves other pages alone', async () => {
    await indexPage(page('<h2>Scope</h2><p>All systems.</p>'), AT);
    await indexPage({ ...page('<h2>Other</h2><p>Text.</p>'), id: '43' }, AT);
    await indexPage(page(''), AT);
    expect(memoryTables().sections.map((s) => s.pageId)).toEqual(['43']);
  });
});
