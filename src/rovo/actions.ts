// WP-15: Rovo actions, code only with no model (design 2.7). Wrapped in kit runInRovoAction.
import type { Chip, SentState, Verdict } from '../contracts';
import { notImplemented } from '../stub';

export interface CanWeSayItem {
  customer: string; sentOn: string; question: string; answer: string; sources: Chip[]; state: SentState;
  openChange: { sourceTitle: string; detectedAt: string } | null;
}
export interface AtRiskItem {
  customer: string; question: string; answerSent: string; verdict: Verdict; reason: string;
  source: string; taskKey: string | null; detectedAt: string;
}

/** Top 5 lexical matches of the claim against the sent answers. */
export async function canWeSay(claim: string): Promise<CanWeSayItem[]> { notImplemented('WP-15', claim); }

export async function promisesAtRisk(customer?: string): Promise<AtRiskItem[]> { notImplemented('WP-15', customer); }

/** The `rovoActions` function handler: routes by action key (can-we-say, promises-at-risk). */
export async function rovoActions(payload: unknown, context: unknown): Promise<unknown> { notImplemented('WP-15', payload, context); }
