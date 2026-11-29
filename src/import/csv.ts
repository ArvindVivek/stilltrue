// WP-03: CSV and TSV parsing with auto-detect (spike S2), and the formula-safe writer used by export.
// Caps: MAX_QUESTIONS rows and MAX_IMPORT_BYTES (src/config.ts). Pick the question column by header
// words (question, requirement, control, item), else the column with the longest text.
//
// Each parsed question keeps its whole source row in `raw` (so an ID or Ref column travels with it) and is numbered
// 1..n in file order. ParsedQuestions has no separate id field.
import type { ParsedQuestions } from '../contracts';
import { BOM, buildQuestions, byteLength, hasMarker, parseLines, TOO_BIG_WARNING, type Candidate } from './paste';
import { MAX_IMPORT_BYTES } from '../config';

// ';' is what Excel writes in locales that use a decimal comma. Widening the union keeps every caller valid.
export type Delimiter = ',' | '\t' | ';';

const CANDIDATES: Delimiter[] = ['\t', ',', ';'];

/** RFC 4180 parsing: quoted fields, doubled quotes, quoted line breaks, BOM and CRLF (also LF and CR). */
export function parseDelimited(text: string, delimiter: Delimiter): string[][] {
  const src = text.startsWith(BOM) ? text.slice(1) : text;
  const rows: string[][] = [];
  const bare: boolean[] = []; // true for a line with nothing on it (not even ""), so trailing ones can be dropped
  let row: string[] = [];
  let field = '';
  let quoted = false; // the current row had a quoted field
  let inQuotes = false;

  const endField = () => { row.push(field); field = ''; };
  const endRow = () => {
    endField();
    bare.push(row.length === 1 && row[0] === '' && !quoted);
    rows.push(row);
    row = [];
    quoted = false;
  };

  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === '') {
      inQuotes = true;
      quoted = true;
    } else if (c === delimiter) {
      endField();
    } else if (c === '\r') {
      if (src[i + 1] === '\n') i += 1;
      endRow();
    } else if (c === '\n') {
      endRow();
    } else field += c;
  }
  if (row.length > 0 || field !== '' || quoted) endRow(); // last line without a line break
  while (rows.length > 0 && bare[rows.length - 1]) { rows.pop(); bare.pop(); }
  return rows;
}

// How much text and how many rows the delimiter check looks at. Ten rows are enough to see a pattern, and the
// character limit keeps the check fast on a 2 MB file.
const SAMPLE_ROWS = 10;
const SAMPLE_CHARS = 50_000;
// A delimiter wins when at least this share of the sampled rows have the same number of fields (some ragged rows are normal).
const CONSISTENCY = 0.8;

function isBlankRow(r: string[]): boolean { return r.every((c) => c.trim() === ''); }

// Words that make a row look like a header, used for the "is the first row a header" and "ID column" decisions.
const QUESTION_WORDS = /\b(questions?|requirements?|controls?|items?)\b/i;
const WEAK_WORDS = /\b(description|query)\b/i;
// A header that also names an ID, category or answer is not the question text ("Control ID", "Question No.", "Question Type").
const NOT_TEXT_WORDS = /(\b(id|ids|ref|refs|reference|no|nr|num|number|code|category|family|domain|section|type|status|owner|answers?|responses?|comments?|notes?|evidence)\b|#)/i;
const OTHER_HEADER_WORDS = /^(?:id|ref|reference|no\.?|nr|#|number|answers?|responses?|comments?|notes?|category|section|status|owner)$/i;

function headerLooksLike(row: string[]): boolean {
  return row.some((c) => QUESTION_WORDS.test(c) || WEAK_WORDS.test(c) || OTHER_HEADER_WORDS.test(c.trim()));
}

/** A tab means TSV (Excel and Sheets copy); a comma or semicolon means CSV; null means plain lines. */
export function detectDelimiter(text: string): Delimiter | null {
  const truncated = text.length > SAMPLE_CHARS;
  const sampleText = truncated ? text.slice(0, SAMPLE_CHARS) : text;
  const lines = sampleText.replace(BOM, '').split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
  // A numbered or bulleted list is prose that happens to hold commas. Never treat it as CSV.
  const listLike = lines.length > 0 && lines.filter(hasMarker).length * 2 >= lines.length;

  let best: { d: Delimiter; share: number; count: number } | null = null;
  for (const d of CANDIDATES) {
    if (d !== '\t' && listLike) continue;
    let rows = parseDelimited(sampleText, d);
    if (truncated) rows = rows.slice(0, -1); // the last row may be cut in half
    rows = rows.filter((r) => !isBlankRow(r)).slice(0, SAMPLE_ROWS);
    if (rows.length === 0) continue;
    const tally = new Map<number, number>();
    for (const r of rows) tally.set(r.length, (tally.get(r.length) ?? 0) + 1);
    let count = 0;
    let freq = 0;
    for (const [n, f] of tally) if (f > freq || (f === freq && n > count)) { count = n; freq = f; }
    const share = freq / rows.length;
    if (count < 2 || share < CONSISTENCY) continue;
    if (d !== '\t') {
      // Prose with one comma per line also gives two steady fields. Two columns count as a table only when the
      // first row is a header (short labels or known header words). Three or more steady columns are clearly a table.
      if (rows.length < 2) continue;
      if (count === 2) {
        const head = rows[0];
        const labelLike = head.every((c) => c.length <= 30 && !/[?.]/.test(c));
        if (!labelLike && !headerLooksLike(head)) continue;
      }
    }
    if (!best || share > best.share || (share === best.share && count > best.count)) best = { d, share, count };
    if (d === '\t') break; // a steady tab pattern beats everything else
  }
  return best ? best.d : null;
}

/** Index of the column that holds the question text. `header` may be empty when the file has none. */
export function pickQuestionColumn(header: string[], rows: string[][]): number {
  const usable = (h: string) => !NOT_TEXT_WORDS.test(h);
  const strong = header.findIndex((h) => QUESTION_WORDS.test(h) && usable(h));
  if (strong >= 0) return strong;
  const weak = header.findIndex((h) => WEAK_WORDS.test(h) && usable(h));
  if (weak >= 0) return weak;
  const width = Math.max(header.length, ...rows.map((r) => r.length), 1);
  let best = 0;
  let bestAvg = -1;
  for (let c = 0; c < width; c += 1) {
    const total = rows.reduce((sum, r) => sum + (r[c] ?? '').trim().length, 0);
    const avg = rows.length > 0 ? total / rows.length : 0;
    if (avg > bestAvg) { best = c; bestAvg = avg; } // ties keep the left-most column
  }
  return best;
}

// Short, no spaces, contains a digit: "AC-1", "7", "R-007", "3.2.1".
const ID_LIKE = /^(?=[^\s]*\d)[\w.#-]{1,12}$/;

function firstRowIsHeader(rows: string[][]): boolean {
  if (rows.length < 2) return false;
  const first = rows[0];
  if (headerLooksLike(first)) return true;
  // No known word: still a header when every label is short, none reads like a question, and a later row has long text.
  const short = first.every((c) => c.trim().length <= 40 && !c.includes('?'));
  const longBelow = rows.slice(1).some((r) => r.some((c) => c.trim().length > 60));
  return short && longBelow;
}

/** format 'auto' detects CSV, TSV or plain lines (paste.ts); 'csv' forces CSV. */
export function parseQuestions(text: string, format: 'auto' | 'csv'): ParsedQuestions {
  if (byteLength(text) > MAX_IMPORT_BYTES) return { questions: [], warnings: [TOO_BIG_WARNING] };
  const delimiter = detectDelimiter(text);
  // 'csv' means the user said it is a table, so a single-column file still parses as one, with a comma.
  if (delimiter === null && format === 'auto') return parseLines(text);
  const d: Delimiter = delimiter ?? ',';

  const all = parseDelimited(text, d);
  const warnings: string[] = [];
  const hasHeader = firstRowIsHeader(all);
  const header = hasHeader ? all[0] : [];
  const body = hasHeader ? all.slice(1) : all;
  const col = pickQuestionColumn(header, body);

  const candidates: Candidate[] = [];
  let sections = 0;
  for (const r of body) {
    if (isBlankRow(r)) { candidates.push({ text: '', raw: r }); continue; }
    // A vendor section heading ("Access Control") fills only the first column. When the question itself sits in
    // the first column this rule is off, because every row of such a file looks like that. A lone ID such as
    // "AC-1" or "7" is an item with an empty question, not a heading.
    if (col !== 0 && r[0].trim() !== '' && !ID_LIKE.test(r[0].trim()) && r.slice(1).every((c) => c.trim() === '')) { sections += 1; continue; }
    candidates.push({ text: r[col] ?? '', raw: r });
  }
  if (sections > 0) {
    warnings.push(`Skipped ${sections} section heading ${sections === 1 ? 'row' : 'rows'}.`);
  }
  return buildQuestions(candidates, warnings);
}

/** Prefixes a cell that starts with = + - @ (or tab, CR) with a single quote so spreadsheets do not run it. */
export function formulaSafe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function quoteField(value: string, delimiter: Delimiter): string {
  const needs = value.includes(delimiter) || /["\r\n]/.test(value);
  return needs ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Writes rows with quoting where needed and formula-safe cells. Lines end in CRLF. */
export function writeDelimited(rows: string[][], delimiter: Delimiter): string {
  return rows
    .map((r) => (r.length === 1 && r[0] === '' ? '""' : r.map((c) => quoteField(formulaSafe(c), delimiter)).join(delimiter)) + '\r\n')
    .join('');
}
