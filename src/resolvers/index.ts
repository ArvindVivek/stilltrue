// WP-09: registers every resolver key in build-plan 3.3 except the four record ones (record.ts, WP-23).
// Permission checks: an asUser() issue view check for issue-scoped keys; a Jira admin check for Setup writes.
// A user who cannot view the issue gets the themed { notAvailable: true } result, never an error.
import type Resolver from '@forge/resolver';
import { notImplemented } from '../stub';

/** Every key in build-plan 3.3, including WP-23's four. A test checks each one is registered. */
export const RESOLVER_KEYS = [
  'getPanel', 'importQuestions', 'startDraft', 'getJob', 'getGrid', 'saveAnswer', 'approve', 'exportReview',
  'parseRecorded', 'startRecord', 'getRecordProposals', 'saveRecorded',
  'listReviews', 'listChanges', 'getDiff', 'reopenImpact', 'markResolved', 'checkNow', 'getSweepStatus',
  'startProofRun', 'getProofRun', 'getSetup', 'saveSetup', 'reindex', 'loadSample', 'removeSample', 'getUsage',
] as const;
export type ResolverKey = (typeof RESOLVER_KEYS)[number];

export function registerResolvers(resolver: Resolver): void { notImplemented('WP-09', resolver); }
