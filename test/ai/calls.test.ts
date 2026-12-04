import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setKit, type LlmResult } from '../../src/kitAdapter';
import { AI_JOB, MAX_OUTPUT_TOKENS, SOURCES_PER_QUESTION } from '../../src/config';
import { checkClaims, clipAtWord, draftAnswer, judgeChange, pickSources, suggestFix } from '../../src/ai/calls';
import { ANSWER_MAX_CHARS, CHECK_REASON_MAX_CHARS, CHECK_SCHEMA, DRAFT_SCHEMA, FIX_SCHEMA, JUDGE_REASON_MAX_CHARS, JUDGE_SCHEMA, PICK_SCHEMA } from '../../src/ai/schemas';
import { FakeKit, installFakeKit, type LlmReply } from '../fakes/kit';
import { draftSources, inputs, recorded } from './fixtures';

const i = inputs();
let kit: FakeKit;

beforeEach(() => {
  kit = installFakeKit();
});
afterEach(() => {
  setKit(null);
});

const ok = <T>(r: LlmResult<T>): T => {
  if (!r.ok) throw new Error(`expected ok, got ${r.reason}`);
  return r.data;
};

/** Each wrapper, called on the shared fixture inputs. */
const CALLS: { job: string; call: () => Promise<LlmResult<unknown>>; happy: LlmReply }[] = [
  { job: AI_JOB.pickSources, call: () => pickSources(i.question, i.candidates), happy: recorded(AI_JOB.pickSources, 'happy') },
  { job: AI_JOB.draft, call: () => draftAnswer(i.question, draftSources(i)), happy: recorded(AI_JOB.draft, 'happy') },
  { job: AI_JOB.check, call: () => checkClaims(i.claims, draftSources(i)), happy: recorded(AI_JOB.check, 'happy') },
  { job: AI_JOB.judgeChange, call: () => judgeChange(i.judge), happy: recorded(AI_JOB.judgeChange, 'hero') },
  { job: AI_JOB.suggestFix, call: () => suggestFix(i.fix.oldAnswer, i.fix.newSourceText), happy: recorded(AI_JOB.suggestFix, 'happy') },
];

describe('requests', () => {
  it('each call uses its job name, tier, schema and output token limit', async () => {
    for (const c of CALLS) kit.reply(c.job, c.happy);
    for (const c of CALLS) await c.call();
    expect(kit.llmCalls.map((r) => [r.job, r.tier, r.maxOutputTokens, r.schema])).toEqual([
      ['st.pickSources', 'fast', MAX_OUTPUT_TOKENS.pickSources, PICK_SCHEMA],
      ['st.draft', 'fast', MAX_OUTPUT_TOKENS.draft, DRAFT_SCHEMA],
      ['st.check', 'fast', MAX_OUTPUT_TOKENS.check, CHECK_SCHEMA],
      ['st.judgeChange', 'smart', MAX_OUTPUT_TOKENS.judgeChange, JUDGE_SCHEMA],
      ['st.suggestFix', 'fast', MAX_OUTPUT_TOKENS.suggestFix, FIX_SCHEMA],
    ]);
  });

  // The kit's strict check on these schemas runs in test/ai/kitPath.test.ts, through the real kit.
  it('the kit gets each schema as it is, with a length limit only on the answers a customer reads', async () => {
    for (const c of CALLS) kit.reply(c.job, c.happy);
    for (const c of CALLS) await c.call();
    const limited = kit.llmCalls.map((r) => JSON.stringify(r.schema).match(/max(Items|Length)/g) ?? []);
    expect(limited).toEqual([[], ['maxLength'], [], [], ['maxLength']]);
  });

  it('judgeChange sends no customer name although its input object carries one', async () => {
    kit.reply(AI_JOB.judgeChange, recorded(AI_JOB.judgeChange, 'hero'));
    await judgeChange(i.judge);
    const sent = kit.llmCalls[0].system + kit.llmCalls[0].user;
    expect(sent).not.toContain('Globex');
    expect(sent).not.toContain('Initech');
  });
});

describe('happy paths (recorded replies)', () => {
  it('pickSources maps aliases back to real ids, best first', async () => {
    kit.reply(AI_JOB.pickSources, recorded(AI_JOB.pickSources, 'happy'));
    const r = await pickSources(i.question, i.candidates);
    expect(ok(r)).toEqual({
      sourceIds: ['P:enc-backups', 'T:SEC-207', 'P:bcp-schedule'],
      terms: ['backup encryption', 'encryption at rest', 'AES-256', 'key management', 'storage encryption', 'data at rest'],
    });
    expect(r.ok && r.usage.tokensIn).toBe(100);
  });

  it('draftAnswer maps cited aliases back to real ids', async () => {
    kit.reply(AI_JOB.draft, recorded(AI_JOB.draft, 'happy'));
    const d = ok(await draftAnswer(i.question, draftSources(i)));
    expect(d.abstain).toBe(false);
    expect(d.claims).toEqual([
      { text: 'All backups are encrypted with AES-256 at rest.', citeIds: ['P:enc-backups'] },
      { text: 'Backup encryption keys are stored in the cloud key management service and rotated every 12 months.', citeIds: ['P:enc-backups'] },
      { text: 'Default AES-256 encryption was enabled on every backup storage bucket and verified with a storage audit.', citeIds: ['T:SEC-207'] },
    ]);
  });

  it('draftAnswer passes an abstain through', async () => {
    kit.reply(AI_JOB.draft, recorded(AI_JOB.draft, 'abstain'));
    expect(ok(await draftAnswer('Do you have a SOC 2 report?', draftSources(i)))).toEqual({ abstain: true, answer: '', claims: [] });
  });

  it('checkClaims maps claim aliases back to the caller ids', async () => {
    kit.reply(AI_JOB.check, recorded(AI_JOB.check, 'happy'));
    const c = ok(await checkClaims(i.claims, draftSources(i)));
    expect(c.results.map((r) => [r.claimId, r.kept])).toEqual([['cl-1', true], ['cl-2', true], ['cl-3', false]]);
  });

  it('judgeChange returns the verdict and reason', async () => {
    kit.reply(AI_JOB.judgeChange, recorded(AI_JOB.judgeChange, 'cosmetic'));
    expect(ok(await judgeChange(i.judgeCosmetic)).verdict).toBe('wording_only');
  });

  it('suggestFix returns the rewritten answer', async () => {
    kit.reply(AI_JOB.suggestFix, recorded(AI_JOB.suggestFix, 'happy'));
    expect(ok(await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).answer).toContain('except legacy archives created before 2024');
  });
});

describe('unknown ids are dropped in code', () => {
  it('pickSources drops ids it did not hand out, dedupes, accepts a real id, and caps the list', async () => {
    kit.reply(AI_JOB.pickSources, { data: { sourceIds: ['S2', 'S99', 'P:made-up', 'T:SEC-207', 'S2', 'S3', ' S1 '], terms: [' AES ', 'aes', ''] } });
    expect(ok(await pickSources(i.question, i.candidates))).toEqual({ sourceIds: ['P:bcp-schedule', 'T:SEC-207', 'P:enc-backups'], terms: ['AES'] });
    const many = Array.from({ length: 10 }, (_, n) => ({ ref: { id: `P:s${n}`, kind: 'policy' as const, title: 't', text: 'x' }, score: 1, snippet: 'x' }));
    kit.reply(AI_JOB.pickSources, { data: { sourceIds: many.map((_, n) => `S${n + 1}`), terms: [] } });
    expect(ok(await pickSources('q', many)).sourceIds).toHaveLength(SOURCES_PER_QUESTION);
  });

  it('draftAnswer drops a claim that cites any unknown id, and keeps claims citing only offered ids', async () => {
    kit.reply(AI_JOB.draft, {
      data: {
        abstain: false,
        answer: 'Yes.',
        claims: [
          { text: 'A.', citeIds: ['S1', 'S7', 'T:FAKE-1'] },
          { text: 'B.', citeIds: ['S9'] },
          { text: '  ', citeIds: ['S1'] },
          { text: 'C.', citeIds: ['S1', ' S1 ', 'P:enc-backups'] },
        ],
      },
    });
    expect(ok(await draftAnswer(i.question, draftSources(i))).claims).toEqual([{ text: 'C.', citeIds: ['P:enc-backups'] }]);
  });

  it('checkClaims drops results for unknown claim ids and keeps the first of duplicates', async () => {
    kit.reply(AI_JOB.check, {
      data: { results: [{ claimId: 'c1', kept: true, reason: 'ok' }, { claimId: 'c9', kept: true, reason: 'x' }, { claimId: 'c1', kept: false, reason: 'dup' }, { claimId: 'cl-2', kept: false, reason: 'real id' }] },
    });
    expect(ok(await checkClaims(i.claims, draftSources(i))).results).toEqual([
      { claimId: 'cl-1', kept: true, reason: 'ok' },
      { claimId: 'cl-2', kept: false, reason: 'real id' },
    ]);
  });
});

describe('cleanup in code', () => {
  it('abstain wins over claims sent with it', async () => {
    kit.reply(AI_JOB.draft, { data: { abstain: true, answer: 'Maybe.', claims: [{ text: 'A.', citeIds: ['S1'] }] } });
    expect(ok(await draftAnswer(i.question, draftSources(i)))).toEqual({ abstain: true, answer: '', claims: [] });
  });

  it('over-long reasons are clipped, not rejected', async () => {
    kit.reply(AI_JOB.check, { data: { results: [{ claimId: 'c1', kept: true, reason: 'r'.repeat(CHECK_REASON_MAX_CHARS + 50) }] } });
    expect(ok(await checkClaims(i.claims, draftSources(i))).results[0].reason).toHaveLength(CHECK_REASON_MAX_CHARS);
    kit.reply(AI_JOB.judgeChange, { data: { verdict: 'needs_review', reason: 'r'.repeat(JUDGE_REASON_MAX_CHARS + 50) } });
    expect(ok(await judgeChange(i.judge)).reason).toHaveLength(JUDGE_REASON_MAX_CHARS);
  });

  it('a clipped reason ends at a whole word with "…", never mid-word', async () => {
    // The live reason that showed "the claim is su" in the grid, extended past the cap.
    const live = "Backup and Recovery Policy says backups live in a separate cloud account with restricted access and deletion protection, which supports the claim, but it cites only that policy's text; the claim is supported by policy alone.";
    expect(live.length).toBeGreaterThan(CHECK_REASON_MAX_CHARS);
    kit.reply(AI_JOB.check, { data: { results: [{ claimId: 'c1', kept: false, reason: live }] } });
    const reason = ok(await checkClaims(i.claims, draftSources(i))).results[0].reason;
    expect(reason.length).toBeLessThanOrEqual(CHECK_REASON_MAX_CHARS);
    expect(reason).toBe("Backup and Recovery Policy says backups live in a separate cloud account with restricted access and deletion protection, which supports the claim, but it cites only that policy's text; the claim is…");
  });
});

describe('clipAtWord', () => {
  it('leaves text that fits alone, trimmed', () => {
    expect(clipAtWord('  Short reason.  ', 20)).toBe('Short reason.');
  });
  it('drops trailing punctuation before the ellipsis', () => {
    expect(clipAtWord('one two, three four', 10)).toBe('one two…');
  });
  it('cuts hard when the only space is too early to use', () => {
    expect(clipAtWord('a bcdefghijklmnop', 8)).toBe('a bcdef…');
  });
});

describe('one retry, then invalid_output', () => {
  it.each(CALLS.map((c) => [c.job, c] as const))('%s: two invalid replies give invalid_output after exactly two calls', async (_job, c) => {
    kit.replyAlways(c.job, { data: { unexpected: true } });
    expect(await c.call()).toEqual({ ok: false, reason: 'invalid_output' });
    expect(kit.llmCalls).toHaveLength(2);
  });

  it.each(CALLS.map((c) => [c.job, c] as const))('%s: an invalid reply then a valid one succeeds, with usage summed', async (_job, c) => {
    kit.reply(c.job, { data: null }).reply(c.job, c.happy);
    const r = await c.call();
    expect(r.ok).toBe(true);
    expect(r.ok && [r.usage.tokensIn, r.usage.tokensOut]).toEqual([200, 100]);
    expect(kit.llmCalls).toHaveLength(2);
  });

  it('a draft answer over the limit, or an empty suggested fix, is retried', async () => {
    kit.replyAlways(AI_JOB.draft, { data: { abstain: false, answer: 'x'.repeat(ANSWER_MAX_CHARS + 1), claims: [] } });
    expect(await draftAnswer(i.question, draftSources(i))).toEqual({ ok: false, reason: 'invalid_output' });
    kit.replyAlways(AI_JOB.suggestFix, { data: { answer: '   ' } });
    expect(await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)).toEqual({ ok: false, reason: 'invalid_output' });
    expect(kit.llmCalls).toHaveLength(4);
  });

  it('a judge verdict outside the enum is invalid', async () => {
    kit.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'fine', reason: 'r' } });
    expect(await judgeChange(i.judge)).toEqual({ ok: false, reason: 'invalid_output' });
  });
});

describe('kit failures pass through without a retry', () => {
  const reasons = ['refused', 'cap_reached', 'timeout', 'provider_error', 'ai_off', 'invalid_output'] as const;
  it.each(reasons)('%s', async (reason) => {
    for (const c of CALLS) kit.reply(c.job, { fail: reason });
    for (const c of CALLS) expect(await c.call()).toEqual({ ok: false, reason });
    expect(kit.llmCalls).toHaveLength(CALLS.length);
  });

  it('no script at all maps to ai_off', async () => {
    expect(await pickSources(i.question, i.candidates)).toEqual({ ok: false, reason: 'ai_off' });
  });
});
