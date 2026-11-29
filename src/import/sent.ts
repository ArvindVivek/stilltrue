// WP-23: parses pasted or uploaded question and answer pairs with customer and date (design screen G).
// No AI. Reuses the WP-03 delimiter reader. Columns are found by header words: question, answer (response, reply),
// customer (client, company), date (sent, sent on). Missing customer or date falls back to the defaults.
// Without a header row the order is question, answer, then customer and date (a column that reads as dates is the date).
// A row with a problem is still returned: the proposal step shows "Row N has no answer" so a person can fix the paste.
import type { RecordRowInput } from '../contracts';
import { MAX_IMPORT_BYTES, MAX_RECORD_ROWS } from '../config';
import { BOM, byteLength, tidy, TOO_BIG_WARNING } from './paste';
import { detectDelimiter, parseDelimited } from './csv';

export interface ParsedRecorded {
  rows: RecordRowInput[];
  warnings: string[];
}

/**
 * A sent answer longer than this is not a questionnaire answer, it is a pasted document. It also keeps one recorded
 * row small enough for the job state and the SQL statement size (design 2.4, chunks of 25 rows).
 */
export const MAX_ANSWER_CHARS = 4000;
/** Same reason for the question text; questionnaire questions are one or two sentences. */
export const MAX_QUESTION_CHARS = 2000;
const MAX_CUSTOMER_CHARS = 120; // st_review.customer and st_sent_answer.customer are VARCHAR(120)

// ---- Dates ----

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "nov", "Nov.", "sept" and "November" all mean November; "no" and "novelty" mean nothing. */
function monthNumber(word: string): number | null {
  const w = word.toLowerCase().replace(/\.$/, '');
  if (w.length < 3) return null;
  const i = MONTHS.findIndex((m) => m.startsWith(w) || (w === 'sept' && m === 'september'));
  return i >= 0 ? i + 1 : null;
}

function iso(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Feb 30 rolls over to March 2: reject it instead of guessing.
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Accepts 2026-11-20, 2026/11/20, 11/20/2026, 11-20-26, Nov 20 2026, Nov 20, 2026, 20 Nov 2026 and a full ISO timestamp;
 * returns YYYY-MM-DD or null. A slash date reads as US month/day first ("03/04/2026" is March 4), the only exception
 * being a first number above 12 ("20/11/2026"), which can only be a day. The screen shows the parsed date so a
 * person can catch a day/month swap.
 */
export function parseSentDate(text: string): string | null {
  const s = text.trim().replace(/\s+/g, ' ');
  if (!s) return null;

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));

  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return a > 12 && b <= 12 ? iso(year, b, a) : iso(year, a, b);
  }

  // "Nov 20 2026", "Nov 20, 2026", "November 20th, 2026", with an optional weekday in front ("Fri, Nov 20, 2026").
  m = /^(?:[A-Za-z]{3,9}\.?,? )?([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(s);
  if (m) {
    const month = monthNumber(m[1]!);
    if (month !== null) return iso(Number(m[3]), month, Number(m[2]));
  }

  // "20 Nov 2026", "20th November, 2026".
  m = /^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([A-Za-z]{3,9})\.?,? (\d{4})$/.exec(s);
  if (m) {
    const month = monthNumber(m[2]!);
    if (month !== null) return iso(Number(m[3]), month, Number(m[1]));
  }
  return null;
}

// ---- Row problems ----

/** A plain one-line problem with the row, e.g. "Row 4 has no answer", or null when it can be recorded. */
export function rowProblem(row: RecordRowInput): string | null {
  const n = row.ordinal;
  if (!row.question.trim()) return `Row ${n} has no question`;
  if (!row.answer.trim()) return `Row ${n} has no answer`;
  if (row.question.length > MAX_QUESTION_CHARS) return `Row ${n} has a question longer than ${MAX_QUESTION_CHARS.toLocaleString('en-US')} characters`;
  if (row.answer.length > MAX_ANSWER_CHARS) return `Row ${n} has an answer longer than ${MAX_ANSWER_CHARS.toLocaleString('en-US')} characters`;
  if (!row.customer?.trim()) return `Row ${n} has no customer`;
  if (row.sentOn === null || parseSentDate(row.sentOn) !== row.sentOn) return `Row ${n} has no date sent`;
  return null;
}

// ---- Reading the paste ----

type Role = 'question' | 'answer' | 'customer' | 'date';

/** "Answer as sent" is an answer column, not a date column, so answer words are checked first. */
function roleOf(header: string): Role | null {
  const h = header.toLowerCase();
  if (/\b(answers?|responses?|repl(?:y|ies))\b/.test(h)) return 'answer';
  if (/\b(questions?|requirements?|controls?|items?|queries|query)\b/.test(h)) return 'question';
  if (/\b(customers?|clients?|compan(?:y|ies)|accounts?)\b/.test(h)) return 'customer';
  if (/\b(date|sent|sent on)\b/.test(h)) return 'date';
  return null;
}

/** The first row is a header when it names at least two different columns (question and answer, usually). */
function headerRoles(first: string[]): Map<Role, number> | null {
  const roles = new Map<Role, number>();
  first.forEach((cell, i) => {
    const r = roleOf(cell);
    if (r && !roles.has(r)) roles.set(r, i);
  });
  return roles.size >= 2 && roles.has('answer') ? roles : null;
}

function isBlankRow(r: string[]): boolean {
  return r.every((c) => c.trim() === '');
}

/** Pipe form: "question | answer | customer | date" on each line. */
function pipeRows(text: string): string[][] | null {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
  if (lines.length === 0 || lines.filter((l) => l.includes('|')).length * 2 < lines.length) return null;
  return lines.map((l) => l.split('|').map((c) => c.trim()));
}

function tableRows(text: string): string[][] {
  const d = detectDelimiter(text);
  // A tab is a spreadsheet paste. Otherwise a vertical bar wins over a comma, because answers are full of commas.
  if (d !== '\t') {
    const piped = pipeRows(text);
    if (piped) return piped;
  }
  if (d !== null) return parseDelimited(text, d);
  // Plain lines: one question per line, no answers. The caller says so.
  return text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '').map((l) => [l.trim()]);
}

/** Without a header: the first extra column that mostly reads as dates is the date, the other is the customer. */
function positionalRoles(body: string[][]): Map<Role, number> {
  const roles = new Map<Role, number>([['question', 0], ['answer', 1]]);
  const width = Math.max(0, ...body.map((r) => r.length));
  for (let c = 2; c < width; c += 1) {
    const cells = body.map((r) => (r[c] ?? '').trim()).filter((x) => x !== '');
    const dates = cells.filter((x) => parseSentDate(x) !== null).length;
    if (cells.length > 0 && dates * 2 >= cells.length && !roles.has('date')) roles.set('date', c);
    else if (!roles.has('customer')) roles.set('customer', c);
    else if (!roles.has('date')) roles.set('date', c);
  }
  return roles;
}

export function parseRecorded(text: string, defaultCustomer: string | null, defaultSentOn: string | null): ParsedRecorded {
  if (byteLength(text) > MAX_IMPORT_BYTES) return { rows: [], warnings: [TOO_BIG_WARNING] };
  const warnings: string[] = [];
  const customerDefault = defaultCustomer?.trim() ? tidy(defaultCustomer).slice(0, MAX_CUSTOMER_CHARS) : null;
  const dateDefault = defaultSentOn ? parseSentDate(defaultSentOn) : null;

  const all = tableRows(text.startsWith(BOM) ? text.slice(1) : text).filter((r) => !isBlankRow(r));
  const header = all.length > 0 ? headerRoles(all[0]!) : null;
  if (header) warnings.push('Left out the heading row.');
  const body = header ? all.slice(1) : all;
  const roles = header ?? positionalRoles(body);
  const cell = (r: string[], role: Role): string => {
    const i = roles.get(role);
    return i === undefined ? '' : (r[i] ?? '');
  };

  const rows: RecordRowInput[] = [];
  let noAnswers = 0;
  for (const r of body) {
    const ordinal = rows.length + 1;
    if (ordinal > MAX_RECORD_ROWS) break;
    const answer = cell(r, 'answer').replace(/\r\n?/g, '\n').trim();
    if (!answer) noAnswers += 1;

    const customerCell = tidy(cell(r, 'customer')).slice(0, MAX_CUSTOMER_CHARS);
    const dateCell = cell(r, 'date').trim();
    let sentOn = dateDefault;
    if (dateCell) {
      const parsed = parseSentDate(dateCell);
      if (parsed) sentOn = parsed;
      else warnings.push(`Row ${ordinal}: we could not read the date "${dateCell.slice(0, 40)}"${dateDefault ? `, so we used ${dateDefault}` : ''}.`);
    }
    rows.push({ ordinal, question: tidy(cell(r, 'question')), answer, customer: customerCell || customerDefault, sentOn });
  }

  if (body.length > MAX_RECORD_ROWS) {
    warnings.push(`This paste has ${body.length} rows, so we kept rows 1 to ${MAX_RECORD_ROWS}. Record the rest in a second batch.`);
  }
  if (rows.length === 0) warnings.push('We did not find any rows in that text.');
  else if (noAnswers === rows.length) {
    warnings.push('We found questions but no answers. Put each answer after its question, separated by a tab or a vertical bar ( | ).');
  }
  return { rows, warnings };
}
