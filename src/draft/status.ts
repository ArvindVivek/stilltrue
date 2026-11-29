// WP-07: answer status in code from the kept claims (design 2.4 draft step 4). The model never sets it.
// No kept claims, or abstain -> no_evidence; kept claims cite only policy -> policy_only;
// any kept claim cites done_work -> supported.
import type { AnswerStatus, CitationKind, DraftClaim } from '../contracts';
import { notImplemented } from '../stub';

export function computeStatus(abstain: boolean, keptClaims: DraftClaim[], kindOf: (sourceId: string) => CitationKind | null): AnswerStatus { notImplemented('WP-07', abstain, keptClaims, kindOf); }

/** For recorded answers (WP-23): status from the confirmed sources' kinds. Empty -> no_evidence. */
export function statusFromSourceKinds(kinds: CitationKind[]): AnswerStatus { notImplemented('WP-07', kinds); }

/** The final answer text, rebuilt from the kept claims only. */
export function rebuildAnswer(keptClaims: DraftClaim[]): string { notImplemented('WP-07', keptClaims); }
