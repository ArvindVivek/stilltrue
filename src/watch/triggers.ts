// WP-12: Forge event triggers. They only enqueue `st.detect` and return fast; nothing runs when
// M2 is off (config.isM2Enabled). Events are a speed-up; the sweep is the source of truth.
// Payloads are read defensively: a shape we do not know is logged and ignored, never thrown, so a
// platform change cannot make the trigger fail and be retried for nothing.
import { isM2Enabled } from '../config';
import * as repo from '../db/repo';
import { kit } from '../kitAdapter';
import { platform } from '../platform';
import { DETECT_JOB, type DetectPayload } from './detect';

type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

/** avi:confluence:updated:page: `content.id` and `content.version.number`, no body. */
export function parsePageEvent(event: unknown): { pageId: string; version: number } | null {
  const content = rec(rec(event).content);
  if (content.type !== undefined && content.type !== 'page') return null;
  const id = content.id;
  const pageId = typeof id === 'string' ? id.trim() : typeof id === 'number' && Number.isInteger(id) ? String(id) : '';
  const rawVersion = rec(content.version).number;
  const version = typeof rawVersion === 'string' ? Number(rawVersion) : rawVersion;
  if (!/^\d+$/.test(pageId) || typeof version !== 'number' || !Number.isInteger(version) || version < 1) return null;
  return { pageId, version };
}

/**
 * avi:jira:updated:issue: only a status change whose category moves from or to Done counts.
 * The changelog names the old and new status but not their categories, so `leftDone` is true unless the
 * issue's new status is in the Done category (unknown counts as "may have left Done"). The handler then
 * checks the stored status, which knows whether the old one was Done.
 */
export function parseIssueEvent(event: unknown): { issueKey: string; leftDone: boolean } | null {
  const e = rec(event);
  const issue = rec(e.issue);
  const issueKey = typeof issue.key === 'string' ? issue.key.trim() : '';
  if (!ISSUE_KEY.test(issueKey)) return null;
  const items = rec(e.changelog).items;
  const statusChanged = Array.isArray(items) && items.some((i) => rec(i).field === 'status' || rec(i).fieldId === 'status');
  if (!statusChanged) return null;
  const category = rec(rec(rec(issue.fields).status).statusCategory).key;
  return { issueKey, leftDone: category !== 'done' };
}

async function enqueueDetect(payload: DetectPayload, version: string): Promise<void> {
  await kit().enqueue(DETECT_JOB, payload, `detect:${payload.sourceRef}:${version}`);
}

export async function onPageUpdated(event: unknown, _context: unknown): Promise<void> {
  if (!isM2Enabled()) return;
  const parsed = parsePageEvent(event);
  if (!parsed) {
    console.warn('triggers: page event with an unknown shape; ignored');
    return;
  }
  // Only indexed pages are watched, and a version the index already holds was already seen.
  const sections = await repo.getSectionsByPage(parsed.pageId);
  if (sections.length === 0) return;
  if (sections.every((s) => s.pageVersion >= parsed.version)) return;
  await enqueueDetect({ sourceKind: 'page', sourceRef: parsed.pageId, detectedBy: 'event' }, String(parsed.version));
}

export async function onIssueUpdated(event: unknown, _context: unknown): Promise<void> {
  if (!isM2Enabled()) return;
  const parsed = parseIssueEvent(event);
  if (!parsed) {
    // Most issue updates are not status changes: only a missing issue key is an unknown shape.
    if (!ISSUE_KEY.test(String(rec(rec(event).issue).key ?? ''))) console.warn('triggers: issue event with an unknown shape; ignored');
    return;
  }
  const [stored] = await repo.getTickets([parsed.issueKey]);
  if (!stored) return; // not indexed, so no sent answer can cite it
  // Left Done needs a stored Done; moved to Done needs a stored status that was not Done. Others are noise.
  const wasDone = stored.statusCategory === 'done';
  if (parsed.leftDone !== wasDone) return;
  const changelogId = rec(rec(event).changelog).id;
  const version = typeof changelogId === 'string' || typeof changelogId === 'number' ? String(changelogId) : platform().now().toISOString();
  await enqueueDetect({ sourceKind: 'ticket', sourceRef: parsed.issueKey, detectedBy: 'event' }, version);
}
