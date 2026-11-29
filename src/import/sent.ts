// WP-23: parses pasted or uploaded question and answer pairs with customer and date (design screen G).
// No AI. Reuses the WP-03 parser. Columns are found by header words: question, answer (response, reply),
// customer (client, company), date (sent, sent on). Missing customer or date falls back to the defaults.
import type { RecordRowInput } from '../contracts';
import { notImplemented } from '../stub';

export interface ParsedRecorded {
  rows: RecordRowInput[];
  warnings: string[];
}

export function parseRecorded(text: string, defaultCustomer: string | null, defaultSentOn: string | null): ParsedRecorded { notImplemented('WP-23', text, defaultCustomer, defaultSentOn); }

/** A plain one-line problem with the row, e.g. "Row 4 has no answer", or null when it can be recorded. */
export function rowProblem(row: RecordRowInput): string | null { notImplemented('WP-23', row); }

/** Accepts YYYY-MM-DD, M/D/YYYY and "Nov 23, 2026"; returns YYYY-MM-DD or null. */
export function parseSentDate(text: string): string | null { notImplemented('WP-23', text); }
