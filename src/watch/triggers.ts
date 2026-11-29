// WP-12: Forge event triggers. They only enqueue `st.detect` and return fast; nothing runs when
// M2 is off (config.isM2Enabled). Events are a speed-up; the sweep is the source of truth.
import { notImplemented } from '../stub';

/** avi:confluence:updated:page: `content.id` and `content.version.number`, no body. */
export function parsePageEvent(event: unknown): { pageId: string; version: number } | null { notImplemented('WP-12', event); }

/** avi:jira:updated:issue: only a status change whose category moves from or to Done counts. */
export function parseIssueEvent(event: unknown): { issueKey: string; leftDone: boolean } | null { notImplemented('WP-12', event); }

export async function onPageUpdated(event: unknown, context: unknown): Promise<void> { notImplemented('WP-12', event, context); }
export async function onIssueUpdated(event: unknown, context: unknown): Promise<void> { notImplemented('WP-12', event, context); }
