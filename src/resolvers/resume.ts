// Reload resume (kit C21). A page keeps a running job's id in React state only, so a reload loses it and the
// page would offer the button again over a job still at work. On load the page asks here for its newest
// queued or running job and shows that job's progress instead. Drafting needs none of this: the panel
// keeps its job id in KVS (panel.ts DraftRecord).
import type { ResolverMap, ResumePage, ResumeStarter } from '../contracts';
import { INDEX_JOB } from '../index/indexJob';
import { kit } from '../kitAdapter';
import { PROOF_JOB } from '../proof/proofRun';
import { SEED_JOB, UNSEED_JOB } from '../seed/seeder';
import { SWEEP_JOB } from '../watch/sweep';

/** The job types each page starts, with the resolver key that starts each, so Setup shows progress in the right section. */
export const RESUMABLE: Readonly<Record<ResumePage, readonly { type: string; startedBy: ResumeStarter }[]>> = {
  changes: [{ type: SWEEP_JOB, startedBy: 'checkNow' }],
  setup: [
    { type: INDEX_JOB, startedBy: 'reindex' },
    { type: SEED_JOB, startedBy: 'loadSample' },
    { type: UNSEED_JOB, startedBy: 'removeSample' },
  ],
  proof: [{ type: PROOF_JOB, startedBy: 'startProofRun' }],
};

/**
 * The caller's own running job for this page, or null. The owner is only ever the invoking account from the
 * resolver context (never the payload), so nobody can find another person's job. An unknown page gives null.
 */
export async function resumeJob(p: { page?: unknown } | undefined, accountId: string | null): Promise<ResolverMap['resumeJob'][1]> {
  const page = p?.page;
  if (!accountId || typeof page !== 'string' || !Object.hasOwn(RESUMABLE, page)) return null;
  for (const { type, startedBy } of RESUMABLE[page as ResumePage]) {
    const found = await kit().findActiveJob(type, accountId);
    if (found) return { jobId: found.jobId, startedBy };
  }
  return null;
}
