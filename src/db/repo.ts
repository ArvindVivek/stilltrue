// WP-01: typed access to the st_* tables (design 2.3) through `platform().sql`.
// Times cross this boundary as ISO strings ("2026-12-01T10:00:00.000Z"); dates as "YYYY-MM-DD".
// The repo converts them to and from MySQL DATETIME and DATE. JSON columns cross as parsed values.
// Forge SQL has no multi-call transactions: "one transaction" in the design means one multi-row
// statement per chunk, written so a retried job step is idempotent (fixed ids, INSERT IGNORE or upsert).
//
// Conventions every function follows:
// - Only prepared `?` parameters carry values. SQL text is built only from fixed column names and `?` lists.
// - DATETIME columns have no fraction, so times are stored to the second (the fraction is dropped) and read back as
//   "...:SS.000Z". The in-memory twin in test/fakes/memoryRepo.ts does the same.
// - Every list has a fixed ORDER BY so results do not depend on the database's row order.
import type { AnswerStatus, CitationKind, DetectedBy, Section, SectionChange, SentState, Ticket, Verdict } from '../contracts';
import { NOT_ACCOUNT_IDS } from '../config';
import { DuplicateKeyError, platform } from '../platform';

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

// ---- Helpers ----

type Raw = Record<string, unknown>;

/**
 * Rows per statement. Forge SQL runs each statement on its own (no transaction) and limits the size of a
 * statement and its bound parameters. 25 rows (at most about 25 x 11 = 275 parameters) stays well inside
 * that, and a retried step redoes at most one chunk of work.
 */
const CHUNK_SIZE = 25;

function chunks<T>(items: T[], size = CHUNK_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const marks = (n: number): string => Array.from({ length: n }, () => '?').join(', ');
const unique = (ids: string[]): string[] => [...new Set(ids)];
const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** ISO string to MySQL DATETIME text ("2026-12-01 10:00:00", UTC). Throws on an invalid time. */
function toDbTime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}
const toDbTimeN = (iso: string | null): string | null => (iso === null ? null : toDbTime(iso));
/** MySQL DATETIME (a Date, "YYYY-MM-DD HH:MM:SS" or an ISO string) to an ISO string. */
function fromDbTime(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  return new Date(/^\d{4}-\d{2}-\d{2} \d/.test(s) ? `${s.replace(' ', 'T').slice(0, 19)}Z` : s).toISOString();
}
const fromDbTimeN = (v: unknown): string | null => (v === null || v === undefined ? null : fromDbTime(v));
/** DATE columns cross as "YYYY-MM-DD". */
const toDbDate = (d: string): string => d.slice(0, 10);
const fromDbDate = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

const str = (v: unknown): string => String(v);
const strN = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v);
const numN = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const bool = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 'true';
const jsonOut = (v: unknown): string | null => (v === null || v === undefined ? null : JSON.stringify(v));
const jsonIn = (v: unknown): unknown => {
  if (v === null || v === undefined) return null;
  return typeof v === 'string' ? JSON.parse(v) : v;
};

const query = (sql: string, params: unknown[] = []): Promise<Raw[]> => platform().sql.query<Raw>(sql, params);
const execute = (sql: string, params: unknown[] = []): Promise<{ affectedRows: number }> => platform().sql.execute(sql, params);

/** Multi-row insert, one statement per chunk. Returns the sum of affected rows. */
async function insertRows<T>(head: string, colCount: number, rows: T[], toParams: (r: T) => unknown[], tail = ''): Promise<number> {
  let affected = 0;
  for (const part of chunks(rows)) {
    const tuple = `(${marks(colCount)})`;
    const sql = `${head} VALUES ${Array.from({ length: part.length }, () => tuple).join(', ')}${tail}`;
    affected += (await execute(sql, part.flatMap(toParams))).affectedRows;
  }
  return affected;
}

/** Runs `sql` (with one `{IN}` slot) per chunk of ids and concatenates the rows. `lead` params come before the ids. */
async function selectIn(sql: string, ids: string[], lead: unknown[] = []): Promise<Raw[]> {
  const out: Raw[] = [];
  for (const part of chunks(unique(ids))) out.push(...(await query(sql.replace('{IN}', marks(part.length)), [...lead, ...part])));
  return out;
}

/** Runs a write (one `{IN}` slot) per chunk of ids and sums the affected rows. */
async function executeIn(sql: string, ids: string[], lead: unknown[] = []): Promise<number> {
  let affected = 0;
  for (const part of chunks(unique(ids))) affected += (await execute(sql.replace('{IN}', marks(part.length)), [...lead, ...part])).affectedRows;
  return affected;
}

// ---- Row mappers ----

const SECTION_COLS = 'id, page_id, page_title, space_key, page_version, anchor, heading, text, hash';
const mapSection = (r: Raw): Section => ({
  id: str(r.id), pageId: str(r.page_id), pageTitle: str(r.page_title), spaceKey: str(r.space_key), pageVersion: num(r.page_version),
  anchor: str(r.anchor), heading: str(r.heading), text: str(r.text), hash: str(r.hash),
});

const TICKET_COLS = 'issue_key, summary, text, status, status_category, resolved_at';
const mapTicket = (r: Raw): Ticket => ({
  issueKey: str(r.issue_key), summary: str(r.summary), text: str(r.text), status: str(r.status),
  statusCategory: str(r.status_category) as Ticket['statusCategory'], resolvedAt: fromDbTimeN(r.resolved_at),
});

const REVIEW_COLS = 'id, jira_issue_key, customer, created_at';
const mapReview = (r: Raw): ReviewRow => ({ id: str(r.id), issueKey: str(r.jira_issue_key), customer: str(r.customer), createdAt: fromDbTime(r.created_at) });

const QUESTION_COLS = 'id, review_id, ordinal, text, raw_row';
const mapQuestion = (r: Raw): QuestionRow => ({
  id: str(r.id), reviewId: str(r.review_id), ordinal: num(r.ordinal), text: str(r.text), rawRow: jsonIn(r.raw_row) as string[] | null,
});

const ANSWER_COLS = 'id, question_id, draft_text, final_text, status, approved_by, approved_at, origin, expert_task_key';
const mapAnswer = (r: Raw): AnswerRow => ({
  id: str(r.id), questionId: str(r.question_id), draftText: strN(r.draft_text), finalText: strN(r.final_text),
  status: str(r.status) as AnswerStatus, approvedBy: strN(r.approved_by), approvedAt: fromDbTimeN(r.approved_at),
  origin: str(r.origin) as AnswerRow['origin'], expertTaskKey: strN(r.expert_task_key),
});

const CLAIM_COLS = 'id, answer_id, text, kept, drop_reason';
const mapClaim = (r: Raw): ClaimRow => ({ id: str(r.id), answerId: str(r.answer_id), text: str(r.text), kept: bool(r.kept), dropReason: strN(r.drop_reason) });

const CITATION_COLS = 'id, claim_id, kind, section_id, issue_key, quote, hash_at_cite, page_version_at_cite, status_at_cite';
const mapCitation = (r: Raw): CitationRow => ({
  id: str(r.id), claimId: str(r.claim_id), kind: str(r.kind) as CitationKind, sectionId: strN(r.section_id), issueKey: strN(r.issue_key),
  quote: str(r.quote), hashAtCite: strN(r.hash_at_cite), pageVersionAtCite: numN(r.page_version_at_cite), statusAtCite: strN(r.status_at_cite),
});

const SENT_COLS = 'id, answer_id, review_id, customer, exported_at, export_id, answer_text_sent, origin, sent_on, state';
const mapSent = (r: Raw): SentAnswerRow => ({
  id: str(r.id), answerId: str(r.answer_id), reviewId: str(r.review_id), customer: str(r.customer), exportedAt: fromDbTime(r.exported_at),
  exportId: str(r.export_id), answerTextSent: str(r.answer_text_sent), origin: str(r.origin) as SentAnswerRow['origin'],
  sentOn: fromDbDate(r.sent_on), state: str(r.state) as SentState,
});

const CHANGE_COLS = 'id, source_kind, source_ref, source_version, detected_by, changed_sections, source_changed_at, detected_at, delay_ms';
const mapChange = (r: Raw): ChangeEventRow => ({
  id: str(r.id), sourceKind: str(r.source_kind) as ChangeEventRow['sourceKind'], sourceRef: str(r.source_ref), sourceVersion: str(r.source_version),
  detectedBy: str(r.detected_by) as DetectedBy, changedSections: (jsonIn(r.changed_sections) ?? []) as SectionChange[],
  sourceChangedAt: fromDbTime(r.source_changed_at), detectedAt: fromDbTime(r.detected_at), delayMs: num(r.delay_ms),
});

const IMPACT_COLS = 'id, change_event_id, sent_answer_id, verdict, reason, rule_upgraded, suggested_answer, jira_task_key, reopened_by, reopened_at';
const mapImpact = (r: Raw): ImpactRecord => ({
  id: str(r.id), changeEventId: str(r.change_event_id), sentAnswerId: str(r.sent_answer_id), verdict: str(r.verdict) as Verdict,
  reason: str(r.reason), ruleUpgraded: bool(r.rule_upgraded), suggestedAnswer: strN(r.suggested_answer), jiraTaskKey: strN(r.jira_task_key),
  reopenedBy: strN(r.reopened_by), reopenedAt: fromDbTimeN(r.reopened_at),
});

const mapProofRun = (r: Raw): ProofRunRow => ({
  id: str(r.id), startedAt: fromDbTime(r.started_at), finishedAt: fromDbTimeN(r.finished_at), results: jsonIn(r.results),
  counts: jsonIn(r.counts), costCents: numN(r.cost_cents),
});

// ---- Sections and tickets (index) ----
// Upserts keyed by the deterministic id (sections) or issue key (tickets), so re-indexing a page rewrites the same rows.
export async function upsertSections(sections: Section[], indexedAt: string): Promise<void> {
  const at = toDbTime(indexedAt);
  await insertRows(
    `INSERT INTO st_section (${SECTION_COLS}, indexed_at)`, 10, sections,
    (s) => [s.id, s.pageId, s.pageTitle, s.spaceKey, s.pageVersion, s.anchor, s.heading, s.text, s.hash, at],
    ' ON DUPLICATE KEY UPDATE page_id = VALUES(page_id), page_title = VALUES(page_title), space_key = VALUES(space_key),'
      + ' page_version = VALUES(page_version), anchor = VALUES(anchor), heading = VALUES(heading), text = VALUES(text),'
      + ' hash = VALUES(hash), indexed_at = VALUES(indexed_at)',
  );
}

/** Deletes this page's sections whose id is not in `keepIds`. Returns the number deleted. */
export async function deleteSectionsNotIn(pageId: string, keepIds: string[]): Promise<number> {
  // Read the page's ids first and delete the stale ones by id in chunks: a single NOT IN over a long keep list
  // would not fit in one statement, and chunking a NOT IN would delete the wrong rows.
  const keep = new Set(keepIds);
  const stale = (await query('SELECT id FROM st_section WHERE page_id = ?', [pageId])).map((r) => str(r.id)).filter((id) => !keep.has(id));
  return executeIn('DELETE FROM st_section WHERE page_id = ? AND id IN ({IN})', stale, [pageId]);
}

/**
 * Deletes the sections of every page not in `seenPageIds` (pages a full index no longer finds: deleted, moved,
 * or in a space taken out of Setup), except sections a citation still points at, which the records need.
 * Without it the index kept deleted pages forever: on cg26-build, Remove sample data, Load sample data and Re-index
 * showed 26 pages for a 13-page space, and drafts could cite pages that are gone. Returns the number deleted.
 */
export async function deleteSectionsOfPagesNotIn(seenPageIds: string[]): Promise<number> {
  const seen = new Set(seenPageIds);
  const stale = (await query('SELECT s.id, s.page_id FROM st_section s LEFT JOIN st_citation c ON c.section_id = s.id WHERE c.id IS NULL'))
    .filter((r) => !seen.has(str(r.page_id))).map((r) => str(r.id));
  return executeIn('DELETE FROM st_section WHERE id IN ({IN})', stale);
}

/** Remove sample data: the sample space's sections and the sample project's tickets. Returns the number deleted. */
export async function deleteSampleIndex(spaceKey: string, projectKey: string): Promise<number> {
  const sections = (await execute('DELETE FROM st_section WHERE space_key = ?', [spaceKey])).affectedRows;
  const tickets = (await execute('DELETE FROM st_ticket WHERE issue_key LIKE ?', [`${projectKey}-%`])).affectedRows;
  return sections + tickets;
}

export async function getSectionsByPage(pageId: string): Promise<Section[]> {
  return (await query(`SELECT ${SECTION_COLS} FROM st_section WHERE page_id = ? ORDER BY anchor`, [pageId])).map(mapSection);
}

export async function getSectionsByIds(ids: string[]): Promise<Section[]> {
  return (await selectIn(`SELECT ${SECTION_COLS} FROM st_section WHERE id IN ({IN})`, ids)).map(mapSection).sort(byId);
}

export async function listSections(): Promise<Section[]> {
  return (await query(`SELECT ${SECTION_COLS} FROM st_section ORDER BY page_id, anchor`)).map(mapSection);
}

/** One row per indexed page: what the sweep compares against the live version. */
export async function listIndexedPages(): Promise<{ pageId: string; pageTitle: string; pageVersion: number }[]> {
  // MAX() picks one value per page even if a re-index is half done and the sections disagree.
  const rows = await query(
    'SELECT page_id, MAX(page_title) AS page_title, MAX(page_version) AS page_version FROM st_section GROUP BY page_id ORDER BY page_id',
  );
  return rows.map((r) => ({ pageId: str(r.page_id), pageTitle: str(r.page_title), pageVersion: num(r.page_version) }));
}

export async function upsertTickets(tickets: Ticket[], indexedAt: string): Promise<void> {
  const at = toDbTime(indexedAt);
  await insertRows(
    `INSERT INTO st_ticket (${TICKET_COLS}, indexed_at)`, 7, tickets,
    (t) => [t.issueKey, t.summary, t.text, t.status, t.statusCategory, toDbTimeN(t.resolvedAt), at],
    ' ON DUPLICATE KEY UPDATE summary = VALUES(summary), text = VALUES(text), status = VALUES(status),'
      + ' status_category = VALUES(status_category), resolved_at = VALUES(resolved_at), indexed_at = VALUES(indexed_at)',
  );
}

export async function getTickets(issueKeys: string[]): Promise<Ticket[]> {
  return (await selectIn(`SELECT ${TICKET_COLS} FROM st_ticket WHERE issue_key IN ({IN})`, issueKeys))
    .map(mapTicket)
    .sort((a, b) => (a.issueKey < b.issueKey ? -1 : a.issueKey > b.issueKey ? 1 : 0));
}

export async function listTickets(): Promise<Ticket[]> {
  return (await query(`SELECT ${TICKET_COLS} FROM st_ticket ORDER BY issue_key`)).map(mapTicket);
}

export async function countIndex(): Promise<{ pages: number; sections: number; tickets: number; at: string | null }> {
  const [r] = await query(
    'SELECT (SELECT COUNT(DISTINCT page_id) FROM st_section) AS pages, (SELECT COUNT(*) FROM st_section) AS sections,'
      + ' (SELECT COUNT(*) FROM st_ticket) AS tickets, (SELECT MAX(indexed_at) FROM st_section) AS section_at,'
      + ' (SELECT MAX(indexed_at) FROM st_ticket) AS ticket_at',
  );
  if (!r) return { pages: 0, sections: 0, tickets: 0, at: null };
  const times = [fromDbTimeN(r.section_at), fromDbTimeN(r.ticket_at)].filter((t): t is string => t !== null).sort();
  return { pages: num(r.pages), sections: num(r.sections), tickets: num(r.tickets), at: times.length ? times[times.length - 1]! : null };
}

// ---- Reviews, questions, answers, claims, citations ----
export async function getReviewByIssue(issueKey: string): Promise<ReviewRow | null> {
  const [r] = await query(`SELECT ${REVIEW_COLS} FROM st_review WHERE jira_issue_key = ?`, [issueKey]);
  return r ? mapReview(r) : null;
}

export async function getReview(id: string): Promise<ReviewRow | null> {
  const [r] = await query(`SELECT ${REVIEW_COLS} FROM st_review WHERE id = ?`, [id]);
  return r ? mapReview(r) : null;
}

export async function listReviews(): Promise<ReviewRow[]> {
  return (await query(`SELECT ${REVIEW_COLS} FROM st_review ORDER BY created_at, id`)).map(mapReview);
}

/** Inserts the review unless one exists for the issue; returns the stored row either way. */
export async function ensureReview(row: ReviewRow): Promise<ReviewRow> {
  // INSERT IGNORE: a retry (same id) or a second review of the same issue (uq on jira_issue_key) is a no-op.
  await execute(`INSERT IGNORE INTO st_review (${REVIEW_COLS}) VALUES (?, ?, ?, ?)`, [row.id, row.issueKey, row.customer, toDbTime(row.createdAt)]);
  const stored = await getReviewByIssue(row.issueKey);
  if (!stored) throw new Error(`ensureReview: review id ${row.id} is already used by another issue`);
  return stored;
}

export async function insertQuestions(rows: QuestionRow[]): Promise<void> {
  // INSERT IGNORE keeps a retried step from duplicating or overwriting questions (ids are fixed).
  await insertRows(`INSERT IGNORE INTO st_question (${QUESTION_COLS})`, 5, rows, (q) => [q.id, q.reviewId, q.ordinal, q.text, jsonOut(q.rawRow)]);
}

export async function listQuestions(reviewId: string): Promise<QuestionRow[]> {
  return (await query(`SELECT ${QUESTION_COLS} FROM st_question WHERE review_id = ? ORDER BY ordinal, id`, [reviewId])).map(mapQuestion);
}

/** Insert or replace by id (and by the unique question_id). */
export async function upsertAnswer(row: AnswerRow): Promise<void> {
  // REPLACE removes any row that collides on the primary key or on the unique question_id, then inserts.
  await execute(`REPLACE INTO st_answer (${ANSWER_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    row.id, row.questionId, row.draftText, row.finalText, row.status, row.approvedBy, toDbTimeN(row.approvedAt), row.origin, row.expertTaskKey,
  ]);
}

export async function getAnswer(id: string): Promise<AnswerRow | null> {
  const [r] = await query(`SELECT ${ANSWER_COLS} FROM st_answer WHERE id = ?`, [id]);
  return r ? mapAnswer(r) : null;
}

export async function listAnswersForReview(reviewId: string): Promise<AnswerRow[]> {
  const cols = ANSWER_COLS.split(', ').map((c) => `a.${c}`).join(', ');
  const rows = await query(
    `SELECT ${cols} FROM st_answer a JOIN st_question q ON q.id = a.question_id WHERE q.review_id = ? ORDER BY q.ordinal, a.id`,
    [reviewId],
  );
  return rows.map(mapAnswer);
}

export async function setFinalText(answerId: string, finalText: string): Promise<void> {
  await execute('UPDATE st_answer SET final_text = ? WHERE id = ?', [finalText, answerId]);
}

export async function approveAnswers(answerIds: string[], approvedBy: string, approvedAt: string): Promise<number> {
  // The count is what the database reports as affected: answers that exist (a re-approval rewrites the same values).
  return executeIn('UPDATE st_answer SET approved_by = ?, approved_at = ? WHERE id IN ({IN})', answerIds, [approvedBy, toDbTime(approvedAt)]);
}

/** Deletes this answer's claims and their citations, then writes the given ones (idempotent on retry). */
export async function replaceClaims(answerId: string, claims: ClaimRow[], citations: CitationRow[]): Promise<void> {
  // Delete in child-first order. A crash between statements leaves a partial write that the retry clears first.
  await execute('DELETE FROM st_citation WHERE claim_id IN (SELECT id FROM st_claim WHERE answer_id = ?)', [answerId]);
  await execute('DELETE FROM st_claim WHERE answer_id = ?', [answerId]);
  await insertRows(`INSERT INTO st_claim (${CLAIM_COLS})`, 5, claims, (c) => [c.id, c.answerId, c.text, c.kept ? 1 : 0, c.dropReason]);
  await insertRows(`INSERT INTO st_citation (${CITATION_COLS})`, 9, citations, (c) => [
    c.id, c.claimId, c.kind, c.sectionId, c.issueKey, c.quote, c.hashAtCite, c.pageVersionAtCite, c.statusAtCite,
  ]);
}

export async function listClaims(answerIds: string[]): Promise<ClaimRow[]> {
  return (await selectIn(`SELECT ${CLAIM_COLS} FROM st_claim WHERE answer_id IN ({IN})`, answerIds)).map(mapClaim).sort(byId);
}

export async function listCitations(claimIds: string[]): Promise<CitationRow[]> {
  return (await selectIn(`SELECT ${CITATION_COLS} FROM st_citation WHERE claim_id IN ({IN})`, claimIds)).map(mapCitation).sort(byId);
}

/** Export refreshes hash_at_cite, page_version_at_cite and status_at_cite to the current index values. */
export async function refreshCitations(rows: Pick<CitationRow, 'id' | 'hashAtCite' | 'pageVersionAtCite' | 'statusAtCite'>[]): Promise<void> {
  // One UPDATE per citation (each row gets its own values); a chunk runs together, then the next chunk.
  for (const part of chunks(rows)) {
    await Promise.all(part.map((c) => execute(
      'UPDATE st_citation SET hash_at_cite = ?, page_version_at_cite = ?, status_at_cite = ? WHERE id = ?',
      [c.hashAtCite, c.pageVersionAtCite, c.statusAtCite, c.id],
    )));
  }
}

// ---- Sent answers ----
export async function insertSentAnswers(rows: SentAnswerRow[]): Promise<void> {
  // INSERT IGNORE: a retried export step must not reset the state of a row a later change already flagged.
  await insertRows(`INSERT IGNORE INTO st_sent_answer (${SENT_COLS})`, 10, rows, (s) => [
    s.id, s.answerId, s.reviewId, s.customer, toDbTime(s.exportedAt), s.exportId, s.answerTextSent, s.origin, toDbDate(s.sentOn), s.state,
  ]);
}

export async function listSentForReview(reviewId: string): Promise<SentAnswerRow[]> {
  return (await query(`SELECT ${SENT_COLS} FROM st_sent_answer WHERE review_id = ? ORDER BY exported_at, id`, [reviewId])).map(mapSent);
}

export async function getSentAnswers(ids: string[]): Promise<SentAnswerRow[]> {
  return (await selectIn(`SELECT ${SENT_COLS} FROM st_sent_answer WHERE id IN ({IN})`, ids)).map(mapSent).sort(byId);
}

const aliasCols = (alias: string, prefix: string, cols: string): string =>
  cols.split(', ').map((c) => `${alias}.${c} AS ${prefix}_${c}`).join(', ');
/** The columns of one table out of a joined row, with the alias prefix removed. */
const sub = (r: Raw, prefix: string): Raw => {
  const out: Raw = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith(`${prefix}_`)) out[k.slice(prefix.length + 1)] = v;
  return out;
};

const SENT_CITATION_SELECT = `SELECT ${aliasCols('sa', 'sa', SENT_COLS)}, ${aliasCols('c', 'c', CLAIM_COLS)}, ${aliasCols('ci', 'ci', CITATION_COLS)}, q.text AS question
FROM st_sent_answer sa
JOIN st_claim c ON c.answer_id = sa.answer_id AND c.kept = ?
JOIN st_citation ci ON ci.claim_id = c.id
JOIN st_answer a ON a.id = sa.answer_id
JOIN st_question q ON q.id = a.question_id`;
const SENT_CITATION_ORDER = 'ORDER BY sa.exported_at, sa.id, c.id, ci.id';

const mapSentCitation = (r: Raw): SentCitation => ({
  sent: mapSent(sub(r, 'sa')), claim: mapClaim(sub(r, 'c')), citation: mapCitation(sub(r, 'ci')), question: str(r.question),
});

/**
 * Sent answers (state != resolved) with a kept claim citing any section of the page.
 * It joins st_section, so call it before `deleteSectionsNotIn` removes a section the change watch still has to find.
 */
export async function listSentCitingPage(pageId: string): Promise<SentCitation[]> {
  const rows = await query(
    `${SENT_CITATION_SELECT}\nJOIN st_section s ON s.id = ci.section_id\nWHERE s.page_id = ? AND sa.state <> ?\n${SENT_CITATION_ORDER}`,
    [1, pageId, 'resolved'],
  );
  return rows.map(mapSentCitation);
}

/** Sent answers (state != resolved) with a kept claim citing the ticket as done_work. */
export async function listSentCitingTicket(issueKey: string): Promise<SentCitation[]> {
  const rows = await query(
    `${SENT_CITATION_SELECT}\nWHERE ci.kind = ? AND ci.issue_key = ? AND sa.state <> ?\n${SENT_CITATION_ORDER}`,
    [1, 'done_work', issueKey, 'resolved'],
  );
  return rows.map(mapSentCitation);
}

export async function setSentState(ids: string[], state: SentState): Promise<void> {
  await executeIn('UPDATE st_sent_answer SET state = ? WHERE id IN ({IN})', ids, [state]);
}

export async function listSentAtRisk(customer?: string): Promise<SentAnswerRow[]> {
  const rows = customer === undefined
    ? await query(`SELECT ${SENT_COLS} FROM st_sent_answer WHERE state = ? ORDER BY exported_at, id`, ['at_risk'])
    : await query(`SELECT ${SENT_COLS} FROM st_sent_answer WHERE state = ? AND customer = ? ORDER BY exported_at, id`, ['at_risk', customer]);
  return rows.map(mapSent);
}

export async function listAllSent(): Promise<SentAnswerRow[]> {
  return (await query(`SELECT ${SENT_COLS} FROM st_sent_answer ORDER BY exported_at, id`)).map(mapSent);
}

// ---- Change events, impacts, review tasks ----
/** Inserts unless (source_ref, source_version) exists (uq_change). Returns the stored event and whether it is new. */
export async function insertChangeEvent(row: ChangeEventRow): Promise<{ event: ChangeEventRow; inserted: boolean }> {
  try {
    await execute(`INSERT INTO st_change_event (${CHANGE_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      row.id, row.sourceKind, row.sourceRef, row.sourceVersion, row.detectedBy, JSON.stringify(row.changedSections),
      toDbTime(row.sourceChangedAt), toDbTime(row.detectedAt), row.delayMs,
    ]);
    return { event: (await getChangeEvent(row.id)) ?? row, inserted: true };
  } catch (e) {
    if (!(e instanceof DuplicateKeyError)) throw e;
    const [r] = await query(`SELECT ${CHANGE_COLS} FROM st_change_event WHERE source_ref = ? AND source_version = ?`, [row.sourceRef, row.sourceVersion]);
    if (!r) throw e; // the id collided with a different change: not a dedupe, so surface it
    return { event: mapChange(r), inserted: false };
  }
}

export async function getChangeEvent(id: string): Promise<ChangeEventRow | null> {
  const [r] = await query(`SELECT ${CHANGE_COLS} FROM st_change_event WHERE id = ?`, [id]);
  return r ? mapChange(r) : null;
}

export async function listChangeEvents(): Promise<ChangeEventRow[]> {
  return (await query(`SELECT ${CHANGE_COLS} FROM st_change_event ORDER BY detected_at, id`)).map(mapChange);
}

/** Inserts; rows that hit uq_impact (change_event_id, sent_answer_id) are skipped. Returns the number inserted. */
export async function insertImpacts(rows: ImpactRecord[]): Promise<number> {
  // INSERT IGNORE skips a row that hits uq_impact (or a repeated id) and reports only the rows it wrote.
  return insertRows(`INSERT IGNORE INTO st_impact (${IMPACT_COLS})`, 10, rows, (i) => [
    i.id, i.changeEventId, i.sentAnswerId, i.verdict, i.reason, i.ruleUpgraded ? 1 : 0, i.suggestedAnswer, i.jiraTaskKey, i.reopenedBy, toDbTimeN(i.reopenedAt),
  ]);
}

export async function listImpacts(changeEventId: string): Promise<ImpactRecord[]> {
  return (await query(`SELECT ${IMPACT_COLS} FROM st_impact WHERE change_event_id = ? ORDER BY id`, [changeEventId])).map(mapImpact);
}

export async function listImpactsForSent(sentAnswerIds: string[]): Promise<ImpactRecord[]> {
  return (await selectIn(`SELECT ${IMPACT_COLS} FROM st_impact WHERE sent_answer_id IN ({IN})`, sentAnswerIds)).map(mapImpact).sort(byId);
}

export async function getImpact(id: string): Promise<ImpactRecord | null> {
  const [r] = await query(`SELECT ${IMPACT_COLS} FROM st_impact WHERE id = ?`, [id]);
  return r ? mapImpact(r) : null;
}

type ImpactPatch = Partial<Pick<ImpactRecord, 'verdict' | 'reason' | 'suggestedAnswer' | 'jiraTaskKey' | 'reopenedBy' | 'reopenedAt'>>;
// Column names come from this fixed map, never from the caller's keys.
const IMPACT_PATCH_COLUMNS: Record<keyof ImpactPatch, string> = {
  verdict: 'verdict', reason: 'reason', suggestedAnswer: 'suggested_answer', jiraTaskKey: 'jira_task_key', reopenedBy: 'reopened_by', reopenedAt: 'reopened_at',
};

export async function updateImpact(id: string, patch: ImpactPatch): Promise<void> {
  const keys = (Object.keys(IMPACT_PATCH_COLUMNS) as (keyof ImpactPatch)[]).filter((k) => patch[k] !== undefined);
  if (keys.length === 0) return;
  const values = keys.map((k) => (k === 'reopenedAt' ? toDbTimeN(patch.reopenedAt ?? null) : patch[k]));
  await execute(`UPDATE st_impact SET ${keys.map((k) => `${IMPACT_PATCH_COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`, [...values, id]);
}

/** Insert-first lock for one task per (change, review). False when the row already exists. */
export async function lockReviewTask(changeEventId: string, reviewId: string, placeholderKey: string): Promise<boolean> {
  try {
    await execute('INSERT INTO st_review_task (change_event_id, review_id, jira_task_key) VALUES (?, ?, ?)', [changeEventId, reviewId, placeholderKey]);
    return true;
  } catch (e) {
    if (e instanceof DuplicateKeyError) return false;
    throw e;
  }
}

export async function setReviewTaskKey(changeEventId: string, reviewId: string, jiraTaskKey: string): Promise<void> {
  await execute('UPDATE st_review_task SET jira_task_key = ? WHERE change_event_id = ? AND review_id = ?', [jiraTaskKey, changeEventId, reviewId]);
}

export async function unlockReviewTask(changeEventId: string, reviewId: string): Promise<void> {
  await execute('DELETE FROM st_review_task WHERE change_event_id = ? AND review_id = ?', [changeEventId, reviewId]);
}

export async function getReviewTask(changeEventId: string, reviewId: string): Promise<ReviewTaskRow | null> {
  const [r] = await query('SELECT change_event_id, review_id, jira_task_key FROM st_review_task WHERE change_event_id = ? AND review_id = ?', [changeEventId, reviewId]);
  return r ? { changeEventId: str(r.change_event_id), reviewId: str(r.review_id), jiraTaskKey: str(r.jira_task_key) } : null;
}

// ---- Proof run ----
export async function insertProofRun(row: ProofRunRow): Promise<void> {
  await execute('INSERT IGNORE INTO st_proof_run (id, started_at, finished_at, results, counts, cost_cents) VALUES (?, ?, ?, ?, ?, ?)', [
    row.id, toDbTime(row.startedAt), toDbTimeN(row.finishedAt), jsonOut(row.results), jsonOut(row.counts), row.costCents,
  ]);
}

export async function finishProofRun(id: string, finishedAt: string, results: unknown, counts: unknown, costCents: number): Promise<void> {
  await execute('UPDATE st_proof_run SET finished_at = ?, results = ?, counts = ?, cost_cents = ? WHERE id = ?', [
    toDbTime(finishedAt), jsonOut(results), jsonOut(counts), costCents, id,
  ]);
}

export async function getLastProofRun(): Promise<ProofRunRow | null> {
  const [r] = await query('SELECT id, started_at, finished_at, results, counts, cost_cents FROM st_proof_run ORDER BY started_at DESC, id DESC LIMIT 1');
  return r ? mapProofRun(r) : null;
}

/** delay_ms of real (non-proof) change events, for the proof receipt's delay lines. */
export async function listDelays(): Promise<{ detectedBy: DetectedBy; delayMs: number }[]> {
  const rows = await query('SELECT detected_by, delay_ms FROM st_change_event WHERE detected_by <> ? ORDER BY detected_at, id', ['proof']);
  return rows.map((r) => ({ detectedBy: str(r.detected_by) as DetectedBy, delayMs: num(r.delay_ms) }));
}

// ---- Sample data ----
/** Deletes all st_* rows linked to these reviews (Remove sample data). Returns rows deleted. */
export async function deleteReviewData(reviewIds: string[]): Promise<number> {
  // Children first, so an interrupted run leaves only rows whose parents still exist and a retry finishes the job.
  // Change events and the indexed sources are not tied to a review and stay.
  const steps = [
    'DELETE FROM st_impact WHERE sent_answer_id IN (SELECT id FROM st_sent_answer WHERE review_id IN ({IN}))',
    'DELETE FROM st_review_task WHERE review_id IN ({IN})',
    'DELETE FROM st_citation WHERE claim_id IN (SELECT c.id FROM st_claim c JOIN st_answer a ON a.id = c.answer_id JOIN st_question q ON q.id = a.question_id WHERE q.review_id IN ({IN}))',
    'DELETE FROM st_claim WHERE answer_id IN (SELECT a.id FROM st_answer a JOIN st_question q ON q.id = a.question_id WHERE q.review_id IN ({IN}))',
    'DELETE FROM st_sent_answer WHERE review_id IN ({IN})',
    'DELETE FROM st_answer WHERE question_id IN (SELECT id FROM st_question WHERE review_id IN ({IN}))',
    'DELETE FROM st_question WHERE review_id IN ({IN})',
    'DELETE FROM st_review WHERE id IN ({IN})',
  ];
  let deleted = 0;
  for (const part of chunks(unique(reviewIds))) {
    for (const step of steps) deleted += await executeIn(step, part);
  }
  return deleted;
}

// ---- Personal data (kit C20) ----
/** An account id held in a table, with the latest time a row stored it (null when no row has a time). */
export interface StoredAccount { accountId: string; at: string | null }

/**
 * Every Atlassian account id the tables hold: who approved or recorded an answer (st_answer.approved_by) and who
 * reopened a wording-only result (st_impact.reopened_by), each with its latest write time. st_change_event.detected_by
 * is how a change was found (event, sweep, check_now, proof), not a person, so it is not read.
 */
export async function listStoredAccounts(): Promise<StoredAccount[]> {
  const notIn = NOT_ACCOUNT_IDS.map(() => '?').join(', ');
  const reads = [
    `SELECT approved_by AS account_id, MAX(approved_at) AS at FROM st_answer WHERE approved_by IS NOT NULL AND approved_by <> '' AND approved_by NOT IN (${notIn}) GROUP BY approved_by`,
    `SELECT reopened_by AS account_id, MAX(reopened_at) AS at FROM st_impact WHERE reopened_by IS NOT NULL AND reopened_by <> '' AND reopened_by NOT IN (${notIn}) GROUP BY reopened_by`,
  ];
  const out: StoredAccount[] = [];
  for (const sql of reads) {
    for (const r of await query(sql, [...NOT_ACCOUNT_IDS])) out.push({ accountId: str(r.account_id), at: fromDbTimeN(r.at) });
  }
  return out;
}

/**
 * Blanks these accounts wherever a table stores them; the rows stay, since the answers and results are the
 * customer's records. Nothing reads these two columns for a decision (approved_at and reopened_at stay and are
 * what the screens and rules use). Idempotent. Returns the rows changed.
 */
export async function eraseAccounts(accountIds: string[]): Promise<number> {
  const ids = accountIds.filter((id) => id !== '');
  let changed = await executeIn('UPDATE st_answer SET approved_by = NULL WHERE approved_by IN ({IN})', ids);
  changed += await executeIn('UPDATE st_impact SET reopened_by = NULL WHERE reopened_by IN ({IN})', ids);
  return changed;
}
