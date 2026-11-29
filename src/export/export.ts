// WP-08: export a review and write the sent-answer record (design 2.4 Export): one st_sent_answer per
// approved answer with a new export_id, origin 'export', sent_on = today; citations refreshed to the
// current index values first.
import type { SentAnswerRow } from '../db/repo';
import { notImplemented } from '../stub';

export interface ExportResult {
  fileName: string;
  content: string;
  sentCount: number;
}

export async function exportReview(reviewId: string, format: 'csv' | 'tsv'): Promise<ExportResult> { notImplemented('WP-08', reviewId, format); }

/** Shared with WP-23: writes sent-answer rows in chunks of RECORD_SAVE_CHUNK. */
export async function writeSentRecord(rows: SentAnswerRow[]): Promise<void> { notImplemented('WP-08', rows); }
