// WP-07: the `st.draft` job, batches of DRAFT_BATCH questions (design 2.4 draft steps 1 to 5).
// Steps are a fixed list (MAX_QUESTIONS / DRAFT_BATCH); a step past the last question does nothing.
// Each step is idempotent: answer, claim and citation ids are derived from the question id.
import type { AnswerStatus, DraftClaim, SourceRef } from '../contracts';
import type { JobStep } from '../kitAdapter';
import type { LexicalIndex } from './lexical';
import { notImplemented } from '../stub';

export const DRAFT_JOB = 'st.draft';

export interface DraftPayload {
  reviewId: string;
  importId: string;
}

export interface DraftState {
  done: number;
  total: number;
}

export interface DraftedQuestion {
  questionId: string;
  status: AnswerStatus;
  answer: string;
  draftText: string;
  kept: DraftClaim[];
  dropped: { text: string; reason: string }[];
  sources: SourceRef[];
  /** True when any AI call failed and the fallback ran (e.g. top lexical hits instead of pickSources). */
  degraded: boolean;
}

/** Steps 1 to 4 for one question, with no storage: the proof run reuses it on in-memory copies. */
export async function draftQuestion(question: { id: string; text: string }, index: LexicalIndex, sourcesById: Map<string, SourceRef>): Promise<DraftedQuestion> { notImplemented('WP-07', question, index, sourcesById); }

export const draftSteps: JobStep<DraftPayload, DraftState>[] = [];

export function registerDraftJob(): void { notImplemented('WP-07'); }
