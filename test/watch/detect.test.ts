// WP-12: detect on the sample data. The 24 scripted changes (seed/changes.json) with scripted judge replies
// (test/fixtures/wp12/judge-replies.json: they test the logic, not the model), plus the rules that must hold:
// one change event per change, reopen with no model call, the rule upgrade, failed calls, and the cap.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Section } from '../../src/contracts';
import { AI_JOB, JUDGE_CAP_PER_EVENT, KVS_KEY } from '../../src/config';
import * as repo from '../../src/db/repo';
import type { LlmRequest } from '../../src/kitAdapter';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { splitSections } from '../../src/index/split';
import { pageBody } from '../../src/seed/seeder';
import { createFollowups } from '../../src/tasks/followup';
import { CAP_REASON, DETECT_JOB, JUDGE_FAILED_REASON, NO_CHANGE_REASON, detect, judgeInMemory, registerDetectJob } from '../../src/watch/detect';
import { REMOVED_REASON, RULE_REASON } from '../../src/watch/rules';
import { findMismatches } from '../../src/watch/sweep';
import { installFakeKit, type FakeKit, type LlmReply } from '../fakes/kit';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { installFakePlatform, type FakePlatform } from '../fakes/platform';
import { World } from './world';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));
vi.mock('../../src/tasks/followup', () => ({ createFollowups: vi.fn(async () => ({})) }));

interface Change {
  id: string;
  kind: string;
  target: { type: 'page'; pageKey: string; anchor: string; field: 'body' | 'heading' } | { type: 'ticket'; ticketKey: string };
  edit: { oldText: string; newText: string } | { fromStatus: string; toStatus: 'Done' | 'In Progress' | 'To Do' };
  flagsSentAnswers: string[];
  expected: { verdict: string; eventExpected: boolean; ruleTriggers: boolean };
}
interface Reply { verdict: string; reason: string; }
interface Replies { default: Reply; replies: Record<string, Record<string, Reply>>; }

const read = (rel: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const CHANGES = (read('../../seed/changes.json') as { changes: Change[] }).changes;
const REPLIES = read('../fixtures/wp12/judge-replies.json') as Replies;
const ONE_HOUR = 60 * 60 * 1000;

let p: FakePlatform;
let k: FakeKit;
let world: World;

const judgeCalls = (): LlmRequest[] => k.llmCalls.filter((c) => c.job === AI_JOB.judgeChange);
const events = () => memoryTables().changeEvents;
const impacts = () => memoryTables().impacts;
const flagged = () => impacts().filter((i) => i.verdict !== 'wording_only');
const refs = (rows: { sentAnswerId: string }[]) => rows.map((r) => world.refOf(r.sentAnswerId)).sort();

/** The question id of the sent answer a judge request is about, found by its answer text. */
function questionOf(req: LlmRequest): string | null {
  for (const r of memoryTables().sentAnswers) if (req.user.includes(r.answerTextSent.slice(0, 80))) return world.refOf(r.id).split(':')[1];
  return null;
}

/** Scripted replies for one change: the fixture's entry for the judged answer, else the default. */
function script(changeId: string): (req: LlmRequest) => LlmReply {
  return (req) => {
    const q = questionOf(req);
    const reply = (q && REPLIES.replies[changeId]?.[q]) || REPLIES.default;
    return { data: { ...reply } };
  };
}

function apply(c: Change): { kind: 'page' | 'ticket'; ref: string } {
  if (c.target.type === 'page') {
    const e = c.edit as { oldText: string; newText: string };
    world.editPage(c.target.pageKey, c.target.anchor, c.target.field, e.oldText, e.newText);
    return { kind: 'page', ref: world.pageId(c.target.pageKey) };
  }
  world.setTicketStatus(c.target.ticketKey, (c.edit as { toStatus: 'Done' | 'In Progress' | 'To Do' }).toStatus);
  return { kind: 'ticket', ref: c.target.ticketKey };
}

beforeEach(async () => {
  resetMemoryRepo();
  p = installFakePlatform();
  k = installFakeKit();
  world = new World();
  world.routes(p);
  await world.load(p.now());
  vi.mocked(createFollowups).mockImplementation(async () => ({}));
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  setPlatform(null);
  setKit(null);
});

describe('the 24 scripted changes', () => {
  it('covers all 24', () => {
    expect(CHANGES).toHaveLength(24);
  });

  it.each(CHANGES.map((c) => [c.id, c] as const))('%s gives the expected verdicts', async (id, c) => {
    k.replyAlways(AI_JOB.judgeChange, script(id));
    const { kind, ref } = apply(c);
    const r = await detect(kind, ref, 'event');

    if (!c.expected.eventExpected) {
      expect(r.outcome).toBe('no_change');
      expect(events()).toHaveLength(0);
      expect(k.llmCalls).toHaveLength(0);
      return;
    }
    expect(r.outcome).toBe('recorded');
    expect(events()).toHaveLength(1);
    expect(refs(flagged())).toEqual([...c.flagsSentAnswers].sort());
    for (const i of flagged()) expect(i.verdict).toBe(c.expected.verdict);
    // Every flagged answer is at risk; nothing else is.
    const atRisk = memoryTables().sentAnswers.filter((s) => s.state === 'at_risk').map((s) => world.refOf(s.id)).sort();
    expect(atRisk).toEqual([...c.flagsSentAnswers].sort());
    expect(vi.mocked(createFollowups).mock.calls.length).toBe(c.flagsSentAnswers.length > 0 ? 1 : 0);

    if (kind === 'ticket') {
      expect(k.llmCalls).toHaveLength(0);
      for (const i of impacts()) expect(i.reason).toBe(`${ref} was reopened.`);
    } else {
      // Every sent answer citing the page was judged once, and the judge never saw a customer name.
      expect(judgeCalls()).toHaveLength(impacts().length);
      for (const call of judgeCalls()) expect(call.user).not.toMatch(/Globex|Initech/);
      expect(events()[0].delayMs).toBe(ONE_HOUR);
    }
  });
});

describe('out-of-section edits', () => {
  it('C11 judges every answer on the page but the rule only looks at the sections each one cites', async () => {
    const c = CHANGES.find((x) => x.id === 'C11')!;
    k.replyAlways(AI_JOB.judgeChange, script('C11'));
    const { ref } = apply(c);
    await detect('page', ref, 'event');
    const byRef = new Map(impacts().map((i) => [world.refOf(i.sentAnswerId), i]));
    // globex:Q01 cites Data at rest and Q02 cites Data in transit: the exceptions edit adds limiting words,
    // but not in their sections, so the model's Wording only stands.
    expect(byRef.get('globex:Q01')).toMatchObject({ verdict: 'wording_only', ruleUpgraded: false });
    expect(byRef.get('globex:Q02')).toMatchObject({ verdict: 'wording_only', ruleUpgraded: false });
    // The model saw the whole set of changed sections.
    expect(judgeCalls()[0].user).toContain('exempt from backup encryption');
  });
});

describe('the rule upgrade', () => {
  beforeEach(() => {
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'wording_only', reason: 'Same meaning.' } });
  });

  it('AES-256 to AES-128 is needs_review even when the model says wording_only', async () => {
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    await detect('page', world.pageId('encryption'), 'event');
    const q01 = impacts().find((i) => world.refOf(i.sentAnswerId) === 'globex:Q01');
    expect(q01).toMatchObject({ verdict: 'needs_review', reason: RULE_REASON, ruleUpgraded: true });
    expect(refs(flagged())).toEqual(['globex:Q01']);
  });

  it('"all" to "all except" is needs_review', async () => {
    world.editPage('encryption', 'backups', 'body', 'All backups are encrypted', 'All backups except legacy archives are encrypted');
    await detect('page', world.pageId('encryption'), 'event');
    expect(refs(flagged())).toEqual(['globex:Q04', 'globex:Q12', 'initech:Q04']);
    for (const i of flagged()) expect(i).toMatchObject({ reason: RULE_REASON, ruleUpgraded: true });
  });

  it('72 hours to 7 days is needs_review', async () => {
    world.editPage('incident-response', 'customer-notification', 'body', '72 hours', '7 days');
    await detect('page', world.pageId('incident-response'), 'event');
    expect(refs(flagged())).toEqual(['initech:Q17']);
  });

  it('a cited section that is removed is needs_review, found because citations are read before re-indexing', async () => {
    const page = world.pages.get('encryption')!.page;
    page.sections = page.sections.filter((s) => s.heading !== 'Backups');
    world.pages.get('encryption')!.version += 1;
    const r = await detect('page', world.pageId('encryption'), 'event');
    expect(r.outcome).toBe('recorded');
    expect(refs(flagged())).toEqual(['globex:Q04', 'globex:Q12', 'initech:Q04']);
    for (const i of flagged()) expect(i).toMatchObject({ verdict: 'needs_review', reason: REMOVED_REASON, ruleUpgraded: true });
    // The index is updated last: the removed section is gone now.
    expect((await repo.getSectionsByPage(world.pageId('encryption'))).map((s) => s.anchor)).not.toContain('backups');
  });

  it('a pure rewording stays wording_only and nothing is at risk', async () => {
    world.editPage('logging-monitoring', 'log-protection-and-retention', 'body', 'sent to', 'shipped to');
    await detect('page', world.pageId('logging-monitoring'), 'event');
    expect(impacts().length).toBeGreaterThan(0);
    expect(flagged()).toHaveLength(0);
    expect(createFollowups).not.toHaveBeenCalled();
  });
});

describe('failed judge calls', () => {
  it('AI off gives needs_review with a plain reason', async () => {
    k.replyAlways(AI_JOB.judgeChange, { fail: 'ai_off' });
    world.editPage('logging-monitoring', 'log-protection-and-retention', 'body', 'sent to', 'shipped to');
    await detect('page', world.pageId('logging-monitoring'), 'event');
    expect(impacts().length).toBeGreaterThan(0);
    for (const i of impacts()) expect(i).toMatchObject({ verdict: 'needs_review', reason: JUDGE_FAILED_REASON, ruleUpgraded: false });
  });

  it('invalid output (after the one retry) gives needs_review', async () => {
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'probably_fine', reason: 'x' } });
    world.editPage('incident-response', 'customer-notification', 'body', 'e-mail', 'email');
    await detect('page', world.pageId('incident-response'), 'event');
    // Both sent answers citing the page were judged; both calls failed, so both need review.
    expect(refs(flagged())).toEqual(['globex:Q16', 'initech:Q17']);
    for (const i of flagged()) expect(i.reason).toBe(JUDGE_FAILED_REASON);
    expect(judgeCalls()).toHaveLength(4); // 2 answers x (first try + one retry)
  });
});

describe('the judge cap', () => {
  it('makes at most 20 calls per event; the rest are needs_review with no call', async () => {
    // 21 more sent answers citing Encryption > Backups, on top of the five sample answers citing the page.
    const backups = (await repo.getSectionsByPage(world.pageId('encryption'))).find((s) => s.anchor === 'backups')!;
    await repo.ensureReview({ id: 'bulk', issueKey: 'DEAL-9', customer: 'Acme', createdAt: '2026-12-01T12:00:00.000Z' });
    await repo.insertQuestions(Array.from({ length: 21 }, (_, n) => ({ id: `bulk-q${n}`, reviewId: 'bulk', ordinal: n + 1, text: `Question ${n}`, rawRow: null })));
    const sent: repo.SentAnswerRow[] = [];
    for (let n = 0; n < 21; n++) {
      const answerId = `bulk-a${n}`;
      await repo.upsertAnswer({ id: answerId, questionId: `bulk-q${n}`, draftText: null, finalText: `Bulk answer ${n}.`, status: 'policy_only', approvedBy: 'x', approvedAt: '2026-12-01T12:00:00.000Z', origin: 'draft', expertTaskKey: null });
      await repo.replaceClaims(answerId, [{ id: `${answerId}-c1`, answerId, text: `Bulk answer ${n}.`, kept: true, dropReason: null }], [
        { id: `${answerId}-c1-s1`, claimId: `${answerId}-c1`, kind: 'policy', sectionId: backups.id, issueKey: null, quote: backups.text.slice(0, 200), hashAtCite: backups.hash, pageVersionAtCite: 1, statusAtCite: null },
      ]);
      sent.push({ id: `bulk-s${n}`, answerId, reviewId: 'bulk', customer: 'Acme', exportedAt: '2026-12-01T12:00:00.000Z', exportId: 'bulk-export', answerTextSent: `Bulk answer ${n}.`, origin: 'export', sentOn: '2026-12-01', state: 'ok' });
    }
    await repo.insertSentAnswers(sent);
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'no_longer_true', reason: 'Backups are no longer all encrypted.' } });

    world.editPage('encryption', 'backups', 'body', 'All backups are encrypted with AES-256 before they leave the production network.', 'Backups are encrypted, except legacy archives created before 2024.');
    await detect('page', world.pageId('encryption'), 'event');

    expect(judgeCalls()).toHaveLength(JUDGE_CAP_PER_EVENT);
    const capped = impacts().filter((i) => i.reason === CAP_REASON);
    expect(impacts()).toHaveLength(26);
    expect(capped).toHaveLength(26 - JUDGE_CAP_PER_EVENT);
    for (const i of capped) expect(i.verdict).toBe('needs_review');
    expect(p.store.get(KVS_KEY.judgeCount(events()[0].id))).toBe(JUDGE_CAP_PER_EVENT);
  });
});

describe('ticket changes', () => {
  it('a reopen gives needs_review with 0 model calls', async () => {
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'wording_only', reason: 'x' } });
    world.setTicketStatus('SEC-412', 'In Progress');
    const r = await detect('ticket', 'SEC-412', 'event');
    expect(r).toMatchObject({ outcome: 'recorded', impacts: 2 });
    expect(k.llmCalls).toHaveLength(0);
    for (const i of impacts()) expect(i).toMatchObject({ verdict: 'needs_review', reason: 'SEC-412 was reopened.', ruleUpgraded: false });
    expect((await repo.getTickets(['SEC-412']))[0].statusCategory).toBe('indeterminate');
  });

  it('a ticket moving to Done creates nothing but updates the index', async () => {
    const open = [...world.tickets.values()].find((t) => t.statusCategory !== 'done')!;
    world.setTicketStatus(open.issueKey, 'Done');
    const r = await detect('ticket', open.issueKey, 'sweep');
    expect(r.outcome).toBe('no_change');
    expect(events()).toHaveLength(0);
    expect((await repo.getTickets([open.issueKey]))[0].statusCategory).toBe('done');
  });

  it('a reopened ticket that no sent answer cites is not_cited', async () => {
    const cited = new Set(memoryTables().citations.map((c) => c.issueKey));
    const lonely = [...world.tickets.values()].find((t) => t.statusCategory === 'done' && !cited.has(t.issueKey));
    if (!lonely) return;
    world.setTicketStatus(lonely.issueKey, 'In Progress');
    expect((await detect('ticket', lonely.issueKey, 'event')).outcome).toBe('not_cited');
    expect(events()).toHaveLength(0);
  });
});

describe('one change, found twice', () => {
  const editC02 = () => world.editPage('encryption', 'data-at-rest', 'body', 'AES-256 using keys', 'AES-128 using keys');

  beforeEach(() => {
    k.replyAlways(AI_JOB.judgeChange, script('C02'));
  });

  it('event then sweep: the sweep sees nothing left to do', async () => {
    editC02();
    await detect('page', world.pageId('encryption'), 'event');
    expect(await findMismatches('sweep')).toEqual([]);
    expect((await detect('page', world.pageId('encryption'), 'sweep')).outcome).toBe('no_change');
    expect(events()).toHaveLength(1);
    expect(events()[0].detectedBy).toBe('event');
  });

  it('event and sweep at the same time give 1 change event and one impact per answer', async () => {
    editC02();
    const [a, b] = await Promise.all([detect('page', world.pageId('encryption'), 'event'), detect('page', world.pageId('encryption'), 'sweep')]);
    expect(events()).toHaveLength(1);
    expect(a.changeEventId).toBe(b.changeEventId);
    const ids = impacts().map((i) => i.sentAnswerId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(refs(flagged())).toEqual(['globex:Q01']);
  });

  it('a second run over the same old index is a duplicate and calls the model no more', async () => {
    const before = await repo.getSectionsByPage(world.pageId('encryption'));
    editC02();
    await detect('page', world.pageId('encryption'), 'event');
    const calls = judgeCalls().length;
    await repo.upsertSections(before, '2026-12-01T00:00:00.000Z'); // as if the index had not been updated yet
    const r = await detect('page', world.pageId('encryption'), 'sweep');
    expect(r).toMatchObject({ outcome: 'duplicate', impacts: 0 });
    expect(judgeCalls()).toHaveLength(calls);
    expect(events()).toHaveLength(1);
  });

  it('the st.detect job keyed by the version runs once for the event and the sweep', async () => {
    registerDetectJob();
    editC02();
    const v = world.pages.get('encryption')!.version;
    const payload = { sourceKind: 'page' as const, sourceRef: world.pageId('encryption') };
    const one = await k.enqueue(DETECT_JOB, { ...payload, detectedBy: 'event' }, `detect:${payload.sourceRef}:${v}`);
    const two = await k.enqueue(DETECT_JOB, { ...payload, detectedBy: 'sweep' }, `detect:${payload.sourceRef}:${v}`);
    expect(two.jobId).toBe(one.jobId);
    await k.drain();
    expect(events()).toHaveLength(1);
  });

  it('a retried job step resumes without judging again', async () => {
    registerDetectJob();
    editC02();
    // The first follow-up call fails, so the step throws after the impacts are written; the kit retries it.
    vi.mocked(createFollowups).mockRejectedValueOnce(new Error('Jira is down'));
    const { jobId } = await k.enqueue(DETECT_JOB, { sourceKind: 'page', sourceRef: world.pageId('encryption'), detectedBy: 'event' }, 'detect:x:1');
    const run = await k.run(jobId);
    expect(run.status.status).toBe('done');
    expect(judgeCalls()).toHaveLength(impacts().length);
    expect(createFollowups).toHaveBeenCalledTimes(2);
    expect(events()).toHaveLength(1);
  });
});

describe('detect steps and edge cases', () => {
  it('passes the review, customer and at-risk impacts to the follow-up', async () => {
    k.replyAlways(AI_JOB.judgeChange, script('C02'));
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256 using keys', 'AES-128 using keys');
    await detect('page', world.pageId('encryption'), 'event');
    const [eventId, title, reviews] = vi.mocked(createFollowups).mock.calls[0];
    expect(eventId).toBe(events()[0].id);
    expect(title).toBe(world.pages.get('encryption')!.page.title);
    expect(reviews).toEqual([{ reviewId: 'st-sample-review-globex', reviewIssueKey: expect.any(String), customer: 'Globex', impactIds: flagged().map((i) => i.id) }]);
  });

  it('a page that was never indexed is not watched', async () => {
    expect(await detect('page', '999999', 'event')).toEqual({ changeEventId: null, outcome: 'not_cited', impacts: 0 });
    expect(p.calls).toHaveLength(0);
  });

  it('a page no sent answer cites is re-indexed and not recorded', async () => {
    const cited = new Set(memoryTables().citations.map((c) => c.sectionId));
    const sections = await repo.listSections();
    const uncited = [...world.pages.values()].find((lp) => !sections.some((s) => s.pageId === lp.id && cited.has(s.id)));
    if (!uncited) return;
    const s = uncited.page.sections[0];
    world.editPage(uncited.page.key, (await repo.getSectionsByPage(uncited.id)).find((x) => x.heading === s.heading)!.anchor, 'body', s.body.slice(0, 10), 'Changed. ');
    expect((await detect('page', uncited.id, 'event')).outcome).toBe('not_cited');
    expect((await repo.getSectionsByPage(uncited.id))[0].pageVersion).toBe(2);
    expect(events()).toHaveLength(0);
  });

  it('a heading-only edit updates page_version in the index and records nothing', async () => {
    world.editPage('encryption', 'data-at-rest', 'heading', 'Data at rest', 'Data At Rest');
    expect((await detect('page', world.pageId('encryption'), 'event')).outcome).toBe('no_change');
    expect((await repo.getSectionsByPage(world.pageId('encryption')))[0].pageVersion).toBe(2);
  });

  it('a job with a bad payload fails with a plain message', async () => {
    registerDetectJob();
    const { jobId } = await k.enqueue(DETECT_JOB, { sourceKind: 'blog' }, 'detect:bad');
    expect((await k.run(jobId)).status).toMatchObject({ status: 'failed' });
  });
});

describe('judgeInMemory (the proof run path)', () => {
  const encryption = () => world.pages.get('encryption')!;
  const split = (version: number): Section[] =>
    splitSections({ pageId: encryption().id, pageTitle: encryption().page.title, spaceKey: 'NWSEC', pageVersion: version, bodyStorage: pageBody(encryption().page) });
  const sent = (citedAnchors: string[]) => ({ answerTextSent: 'All backups are encrypted with AES-256.', sentOn: '2026-12-01', claims: ['All backups are encrypted with AES-256.'], citedBefore: [], citedAnchors });

  it('applies the rule to the cited sections and writes nothing', async () => {
    resetMemoryRepo();
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'wording_only', reason: 'Same meaning.' } });
    const before = split(1);
    world.editPage('encryption', 'backups', 'body', 'All backups are encrypted with AES-256', 'Backups are encrypted, except legacy archives,');
    const after = split(2);
    expect(await judgeInMemory(before, after, sent(['backups']))).toEqual({ verdict: 'needs_review', reason: RULE_REASON, ruleUpgraded: true });
    expect(await judgeInMemory(before, after, sent(['data-at-rest']))).toEqual({ verdict: 'wording_only', reason: 'Same meaning.', ruleUpgraded: false });
    expect(p.sqlCalls).toHaveLength(0);
    expect(memoryTables().changeEvents).toHaveLength(0);
    expect(memoryTables().impacts).toHaveLength(0);
    expect(p.store.size).toBe(0);
  });

  it('no change means no model call', async () => {
    expect(await judgeInMemory(split(1), split(1), sent(['backups']))).toEqual({ verdict: 'wording_only', reason: NO_CHANGE_REASON, ruleUpgraded: false });
    expect(k.llmCalls).toHaveLength(0);
  });

  it('a failed call is needs_review', async () => {
    const before = split(1);
    world.editPage('encryption', 'backups', 'body', 'AES-256', 'AES-128');
    expect(await judgeInMemory(before, split(2), sent(['backups']))).toMatchObject({ verdict: 'needs_review', reason: JUDGE_FAILED_REASON });
  });
});
