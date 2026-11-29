// WP-07: answer status in code from the kept claims (design 2.4 draft step 4). The model never sets it.
// No kept claims, or abstain -> no_evidence; kept claims cite only policy -> policy_only;
// any kept claim cites done_work -> supported.
import type { AnswerStatus, CitationKind, DraftClaim } from '../contracts';

/**
 * `kindOf` maps a source id to the kind set in code from the source type (section -> policy, done
 * ticket -> done_work), or null for an id that was not offered. Unknown ids count for nothing, so a
 * kept claim whose every cite is unknown cannot lift the status above no_evidence.
 */
export function computeStatus(abstain: boolean, keptClaims: DraftClaim[], kindOf: (sourceId: string) => CitationKind | null): AnswerStatus {
  if (abstain) return 'no_evidence';
  const kinds: CitationKind[] = [];
  for (const claim of keptClaims) {
    for (const id of claim.citeIds) {
      const kind = kindOf(id);
      if (kind !== null) kinds.push(kind);
    }
  }
  return statusFromSourceKinds(kinds);
}

/** For recorded answers (WP-23): status from the confirmed sources' kinds. Empty -> no_evidence. */
export function statusFromSourceKinds(kinds: CitationKind[]): AnswerStatus {
  if (kinds.length === 0) return 'no_evidence';
  return kinds.includes('done_work') ? 'supported' : 'policy_only';
}

/** Ends a claim with a full stop unless it already ends a sentence (closing quotes and brackets allowed). */
function asSentence(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return /[.!?]["'”’)\]]*$/.test(t) ? t : `${t}.`;
}

/** The final answer text, rebuilt from the kept claims only. */
export function rebuildAnswer(keptClaims: DraftClaim[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const claim of keptClaims) {
    if (!claim.text.trim()) continue;
    const sentence = asSentence(claim.text);
    const key = sentence.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(sentence);
  }
  return parts.join(' ');
}
