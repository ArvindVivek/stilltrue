// WP-09: registers every resolver key in build-plan 3.3 except the four record ones (record.ts, WP-23).
// Permission checks: an asUser() issue view check for issue-scoped keys; a Jira admin check for Setup writes.
// A user who cannot view the issue gets the themed { notAvailable: true } result from getPanel; the other
// issue-scoped keys refuse with a plain error (their result types carry no "not available" shape).
import type Resolver from '@forge/resolver';
import type { ResolverMap } from '../contracts';
import { defineResolver } from '../kit';
import { kit } from '../kitAdapter';
import { RefusedError } from './access';
import * as changes from './changes';
import * as grid from './grid';
import * as panel from './panel';
import * as resume from './resume';
import * as setup from './setup';

/** Every key in build-plan 3.3, including WP-23's four. A test checks each one is registered. */
export const RESOLVER_KEYS = [
  'getPanel', 'importQuestions', 'startDraft', 'getJob', 'getGrid', 'saveAnswer', 'approve', 'exportReview',
  'parseRecorded', 'startRecord', 'getRecordProposals', 'saveRecorded',
  'listReviews', 'listChanges', 'getDiff', 'reopenImpact', 'markResolved', 'checkNow', 'getSweepStatus',
  'startProofRun', 'getProofRun', 'getSetup', 'saveSetup', 'searchUsers', 'reindex', 'loadSample', 'removeSample', 'getUsage', 'resumeJob',
] as const;
export type ResolverKey = (typeof RESOLVER_KEYS)[number];

/** The four keys WP-23 registers in record.ts. */
export const RECORD_KEYS = ['parseRecorded', 'startRecord', 'getRecordProposals', 'saveRecorded'] as const;

/** What the UI shows for an unexpected failure. The cause goes to the console only. */
export const GENERIC_FAILURE = 'Something went wrong. Try again.';

/** The progress words the `getJob` key returns, the same words the kit gives a caller who did not start a job. */
export const JOB_PROGRESS_MESSAGE: Record<ResolverMap['getJob'][1]['status'], string> = {
  queued: 'Waiting to start.',
  running: 'Working on it.',
  done: 'All done.',
  failed: 'Something went wrong. Please try again.',
};

type Key = Exclude<ResolverKey, (typeof RECORD_KEYS)[number]>;
type Handler<K extends Key> = (payload: ResolverMap[K][0], accountId: string | null) => Promise<ResolverMap[K][1]>;
type Handlers = { [K in Key]: Handler<K> };

export const handlers: Handlers = {
  getPanel: panel.getPanel,
  importQuestions: panel.importQuestions,
  startDraft: panel.startDraft,
  // Progress only. The kit's getJob also returns the job's saved state and step messages, which the kit's own
  // `kit.getJob` resolver (the one the UI polls) shows to the job's owner alone (kit v0.1.0 security fix).
  // This key cannot tell who the owner is, so it never passes either on.
  getJob: async (p) => {
    const { status, step, total } = await kit().getJob(p.jobId);
    return { status, step, total, message: JOB_PROGRESS_MESSAGE[status] };
  },
  getGrid: grid.getGrid,
  saveAnswer: grid.saveAnswer,
  approve: grid.approve,
  exportReview: grid.exportReview,
  listReviews: grid.listReviews,
  listChanges: changes.listChanges,
  getDiff: changes.getDiff,
  reopenImpact: changes.reopenImpact,
  markResolved: changes.markResolved,
  checkNow: changes.checkNow,
  getSweepStatus: changes.getSweepStatus,
  startProofRun: changes.startProofRun,
  getProofRun: changes.getProofRun,
  getSetup: setup.getSetup,
  saveSetup: setup.saveSetup,
  searchUsers: setup.searchUsers,
  reindex: setup.reindex,
  loadSample: setup.loadSample,
  removeSample: setup.removeSample,
  getUsage: setup.getUsage,
  resumeJob: resume.resumeJob,
};

/**
 * Wraps a handler: a refusal passes its plain message on; any other failure is logged and becomes one themed
 * sentence, so a raw error never reaches the screen.
 */
function guarded<K extends Key>(key: K, handler: Handler<K>) {
  return async ({ payload, context }: { payload: ResolverMap[K][0]; context: { accountId?: string } }): Promise<ResolverMap[K][1]> => {
    try {
      return await handler(payload ?? ({} as ResolverMap[K][0]), context?.accountId ?? null);
    } catch (e) {
      if (e instanceof RefusedError) throw e;
      console.error(`StillTrue: resolver ${key} failed`, e);
      throw new Error(GENERIC_FAILURE, { cause: e });
    }
  };
}

export function registerResolvers(resolver: Resolver): void {
  for (const key of Object.keys(handlers) as Key[]) {
    // defineResolver wraps the reply so a null (no proof run yet) reaches the UI as null; Forge makes a bare null {}.
    defineResolver(resolver, key, guarded(key, handlers[key] as Handler<typeof key>) as Parameters<typeof defineResolver>[2]);
  }
}
