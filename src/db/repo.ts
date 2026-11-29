// WP-01: typed access to the st_* tables (design 2.3) through `platform().sql`.
// Times cross this boundary as ISO strings ("2026-12-01T10:00:00.000Z"); dates as "YYYY-MM-DD".
// The repo converts them to and from MySQL DATETIME and DATE. JSON columns cross as parsed values.
// Forge SQL has no multi-call transactions: "one transaction" in the design means one multi-row
// statement per chunk, written so a retried job step is idempotent (fixed ids, INSERT IGNORE or upsert).
import type { AnswerStatus, CitationKind, DetectedBy, Section, SectionChange, SentState, Ticket, Verdict } from '../contracts';
import { notImplemented } from '../stub';

export interface ReviewRow { id: string; issueKey: string; customer: string; createdAt: string; }
export interface QuestionRow { id: string; reviewId: string; ordinal: number; text: string; rawRow: string[] | null; }
export interface AnswerRow {
  id: string; questionId: string; draftText: string | null; finalText: string | null; status: AnswerStatus;
  approvedBy: string | null; approvedAt: string | null; origin: 'draft' | 'recorded'; expertTaskKey: string | null;
}
export interface ClaimRow { id: string; answerId: string; text: string; kept: boolean; dropReason: string | null; }
export interface CitationRow {
  id: string; claimId: string; kind: CitationKind; sectionId: string | null; issueKey: string | null; quote: string;
  hashAtCite: string | null; pageVersionAtCite: number | null; statusAtCite: string | null;
}
export interface SentAnswerRow {
  id: string; answerId: string; reviewId: string; customer: string; exportedAt: string; exportId: string;
  answerTextSent: string; origin: 'export' | 'recorded'; sentOn: string; state: SentState;
}
export interface ChangeEventRow {
  id: string; sourceKind: 'page' | 'ticket'; sourceRef: string; sourceVersion: string; detectedBy: DetectedBy;
  changedSections: SectionChange[]; sourceChangedAt: string; detectedAt: string; delayMs: number;
}
export interface ImpactRecord {
  id: string; changeEventId: string; sentAnswerId: string; verdict: Verdict; reason: string; ruleUpgraded: boolean;
  suggestedAnswer: string | null; jiraTaskKey: string | null; reopenedBy: string | null; reopenedAt: string | null;
}
export interface ReviewTaskRow { changeEventId: string; reviewId: string; jiraTaskKey: string; }
export interface ProofRunRow {
  id: string; startedAt: string; finishedAt: string | null; results: unknown; counts: unknown; costCents: number | null;
}
/** A sent answer joined to one citation of one of its kept claims: what the change watch needs. */
export interface SentCitation {
  sent: SentAnswerRow; claim: ClaimRow; citation: CitationRow; question: string;
}

// ---- Sections and tickets (index) ----
export async function upsertSections(sections: Section[], indexedAt: string): Promise<void> { notImplemented('WP-01', sections, indexedAt); }
/** Deletes this page's sections whose id is not in `keepIds`. Returns the number deleted. */
export async function deleteSectionsNotIn(pageId: string, keepIds: string[]): Promise<number> { notImplemented('WP-01', pageId, keepIds); }
export async function getSectionsByPage(pageId: string): Promise<Section[]> { notImplemented('WP-01', pageId); }
export async function getSectionsByIds(ids: string[]): Promise<Section[]> { notImplemented('WP-01', ids); }
export async function listSections(): Promise<Section[]> { notImplemented('WP-01'); }
/** One row per indexed page: what the sweep compares against the live version. */
export async function listIndexedPages(): Promise<{ pageId: string; pageTitle: string; pageVersion: number }[]> { notImplemented('WP-01'); }
export async function upsertTickets(tickets: Ticket[], indexedAt: string): Promise<void> { notImplemented('WP-01', tickets, indexedAt); }
export async function getTickets(issueKeys: string[]): Promise<Ticket[]> { notImplemented('WP-01', issueKeys); }
export async function listTickets(): Promise<Ticket[]> { notImplemented('WP-01'); }
export async function countIndex(): Promise<{ pages: number; sections: number; tickets: number; at: string | null }> { notImplemented('WP-01'); }

// ---- Reviews, questions, answers, claims, citations ----
export async function getReviewByIssue(issueKey: string): Promise<ReviewRow | null> { notImplemented('WP-01', issueKey); }
export async function getReview(id: string): Promise<ReviewRow | null> { notImplemented('WP-01', id); }
export async function listReviews(): Promise<ReviewRow[]> { notImplemented('WP-01'); }
/** Inserts the review unless one exists for the issue; returns the stored row either way. */
export async function ensureReview(row: ReviewRow): Promise<ReviewRow> { notImplemented('WP-01', row); }
export async function insertQuestions(rows: QuestionRow[]): Promise<void> { notImplemented('WP-01', rows); }
export async function listQuestions(reviewId: string): Promise<QuestionRow[]> { notImplemented('WP-01', reviewId); }
/** Insert or replace by id (and by the unique question_id). */
export async function upsertAnswer(row: AnswerRow): Promise<void> { notImplemented('WP-01', row); }
export async function getAnswer(id: string): Promise<AnswerRow | null> { notImplemented('WP-01', id); }
export async function listAnswersForReview(reviewId: string): Promise<AnswerRow[]> { notImplemented('WP-01', reviewId); }
export async function setFinalText(answerId: string, finalText: string): Promise<void> { notImplemented('WP-01', answerId, finalText); }
export async function approveAnswers(answerIds: string[], approvedBy: string, approvedAt: string): Promise<number> { notImplemented('WP-01', answerIds, approvedBy, approvedAt); }
/** Deletes this answer's claims and their citations, then writes the given ones (idempotent on retry). */
export async function replaceClaims(answerId: string, claims: ClaimRow[], citations: CitationRow[]): Promise<void> { notImplemented('WP-01', answerId, claims, citations); }
export async function listClaims(answerIds: string[]): Promise<ClaimRow[]> { notImplemented('WP-01', answerIds); }
export async function listCitations(claimIds: string[]): Promise<CitationRow[]> { notImplemented('WP-01', claimIds); }
/** Export refreshes hash_at_cite, page_version_at_cite and status_at_cite to the current index values. */
export async function refreshCitations(rows: Pick<CitationRow, 'id' | 'hashAtCite' | 'pageVersionAtCite' | 'statusAtCite'>[]): Promise<void> { notImplemented('WP-01', rows); }

// ---- Sent answers ----
export async function insertSentAnswers(rows: SentAnswerRow[]): Promise<void> { notImplemented('WP-01', rows); }
export async function listSentForReview(reviewId: string): Promise<SentAnswerRow[]> { notImplemented('WP-01', reviewId); }
export async function getSentAnswers(ids: string[]): Promise<SentAnswerRow[]> { notImplemented('WP-01', ids); }
/** Sent answers (state != resolved) with a kept claim citing any section of the page. */
export async function listSentCitingPage(pageId: string): Promise<SentCitation[]> { notImplemented('WP-01', pageId); }
/** Sent answers (state != resolved) with a kept claim citing the ticket as done_work. */
export async function listSentCitingTicket(issueKey: string): Promise<SentCitation[]> { notImplemented('WP-01', issueKey); }
export async function setSentState(ids: string[], state: SentState): Promise<void> { notImplemented('WP-01', ids, state); }
export async function listSentAtRisk(customer?: string): Promise<SentAnswerRow[]> { notImplemented('WP-01', customer); }
export async function listAllSent(): Promise<SentAnswerRow[]> { notImplemented('WP-01'); }

// ---- Change events, impacts, review tasks ----
/** Inserts unless (source_ref, source_version) exists (uq_change). Returns the stored event and whether it is new. */
export async function insertChangeEvent(row: ChangeEventRow): Promise<{ event: ChangeEventRow; inserted: boolean }> { notImplemented('WP-01', row); }
export async function getChangeEvent(id: string): Promise<ChangeEventRow | null> { notImplemented('WP-01', id); }
export async function listChangeEvents(): Promise<ChangeEventRow[]> { notImplemented('WP-01'); }
/** Inserts; rows that hit uq_impact (change_event_id, sent_answer_id) are skipped. Returns the number inserted. */
export async function insertImpacts(rows: ImpactRecord[]): Promise<number> { notImplemented('WP-01', rows); }
export async function listImpacts(changeEventId: string): Promise<ImpactRecord[]> { notImplemented('WP-01', changeEventId); }
export async function listImpactsForSent(sentAnswerIds: string[]): Promise<ImpactRecord[]> { notImplemented('WP-01', sentAnswerIds); }
export async function getImpact(id: string): Promise<ImpactRecord | null> { notImplemented('WP-01', id); }
export async function updateImpact(id: string, patch: Partial<Pick<ImpactRecord, 'verdict' | 'reason' | 'suggestedAnswer' | 'jiraTaskKey' | 'reopenedBy' | 'reopenedAt'>>): Promise<void> { notImplemented('WP-01', id, patch); }
/** Insert-first lock for one task per (change, review). False when the row already exists. */
export async function lockReviewTask(changeEventId: string, reviewId: string, placeholderKey: string): Promise<boolean> { notImplemented('WP-01', changeEventId, reviewId, placeholderKey); }
export async function setReviewTaskKey(changeEventId: string, reviewId: string, jiraTaskKey: string): Promise<void> { notImplemented('WP-01', changeEventId, reviewId, jiraTaskKey); }
export async function unlockReviewTask(changeEventId: string, reviewId: string): Promise<void> { notImplemented('WP-01', changeEventId, reviewId); }
export async function getReviewTask(changeEventId: string, reviewId: string): Promise<ReviewTaskRow | null> { notImplemented('WP-01', changeEventId, reviewId); }

// ---- Proof run ----
export async function insertProofRun(row: ProofRunRow): Promise<void> { notImplemented('WP-01', row); }
export async function finishProofRun(id: string, finishedAt: string, results: unknown, counts: unknown, costCents: number): Promise<void> { notImplemented('WP-01', id, finishedAt, results, counts, costCents); }
export async function getLastProofRun(): Promise<ProofRunRow | null> { notImplemented('WP-01'); }
/** delay_ms of real (non-proof) change events, for the proof receipt's delay lines. */
export async function listDelays(): Promise<{ detectedBy: DetectedBy; delayMs: number }[]> { notImplemented('WP-01'); }

// ---- Sample data ----
/** Deletes all st_* rows linked to these reviews (Remove sample data). Returns rows deleted. */
export async function deleteReviewData(reviewIds: string[]): Promise<number> { notImplemented('WP-01', reviewIds); }
