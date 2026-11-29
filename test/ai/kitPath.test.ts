// The five AI calls through the real vendored kit (getLlm, caps, the Claude adapter and the Anthropic
// SDK), with the kit's fakes for KVS, SQL and Forge fetch. Only the HTTP reply is canned: it carries the
// recorded answer each call already replays through FakeKit in calls.test.ts, so both paths must agree.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/kvs', async () => (await import('../../src/kit/testing/kvs')).kvsModule());
vi.mock('@forge/sql', async () => (await import('../../src/kit/testing/sql')).sqlModule());
vi.mock('@forge/api', async () => (await import('../../src/kit/testing/api')).apiModule());
import { fakeApi, fakeKvs, type FakeResponse } from '../../src/kit/testing';
// Kept deep import: the kit has no public way to run code inside a job step, and the smart tier refuses outside one.
import { runInJob } from '../../src/kit/internal/context';
import { kit, setKit, type LlmResult } from '../../src/kitAdapter';
import { AI_JOB } from '../../src/config';
import { ANSWER_MAX_CHARS, JUDGE_REASON_MAX_CHARS } from '../../src/ai/schemas';
import { checkClaims, draftAnswer, judgeChange, pickSources, suggestFix } from '../../src/ai/calls';
import { installFakeKit } from '../fakes/kit';
import { draftSources, inputs, recorded } from './fixtures';

const i = inputs();
const INSTALL = 'install-kit-path';
const FAKE_KEY = 'sk-ant-test-not-a-real-key';

type Call = { job: string; tier: 'fast' | 'smart'; run: () => Promise<LlmResult<unknown>>; fixture: string };
const CALLS: Call[] = [
  { job: AI_JOB.pickSources, tier: 'fast', run: () => pickSources(i.question, i.candidates), fixture: 'happy' },
  { job: AI_JOB.draft, tier: 'fast', run: () => draftAnswer(i.question, draftSources(i)), fixture: 'happy' },
  { job: AI_JOB.check, tier: 'fast', run: () => checkClaims(i.claims, draftSources(i)), fixture: 'happy' },
  { job: AI_JOB.judgeChange, tier: 'smart', run: () => judgeChange(i.judge), fixture: 'hero' },
  { job: AI_JOB.suggestFix, tier: 'fast', run: () => suggestFix(i.fix.oldAnswer, i.fix.newSourceText), fixture: 'happy' },
];

/** A Claude Messages reply whose one text block is `data` as JSON. The SDK needs a real Response. */
function claudeReply(data: unknown, model: string): FakeResponse {
  const body = {
    id: 'msg_test', type: 'message', role: 'assistant', model, stop_reason: 'end_turn', stop_details: null,
    content: [{ type: 'text', text: JSON.stringify(data) }],
    usage: { input_tokens: 900, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) as unknown as FakeResponse;
}

function answerWith(data: unknown): void {
  fakeApi.fetchHandler = async (_url, init) => {
    const sent = JSON.parse(String((init as { body?: unknown }).body)) as { model: string };
    return claudeReply(data, sent.model);
  };
}

/** What the adapter sent on fetch call `n`. */
function sentBody(n = 0): Record<string, unknown> {
  const call = fakeApi.fetchCalls[n];
  if (!call) throw new Error(`no fetch call ${n}`);
  return JSON.parse(String((call.init as { body?: unknown }).body)) as Record<string, unknown>;
}

/** The same call through FakeKit (no kit code at all), for the comparison. */
async function viaFakeKit(c: Call): Promise<LlmResult<unknown>> {
  const fake = installFakeKit();
  fake.reply(c.job, recorded(c.job, c.fixture));
  try {
    return await c.run();
  } finally {
    setKit(null);
  }
}

const inJob = <T>(fn: () => Promise<T>): Promise<T> => runInJob({ jobId: 'job-1', type: 'st.test', step: 0, attempt: 1 }, fn);

beforeEach(() => {
  setKit(null);
  fakeKvs.reset();
  fakeApi.reset();
  fakeApi.installId = INSTALL;
  vi.stubEnv('LLM_PROVIDER', 'claude');
  vi.stubEnv('ANTHROPIC_API_KEY', FAKE_KEY);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the five calls through the real kit', () => {
  it.each(CALLS.map((c) => [c.job, c] as const))('%s gives the same result as the FakeKit path', async (_job, c) => {
    const expected = await viaFakeKit(c);
    expect(expected.ok).toBe(true);
    answerWith((recorded(c.job, c.fixture) as { data: unknown }).data);
    const got = c.tier === 'smart' ? await inJob(c.run) : await c.run();
    expect(got.ok).toBe(true);
    if (got.ok && expected.ok) expect(got.data).toEqual(expected.data);
    expect(fakeApi.fetchCalls).toHaveLength(1);
    expect(String(fakeApi.fetchCalls[0].url)).toMatch(/api\.anthropic\.com\/v1\/messages$/);
    expect(sentBody().model).toBe(c.tier === 'smart' ? 'claude-sonnet-5-5' : 'claude-haiku-5-5');
    // The schemas go to the kit as they are; it passes its strict check and drops the limits Claude rejects.
    expect(JSON.stringify(sentBody())).not.toMatch(/maxItems|maxLength/);
  });

  it('an over-long reason is trimmed by the app, with no kit retry', async () => {
    answerWith({ verdict: 'needs_review', reason: 'r'.repeat(JUDGE_REASON_MAX_CHARS + 50) });
    const r = await inJob(() => judgeChange(i.judge));
    expect(r.ok && r.data.reason).toHaveLength(JUDGE_REASON_MAX_CHARS);
    expect(fakeApi.fetchCalls).toHaveLength(1);
  });

  it('an over-long answer gets the kit\'s one corrective retry, then fails as invalid output', async () => {
    answerWith({ answer: 'x'.repeat(ANSWER_MAX_CHARS + 1) });
    expect(await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).toEqual({ ok: false, reason: 'invalid_output' });
    expect(fakeApi.fetchCalls).toHaveLength(2);
  });

  it('counts the tokens against the install, which limits() then reports', async () => {
    answerWith((recorded(AI_JOB.suggestFix, 'happy') as { data: unknown }).data);
    expect((await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).ok).toBe(true);
    const limits = await kit().limits();
    expect(limits.aiOn).toBe(true);
    expect(limits.usedTokens).toBe(1020);
    expect(limits.dailyLimit).toBe(1300000);
  });
});

describe('the kit refuses before any request', () => {
  it('judgeChange outside a job step is a provider error', async () => {
    answerWith((recorded(AI_JOB.judgeChange, 'hero') as { data: unknown }).data);
    expect(await judgeChange(i.judge)).toEqual({ ok: false, reason: 'provider_error' });
    expect(fakeApi.fetchCalls).toHaveLength(0);
  });

  it('with no key the AI is off', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).toEqual({ ok: false, reason: 'ai_off' });
    expect(fakeApi.fetchCalls).toHaveLength(0);
    expect((await kit().limits()).aiOn).toBe(false);
  });

  it('past the daily cap the call is refused', async () => {
    vi.stubEnv('LLM_DAILY_TOKENS_PER_INSTALL', '100');
    expect(await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).toEqual({ ok: false, reason: 'cap_reached' });
    expect(fakeApi.fetchCalls).toHaveLength(0);
  });

  it('never puts the key in a log line', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    answerWith({ answer: 'x' });
    await suggestFix(i.fix.oldAnswer, i.fix.newSourceText);
    vi.stubEnv('LLM_DAILY_TOKENS_PER_INSTALL', '1');
    await suggestFix(i.fix.oldAnswer, i.fix.newSourceText);
    expect(lines.join('\n')).not.toContain(FAKE_KEY);
  });
});
