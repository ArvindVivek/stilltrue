// WP-13: one follow-up Jira task per (change event, customer review), design 2.6 and 2.5 step 9.
// Insert-first locking with st_review_task; on a failed create the row is deleted and the step retries.
import { notImplemented } from '../stub';

export interface ReviewImpacts {
  reviewId: string;
  reviewIssueKey: string;
  customer: string;
  impactIds: string[];
}

/** Creates the missing tasks for this change event. Returns the task key per review id. */
export async function createFollowups(changeEventId: string, sourceTitle: string, reviews: ReviewImpacts[]): Promise<Record<string, string>> { notImplemented('WP-13', changeEventId, sourceTitle, reviews); }

/** "StillTrue: 2 answers sent to Globex may no longer be true (Encryption Policy changed)". */
export function taskSummary(count: number, customer: string, sourceTitle: string): string { notImplemented('WP-13', count, customer, sourceTitle); }
