// WP-06: wrappers for the five AI calls (design 2.7). Every call goes through kitAdapter.generateJSON.
// Each wrapper validates the data again in code (schemas.ts); an invalid result is retried once, then
// returned as { ok: false, reason: 'invalid_output' }. Code-side cleanup the design asks for
// (unknown ids dropped, abstain with claims treated as abstain) happens here.
// The model sees short ids we assign (S1.., c1..); each wrapper maps them back to real ids and drops
// any id it did not hand out, so nothing the model invents reaches a record.
import type { CheckOut, DraftClaim, DraftOut, FixOut, JudgeOut, PickOut, SectionChange, SourceRef } from '../contracts';
import { generateJSON, type LlmRequest, type LlmResult, type LlmUsage } from '../kitAdapter';
import type { Candidate } from '../draft/lexical';
import { AI_JOB, MAX_OUTPUT_TOKENS, MAX_TERMS, SOURCES_PER_QUESTION } from '../config';
import {
  ANSWER_MAX_CHARS, CHECK_REASON_MAX_CHARS, CHECK_SCHEMA, DRAFT_SCHEMA, FIX_SCHEMA, JUDGE_REASON_MAX_CHARS, JUDGE_SCHEMA, MAX_CLAIMS, PICK_SCHEMA,
  conforms, isCheckOut, isDraftOut, isFixOut, isJudgeOut, isPickOut,
} from './schemas';
import { PICK_SYSTEM, pickCandidates, pickUser } from './prompts/pickSources';
import { DRAFT_SYSTEM, draftUser } from './prompts/draft';
import { CHECK_SYSTEM, checkUser } from './prompts/check';
import { JUDGE_SYSTEM, judgeUser } from './prompts/judgeChange';
import { FIX_SYSTEM, fixUser } from './prompts/suggestFix';
import { capSources, claimAlias, sourceAlias } from './prompts/shared';

/** What judgeChange sees. There is deliberately no customer field. */
export interface JudgeInput {
  sentOn: string;
  answerTextSent: string;
  claims: string[];
  citedBefore: string[];
  changes: (SectionChange & { section: string })[];
}

/** A first try plus exactly one retry on output that fails the in-code check. */
const ATTEMPTS = 2;

function addUsage(a: LlmUsage, b: LlmUsage): LlmUsage {
  return { ...b, tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, costUsd: a.costUsd + b.costUsd, ms: a.ms + b.ms, cached: a.cached && b.cached };
}

/**
 * Calls the model and runs `finish` on the data: it returns the cleaned result, or null when the data
 * is not usable. A null result is retried once. Every failure reason from the kit is passed through
 * unchanged (the kit has already retried its own `invalid_output` once, so it is not retried again).
 * The returned usage sums every attempt.
 */
async function run<T>(req: LlmRequest, finish: (raw: unknown) => T | null): Promise<LlmResult<T>> {
  let usage: LlmUsage | null = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const r = await generateJSON<unknown>(req);
    if (!r.ok) return { ok: false, reason: r.reason };
    usage = usage ? addUsage(usage, r.usage) : r.usage;
    const out = finish(r.data);
    if (out !== null) return { ok: true, data: out, usage };
  }
  return { ok: false, reason: 'invalid_output' };
}

/**
 * Maps a model-returned id to a real id: our alias, or the real id itself if it was in the input.
 * Aliases are set last, so a real id that happens to look like an alias ("c2") cannot shadow the
 * alias the model was shown.
 */
function idMap(realIds: string[], alias: (i: number) => string): Map<string, string> {
  const m = new Map<string, string>(realIds.map((id) => [id, id]));
  realIds.forEach((id, i) => m.set(alias(i), id));
  return m;
}

/** Known ids mapped to real ids, unknown ids dropped, duplicates removed, order kept. */
function mapIds(ids: string[], known: Map<string, string>): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    const real = known.get(raw.trim());
    if (real !== undefined && !out.includes(real)) out.push(real);
  }
  return out;
}

/**
 * Fits `text` in `max` characters, "…" included. Users read these reasons, so the cut falls at the last space
 * (a reason cut at 200 used to end "the claim is su", live 2026-12-04); a first word longer than half of `max`
 * is cut hard instead, so a run-on token cannot shrink the text to nothing.
 */
export function clipAtWord(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const room = t.slice(0, max - 1);
  const space = room.lastIndexOf(' ');
  const head = space > max / 2 ? room.slice(0, space) : room;
  return `${head.replace(/[\s,;:.]+$/, '')}…`;
}

export async function pickSources(question: string, candidates: Candidate[]): Promise<LlmResult<PickOut>> {
  const known = idMap(pickCandidates(candidates).map((c) => c.ref.id), sourceAlias);
  const req: LlmRequest = { job: AI_JOB.pickSources, tier: 'fast', system: PICK_SYSTEM, user: pickUser(question, candidates), schema: PICK_SCHEMA, maxOutputTokens: MAX_OUTPUT_TOKENS.pickSources };
  return run(req, (raw) => {
    if (!conforms(PICK_SCHEMA, raw, { lengths: false })) return null;
    const d = raw as PickOut;
    const terms: string[] = [];
    for (const t of d.terms) {
      const term = t.trim();
      if (term && !terms.some((x) => x.toLowerCase() === term.toLowerCase())) terms.push(term);
    }
    const out: PickOut = { sourceIds: mapIds(d.sourceIds, known).slice(0, SOURCES_PER_QUESTION), terms: terms.slice(0, MAX_TERMS) };
    return isPickOut(out) ? out : null;
  });
}

export async function draftAnswer(question: string, sources: SourceRef[]): Promise<LlmResult<DraftOut>> {
  const known = idMap(capSources(sources).map((s) => s.id), sourceAlias);
  const req: LlmRequest = { job: AI_JOB.draft, tier: 'fast', system: DRAFT_SYSTEM, user: draftUser(question, sources), schema: DRAFT_SCHEMA, maxOutputTokens: MAX_OUTPUT_TOKENS.draft };
  return run(req, (raw) => {
    if (!conforms(DRAFT_SCHEMA, raw, { lengths: false })) return null;
    const d = raw as DraftOut;
    const answer = d.answer.trim();
    // Abstain wins over any claims or text sent with it; an empty answer is an abstain too.
    if (d.abstain || answer === '') return { abstain: true, answer: '', claims: [] };
    // An over-long answer cannot be cut without breaking a sentence a customer reads: retry instead.
    if (answer.length > ANSWER_MAX_CHARS) return null;
    const claims: DraftClaim[] = [];
    for (const c of d.claims) {
      const text = c.text.trim();
      // Design 2.7: a claim citing any id we did not offer is dropped whole, not trimmed to its known ids,
      // because an invented source means the claim's wording cannot be trusted to rest on the real ones.
      if (c.citeIds.some((id) => !known.has(id.trim()))) continue;
      const citeIds = mapIds(c.citeIds, known);
      if (text && citeIds.length > 0) claims.push({ text, citeIds });
    }
    const out: DraftOut = { abstain: false, answer, claims: claims.slice(0, MAX_CLAIMS) };
    return isDraftOut(out) ? out : null;
  });
}

/** Results for claims the model skipped are left out; the caller treats a missing claim as not kept ("Not checked"). */
export async function checkClaims(claims: { id: string; text: string; citeIds: string[] }[], sources: SourceRef[]): Promise<LlmResult<CheckOut>> {
  const known = idMap(claims.map((c) => c.id), claimAlias);
  const req: LlmRequest = { job: AI_JOB.check, tier: 'fast', system: CHECK_SYSTEM, user: checkUser(claims, sources), schema: CHECK_SCHEMA, maxOutputTokens: MAX_OUTPUT_TOKENS.check };
  return run(req, (raw) => {
    if (!conforms(CHECK_SCHEMA, raw, { lengths: false })) return null;
    const seen = new Set<string>();
    const results: CheckOut['results'] = [];
    for (const r of (raw as CheckOut).results) {
      const claimId = known.get(r.claimId.trim());
      if (claimId === undefined || seen.has(claimId)) continue;
      seen.add(claimId);
      results.push({ claimId, kept: r.kept, reason: clipAtWord(r.reason, CHECK_REASON_MAX_CHARS) });
    }
    const out: CheckOut = { results };
    return isCheckOut(out) ? out : null;
  });
}

/** Any ok:false result means needs_review for the caller (design 2.7); this wrapper never invents a verdict. */
export async function judgeChange(input: JudgeInput): Promise<LlmResult<JudgeOut>> {
  const req: LlmRequest = { job: AI_JOB.judgeChange, tier: 'smart', system: JUDGE_SYSTEM, user: judgeUser(input), schema: JUDGE_SCHEMA, maxOutputTokens: MAX_OUTPUT_TOKENS.judgeChange };
  return run(req, (raw) => {
    if (!conforms(JUDGE_SCHEMA, raw, { lengths: false })) return null;
    const d = raw as JudgeOut;
    const out: JudgeOut = { verdict: d.verdict, reason: clipAtWord(d.reason, JUDGE_REASON_MAX_CHARS) };
    return isJudgeOut(out) ? out : null;
  });
}

export async function suggestFix(oldAnswer: string, newSourceText: string): Promise<LlmResult<FixOut>> {
  const req: LlmRequest = { job: AI_JOB.suggestFix, tier: 'fast', system: FIX_SYSTEM, user: fixUser(oldAnswer, newSourceText), schema: FIX_SCHEMA, maxOutputTokens: MAX_OUTPUT_TOKENS.suggestFix };
  return run(req, (raw) => {
    if (!conforms(FIX_SCHEMA, raw, { lengths: false })) return null;
    // An empty or over-long suggestion is not usable as a customer answer: retry.
    const out: FixOut = { answer: (raw as FixOut).answer.trim() };
    return out.answer !== '' && isFixOut(out) ? out : null;
  });
}
