// In-memory twin of src/db/repo.ts. Same exports, same signatures, same semantics: unique keys (uq_change, uq_impact,
// the st_review_task primary key, one answer per question), idempotent inserts, fixed list ordering, and times stored to
// the second (DATETIME has no fraction). Row types come from the real repo.
//
// Use it in any test that needs the repo but not SQL statements:
//
//   import { beforeEach, vi } from 'vitest';
//   vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));   // path relative to the test file
//   import { resetMemoryRepo, memoryTables } from '../fakes/memoryRepo';
//   beforeEach(() => resetMemoryRepo());
//
// `vi.mock` is hoisted above the imports, so every module under test that imports `src/db/repo` gets this file.
// `memoryTables()` returns a deep copy of every table for assertions. `memoryRepoShape` at the bottom makes typecheck
// fail if this file and the real repo drift apart.
import type { DetectedBy, Section, SentState, Ticket } from '../../src/contracts';
import type * as RealRepo from '../../src/db/repo';
import type {
  AnswerRow, ChangeEventRow, CitationRow, ClaimRow, ImpactRecord, ProofRunRow, QuestionRow, ReviewRow, ReviewTaskRow, SentAnswerRow, SentCitation, StoredAccount,
} from '../../src/db/repo';
import { NOT_ACCOUNT_IDS } from '../../src/config';
import { DuplicateKeyError } from '../../src/platform';

type SectionRecord = Section & { indexedAt: string };
type TicketRecord = Ticket & { indexedAt: string };

interface Tables {
  sections: SectionRecord[];
  tickets: TicketRecord[];
  reviews: ReviewRow[];
  questions: QuestionRow[];
  answers: AnswerRow[];
  claims: ClaimRow[];
  citations: CitationRow[];
  sentAnswers: SentAnswerRow[];
  changeEvents: ChangeEventRow[];
  impacts: ImpactRecord[];
  reviewTasks: ReviewTaskRow[];
  proofRuns: ProofRunRow[];
}

const empty = (): Tables => ({
  sections: [], tickets: [], reviews: [], questions: [], answers: [], claims: [], citations: [], sentAnswers: [],
  changeEvents: [], impacts: [], reviewTasks: [], proofRuns: [],
});

let t: Tables = empty();

export function resetMemoryRepo(): void {
  t = empty();
}

/** A deep copy of every table, for assertions. Sections and tickets carry their `indexedAt`. */
export function memoryTables(): Tables {
  return structuredClone(t);
}

// ---- Helpers (mirror the SQL layer's conversions) ----
const clone = <T>(v: T): T => structuredClone(v);
/** DATETIME keeps whole seconds. Throws on an invalid time, like the real repo. */
const time = (iso: string): string => `${new Date(iso).toISOString().slice(0, 19)}.000Z`;
const timeN = (iso: string | null): string | null => (iso === null ? null : time(iso));
const date = (d: string): string => d.slice(0, 10);
/** JSON columns round-trip through JSON text. */
const json = <T>(v: T): T => (v === undefined ? (null as T) : (JSON.parse(JSON.stringify(v)) as T));
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byId = <X extends { id: string }>(a: X, b: X): number => cmp(a.id, b.id);
const inSet = (ids: string[]): Set<string> => new Set(ids);

const normSection = (s: SectionRecord): SectionRecord => ({ ...clone(s) });
const stripSection = ({ indexedAt: _at, ...s }: SectionRecord): Section => clone(s);
const stripTicket = ({ indexedAt: _at, ...x }: TicketRecord): Ticket => clone(x);

const normReview = (r: ReviewRow): ReviewRow => ({ ...clone(r), createdAt: time(r.createdAt) });
const normQuestion = (q: QuestionRow): QuestionRow => ({ ...clone(q), rawRow: json(q.rawRow) });
const normAnswer = (a: AnswerRow): AnswerRow => ({ ...clone(a), approvedAt: timeN(a.approvedAt) });
const normSent = (s: SentAnswerRow): SentAnswerRow => ({ ...clone(s), exportedAt: time(s.exportedAt), sentOn: date(s.sentOn) });
const normChange = (c: ChangeEventRow): ChangeEventRow => ({
  ...clone(c), changedSections: json(c.changedSections), sourceChangedAt: time(c.sourceChangedAt), detectedAt: time(c.detectedAt),
});
const normImpact = (i: ImpactRecord): ImpactRecord => ({ ...clone(i), reopenedAt: timeN(i.reopenedAt) });
const normProof = (p: ProofRunRow): ProofRunRow => ({
  ...clone(p), startedAt: time(p.startedAt), finishedAt: timeN(p.finishedAt), results: json(p.results), counts: json(p.counts),
});

// ---- Sections and tickets (index) ----
export async function upsertSections(sections: Section[], indexedAt: string): Promise<void> {
  const at = time(indexedAt);
  for (const s of sections) {
    const rec = normSection({ ...s, indexedAt: at });
    const i = t.sections.findIndex((x) => x.id === s.id);
    if (i >= 0) t.sections[i] = rec;
    else t.sections.push(rec);
  }
}

export async function deleteSectionsNotIn(pageId: string, keepIds: string[]): Promise<number> {
  const keep = inSet(keepIds);
  const before = t.sections.length;
  t.sections = t.sections.filter((s) => s.pageId !== pageId || keep.has(s.id));
  return before - t.sections.length;
}

export async function deleteSectionsOfPagesNotIn(seenPageIds: string[]): Promise<number> {
  const seen = inSet(seenPageIds);
  const cited = new Set(t.citations.map((c) => c.sectionId));
  const before = t.sections.length;
  t.sections = t.sections.filter((s) => seen.has(s.pageId) || cited.has(s.id));
  return before - t.sections.length;
}

export async function deleteSampleIndex(spaceKey: string, projectKey: string): Promise<number> {
  const before = t.sections.length + t.tickets.length;
  t.sections = t.sections.filter((s) => s.spaceKey !== spaceKey);
  t.tickets = t.tickets.filter((k) => !k.issueKey.startsWith(`${projectKey}-`));
  return before - t.sections.length - t.tickets.length;
}

export async function getSectionsByPage(pageId: string): Promise<Section[]> {
  return t.sections.filter((s) => s.pageId === pageId).sort((a, b) => cmp(a.anchor, b.anchor)).map(stripSection);
}

export async function getSectionsByIds(ids: string[]): Promise<Section[]> {
  const want = inSet(ids);
  return t.sections.filter((s) => want.has(s.id)).sort(byId).map(stripSection);
}

export async function listSections(): Promise<Section[]> {
  return [...t.sections].sort((a, b) => cmp(a.pageId, b.pageId) || cmp(a.anchor, b.anchor)).map(stripSection);
}

export async function listIndexedPages(): Promise<{ pageId: string; pageTitle: string; pageVersion: number }[]> {
  const pages = new Map<string, { pageId: string; pageTitle: string; pageVersion: number }>();
  for (const s of t.sections) {
    const p = pages.get(s.pageId);
    if (!p) pages.set(s.pageId, { pageId: s.pageId, pageTitle: s.pageTitle, pageVersion: s.pageVersion });
    else {
      if (s.pageTitle > p.pageTitle) p.pageTitle = s.pageTitle;
      if (s.pageVersion > p.pageVersion) p.pageVersion = s.pageVersion;
    }
  }
  return [...pages.values()].sort((a, b) => cmp(a.pageId, b.pageId));
}

export async function upsertTickets(tickets: Ticket[], indexedAt: string): Promise<void> {
  const at = time(indexedAt);
  for (const x of tickets) {
    const rec: TicketRecord = { ...clone(x), resolvedAt: timeN(x.resolvedAt), indexedAt: at };
    const i = t.tickets.findIndex((y) => y.issueKey === x.issueKey);
    if (i >= 0) t.tickets[i] = rec;
    else t.tickets.push(rec);
  }
}

export async function getTickets(issueKeys: string[]): Promise<Ticket[]> {
  const want = inSet(issueKeys);
  return t.tickets.filter((x) => want.has(x.issueKey)).sort((a, b) => cmp(a.issueKey, b.issueKey)).map(stripTicket);
}

export async function listTickets(): Promise<Ticket[]> {
  return [...t.tickets].sort((a, b) => cmp(a.issueKey, b.issueKey)).map(stripTicket);
}

export async function countIndex(): Promise<{ pages: number; sections: number; tickets: number; at: string | null }> {
  const times = [...t.sections.map((s) => s.indexedAt), ...t.tickets.map((x) => x.indexedAt)].sort();
  return {
    pages: new Set(t.sections.map((s) => s.pageId)).size, sections: t.sections.length, tickets: t.tickets.length,
    at: times.length ? times[times.length - 1]! : null,
  };
}

// ---- Reviews, questions, answers, claims, citations ----
export async function getReviewByIssue(issueKey: string): Promise<ReviewRow | null> {
  const r = t.reviews.find((x) => x.issueKey === issueKey);
  return r ? clone(r) : null;
}

export async function getReview(id: string): Promise<ReviewRow | null> {
  const r = t.reviews.find((x) => x.id === id);
  return r ? clone(r) : null;
}

export async function listReviews(): Promise<ReviewRow[]> {
  return clone([...t.reviews].sort((a, b) => cmp(a.createdAt, b.createdAt) || byId(a, b)));
}

export async function ensureReview(row: ReviewRow): Promise<ReviewRow> {
  const existing = t.reviews.find((x) => x.issueKey === row.issueKey);
  if (existing) return clone(existing);
  if (t.reviews.some((x) => x.id === row.id)) throw new Error(`ensureReview: review id ${row.id} is already used by another issue`);
  const rec = normReview(row);
  t.reviews.push(rec);
  return clone(rec);
}

export async function insertQuestions(rows: QuestionRow[]): Promise<void> {
  for (const q of rows) if (!t.questions.some((x) => x.id === q.id)) t.questions.push(normQuestion(q));
}

export async function listQuestions(reviewId: string): Promise<QuestionRow[]> {
  return clone(t.questions.filter((q) => q.reviewId === reviewId).sort((a, b) => a.ordinal - b.ordinal || byId(a, b)));
}

export async function upsertAnswer(row: AnswerRow): Promise<void> {
  t.answers = t.answers.filter((a) => a.id !== row.id && a.questionId !== row.questionId);
  t.answers.push(normAnswer(row));
}

export async function getAnswer(id: string): Promise<AnswerRow | null> {
  const a = t.answers.find((x) => x.id === id);
  return a ? clone(a) : null;
}

export async function listAnswersForReview(reviewId: string): Promise<AnswerRow[]> {
  const ordinal = new Map(t.questions.filter((q) => q.reviewId === reviewId).map((q) => [q.id, q.ordinal]));
  return clone(
    t.answers.filter((a) => ordinal.has(a.questionId)).sort((a, b) => ordinal.get(a.questionId)! - ordinal.get(b.questionId)! || byId(a, b)),
  );
}

export async function setFinalText(answerId: string, finalText: string): Promise<void> {
  const a = t.answers.find((x) => x.id === answerId);
  if (a) a.finalText = finalText;
}

export async function approveAnswers(answerIds: string[], approvedBy: string, approvedAt: string): Promise<number> {
  const at = time(approvedAt);
  const want = inSet(answerIds);
  let n = 0;
  for (const a of t.answers) {
    if (!want.has(a.id)) continue;
    a.approvedBy = approvedBy;
    a.approvedAt = at;
    n++;
  }
  return n;
}

export async function replaceClaims(answerId: string, claims: ClaimRow[], citations: CitationRow[]): Promise<void> {
  const oldClaims = inSet(t.claims.filter((c) => c.answerId === answerId).map((c) => c.id));
  t.citations = t.citations.filter((c) => !oldClaims.has(c.claimId));
  t.claims = t.claims.filter((c) => c.answerId !== answerId);
  for (const c of claims) {
    if (t.claims.some((x) => x.id === c.id)) throw new DuplicateKeyError();
    t.claims.push(clone(c));
  }
  for (const c of citations) {
    if (t.citations.some((x) => x.id === c.id)) throw new DuplicateKeyError();
    t.citations.push(clone(c));
  }
}

export async function listClaims(answerIds: string[]): Promise<ClaimRow[]> {
  const want = inSet(answerIds);
  return clone(t.claims.filter((c) => want.has(c.answerId)).sort(byId));
}

export async function listCitations(claimIds: string[]): Promise<CitationRow[]> {
  const want = inSet(claimIds);
  return clone(t.citations.filter((c) => want.has(c.claimId)).sort(byId));
}

export async function refreshCitations(rows: Pick<CitationRow, 'id' | 'hashAtCite' | 'pageVersionAtCite' | 'statusAtCite'>[]): Promise<void> {
  for (const r of rows) {
    const c = t.citations.find((x) => x.id === r.id);
    if (!c) continue;
    c.hashAtCite = r.hashAtCite;
    c.pageVersionAtCite = r.pageVersionAtCite;
    c.statusAtCite = r.statusAtCite;
  }
}

// ---- Sent answers ----
export async function insertSentAnswers(rows: SentAnswerRow[]): Promise<void> {
  for (const s of rows) if (!t.sentAnswers.some((x) => x.id === s.id)) t.sentAnswers.push(normSent(s));
}

const sentOrder = (a: SentAnswerRow, b: SentAnswerRow): number => cmp(a.exportedAt, b.exportedAt) || byId(a, b);

export async function listSentForReview(reviewId: string): Promise<SentAnswerRow[]> {
  return clone(t.sentAnswers.filter((s) => s.reviewId === reviewId).sort(sentOrder));
}

export async function getSentAnswers(ids: string[]): Promise<SentAnswerRow[]> {
  const want = inSet(ids);
  return clone(t.sentAnswers.filter((s) => want.has(s.id)).sort(byId));
}

function sentCitations(keep: (c: CitationRow) => boolean): SentCitation[] {
  const out: SentCitation[] = [];
  for (const sent of [...t.sentAnswers].sort(sentOrder)) {
    if (sent.state === 'resolved') continue;
    const answer = t.answers.find((a) => a.id === sent.answerId);
    const question = answer ? t.questions.find((q) => q.id === answer.questionId) : undefined;
    if (!answer || !question) continue; // the SQL joins are inner joins
    for (const claim of t.claims.filter((c) => c.answerId === sent.answerId && c.kept).sort(byId)) {
      for (const citation of t.citations.filter((c) => c.claimId === claim.id && keep(c)).sort(byId)) {
        out.push(clone({ sent, claim, citation, question: question.text }));
      }
    }
  }
  return out;
}

export async function listSentCitingPage(pageId: string): Promise<SentCitation[]> {
  const ids = inSet(t.sections.filter((s) => s.pageId === pageId).map((s) => s.id));
  return sentCitations((c) => c.sectionId !== null && ids.has(c.sectionId));
}

export async function listSentCitingTicket(issueKey: string): Promise<SentCitation[]> {
  return sentCitations((c) => c.kind === 'done_work' && c.issueKey === issueKey);
}

export async function setSentState(ids: string[], state: SentState): Promise<void> {
  const want = inSet(ids);
  for (const s of t.sentAnswers) if (want.has(s.id)) s.state = state;
}

export async function listSentAtRisk(customer?: string): Promise<SentAnswerRow[]> {
  return clone(t.sentAnswers.filter((s) => s.state === 'at_risk' && (customer === undefined || s.customer === customer)).sort(sentOrder));
}

export async function listAllSent(): Promise<SentAnswerRow[]> {
  return clone([...t.sentAnswers].sort(sentOrder));
}

// ---- Change events, impacts, review tasks ----
export async function insertChangeEvent(row: ChangeEventRow): Promise<{ event: ChangeEventRow; inserted: boolean }> {
  const dup = t.changeEvents.find((c) => c.sourceRef === row.sourceRef && c.sourceVersion === row.sourceVersion); // uq_change
  if (dup) return { event: clone(dup), inserted: false };
  if (t.changeEvents.some((c) => c.id === row.id)) throw new DuplicateKeyError(); // same id, different change: not a dedupe
  const rec = normChange(row);
  t.changeEvents.push(rec);
  return { event: clone(rec), inserted: true };
}

export async function getChangeEvent(id: string): Promise<ChangeEventRow | null> {
  const c = t.changeEvents.find((x) => x.id === id);
  return c ? clone(c) : null;
}

export async function listChangeEvents(): Promise<ChangeEventRow[]> {
  return clone([...t.changeEvents].sort((a, b) => cmp(a.detectedAt, b.detectedAt) || byId(a, b)));
}

export async function insertImpacts(rows: ImpactRecord[]): Promise<number> {
  let n = 0;
  for (const i of rows) {
    const dup = t.impacts.some((x) => x.id === i.id || (x.changeEventId === i.changeEventId && x.sentAnswerId === i.sentAnswerId)); // uq_impact
    if (dup) continue;
    t.impacts.push(normImpact(i));
    n++;
  }
  return n;
}

export async function listImpacts(changeEventId: string): Promise<ImpactRecord[]> {
  return clone(t.impacts.filter((i) => i.changeEventId === changeEventId).sort(byId));
}

export async function listImpactsForSent(sentAnswerIds: string[]): Promise<ImpactRecord[]> {
  const want = inSet(sentAnswerIds);
  return clone(t.impacts.filter((i) => want.has(i.sentAnswerId)).sort(byId));
}

export async function getImpact(id: string): Promise<ImpactRecord | null> {
  const i = t.impacts.find((x) => x.id === id);
  return i ? clone(i) : null;
}

export async function updateImpact(
  id: string,
  patch: Partial<Pick<ImpactRecord, 'verdict' | 'reason' | 'suggestedAnswer' | 'jiraTaskKey' | 'reopenedBy' | 'reopenedAt'>>,
): Promise<void> {
  const i = t.impacts.find((x) => x.id === id);
  if (!i) return;
  if (patch.verdict !== undefined) i.verdict = patch.verdict;
  if (patch.reason !== undefined) i.reason = patch.reason;
  if (patch.suggestedAnswer !== undefined) i.suggestedAnswer = patch.suggestedAnswer;
  if (patch.jiraTaskKey !== undefined) i.jiraTaskKey = patch.jiraTaskKey;
  if (patch.reopenedBy !== undefined) i.reopenedBy = patch.reopenedBy;
  if (patch.reopenedAt !== undefined) i.reopenedAt = timeN(patch.reopenedAt);
}

export async function lockReviewTask(changeEventId: string, reviewId: string, placeholderKey: string): Promise<boolean> {
  if (t.reviewTasks.some((r) => r.changeEventId === changeEventId && r.reviewId === reviewId)) return false; // primary key
  t.reviewTasks.push({ changeEventId, reviewId, jiraTaskKey: placeholderKey });
  return true;
}

export async function setReviewTaskKey(changeEventId: string, reviewId: string, jiraTaskKey: string): Promise<void> {
  const r = t.reviewTasks.find((x) => x.changeEventId === changeEventId && x.reviewId === reviewId);
  if (r) r.jiraTaskKey = jiraTaskKey;
}

export async function unlockReviewTask(changeEventId: string, reviewId: string): Promise<void> {
  t.reviewTasks = t.reviewTasks.filter((r) => !(r.changeEventId === changeEventId && r.reviewId === reviewId));
}

export async function getReviewTask(changeEventId: string, reviewId: string): Promise<ReviewTaskRow | null> {
  const r = t.reviewTasks.find((x) => x.changeEventId === changeEventId && x.reviewId === reviewId);
  return r ? clone(r) : null;
}

// ---- Proof run ----
export async function insertProofRun(row: ProofRunRow): Promise<void> {
  if (!t.proofRuns.some((p) => p.id === row.id)) t.proofRuns.push(normProof(row));
}

export async function finishProofRun(id: string, finishedAt: string, results: unknown, counts: unknown, costCents: number): Promise<void> {
  const p = t.proofRuns.find((x) => x.id === id);
  if (!p) return;
  p.finishedAt = time(finishedAt);
  p.results = json(results);
  p.counts = json(counts);
  p.costCents = costCents;
}

export async function getLastProofRun(): Promise<ProofRunRow | null> {
  const last = [...t.proofRuns].sort((a, b) => cmp(b.startedAt, a.startedAt) || cmp(b.id, a.id))[0];
  return last ? clone(last) : null;
}

export async function listDelays(): Promise<{ detectedBy: DetectedBy; delayMs: number }[]> {
  return [...t.changeEvents]
    .filter((c) => c.detectedBy !== 'proof')
    .sort((a, b) => cmp(a.detectedAt, b.detectedAt) || byId(a, b))
    .map((c) => ({ detectedBy: c.detectedBy, delayMs: c.delayMs }));
}

// ---- Sample data ----
export async function deleteReviewData(reviewIds: string[]): Promise<number> {
  const reviews = inSet(reviewIds);
  const questionIds = inSet(t.questions.filter((q) => reviews.has(q.reviewId)).map((q) => q.id));
  const answerIds = inSet(t.answers.filter((a) => questionIds.has(a.questionId)).map((a) => a.id));
  const claimIds = inSet(t.claims.filter((c) => answerIds.has(c.answerId)).map((c) => c.id));
  const sentIds = inSet(t.sentAnswers.filter((s) => reviews.has(s.reviewId)).map((s) => s.id));
  let n = 0;
  const drop = <X>(rows: X[], gone: (x: X) => boolean): X[] => {
    const kept = rows.filter((x) => !gone(x));
    n += rows.length - kept.length;
    return kept;
  };
  t.impacts = drop(t.impacts, (i) => sentIds.has(i.sentAnswerId));
  t.reviewTasks = drop(t.reviewTasks, (r) => reviews.has(r.reviewId));
  t.citations = drop(t.citations, (c) => claimIds.has(c.claimId));
  t.claims = drop(t.claims, (c) => answerIds.has(c.answerId));
  t.sentAnswers = drop(t.sentAnswers, (s) => reviews.has(s.reviewId));
  t.answers = drop(t.answers, (a) => questionIds.has(a.questionId));
  t.questions = drop(t.questions, (q) => reviews.has(q.reviewId));
  t.reviews = drop(t.reviews, (r) => reviews.has(r.id));
  return n;
}

export async function listStoredAccounts(): Promise<StoredAccount[]> {
  const latest = (pairs: [string | null, string | null][]): StoredAccount[] => {
    const by = new Map<string, string | null>();
    for (const [id, at] of pairs) {
      if (id === null || id === '' || NOT_ACCOUNT_IDS.includes(id)) continue;
      const prev = by.get(id) ?? null;
      by.set(id, prev === null || (at !== null && at > prev) ? at ?? prev : prev);
    }
    return [...by].map(([accountId, at]) => ({ accountId, at }));
  };
  return [
    ...latest(t.answers.map((a) => [a.approvedBy, a.approvedAt])),
    ...latest(t.impacts.map((i) => [i.reopenedBy, i.reopenedAt])),
  ];
}

export async function eraseAccounts(accountIds: string[]): Promise<number> {
  const gone = inSet(accountIds.filter((id) => id !== ''));
  let n = 0;
  for (const a of t.answers) if (a.approvedBy !== null && gone.has(a.approvedBy)) { a.approvedBy = null; n++; }
  for (const i of t.impacts) if (i.reopenedBy !== null && gone.has(i.reopenedBy)) { i.reopenedBy = null; n++; }
  return n;
}

// Compile-time guard: typecheck fails when this file is missing a repo function or has a different signature.
type RepoApi = typeof RealRepo;
export const memoryRepoShape = {
  upsertSections, deleteSectionsNotIn, deleteSectionsOfPagesNotIn, deleteSampleIndex, getSectionsByPage, getSectionsByIds, listSections, listIndexedPages, upsertTickets, getTickets,
  listTickets, countIndex, getReviewByIssue, getReview, listReviews, ensureReview, insertQuestions, listQuestions, upsertAnswer, getAnswer,
  listAnswersForReview, setFinalText, approveAnswers, replaceClaims, listClaims, listCitations, refreshCitations, insertSentAnswers,
  listSentForReview, getSentAnswers, listSentCitingPage, listSentCitingTicket, setSentState, listSentAtRisk, listAllSent, insertChangeEvent,
  getChangeEvent, listChangeEvents, insertImpacts, listImpacts, listImpactsForSent, getImpact, updateImpact, lockReviewTask,
  setReviewTaskKey, unlockReviewTask, getReviewTask, insertProofRun, finishProofRun, getLastProofRun, listDelays, deleteReviewData,
  listStoredAccounts, eraseAccounts,
} satisfies RepoApi;

// Reverse direction: the real repo may not gain a function this twin lacks.
type _Missing = Exclude<keyof RepoApi, keyof typeof memoryRepoShape>;
export const memoryRepoCoversRepo: [_Missing] extends [never] ? true : never = true;
