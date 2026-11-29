// WP-05: BM25 over sections and tickets with a small security synonym list (about 40 pairs:
// MFA / 2FA / multi-factor, encryption at rest / AES, pen test / penetration, ...).
// Source ids: "P:<sectionId>" for sections (kind policy), "T:<issueKey>" for tickets (kind done_work).
// Only tickets in the done status category count as done_work candidates; others are left out.
import type { Section, SourceRef, Ticket } from '../contracts';
import { notImplemented } from '../stub';

export interface Candidate {
  ref: SourceRef;
  score: number;
  /** Heading (or ticket summary) and the first CANDIDATE_SNIPPET_CHARS characters of the text. */
  snippet: string;
}

export interface LexicalIndex {
  readonly size: number;
}

export function toSourceRef(source: Section | Ticket): SourceRef { notImplemented('WP-05', source); }

export function buildLexicalIndex(sections: Section[], tickets: Ticket[]): LexicalIndex { notImplemented('WP-05', sections, tickets); }

/** Top `k` (default LEXICAL_TOP_K) candidates for the query plus optional extra terms, best first. */
export function searchLexical(index: LexicalIndex, query: string, k?: number, extraTerms?: string[]): Candidate[] { notImplemented('WP-05', index, query, k, extraTerms); }

/** Lowercased word tokens with stop words removed and synonyms expanded. */
export function tokenize(text: string): string[] { notImplemented('WP-05', text); }

export const SYNONYMS: readonly (readonly [string, string])[] = [];
