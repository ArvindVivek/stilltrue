// WP-02: old-to-new section matcher (design 2.5 step 2).
// Same anchor -> compare hashes; else best match by Jaccard over normalized sentences >= MATCH_JACCARD
// -> moved (same text) or edited; unmatched new -> added; unmatched old -> removed.
import type { MatchResult, Section } from '../contracts';
import { notImplemented } from '../stub';

export function matchSections(oldSections: Section[], newSections: Section[]): MatchResult { notImplemented('WP-02', oldSections, newSections); }

/** Normalized sentences of a text (whitespace collapsed, lowercased, trailing punctuation dropped). */
export function sentences(text: string): string[] { notImplemented('WP-02', text); }

/** |A ∩ B| / |A ∪ B| over sentence sets; 1 when both are empty. */
export function jaccard(a: string[], b: string[]): number { notImplemented('WP-02', a, b); }
