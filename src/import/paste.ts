// WP-03: plain pasted lines, one question per line. Strips list markers ("1.", "1)", "1.2", "(1)", "Q1:", "-", "*").
// Blank lines are skipped; a line that does not end in "?" still counts as a question.
//
// Wrapped lines: a pasted question sometimes wraps onto a second line. A line is joined to the one above only when
// it is clearly a continuation:
//   - the paste is a marked list (at least half the lines carry a marker) and the line has no marker of its own,
//     while the line above does not already end in "?". Any unmarked line in a numbered list belongs to the item above it.
//   - or the paste has no markers, the line starts with a lowercase letter, and the line above does not end in
//     sentence punctuation (. ? ! : ;). Questions start with a capital, so a lowercase start means the sentence went on.
// Anything else starts a new question. When in doubt we split, because a wrongly joined pair hides a question.
import type { ParsedQuestions } from '../contracts';
import { MAX_IMPORT_BYTES, MAX_QUESTIONS } from '../config';

/** Byte order mark that Excel puts at the start of a UTF-8 CSV. Built from its code so no invisible character sits in the source. */
export const BOM = String.fromCharCode(0xfeff);

/** One candidate question before skipping, de-duplicating and capping. */
export interface Candidate { text: string; raw: string[]; }

// "1.", "1)", "1:", "1.2", "1.2.3", "(1)", "Q1:", "Question 1.", bullets. A bare "2026 audit" is not a marker.
const MARKER = /^\s*(?:\(\d+\)\s*|(?:q(?:uestion)?\s*\.?\s*)\d+\s*[.):\]-]?\s*|\d+\.\d+(?:\.\d+)*\s+|\d+(?:\.\d+)*\s*[.):\]]\s*|[-*•·▪‣–—]\s+)/i;
const SENTENCE_END = /[.?!:;]$/;
const HEADING_WORD = /^(?:questions?|requirements?|controls?|items?|description|query)$/i;

export function hasMarker(line: string): boolean { return MARKER.test(line); }

/** Collapses line breaks and runs of spaces so a question is one tidy line. */
export function tidy(text: string): string { return text.replace(/\s+/g, ' ').trim(); }

function plural(n: number, one: string, many: string): string { return `${n} ${n === 1 ? one : many}`; }

export function byteLength(text: string): number { return new TextEncoder().encode(text).length; }

export const TOO_BIG_WARNING = 'That file is larger than 2 MB, so nothing was imported. Split it into smaller files and try again.';

/**
 * Shared last step for every import path: drops empty and repeated questions, applies the 300-question cap,
 * numbers the survivors 1..n and writes plain one-sentence warnings. `warnings` may already hold earlier notes.
 */
export function buildQuestions(candidates: Candidate[], warnings: string[] = []): ParsedQuestions {
  const out: ParsedQuestions['questions'] = [];
  const seen = new Set<string>();
  let empty = 0;
  let repeated = 0;
  let total = 0;
  for (const c of candidates) {
    const text = tidy(c.text);
    if (!text) { empty += 1; continue; }
    const key = text.toLowerCase();
    if (seen.has(key)) { repeated += 1; continue; }
    seen.add(key);
    total += 1;
    if (out.length < MAX_QUESTIONS) out.push({ ordinal: out.length + 1, text, raw: c.raw });
  }
  const notes = [...warnings];
  if (empty > 0) notes.push(`Skipped ${plural(empty, 'row', 'rows')} with no question text.`);
  if (repeated > 0) notes.push(`Skipped ${plural(repeated, 'repeated question', 'repeated questions')}.`);
  if (total > MAX_QUESTIONS) {
    notes.push(`This file has ${total} questions, so we kept ${MAX_QUESTIONS} and left out the rest. Import the rest in a second batch.`);
  }
  if (out.length === 0 && notes.length === 0) notes.push('We did not find any questions in that text.');
  return { questions: out, warnings: notes };
}

export function parseLines(text: string): ParsedQuestions {
  if (byteLength(text) > MAX_IMPORT_BYTES) return { questions: [], warnings: [TOO_BIG_WARNING] };
  const lines = (text.startsWith(BOM) ? text.slice(1) : text).split(/\r\n|\n|\r/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() !== '');
  const warnings: string[] = [];

  // A pasted spreadsheet column often carries its heading ("Question"). Drop it and say so.
  if (lines.length > 1 && HEADING_WORD.test(lines[0].trim())) {
    warnings.push(`Left out the heading "${lines[0].trim()}".`);
    lines.shift();
  }

  const marked = lines.filter(hasMarker).length;
  const markedList = lines.length > 0 && marked * 2 >= lines.length;

  const items: string[] = [];
  const itemRaw: string[][] = [];
  for (const line of lines) {
    const own = hasMarker(line);
    const stripped = line.replace(MARKER, '').trim();
    const prev = items.length > 0 ? items[items.length - 1] : null;
    let continuation = false;
    if (prev !== null && !own) {
      if (markedList) continuation = !prev.endsWith('?');
      else continuation = /^[a-z]/.test(stripped) && !SENTENCE_END.test(prev);
    }
    if (continuation) {
      items[items.length - 1] = `${prev} ${stripped}`;
      itemRaw[itemRaw.length - 1].push(line);
    } else {
      items.push(stripped);
      itemRaw.push([line]);
    }
  }
  return buildQuestions(items.map((t, i) => ({ text: t, raw: [itemRaw[i].join(' ')] })), warnings);
}
