// WP-08: the export file layout. Columns: #, Question, Answer, Status, Sources. Formula-safe cells.
import type { AnswerStatus } from '../contracts';
import { notImplemented } from '../stub';

export interface ExportLine {
  ordinal: number;
  question: string;
  answer: string;
  status: AnswerStatus;
  /** Source titles, e.g. "Encryption Policy › Backups", "SEC-412". */
  sources: string[];
}

export function formatExport(lines: ExportLine[], format: 'csv' | 'tsv'): string { notImplemented('WP-08', lines, format); }

/** e.g. "Globex-security-review-2026-12-01.csv". */
export function exportFileName(customer: string, isoDate: string, format: 'csv' | 'tsv'): string { notImplemented('WP-08', customer, isoDate, format); }

/** The plain status word for the file: Supported, Policy only, No evidence. */
export function statusWord(status: AnswerStatus): string { notImplemented('WP-08', status); }
