// WP-12: `detect(sourceKind, sourceRef, detectedBy)`, the one function behind events, the sweep, Check now
// and the proof run (design 2.5, all 10 steps). Also the `st.detect` job that wraps it.
//
// Order matters. The old sections and the sent answers citing the page are read FIRST, and `indexPage` runs
// LAST: it deletes sections that no longer exist, and `listSentCitingPage` joins st_section. Running the
// index last also makes a retry safe: a step that throws part way (the kit retries it) sees the same old
// sections, the same change, the same change event (uq_change) and the impact rows already written, and only
// judges the sent answers that still have no impact row. The same holds when an event and the sweep find
// the same change at once: one change event, and impacts deduped by uq_impact.
import { createHash } from 'node:crypto';
import type { DetectedBy, ImpactRow, Section, SectionChange } from '../contracts';
import { JUDGE_CAP_PER_EVENT, KVS_KEY } from '../config';
import * as repo from '../db/repo';
import { judgeChange, type JudgeInput } from '../ai/calls';
import { getPage, type ConfluencePage } from '../index/confluence';
import { indexPage } from '../index/indexJob';
import { getTicketStatuses } from '../index/jira';
import { splitSections } from '../index/split';
import { kit, type JobStep } from '../kitAdapter';
import { platform } from '../platform';
import { createFollowups, type ReviewImpacts } from '../tasks/followup';
import { matchSections } from './match';
import { applyRules } from './rules';

export const DETECT_JOB = 'st.detect';

export interface DetectPayload {
  sourceKind: 'page' | 'ticket';
  sourceRef: string;
  detectedBy: DetectedBy;
}

export interface DetectResult {
  changeEventId: string | null;
  /** 'no_change' (no hash changed), 'not_cited', 'duplicate' (uq_change), or 'recorded'. */
  outcome: 'no_change' | 'not_cited' | 'duplicate' | 'recorded';
  impacts: number;
}

type Judged = Pick<ImpactRow, 'verdict' | 'reason' | 'ruleUpgraded'>;

/** Design 2.5 step 6: past the cap the verdict is needs_review, with no model call. */
export const CAP_REASON = 'Too many answers to check one by one; please review.';
/** Design 2.7: any failed judge call (AI off, budget, invalid output) is needs_review, never a guess. */
export const JUDGE_FAILED_REASON = 'Could not check automatically; please review.';
/** The proof run on two identical texts: nothing to judge. */
export const NO_CHANGE_REASON = 'No section text changed.';
export const reopenReason = (issueKey: string): string => `${issueKey} was reopened.`;

/** st_change_event.source_version is VARCHAR(32). */
const SOURCE_VERSION_MAX = 32;

/** A UUID-shaped id from a hash, so a retried write hits the same primary key (the id columns are VARCHAR(36)). */
function uuidFrom(...parts: string[]): string {
  const h = createHash('sha1').update(parts.join('\u0000'), 'utf8').digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** One sent answer with everything judgeChange may see. There is no customer here on purpose (design 2.9). */
interface Affected {
  sent: repo.SentAnswerRow;
  claims: string[];
  quotes: string[];
  sectionIds: string[];
}

function groupBySent(rows: repo.SentCitation[]): Affected[] {
  const out = new Map<string, Affected>();
  for (const r of rows) {
    const a = out.get(r.sent.id) ?? { sent: r.sent, claims: [], quotes: [], sectionIds: [] };
    if (!a.claims.includes(r.claim.text)) a.claims.push(r.claim.text);
    if (r.citation.quote && !a.quotes.includes(r.citation.quote)) a.quotes.push(r.citation.quote);
    if (r.citation.sectionId && !a.sectionIds.includes(r.citation.sectionId)) a.sectionIds.push(r.citation.sectionId);
    out.set(r.sent.id, a);
  }
  return [...out.values()];
}

/**
 * The changes to the sections an answer cites, found through `reFound` (an edited section is reported
 * under its new anchor). A cited section that was not re-found is reported as "removed" under its old anchor.
 */
export function citedChanges(changes: SectionChange[], reFound: Record<string, string | null>, citedAnchors: string[]): SectionChange[] {
  const newAnchors = new Set<string>();
  const lost = new Set<string>();
  for (const a of citedAnchors) {
    const n = reFound[a];
    if (n === null || n === undefined) lost.add(a);
    else newAnchors.add(n);
  }
  return changes.filter((c) => (c.kind === 'removed' ? lost.has(c.anchor) : newAnchors.has(c.anchor)));
}

const labelled = (changes: SectionChange[], pageTitle: string): JudgeInput['changes'] =>
  changes.map((c) => ({ ...c, section: `${pageTitle} > ${c.heading}` }));

/** One judge call plus the code rules. A failed call is needs_review. */
async function judgeAndRule(input: JudgeInput, cited: SectionChange[]): Promise<Judged> {
  const r = await judgeChange(input);
  if (!r.ok) {
    console.warn(`detect: judgeChange failed (${r.reason}); marked needs_review`);
    return { verdict: 'needs_review', reason: JUDGE_FAILED_REASON, ruleUpgraded: false };
  }
  return applyRules(r.data, cited);
}

/**
 * judgeAndRule under the per-event cap (KVS `st:judge:{changeEventId}`). The count is raised before the
 * call, so a call that dies part way still counts and a retried step cannot pass the cap.
 */
async function judgeCapped(changeEventId: string, input: JudgeInput, cited: SectionChange[]): Promise<Judged> {
  const key = KVS_KEY.judgeCount(changeEventId);
  const stored = await platform().kvs.get<unknown>(key);
  const used = typeof stored === 'number' && Number.isFinite(stored) ? stored : 0;
  if (used >= JUDGE_CAP_PER_EVENT) return { verdict: 'needs_review', reason: CAP_REASON, ruleUpgraded: false };
  await platform().kvs.set(key, used + 1);
  return judgeAndRule(input, cited);
}

function impactRecord(changeEventId: string, sentAnswerId: string, j: Judged): repo.ImpactRecord {
  return {
    id: uuidFrom('impact', changeEventId, sentAnswerId), changeEventId, sentAnswerId, verdict: j.verdict, reason: j.reason,
    ruleUpgraded: j.ruleUpgraded, suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null,
  };
}

function delayBetween(sourceChangedAt: string, detectedAt: string): number {
  const ms = Date.parse(detectedAt) - Date.parse(sourceChangedAt);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Steps 8 and 9, from the stored impacts so a retry or a second finder gets the same result. */
async function finishEvent(changeEventId: string, sourceTitle: string): Promise<void> {
  const risky = (await repo.listImpacts(changeEventId)).filter((i) => i.verdict !== 'wording_only');
  if (risky.length === 0) return;
  await repo.setSentState(risky.map((i) => i.sentAnswerId), 'at_risk');
  const sentById = new Map((await repo.getSentAnswers(risky.map((i) => i.sentAnswerId))).map((s) => [s.id, s]));
  const byReview = new Map<string, string[]>();
  for (const i of risky) {
    const s = sentById.get(i.sentAnswerId);
    if (!s) continue;
    byReview.set(s.reviewId, [...(byReview.get(s.reviewId) ?? []), i.id]);
  }
  const reviews: ReviewImpacts[] = [];
  for (const [reviewId, impactIds] of byReview) {
    const review = await repo.getReview(reviewId);
    if (!review) {
      console.warn(`detect: review ${reviewId} is gone; no follow-up for it`);
      continue;
    }
    reviews.push({ reviewId, reviewIssueKey: review.issueKey, customer: review.customer, impactIds });
  }
  if (reviews.length > 0) await createFollowups(changeEventId, sourceTitle, reviews);
}

/** Inserts the change event (or finds the one another finder wrote) and logs the delay of a new one. */
async function recordEvent(row: repo.ChangeEventRow): Promise<{ event: repo.ChangeEventRow; inserted: boolean }> {
  const res = await repo.insertChangeEvent(row);
  if (res.inserted) {
    console.info(`detect: ${row.sourceKind} ${row.sourceRef} (${row.sourceVersion}) changed; found by ${row.detectedBy} ${row.delayMs} ms after the edit`);
  }
  return res;
}

const splitPage = (page: ConfluencePage): Section[] =>
  splitSections({ pageId: page.id, pageTitle: page.title, spaceKey: page.spaceKey, pageVersion: page.version, bodyStorage: page.bodyStorage });

const result = (outcome: DetectResult['outcome'], changeEventId: string | null = null, impacts = 0): DetectResult => ({ changeEventId, outcome, impacts });

async function detectPage(pageId: string, detectedBy: DetectedBy): Promise<DetectResult> {
  // Step 0: everything that reads the old index, before anything writes it.
  const oldSections = await repo.getSectionsByPage(pageId);
  if (oldSections.length === 0) return result('not_cited'); // a page that was never indexed is not watched
  const citing = await repo.listSentCitingPage(pageId);

  // Step 1: the new body, split exactly as the index does.
  const page = await getPage(pageId);
  if (!page) {
    console.warn(`detect: page ${pageId} could not be read (deleted or hidden); nothing recorded`);
    return result('no_change');
  }
  const newSections = splitPage(page);
  const detectedAt = platform().now().toISOString();

  // Steps 2 to 4.
  const { changes, reFound } = matchSections(oldSections, newSections);
  if (changes.length === 0) {
    await indexPage(page, detectedAt);
    return result('no_change');
  }
  const affected = groupBySent(citing);
  if (affected.length === 0) {
    await indexPage(page, detectedAt);
    return result('not_cited');
  }

  // Step 5.
  const sourceVersion = String(page.version);
  const sourceChangedAt = page.versionCreatedAt || detectedAt;
  const { event, inserted } = await recordEvent({
    id: uuidFrom('change', pageId, sourceVersion), sourceKind: 'page', sourceRef: pageId, sourceVersion, detectedBy,
    changedSections: changes, sourceChangedAt, detectedAt, delayMs: delayBetween(sourceChangedAt, detectedAt),
  });

  // Steps 6 to 8: one impact row per sent answer, written as soon as it is judged.
  const done = new Set((await repo.listImpacts(event.id)).map((i) => i.sentAnswerId));
  const anchorOf = new Map(oldSections.map((s) => [s.id, s.anchor]));
  const shown = labelled(changes, page.title);
  let written = 0;
  for (const a of affected) {
    if (done.has(a.sent.id)) continue;
    const citedAnchors = a.sectionIds.map((id) => anchorOf.get(id)).filter((x): x is string => x !== undefined);
    const input: JudgeInput = { sentOn: a.sent.sentOn, answerTextSent: a.sent.answerTextSent, claims: a.claims, citedBefore: a.quotes, changes: shown };
    const judged = await judgeCapped(event.id, input, citedChanges(changes, reFound, citedAnchors));
    written += await repo.insertImpacts([impactRecord(event.id, a.sent.id, judged)]);
  }

  // Step 9, then step 10 last.
  await finishEvent(event.id, page.title);
  await indexPage(page, detectedAt);
  return result(inserted || written > 0 ? 'recorded' : 'duplicate', event.id, written);
}

async function detectTicket(issueKey: string, detectedBy: DetectedBy): Promise<DetectResult> {
  const [stored] = await repo.getTickets([issueKey]);
  const [live] = await getTicketStatuses([issueKey]);
  if (!live) {
    console.warn(`detect: ticket ${issueKey} could not be read (deleted or hidden); nothing recorded`);
    return result('no_change');
  }
  const detectedAt = platform().now().toISOString();
  // Only Done -> anything else matters. A ticket moving to Done creates nothing, but the index still learns
  // its status, so a later reopen is seen.
  const leftDone = stored !== undefined && stored.statusCategory === 'done' && live.statusCategory !== 'done';
  if (!stored || !leftDone) {
    if (stored) await repo.upsertTickets([live], detectedAt);
    return result('no_change');
  }
  const affected = groupBySent(await repo.listSentCitingTicket(issueKey));
  if (affected.length === 0) {
    await repo.upsertTickets([live], detectedAt);
    return result('not_cited');
  }

  // The reopen is named by the resolution it undid, so the event and the sweep give the same version,
  // and a second reopen after a new resolution is a new change.
  const sourceVersion = `reopen:${stored.resolvedAt ?? detectedAt}`.slice(0, SOURCE_VERSION_MAX);
  const change: SectionChange = { anchor: issueKey, heading: live.summary || issueKey, kind: 'edited', oldText: stored.status, newText: live.status };
  // Jira gives no time for the status change here, so the delay is measured from when it was seen (0 ms).
  const { event, inserted } = await recordEvent({
    id: uuidFrom('change', issueKey, sourceVersion), sourceKind: 'ticket', sourceRef: issueKey, sourceVersion, detectedBy,
    changedSections: [change], sourceChangedAt: detectedAt, detectedAt, delayMs: 0,
  });

  // No model call: finished work that is no longer finished always needs a person.
  const done = new Set((await repo.listImpacts(event.id)).map((i) => i.sentAnswerId));
  const rows = affected
    .filter((a) => !done.has(a.sent.id))
    .map((a) => impactRecord(event.id, a.sent.id, { verdict: 'needs_review', reason: reopenReason(issueKey), ruleUpgraded: false }));
  const written = rows.length > 0 ? await repo.insertImpacts(rows) : 0;

  await finishEvent(event.id, issueKey);
  await repo.upsertTickets([live], detectedAt);
  return result(inserted || written > 0 ? 'recorded' : 'duplicate', event.id, written);
}

export async function detect(sourceKind: 'page' | 'ticket', sourceRef: string, detectedBy: DetectedBy): Promise<DetectResult> {
  return sourceKind === 'page' ? detectPage(sourceRef, detectedBy) : detectTicket(sourceRef, detectedBy);
}

/** The proof run's path: steps 2 and 6 to 7 on in-memory sections, with no storage and no tasks. */
export async function judgeInMemory(
  oldSections: Section[],
  newSections: Section[],
  sent: { answerTextSent: string; sentOn: string; claims: string[]; citedBefore: string[]; citedAnchors: string[] },
): Promise<Judged> {
  const { changes, reFound } = matchSections(oldSections, newSections);
  if (changes.length === 0) return { verdict: 'wording_only', reason: NO_CHANGE_REASON, ruleUpgraded: false };
  const title = newSections[0]?.pageTitle ?? oldSections[0]?.pageTitle ?? '';
  const input: JudgeInput = { sentOn: sent.sentOn, answerTextSent: sent.answerTextSent, claims: sent.claims, citedBefore: sent.citedBefore, changes: labelled(changes, title) };
  return judgeAndRule(input, citedChanges(changes, reFound, sent.citedAnchors));
}

const DETECTED_BY: readonly DetectedBy[] = ['event', 'sweep', 'check_now', 'proof'];

function isPayload(p: unknown): p is DetectPayload {
  const x = (p ?? {}) as Record<string, unknown>;
  return (x.sourceKind === 'page' || x.sourceKind === 'ticket') && typeof x.sourceRef === 'string' && x.sourceRef !== ''
    && DETECTED_BY.includes(x.detectedBy as DetectedBy);
}

export const detectSteps: JobStep<DetectPayload, DetectResult>[] = [
  {
    name: 'detect',
    async run(ctx) {
      if (!isPayload(ctx.payload)) throw kit().userError('This change check was started without a page or ticket.');
      return detect(ctx.payload.sourceKind, ctx.payload.sourceRef, ctx.payload.detectedBy);
    },
  },
];

export function registerDetectJob(): void {
  kit().defineJob(DETECT_JOB, detectSteps);
}
