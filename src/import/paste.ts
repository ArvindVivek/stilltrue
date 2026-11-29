// WP-03: plain pasted lines, one question per line. Strips list markers ("1.", "1)", "-", "*", "Q1:").
// Blank lines are skipped; a line that does not end in "?" still counts as a question.
import type { ParsedQuestions } from '../contracts';
import { notImplemented } from '../stub';

export function parseLines(text: string): ParsedQuestions { notImplemented('WP-03', text); }
