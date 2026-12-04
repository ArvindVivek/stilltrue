// WP-07: the `st.draft` job, batches of DRAFT_BATCH questions (design 2.4 draft steps 1 to 5).
// Steps are a fixed list (MAX_QUESTIONS / DRAFT_BATCH); a step past the last question does nothing.
// Step i always drafts questions [i * DRAFT_BATCH, (i + 1) * DRAFT_BATCH) of the review, by ordinal, so a
// retried step redoes exactly its own batch. Each step is idempotent: answer, claim and citation ids are
// derived from the question id, claims are written with replaceClaims (delete then insert) and the answer
// row is written last with an upsert, so a crash at any point leaves nothing a retry would duplicate.
// A retry repeats the AI calls of the questions the failed attempt had already finished; that costs at
// most DRAFT_BATCH - 1 questions of calls and keeps the step free of a per-question progress record.
//
// Step 5 (the expert to ask on a No evidence row) is a name lookup at read time (expert.ts, called by the
// grid and panel resolvers with the Setup mapping), so nothing is stored for it here: no Jira task is
// created (cut 2026-11-28) and `expert_task_key` stays null.
import { createHash } from 'node:crypto';
import type { AnswerStatus, CitationKind, DraftClaim, Section, SourceRef, Ticket } from '../contracts';
import { kit, type JobStep, type JobStepContext, type LlmFailReason } from '../kitAdapter';
import { DRAFT_BATCH, MAX_QUESTIONS, SECTION_TEXT_CAP, SOURCES_PER_QUESTION } from '../config';
import { checkClaims, clipAtWord, draftAnswer, pickSources } from '../ai/calls';
import * as repo from '../db/repo';
import { buildLexicalIndex, searchLexical, toSourceRef, type LexicalIndex } from './lexical';
import { computeStatus, rebuildAnswer } from './status';

export const DRAFT_JOB = 'st.draft';

export interface DraftPayload {
  reviewId: string;
  importId: string;
}

export interface DraftState {
  done: number;
  total: number;
  /** Set when an AI call hit the daily cap: the remaining steps do nothing (design 2.8). */
  stopped?: 'cap_reached';
}

export interface DraftedQuestion {
  questionId: string;
  status: AnswerStatus;
  answer: string;
  draftText: string;
  kept: DraftClaim[];
  dropped: { text: string; reason: string }[];
  /** The sources offered to the draft call (up to SOURCES_PER_QUESTION); kept claims cite ids among them. */
  sources: SourceRef[];
  /** True when any AI call failed and the fallback ran (e.g. top lexical hits instead of pickSources). */
  degraded: boolean;
  /** The first AI failure on this question, if any. `cap_reached` stops the draft job. */
  failReason?: LlmFailReason;
  /** A plain sentence for a person when a failure left the question without an answer. */
  note?: string;
}

// ---- Plain reasons (design section 1 copy rules: plain words, no AI jargon) ----
export const NOTE_CAP_REACHED = "Today's sample limit is reached, so this question was not drafted.";
export const NOTE_DRAFT_FAILED = 'This answer could not be drafted automatically. Please write it.';
export const REASON_NOT_CHECKED = 'Not checked: the check could not run.';
export const REASON_CHECK_SKIPPED = 'Not checked.';
export const REASON_UNKNOWN_SOURCE = 'Cites a source that was not offered.';
export const MESSAGE_CAP_REACHED = "Today's sample limit is reached. Drafting is paused until tomorrow.";

/** st_claim.drop_reason is VARCHAR(255). */
const DROP_REASON_MAX = 255;

// ---- Step 1 to 4 for one question (no storage) ----

function failed(question: { id: string }, sources: SourceRef[], reason: LlmFailReason, dropped: DraftedQuestion['dropped'] = [], draftText = ''): DraftedQuestion {
  return {
    questionId: question.id, status: 'no_evidence', answer: '', draftText, kept: [], dropped, sources, degraded: true, failReason: reason,
    note: reason === 'cap_reached' ? NOTE_CAP_REACHED : NOTE_DRAFT_FAILED,
  };
}

/** Steps 1 to 4 for one question, with no storage: the proof run reuses it on in-memory copies. */
export async function draftQuestion(question: { id: string; text: string }, index: LexicalIndex, sourcesById: Map<string, SourceRef>): Promise<DraftedQuestion> {
  // Step 1: lexical prefilter, then the model picks up to 6. On a failed pick, the top 6 lexical hits.
  // The expanded terms pickSources returns are not used for a second search: the model already chose
  // from the 40 candidates, and a second round would double the calls for a small recall gain.
  const candidates = searchLexical(index, question.text);
  const refOf = (id: string): SourceRef | undefined => sourcesById.get(id) ?? candidates.find((c) => c.ref.id === id)?.ref;
  let degraded = false;
  let failReason: LlmFailReason | undefined;
  let pickedIds: string[];
  const pick = await pickSources(question.text, candidates);
  if (pick.ok) {
    pickedIds = pick.data.sourceIds;
  } else {
    if (pick.reason === 'cap_reached') return failed(question, [], pick.reason);
    degraded = true;
    failReason = pick.reason;
    pickedIds = candidates.slice(0, SOURCES_PER_QUESTION).map((c) => c.ref.id);
  }
  const sources = [...new Set(pickedIds)].map(refOf).filter((s): s is SourceRef => s !== undefined).slice(0, SOURCES_PER_QUESTION);
  const offered = new Map(sources.map((s) => [s.id, s]));
  const base = { questionId: question.id, sources, degraded, ...(failReason ? { failReason } : {}) };
  // Nothing to draft from: an abstain without spending a call.
  if (sources.length === 0) return { ...base, status: 'no_evidence', answer: '', draftText: '', kept: [], dropped: [] };

  // Step 2: draft. Any failure is an abstain with a plain note, never an error.
  const draft = await draftAnswer(question.text, sources);
  if (!draft.ok) return failed(question, sources, draft.reason);
  if (draft.data.abstain) return { ...base, status: 'no_evidence', answer: '', draftText: '', kept: [], dropped: [] };

  // A claim citing any id that was not offered is dropped (the wrapper already maps ids back; this is the
  // last guard so nothing the model invented can reach a citation row).
  const dropped: DraftedQuestion['dropped'] = [];
  const claims: DraftClaim[] = [];
  for (const c of draft.data.claims) {
    if (c.citeIds.length === 0 || c.citeIds.some((id) => !offered.has(id))) dropped.push({ text: c.text, reason: REASON_UNKNOWN_SOURCE });
    else claims.push(c);
  }
  const draftText = rebuildAnswer(draft.data.claims);
  if (claims.length === 0) return { ...base, status: 'no_evidence', answer: '', draftText, kept: [], dropped };

  // Step 3: check each claim against the full text of its cited sources. A failed check keeps nothing.
  const claimIds = claims.map((_, i) => `claim-${i + 1}`);
  const check = await checkClaims(claims.map((c, i) => ({ id: claimIds[i], text: c.text, citeIds: c.citeIds })), sources);
  if (!check.ok) {
    return failed(question, sources, check.reason, [...dropped, ...claims.map((c) => ({ text: c.text, reason: REASON_NOT_CHECKED }))], draftText);
  }
  const resultOf = new Map(check.data.results.map((r) => [r.claimId, r]));
  const kept: DraftClaim[] = [];
  claims.forEach((c, i) => {
    const r = resultOf.get(claimIds[i]);
    if (r?.kept) kept.push(c);
    else dropped.push({ text: c.text, reason: r ? r.reason || REASON_CHECK_SKIPPED : REASON_CHECK_SKIPPED });
  });

  // Step 4: status and final text in code, from the kept claims only. Kind comes from the source type.
  const kindOf = (id: string): CitationKind | null => offered.get(id)?.kind ?? null;
  const status = computeStatus(false, kept, kindOf);
  return { ...base, status, answer: status === 'no_evidence' ? '' : rebuildAnswer(kept), draftText, kept, dropped };
}

// ---- Storage ----

/** Fixed ids from the question id, at most 36 characters (the st_* id columns are VARCHAR(36)). */
function stableId(prefix: string, ...parts: (string | number)[]): string {
  return `${prefix}${createHash('sha1').update(parts.join('\u0000'), 'utf8').digest('hex').slice(0, 36 - prefix.length)}`;
}

export const answerIdFor = (questionId: string): string => stableId('a-', questionId);

interface IndexedSources {
  index: LexicalIndex;
  sourcesById: Map<string, SourceRef>;
  sections: Map<string, Section>;
  tickets: Map<string, Ticket>;
}

/** Sections and finished tickets from the index. Only done tickets are done_work (lexical.ts drops the rest). */
async function loadSources(): Promise<IndexedSources> {
  const sectionList = await repo.listSections();
  const ticketList = (await repo.listTickets()).filter((t) => t.statusCategory === 'done');
  const sourcesById = new Map<string, SourceRef>();
  for (const s of [...sectionList, ...ticketList]) {
    const ref = toSourceRef(s);
    sourcesById.set(ref.id, ref);
  }
  return {
    index: buildLexicalIndex(sectionList, ticketList),
    sourcesById,
    sections: new Map(sectionList.map((s) => [`P:${s.id}`, s])),
    tickets: new Map(ticketList.map((t) => [`T:${t.issueKey}`, t])),
  };
}

function citationRow(id: string, claimId: string, sourceId: string, src: IndexedSources): repo.CitationRow | null {
  const section = src.sections.get(sourceId);
  if (section) {
    return {
      id, claimId, kind: 'policy', sectionId: section.id, issueKey: null, quote: section.text.slice(0, SECTION_TEXT_CAP),
      hashAtCite: section.hash, pageVersionAtCite: section.pageVersion, statusAtCite: null,
    };
  }
  const ticket = src.tickets.get(sourceId);
  if (ticket) {
    return {
      id, claimId, kind: 'done_work', sectionId: null, issueKey: ticket.issueKey, quote: ticket.text.slice(0, SECTION_TEXT_CAP),
      hashAtCite: null, pageVersionAtCite: null, statusAtCite: ticket.status,
    };
  }
  return null;
}

/** Writes one drafted question: claims and citations first, the answer row last (it marks the question done). */
async function saveDrafted(d: DraftedQuestion, answerId: string, src: IndexedSources): Promise<void> {
  const claims: repo.ClaimRow[] = [];
  const citations: repo.CitationRow[] = [];
  d.kept.forEach((c, n) => {
    const claimId = stableId('c-', d.questionId, 'kept', n);
    claims.push({ id: claimId, answerId, text: c.text, kept: true, dropReason: null });
    c.citeIds.forEach((sourceId, m) => {
      const row = citationRow(stableId('s-', d.questionId, n, m), claimId, sourceId, src);
      if (row) citations.push(row);
    });
  });
  // Dropped claims are kept for the grid ("Removed: ...") but carry no citations, so the change watch
  // never treats them as something that was sent.
  d.dropped.forEach((c, n) => {
    claims.push({ id: stableId('c-', d.questionId, 'dropped', n), answerId, text: c.text, kept: false, dropReason: clipAtWord(c.reason, DROP_REASON_MAX) });
  });
  await repo.replaceClaims(answerId, claims, citations);
  await repo.upsertAnswer({
    id: answerId, questionId: d.questionId, draftText: d.draftText || null, finalText: d.answer, status: d.status,
    approvedBy: null, approvedAt: null, origin: 'draft', expertTaskKey: null,
  });
}

async function runBatch(ctx: JobStepContext<DraftPayload, DraftState>, batch: number): Promise<DraftState> {
  const prior: DraftState = ctx.state ?? { done: 0, total: 0 };
  if (prior.stopped) return prior;
  const stored = await repo.listAnswersForReview(ctx.payload.reviewId);
  // A question recorded through screen G already holds the answer as sent; drafting it would overwrite that record.
  const recorded = new Set(stored.filter((a) => a.origin === 'recorded').map((a) => a.questionId));
  const questions = (await repo.listQuestions(ctx.payload.reviewId)).filter((q) => !recorded.has(q.id));
  const total = questions.length;
  const slice = questions.slice(batch * DRAFT_BATCH, (batch + 1) * DRAFT_BATCH);
  if (slice.length === 0) return { ...prior, total };
  // The counts fill the bar by questions, not by the padded step list (JobProgress hideSteps).
  if (batch === 0) await ctx.progress(`Drafting answers: 0 of ${total}`, { done: 0, total });

  const src = await loadSources();
  // Reuse an answer id already stored for a question, so an upsert never strands the old answer's claims.
  const existing = new Map(stored.map((a) => [a.questionId, a.id]));
  let done = batch * DRAFT_BATCH;
  for (const q of slice) {
    const drafted = await draftQuestion({ id: q.id, text: q.text }, src.index, src.sourcesById);
    await saveDrafted(drafted, existing.get(q.id) ?? answerIdFor(q.id), src);
    done += 1;
    if (drafted.failReason === 'cap_reached') {
      // Design 2.8: at the cap no more calls are made. The job ends normally with a plain message.
      await ctx.progress(`${MESSAGE_CAP_REACHED} ${done - 1} of ${total} answers were drafted.`, { done: done - 1, total });
      return { done, total, stopped: 'cap_reached' };
    }
    await ctx.progress(done === total ? `Drafted ${total} ${total === 1 ? 'answer' : 'answers'}.` : `Drafting answers: ${done} of ${total}`, { done, total });
  }
  return { done, total };
}

/** Enough steps for the import cap; a step past the last question returns the state unchanged. */
export const draftSteps: JobStep<DraftPayload, DraftState>[] = Array.from({ length: Math.ceil(MAX_QUESTIONS / DRAFT_BATCH) }, (_, i) => ({
  name: `draft-batch-${i + 1}`,
  run: (ctx: JobStepContext<DraftPayload, DraftState>) => runBatch(ctx, i),
}));

/** The kit idempotency key for one import of a review (build-plan 3.4). */
export function draftIdemKey(payload: DraftPayload): string {
  return `draft:${payload.reviewId}:${payload.importId}`;
}

export function registerDraftJob(): void {
  kit().defineJob(DRAFT_JOB, draftSteps);
}
