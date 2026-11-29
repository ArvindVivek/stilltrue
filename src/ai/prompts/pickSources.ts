// WP-06: pickSources prompt (design 2.7). Exported strings so their hash goes into promptHash.
import type { Candidate } from '../../draft/lexical';

export const PICK_SYSTEM = '';

export function pickUser(question: string, candidates: Candidate[]): string { return [question, candidates.length].join(''); }
