// WP-06: wrappers for the five AI calls (design 2.7). Every call goes through kitAdapter.generateJSON.
// Each wrapper validates the data again in code (schemas.ts); an invalid result is retried once, then
// returned as { ok: false, reason: 'invalid_output' }. Code-side cleanup the design asks for
// (unknown ids dropped, abstain with claims treated as abstain) happens here.
import type { CheckOut, DraftOut, FixOut, JudgeOut, PickOut, SectionChange, SourceRef } from '../contracts';
import type { LlmResult } from '../kitAdapter';
import type { Candidate } from '../draft/lexical';
import { notImplemented } from '../stub';

/** What judgeChange sees. There is deliberately no customer field. */
export interface JudgeInput {
  sentOn: string;
  answerTextSent: string;
  claims: string[];
  citedBefore: string[];
  changes: (SectionChange & { section: string })[];
}

export async function pickSources(question: string, candidates: Candidate[]): Promise<LlmResult<PickOut>> { notImplemented('WP-06', question, candidates); }
export async function draftAnswer(question: string, sources: SourceRef[]): Promise<LlmResult<DraftOut>> { notImplemented('WP-06', question, sources); }
export async function checkClaims(claims: { id: string; text: string; citeIds: string[] }[], sources: SourceRef[]): Promise<LlmResult<CheckOut>> { notImplemented('WP-06', claims, sources); }
export async function judgeChange(input: JudgeInput): Promise<LlmResult<JudgeOut>> { notImplemented('WP-06', input); }
export async function suggestFix(oldAnswer: string, newSourceText: string): Promise<LlmResult<FixOut>> { notImplemented('WP-06', oldAnswer, newSourceText); }
