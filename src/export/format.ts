// WP-08: the export file layout. Columns: #, Question, Answer, Status, Sources. Formula-safe cells.
// Quoting and the leading-quote rule live in src/import/csv.ts (`writeDelimited`), so the file we write and the
// parser that reads it back share one definition of a cell.
import type { AnswerStatus } from '../contracts';
import { writeDelimited } from '../import/csv';
import { BOM } from '../import/paste';

export interface ExportLine {
  ordinal: number;
  question: string;
  answer: string;
  status: AnswerStatus;
  /** Source titles, e.g. "Encryption Policy › Backups", "SEC-412". */
  sources: string[];
}

const HEADER = ['#', 'Question', 'Answer', 'Status', 'Sources'];

/** Several sources share one cell. A semicolon reads naturally and is not a delimiter of either format. */
const SOURCE_SEPARATOR = '; ';

/**
 * CSV starts with a UTF-8 byte order mark. Without it Excel guesses the file is in the old Windows code page and
 * garbles accented letters and the "›" in a source title. TSV is for pasting into a sheet, where the mark would
 * land in the first cell, so it has none.
 */
export function formatExport(lines: ExportLine[], format: 'csv' | 'tsv'): string {
  const rows = [HEADER, ...lines.map((l) => [String(l.ordinal), l.question, l.answer, statusWord(l.status), l.sources.join(SOURCE_SEPARATOR)])];
  const body = writeDelimited(rows, format === 'csv' ? ',' : '\t');
  return format === 'csv' ? `${BOM}${body}` : body;
}

/** Longest customer part of a file name: keeps the whole name short enough for any file system and any mail client. */
const MAX_CUSTOMER_CHARS = 40;

/** e.g. "Globex-security-review-2026-12-01.csv". */
export function exportFileName(customer: string, isoDate: string, format: 'csv' | 'tsv'): string {
  const safe = customer
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // "Müller" becomes "Muller" instead of "M-ller"
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_CUSTOMER_CHARS)
    .replace(/-+$/g, '');
  return `${safe === '' ? 'Customer' : safe}-security-review-${isoDate.slice(0, 10)}.${format}`;
}

/** The plain status word for the file: Supported, Policy only, No evidence. */
export function statusWord(status: AnswerStatus): string {
  switch (status) {
    case 'supported': return 'Supported';
    case 'policy_only': return 'Policy only';
    case 'no_evidence': return 'No evidence';
  }
}
