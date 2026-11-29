// WP-08: export a review and write the sent-answer record (design 2.4 Export): one st_sent_answer per
// approved answer with a new export_id, origin 'export', sent_on = today; citations refreshed to the
// current index values first.
import { createHash, randomUUID } from 'node:crypto';
import { RECORD_SAVE_CHUNK } from '../config';
import type { AnswerStatus, Section, Ticket } from '../contracts';
import * as repo from '../db/repo';
import type { CitationRow, SentAnswerRow } from '../db/repo';
import { platform, todayIso } from '../platform';
import { exportFileName, formatExport, type ExportLine } from './format';

export interface ExportResult {
  fileName: string;
  content: string;
  sentCount: number;
}

/** st_citation.status_at_cite is VARCHAR(16). */
const STATUS_AT_CITE_MAX = 16;

/**
 * The id of the sent-answer row for one answer in one export: a UUID-shaped hash of (exportId, answerId).
 * The same pair always gives the same id, so a retried write hits the primary key and INSERT IGNORE skips it.
 */
export function sentAnswerId(exportId: string, answerId: string): string {
  const h = createHash('sha1').update(`${exportId}#${answerId}`, 'utf8').digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const sectionTitle = (s: Section): string => `${s.pageTitle} › ${s.heading}`;

export async function exportReview(reviewId: string, format: 'csv' | 'tsv'): Promise<ExportResult> {
  const review = await repo.getReview(reviewId);
  if (!review) throw new Error(`exportReview: review ${reviewId} not found`);

  const questions = await repo.listQuestions(reviewId);
  const questionById = new Map(questions.map((q) => [q.id, q]));
  // Only approved answers leave the building and are recorded. listAnswersForReview is in question order.
  // Recorded answers (screen G) were already sent with another tool and already have their st_sent_answer row.
  const approved = (await repo.listAnswersForReview(reviewId))
    .filter((a) => a.origin === 'draft' && a.approvedAt !== null && questionById.has(a.questionId));

  // Kept claims and their citations: what the answer rests on, and what the change watch will compare.
  const claims = (await repo.listClaims(approved.map((a) => a.id))).filter((c) => c.kept);
  const citations = await repo.listCitations(claims.map((c) => c.id));
  const sections = new Map((await repo.getSectionsByIds(citations.flatMap((c) => (c.sectionId ? [c.sectionId] : [])))).map((s) => [s.id, s]));
  const tickets = new Map((await repo.getTickets(citations.flatMap((c) => (c.issueKey ? [c.issueKey] : [])))).map((t) => [t.issueKey, t]));

  // Refresh to the current index values so the record says what was true when the answer was sent. A source that
  // is no longer indexed keeps the values from draft time (the change watch will still see it differ).
  await repo.refreshCitations(citations.flatMap((c) => refreshed(c, sections, tickets)));

  const claimsByAnswer = new Map<string, string[]>();
  for (const c of claims) claimsByAnswer.set(c.answerId, [...(claimsByAnswer.get(c.answerId) ?? []), c.id]);
  const citationsByClaim = new Map<string, CitationRow[]>();
  for (const c of citations) citationsByClaim.set(c.claimId, [...(citationsByClaim.get(c.claimId) ?? []), c]);

  const lines: ExportLine[] = approved.map((a) => {
    const q = questionById.get(a.questionId)!;
    const titles: string[] = [];
    for (const claimId of claimsByAnswer.get(a.id) ?? []) {
      for (const c of citationsByClaim.get(claimId) ?? []) {
        const section = c.sectionId ? sections.get(c.sectionId) : undefined;
        const title = section ? sectionTitle(section) : c.issueKey ?? null;
        if (title !== null && !titles.includes(title)) titles.push(title);
      }
    }
    return { ordinal: q.ordinal, question: q.text, answer: a.finalText ?? a.draftText ?? '', status: a.status as AnswerStatus, sources: titles };
  });

  // A new export_id every time: exporting twice records two sends, which is what happened.
  const exportId = randomUUID();
  const now = platform().now();
  const exportedAt = now.toISOString();
  const sentOn = todayIso();
  const rows: SentAnswerRow[] = approved.map((a, i) => ({
    id: sentAnswerId(exportId, a.id), answerId: a.id, reviewId, customer: review.customer, exportedAt, exportId,
    answerTextSent: lines[i]!.answer, origin: 'export', sentOn, state: 'ok',
  }));
  // The record is written before the file is handed back: never give out a file whose answers are not watched.
  await writeSentRecord(rows);

  return { fileName: exportFileName(review.customer, sentOn, format), content: formatExport(lines, format), sentCount: rows.length };
}

function refreshed(c: CitationRow, sections: Map<string, Section>, tickets: Map<string, Ticket>): Pick<CitationRow, 'id' | 'hashAtCite' | 'pageVersionAtCite' | 'statusAtCite'>[] {
  const section = c.sectionId ? sections.get(c.sectionId) : undefined;
  if (section) return [{ id: c.id, hashAtCite: section.hash, pageVersionAtCite: section.pageVersion, statusAtCite: null }];
  const ticket = c.issueKey ? tickets.get(c.issueKey) : undefined;
  if (ticket) return [{ id: c.id, hashAtCite: null, pageVersionAtCite: null, statusAtCite: ticket.status.slice(0, STATUS_AT_CITE_MAX) }];
  return [];
}

/**
 * Shared with WP-23: writes sent-answer rows in chunks of RECORD_SAVE_CHUNK.
 *
 * Forge SQL has no transactions, so a crash can leave some chunks written. That is safe to repeat: the caller gives
 * every row a fixed id (for an export, `sentAnswerId(exportId, answerId)`, so one row per answer per export) and
 * the repo inserts with INSERT IGNORE. A retried step skips rows that exist (it never duplicates them, and never
 * resets the state of a row the change watch has already flagged) and writes the ones that are missing.
 */
export async function writeSentRecord(rows: SentAnswerRow[]): Promise<void> {
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()]; // a repeated id inside one call is the same row
  for (let i = 0; i < unique.length; i += RECORD_SAVE_CHUNK) {
    await repo.insertSentAnswers(unique.slice(i, i + RECORD_SAVE_CHUNK));
  }
}
