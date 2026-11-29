// WP-12: the hourly sweep and Check now (`st.sweep`). Compares stored page versions and ticket statuses
// with the live ones and enqueues `st.detect` for each mismatch. Never calls the model.
import type { DetectPayload } from './detect';
import type { JobStep } from '../kitAdapter';
import { notImplemented } from '../stub';

export const SWEEP_JOB = 'st.sweep';

export interface SweepStatus {
  lastAt: string | null;
  pagesChecked: number;
  ticketsChecked: number;
}

/** The mismatches to detect, from one pass over the index. */
export async function findMismatches(detectedBy: 'sweep' | 'check_now'): Promise<DetectPayload[]> { notImplemented('WP-12', detectedBy); }

/** The scheduled trigger handler. */
export async function sweep(event: unknown, context: unknown): Promise<void> { notImplemented('WP-12', event, context); }

export async function getSweepStatus(): Promise<SweepStatus> { notImplemented('WP-12'); }

export const sweepSteps: JobStep<Record<string, never>, SweepStatus>[] = [];

export function registerSweepJob(): void { notImplemented('WP-12'); }
