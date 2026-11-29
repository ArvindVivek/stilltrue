// WP-03: CSV and TSV parsing with auto-detect (spike S2), and the formula-safe writer used by export.
// Caps: MAX_QUESTIONS rows and MAX_IMPORT_BYTES (src/config.ts). Pick the question column by header
// words (question, requirement, control, item), else the column with the longest text.
import type { ParsedQuestions } from '../contracts';
import { notImplemented } from '../stub';

export type Delimiter = ',' | '\t';

/** RFC 4180 parsing: quoted fields, doubled quotes, quoted line breaks, BOM and CRLF. */
export function parseDelimited(text: string, delimiter: Delimiter): string[][] { notImplemented('WP-03', text, delimiter); }

/** A tab in the first line means TSV; a comma means CSV; null means plain lines. */
export function detectDelimiter(text: string): Delimiter | null { notImplemented('WP-03', text); }

/** Index of the column that holds the question text. */
export function pickQuestionColumn(header: string[], rows: string[][]): number { notImplemented('WP-03', header, rows); }

/** format 'auto' detects CSV, TSV or plain lines (paste.ts); 'csv' forces CSV. */
export function parseQuestions(text: string, format: 'auto' | 'csv'): ParsedQuestions { notImplemented('WP-03', text, format); }

/** Prefixes a cell that starts with = + - @ (or tab, CR) with a single quote so spreadsheets do not run it. */
export function formulaSafe(value: string): string { notImplemented('WP-03', value); }

/** Writes rows with quoting where needed and formula-safe cells. Lines end in CRLF. */
export function writeDelimited(rows: string[][], delimiter: Delimiter): string { notImplemented('WP-03', rows, delimiter); }
