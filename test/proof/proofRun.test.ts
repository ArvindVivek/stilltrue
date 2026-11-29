import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProofView } from '../../src/contracts';
import { setKit, type EvalResult, type LlmRequest } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { AI_JOB, EVAL_SET } from '../../src/config';
import * as repo from '../../src/db/repo';
import { splitSections } from '../../src/index/split';
import { toSourceRef } from '../../src/draft/lexical';
import { loadSeedContent, pageBody, sentOnFor, SPACE_KEY } from '../../src/seed/seeder';
import { seedChanges } from '../../src/proof/baselines';
import { MESSAGE_PROOF_CAP, PROOF_JOB, PROOF_QUESTIONS, getProofView, registerProofJob, startProofRun } from '../../src/proof/proofRun';
import { FakeKit, installFakeKit, type LlmReply } from '../fakes/kit';
import { FakePlatform, installFakePlatform } from '../fakes/platform';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

const root = join(__dirname, '..', '..');
const readJson = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), 'utf8')) as T;

let kit: FakeKit;
let fp: FakePlatform;

beforeEach(() => {
  resetMemoryRepo();
  fp = installFakePlatform();
  kit = installFakeKit();
  registerProofJob();
});
afterEach(() => {
  setKit(null);
  setPlatform(null);
});

// ---- Recorded replies, answered from what each prompt shows (as in test/draft/pipeline.test.ts) ----

interface GoldClaim { text: string; cites: string[]; kept: boolean; reason?: string }
interface GoldEntry { pick: string[]; terms: string[]; draft: { abstain: boolean; claims: GoldClaim[] } }
const gold = {
  ...readJson<{ questions: Record<string, GoldEntry> }>('test', 'fixtures', 'wp07', 'gold.json').questions,
  ...readJson<{ questions: Record<string, GoldEntry> }>('test', 'fixtures', 'wp14', 'draft-overrides.json').questions,
};
const judgeReplies = readJson<{ default: string; cases: Record<string, Record<string, string>> }>('test', 'fixtures', 'wp14', 'judge-replies.json');

const questionOf = (req: LlmRequest): string => /<question>([\s\S]*?)<\/question>/.exec(req.user)?.[1] ?? '';
const aliases = (req: LlmRequest, tag: 'candidate' | 'source'): { alias: string; title: string }[] =>
  [...req.user.matchAll(new RegExp(`<${tag} id="([^"]+)" kind="[^"]+" title="([^"]*)"`, 'g'))].map((m) => ({ alias: m[1], title: m[2] }));
const claimsOf = (req: LlmRequest): { alias: string; text: string }[] =>
  [...req.user.matchAll(/<claim id="([^"]+)"[^>]*>([\s\S]*?)<\/claim>/g)].map((m) => ({ alias: m[1], text: m[2] }));

// Source titles by seed key, so the replies can cite by the alias the prompt shows for that title.
const content = loadSeedContent();
const titleByKey = new Map<string, string>();
for (const page of content.pages) {
  for (const s of splitSections({ pageId: `t-${page.key}`, pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(page) })) {
    titleByKey.set(`page:${page.key}#${s.anchor}`, toSourceRef(s).title);
  }
}
for (const t of content.tickets) titleByKey.set(`ticket:${t.key}`, `${t.key}: ${t.summary}`);
const titleOf = (key: string): string => {
  const title = titleByKey.get(key);
  if (!title) throw new Error(`fixture names an unknown source ${key}`);
  return title;
};

/** Simulated time each call takes, so the per-question draft time is a known number. */
const MS = { pick: 400, draft: 2000, check: 800 };
const tick = (ms: number): void => {
  fp.clock = new Date(fp.clock.getTime() + ms);
};

/** Errors thrown by a scripted reply (a fixture that does not fit the prompt); the job only says it failed. */
let problems: string[] = [];
/** Recorded picks the lexical step did not offer, as "question id source key". */
let notOffered: string[] = [];
const guarded = (fn: (req: LlmRequest) => LlmReply) => (req: LlmRequest): LlmReply => {
  try {
    return fn(req);
  } catch (e) {
    problems.push(e instanceof Error ? e.message : String(e));
    throw e;
  }
};

function scriptDraft(): void {
  const qidByText = new Map(PROOF_QUESTIONS.map((q) => [q.text, q.id]));
  let current: GoldEntry | null = null;
  const entryFor = (req: LlmRequest): GoldEntry => {
    const entry = gold[qidByText.get(questionOf(req)) ?? ''];
    if (!entry) throw new Error(`no recorded reply for ${questionOf(req)}`);
    return entry;
  };
  problems = [];
  notOffered = [];
  kit.replyAlways(AI_JOB.pickSources, guarded((req) => {
    tick(MS.pick);
    current = entryFor(req);
    // A model can name only the candidates it is shown; a recorded pick that the lexical step did not
    // offer is left out and listed, so the test pins it.
    const shown = aliases(req, 'candidate');
    const sourceIds: string[] = [];
    for (const key of current.pick) {
      const hit = shown.find((c) => c.title === titleOf(key));
      if (hit) sourceIds.push(hit.alias);
      else notOffered.push(`${qidByText.get(questionOf(req))} ${key}`);
    }
    return { data: { sourceIds, terms: current.terms } };
  }));
  kit.replyAlways(AI_JOB.draft, guarded((req) => {
    tick(MS.draft);
    current = entryFor(req);
    const shown = aliases(req, 'source');
    const aliasFor = (key: string): string => shown.find((s) => s.title === titleOf(key))?.alias ?? 'S99';
    const d = current.draft;
    return {
      data: {
        abstain: d.abstain, answer: d.abstain ? '' : d.claims.map((c) => c.text).join(' '),
        claims: d.claims.map((c) => ({ text: c.text, citeIds: c.cites.map(aliasFor) })),
      },
    };
  }));
  kit.replyAlways(AI_JOB.check, guarded((req) => {
    tick(MS.check);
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
  }));
}

/** Judge calls seen, as "case id/answer ref". */
let judged: string[] = [];

function scriptJudge(): void {
  judged = [];
  const squash = (s: string): string => s.replace(/\s+/g, ' ');
  // A prompt is matched to its change by the edit's new text. C19 (heading case) and C20 (spaces) are left
  // out: their new text reads the same as the old once spaces are squashed, so it is in every prompt that
  // shows that section, and they should cause no call anyway (judgeByCase pins that).
  type PageCase = ReturnType<typeof seedChanges>[number] & { edit: { oldText: string; newText: string } };
  const pageCases = (seedChanges().filter((c) => 'newText' in c.edit) as PageCase[])
    .filter((c) => c.target.type === 'page' && c.target.field === 'body' && squash(c.edit.oldText) !== squash(c.edit.newText));
  kit.replyAlways(AI_JOB.judgeChange, guarded((req) => {
    const user = squash(req.user);
    const cases = pageCases.filter((c) => user.includes(squash(c.edit.newText).trim()));
    if (cases.length !== 1) throw new Error(`judge prompt matches ${cases.length} test changes`);
    const [, sentOn, text] = /<answer sent="([^"]+)">([\s\S]*?)<\/answer>/.exec(req.user) ?? [];
    const refs = content.reviews.flatMap((r) => r.answers
      .filter((a) => a.answer === text && sentOnFor(fp.now(), r.sentDaysAgo, 'UTC') === sentOn)
      .map((a) => `${r.key}:${a.questionId}`));
    if (refs.length !== 1) throw new Error(`judge prompt matches ${refs.length} sent answers`);
    const id = cases[0].id;
    judged.push(`${id}/${refs[0]}`);
    const verdict = judgeReplies.cases[id]?.[refs[0]] ?? judgeReplies.default;
    return verdict === 'fail' ? { fail: 'provider_error' } : { data: { verdict, reason: 'Recorded reply.' } };
  }));
}

const enqueued = (): number => [...kit.jobs.values()].filter((j) => j.type === PROOF_JOB).length;
const runIdOf = (jobId: string): string | undefined => (kit.jobs.get(jobId)?.payload as { runId?: string } | undefined)?.runId;

async function addEvent(id: string, detectedBy: 'event' | 'sweep' | 'proof', delayMs: number): Promise<void> {
  await repo.insertChangeEvent({
    id, sourceKind: 'page', sourceRef: `page-${id}`, sourceVersion: '2', detectedBy, changedSections: [],
    sourceChangedAt: '2026-12-10T14:00:00.000Z', detectedAt: '2026-12-10T14:01:00.000Z', delayMs,
  });
}

interface ExpectedView {
  counts: ProofView['counts'];
  baselines: ProofView['baselines'];
  delay: ProofView['delay'];
  draftMsPerQuestion: number;
  costCents: number;
  rows: { total: number; failing: Record<string, { expected: string; got: string }>; got: Record<string, string> };
  aiCalls: { total: number; judgeByCase: Record<string, number> };
  usage: { tokensIn: number; tokensOut: number };
  notOffered: string[];
}
const expectedView = readJson<ExpectedView>('test', 'fixtures', 'wp14', 'expected-view.json');

describe('proof questions', () => {
  it('match seed/questions.tsv word for word', () => {
    const tsv = readFileSync(join(root, 'seed', 'questions.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => {
      const [id, text] = l.split('\t');
      return { id, text };
    });
    expect(PROOF_QUESTIONS).toEqual(tsv);
  });
});

describe('startProofRun', () => {
  const evalOf = (setId: string): EvalResult => ({ setId, n: 1, metrics: {}, labelsHash: 'h', promptHash: 'p', ranAt: '2026-12-10T09:00:00.000Z' });

  it('refuses with no AI call or job when the draft set has no run left today', async () => {
    kit.evals.set(EVAL_SET.draft, [evalOf(EVAL_SET.draft), evalOf(EVAL_SET.draft)]);
    expect(await kit.canRerun(EVAL_SET.change)).toBe(true);
    expect(await startProofRun()).toEqual({ refused: 'daily_limit' });
    expect(kit.llmCalls).toHaveLength(0);
    expect(enqueued()).toBe(0);
  });

  it('refuses with no AI call or job when the change set has no run left today', async () => {
    kit.evals.set(EVAL_SET.change, [evalOf(EVAL_SET.change), evalOf(EVAL_SET.change)]);
    expect(await kit.canRerun(EVAL_SET.draft)).toBe(true);
    expect(await startProofRun()).toEqual({ refused: 'daily_limit' });
    expect(kit.llmCalls).toHaveLength(0);
    expect(enqueued()).toBe(0);
  });

  it('returns limit when the daily AI cap is used up', async () => {
    Object.assign(kit, { limits: async () => ({ aiOn: true, usedTokens: 500, dailyLimit: 500, resetsAt: '2026-12-11T00:00:00.000Z' }) });
    expect(await startProofRun()).toEqual({ limit: true });
    expect(enqueued()).toBe(0);
  });

  it('returns the running job to a second click instead of starting another', async () => {
    const first = await startProofRun();
    expect(first).toEqual({ jobId: expect.any(String) });
    expect(await startProofRun()).toEqual(first);
    expect(enqueued()).toBe(1);
    expect(runIdOf((first as { jobId: string }).jobId)).toBe('proof:2026-12-10:1');
  });

  it('stops with a plain message when the AI cap is reached, and records no run', async () => {
    kit.replyAlways(AI_JOB.pickSources, { fail: 'cap_reached' });
    const r = (await startProofRun()) as { jobId: string };
    const { status } = await kit.run(r.jobId);
    expect(status.status).toBe('failed');
    expect(status.message).toBe(MESSAGE_PROOF_CAP);
    expect(kit.evals.size).toBe(0); // no eval run, so today's two runs are not spent
    expect(memoryTables().proofRuns).toHaveLength(0);
    expect(await getProofView()).toBeNull();
  });
});

describe('full proof run with recorded replies', () => {
  it('gives the hand-computed view, writes no user data, and refuses a third run', async () => {
    await addEvent('ev-1', 'event', 1000);
    await addEvent('ev-2', 'event', 3000);
    await addEvent('ev-3', 'sweep', 60000);
    await addEvent('ev-4', 'proof', 5);
    scriptDraft();
    scriptJudge();
    expect(await getProofView()).toBeNull();

    const start = await startProofRun();
    expect('jobId' in start).toBe(true);
    const { status } = await kit.run((start as { jobId: string }).jobId);
    expect(problems).toEqual([]);
    expect(status.status, status.message).toBe('done');
    expect(notOffered).toEqual(expectedView.notOffered);

    const view = (await getProofView())!;
    expect(view.counts).toEqual(expectedView.counts);
    expect(view.baselines).toEqual(expectedView.baselines);
    expect(view.delay).toEqual(expectedView.delay);
    expect(view.draftMsPerQuestion).toBe(expectedView.draftMsPerQuestion);
    expect(view.costCents).toBe(expectedView.costCents);
    // The repo keeps whole seconds (a SQL DATETIME), so the finish time drops its milliseconds.
    expect(view.ranAt).toBe(fp.now().toISOString().replace(/\.\d{3}Z$/, '.000Z'));

    expect(view.rows).toHaveLength(expectedView.rows.total);
    const failing = Object.fromEntries(view.rows.filter((r) => !r.pass).map((r) => [r.caseId, { expected: r.expected, got: r.got }]));
    expect(failing).toEqual(expectedView.rows.failing);
    for (const [caseId, got] of Object.entries(expectedView.rows.got)) expect(view.rows.find((r) => r.caseId === caseId)?.got, caseId).toBe(got);

    // Every AI call, and the judge calls per change.
    expect(kit.llmCalls).toHaveLength(expectedView.aiCalls.total);
    const perCase: Record<string, number> = {};
    for (const j of judged) perCase[j.split('/')[0]] = (perCase[j.split('/')[0]] ?? 0) + 1;
    expect(perCase).toEqual(expectedView.aiCalls.judgeByCase);

    // The receipt keeps the measured token total (the daily cap is set from it).
    const t = memoryTables();
    expect(t.proofRuns).toHaveLength(1);
    expect(t.proofRuns[0].id).toBe('proof:2026-12-10:1');
    expect((t.proofRuns[0].results as { usage: unknown }).usage).toEqual({ calls: expectedView.aiCalls.total, ...expectedView.usage, costUsd: 0 });

    // Nothing in the site's own data: no reviews, answers, sent answers, impacts or new change events.
    expect(t.reviews).toHaveLength(0);
    expect(t.answers).toHaveLength(0);
    expect(t.sentAnswers).toHaveLength(0);
    expect(t.impacts).toHaveLength(0);
    expect(t.changeEvents.map((e) => e.id)).toEqual(['ev-1', 'ev-2', 'ev-3', 'ev-4']);
    expect(kit.evals.get(EVAL_SET.draft)).toHaveLength(1);
    expect(kit.evals.get(EVAL_SET.change)).toHaveLength(1);

    // A second run the same day is allowed; a third is refused before any AI call or job.
    const second = (await startProofRun()) as { jobId: string };
    expect(runIdOf(second.jobId)).toBe('proof:2026-12-10:2');
    expect((await kit.run(second.jobId)).status.status).toBe('done');
    const calls = kit.llmCalls.length;
    const jobs = enqueued();
    expect(await startProofRun()).toEqual({ refused: 'daily_limit' });
    expect(kit.llmCalls.length).toBe(calls);
    expect(enqueued()).toBe(jobs);
    expect((await getProofView())!.counts).toEqual(expectedView.counts);
  });
});
