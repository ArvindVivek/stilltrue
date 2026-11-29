// WP-14: the proof run (`st.proof`): the draft set and the change set through the real pipeline on
// in-memory copies, the rule-only baselines, delay stats and real cost. Allowed only when the kit's
// canRerun is true for both EVAL_SET ids (2 runs a day). No app counter.
import type { ProofView } from '../contracts';
import type { JobStep } from '../kitAdapter';
import { notImplemented } from '../stub';

export const PROOF_JOB = 'st.proof';

export type StartProofResult = { jobId: string } | { refused: 'daily_limit' } | { limit: true };

export async function startProofRun(): Promise<StartProofResult> { notImplemented('WP-14'); }

export async function getProofView(): Promise<ProofView | null> { notImplemented('WP-14'); }

/** Median and worst delay per detected_by. */
export function delayStats(rows: { detectedBy: ProofView['delay'][number]['by']; delayMs: number }[]): ProofView['delay'] { notImplemented('WP-14', rows); }

export const proofSteps: JobStep<{ runId: string }, { runId: string; phase: string }>[] = [];

export function registerProofJob(): void { notImplemented('WP-14'); }
