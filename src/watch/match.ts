// WP-02: old-to-new section matcher (design 2.5 step 2).
// Pairs old and new sections in four passes, strongest evidence first:
//   1. same anchor and same hash: unchanged;
//   2. same hash, different anchor: moved or renamed with the same text, so no change;
//   3. the rest by score, best first: same anchor (+0.5), same heading slug (+0.3, catches duplicate
//      headings whose ordinal shifted), plus sentence Jaccard. A pair needs the same anchor, the same
//      heading slug, or Jaccard >= MATCH_JACCARD over non-empty sentence sets;
//   4. unmatched new -> added, unmatched old -> removed (reFound null).
// A matched pair whose hash differs is "edited", reported under the new anchor and heading; reFound says
// where each old anchor went, so citations follow a renamed or moved section. A pair whose hash is the
// same gives no change even if its heading or place changed: the text that answers relied on is the same.
// "moved" is never emitted: a move with the same text is no change, and a move with new text is "edited"
// (calling it "moved" could let a reader treat a real edit as harmless).
import type { MatchResult, Section, SectionChange } from '../contracts';
import { MATCH_JACCARD } from '../config';
import { normalizeText, slugify } from '../index/hash';

// The anchor bonus outweighs the heading bonus so the anchor wins ties, but both stay below 1 so that
// clearly better text overlap can still beat an anchor whose ordinal shifted onto a different section.
const SAME_ANCHOR_BONUS = 0.5;
const SAME_HEADING_BONUS = 0.3;

export function matchSections(oldSections: Section[], newSections: Section[]): MatchResult {
  const pairOf = new Map<number, number>(); // old index -> new index
  const takenNew = new Set<number>();
  const pair = (o: number, n: number) => { pairOf.set(o, n); takenNew.add(n); };
  const free = (o: number, n: number) => !pairOf.has(o) && !takenNew.has(n);
  const keyOf = (s: Section) => slugify(s.heading);

  // Pass 1: same anchor, same hash.
  const newByAnchor = new Map<string, number>();
  newSections.forEach((s, n) => { if (!newByAnchor.has(s.anchor)) newByAnchor.set(s.anchor, n); });
  oldSections.forEach((s, o) => {
    const n = newByAnchor.get(s.anchor);
    if (n !== undefined && free(o, n) && newSections[n].hash === s.hash) pair(o, n);
  });

  // Pass 2: same hash elsewhere. Prefer the same heading, then the nearest position.
  const byHash: [number, number, number][] = [];
  oldSections.forEach((os, o) => {
    if (pairOf.has(o)) return;
    newSections.forEach((ns, n) => {
      if (takenNew.has(n) || ns.hash !== os.hash) return;
      byHash.push([o, n, (keyOf(os) === keyOf(ns) ? 0 : 1000) + Math.abs(o - n)]);
    });
  });
  byHash.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  for (const [o, n] of byHash) if (free(o, n)) pair(o, n);

  // Pass 3: scored pairing of what is left.
  const sentOld = oldSections.map((s) => sentences(s.text));
  const sentNew = newSections.map((s) => sentences(s.text));
  const scored: [number, number, number][] = [];
  oldSections.forEach((os, o) => {
    if (pairOf.has(o)) return;
    newSections.forEach((ns, n) => {
      if (takenNew.has(n)) return;
      const sameAnchor = os.anchor === ns.anchor;
      const sameHeading = keyOf(os) !== '' && keyOf(os) === keyOf(ns);
      const bothText = sentOld[o].length > 0 && sentNew[n].length > 0;
      const j = bothText ? jaccard(sentOld[o], sentNew[n]) : 0;
      if (!sameAnchor && !sameHeading && j < MATCH_JACCARD) return;
      scored.push([o, n, (sameAnchor ? SAME_ANCHOR_BONUS : 0) + (sameHeading ? SAME_HEADING_BONUS : 0) + j]);
    });
  });
  scored.sort((a, b) => b[2] - a[2] || a[0] - b[0] || a[1] - b[1]);
  for (const [o, n] of scored) if (free(o, n)) pair(o, n);

  // Pass 4: report.
  const oldOf = new Map<number, number>();
  for (const [o, n] of pairOf) oldOf.set(n, o);
  const changes: SectionChange[] = [];
  newSections.forEach((ns, n) => {
    const o = oldOf.get(n);
    if (o === undefined) {
      changes.push({ anchor: ns.anchor, heading: ns.heading, kind: 'added', oldText: null, newText: ns.text });
    } else if (oldSections[o].hash !== ns.hash) {
      changes.push({ anchor: ns.anchor, heading: ns.heading, kind: 'edited', oldText: oldSections[o].text, newText: ns.text });
    }
  });
  const reFound: Record<string, string | null> = {};
  oldSections.forEach((os, o) => {
    const n = pairOf.get(o);
    reFound[os.anchor] = n === undefined ? null : newSections[n].anchor;
    if (n === undefined) {
      changes.push({ anchor: os.anchor, heading: os.heading, kind: 'removed', oldText: os.text, newText: null });
    }
  });
  return { changes, reFound };
}

/** Normalized sentences of a text (whitespace collapsed, lowercased, trailing punctuation dropped). */
export function sentences(text: string): string[] {
  const out: string[] = [];
  // Lines first (each table row, list item and paragraph is its own line), then sentence ends.
  // A period only ends a sentence before whitespace, so "v1.2" and "AES-256.5" stay whole.
  for (const line of (text ?? '').split(/\n+/)) {
    for (const piece of line.split(/(?<=[.!?])\s+/)) {
      const s = normalizeText(piece).toLowerCase().replace(/[\s.!?;:,]+$/, '');
      if (s) out.push(s);
    }
  }
  return out;
}

/** |A ∩ B| / |A ∪ B| over sentence sets; 1 when both are empty. */
export function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  return inter / (sa.size + sb.size - inter);
}
