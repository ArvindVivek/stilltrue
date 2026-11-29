import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../../src/kitAdapter';
import { MAX_TERMS, SOURCES_PER_QUESTION } from '../../src/config';
import {
  ANSWER_MAX_CHARS, CHECK_REASON_MAX_CHARS, CHECK_SCHEMA, DRAFT_SCHEMA, FIX_SCHEMA, JUDGE_REASON_MAX_CHARS, JUDGE_SCHEMA, MAX_CLAIMS, PICK_SCHEMA,
  isCheckOut, isDraftOut, isFixOut, isJudgeOut, isPickOut,
} from '../../src/ai/schemas';
import { recorded } from './fixtures';

const data = (job: string, name: string): unknown => (recorded(job, name) as { data: unknown }).data;

/** Every object schema, at any depth. */
function objects(schema: JsonSchema): JsonSchema[] {
  const out: JsonSchema[] = [];
  if (schema.type === 'object') {
    out.push(schema);
    for (const p of Object.values(schema.properties as Record<string, JsonSchema>)) out.push(...objects(p));
  }
  if (schema.type === 'array') out.push(...objects(schema.items as JsonSchema));
  return out;
}

describe('schemas', () => {
  const all = { PICK_SCHEMA, DRAFT_SCHEMA, CHECK_SCHEMA, JUDGE_SCHEMA, FIX_SCHEMA };

  it.each(Object.entries(all))('%s is strict: no extra properties and every field required, at every level', (_name, schema) => {
    for (const o of objects(schema)) {
      expect(o.additionalProperties).toBe(false);
      expect([...(o.required as string[])].sort()).toEqual(Object.keys(o.properties as object).sort());
    }
  });

  // The kit retries an answer that breaks a schema limit, so only the answers carry one. The limits on what
  // calls.ts trims (id lists, claims, reasons) live in the validators; 'enforces maxLength, ...' below pins them.
  it('carries the design 2.7 limits on the answers, and none on what calls.ts trims', () => {
    const p = PICK_SCHEMA.properties as Record<string, JsonSchema>;
    expect(p.sourceIds.maxItems).toBeUndefined();
    expect(p.terms.maxItems).toBeUndefined();
    const d = DRAFT_SCHEMA.properties as Record<string, JsonSchema>;
    expect(d.answer.maxLength).toBe(ANSWER_MAX_CHARS);
    expect(d.claims.maxItems).toBeUndefined();
    const claim = (d.claims.items as JsonSchema).properties as Record<string, JsonSchema>;
    expect(claim.citeIds.minItems).toBe(1);
    const r = ((CHECK_SCHEMA.properties as Record<string, JsonSchema>).results.items as JsonSchema).properties as Record<string, JsonSchema>;
    expect(r.reason.maxLength).toBeUndefined();
    const j = JUDGE_SCHEMA.properties as Record<string, JsonSchema>;
    expect(j.verdict.enum).toEqual(['wording_only', 'needs_review', 'no_longer_true']);
    expect(j.reason.maxLength).toBeUndefined();
    expect((FIX_SCHEMA.properties as Record<string, JsonSchema>).answer.maxLength).toBe(ANSWER_MAX_CHARS);
  });
});

describe('validators accept the recorded replies', () => {
  it('accepts every fixture', () => {
    expect(isPickOut(data('st.pickSources', 'happy'))).toBe(true);
    expect(isDraftOut(data('st.draft', 'happy'))).toBe(true);
    expect(isDraftOut(data('st.draft', 'abstain'))).toBe(true);
    expect(isCheckOut(data('st.check', 'happy'))).toBe(true);
    expect(isJudgeOut(data('st.judgeChange', 'hero'))).toBe(true);
    expect(isJudgeOut(data('st.judgeChange', 'cosmetic'))).toBe(true);
    expect(isFixOut(data('st.suggestFix', 'happy'))).toBe(true);
  });
});

describe('validators are strict', () => {
  it.each([null, undefined, 'text', 42, [], {}])('reject %j', (x) => {
    expect(isPickOut(x)).toBe(false);
    expect(isDraftOut(x)).toBe(false);
    expect(isCheckOut(x)).toBe(false);
    expect(isJudgeOut(x)).toBe(false);
    expect(isFixOut(x)).toBe(false);
  });

  it('rejects an extra key, at the top and nested', () => {
    expect(isJudgeOut({ verdict: 'needs_review', reason: 'x', confidence: 0.9 })).toBe(false);
    expect(isDraftOut({ abstain: false, answer: 'a', claims: [{ text: 't', citeIds: ['S1'], note: 'n' }] })).toBe(false);
  });

  it('rejects a missing key and a wrong type', () => {
    expect(isJudgeOut({ verdict: 'needs_review' })).toBe(false);
    expect(isCheckOut({ results: [{ claimId: 'c1', kept: 'yes', reason: 'r' }] })).toBe(false);
    expect(isPickOut({ sourceIds: ['S1', 2], terms: [] })).toBe(false);
  });

  it('rejects a verdict outside the enum', () => {
    expect(isJudgeOut({ verdict: 'fine', reason: 'r' })).toBe(false);
    expect(isJudgeOut({ verdict: 'Needs review', reason: 'r' })).toBe(false);
  });

  it('enforces maxLength, maxItems and minItems', () => {
    expect(isFixOut({ answer: 'x'.repeat(ANSWER_MAX_CHARS) })).toBe(true);
    expect(isFixOut({ answer: 'x'.repeat(ANSWER_MAX_CHARS + 1) })).toBe(false);
    expect(isJudgeOut({ verdict: 'needs_review', reason: 'r'.repeat(JUDGE_REASON_MAX_CHARS + 1) })).toBe(false);
    expect(isCheckOut({ results: [{ claimId: 'c1', kept: true, reason: 'r'.repeat(CHECK_REASON_MAX_CHARS) }] })).toBe(true);
    expect(isCheckOut({ results: [{ claimId: 'c1', kept: true, reason: 'r'.repeat(CHECK_REASON_MAX_CHARS + 1) }] })).toBe(false);
    expect(isPickOut({ sourceIds: Array.from({ length: SOURCES_PER_QUESTION + 1 }, (_, i) => `S${i}`), terms: [] })).toBe(false);
    expect(isPickOut({ sourceIds: [], terms: Array.from({ length: MAX_TERMS + 1 }, () => 't') })).toBe(false);
    const claims = Array.from({ length: MAX_CLAIMS + 1 }, () => ({ text: 't', citeIds: ['S1'] }));
    expect(isDraftOut({ abstain: false, answer: 'a', claims })).toBe(false);
    expect(isDraftOut({ abstain: false, answer: 'a', claims: [{ text: 't', citeIds: [] }] })).toBe(false);
  });
});
