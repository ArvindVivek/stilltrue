// WP-09: the change watch screens (D and E) and the hero alert on the panel: listChanges, getDiff, reopenImpact,
// markResolved, checkNow, getSweepStatus, startProofRun, getProofRun, plus `alertsForReview` for getPanel.
// The rows are written by the change watch (WP-12) and the follow-up tasks (WP-13); this file only reads them,
// except Reopen and Mark resolved, which are the two things a person does with a change.
import type { AlertCard, ChangeCard, DiffData, ImpactRow, ResolverMap } from '../contracts';
import * as repo from '../db/repo';
import type { ChangeEventRow, ImpactRecord, ReviewRow, SentAnswerRow } from '../db/repo';
import { kit, ownedBy } from '../kitAdapter';
import { platform } from '../platform';
import { getProofView, startProofRun as startProof } from '../proof/proofRun';
import { createFollowups } from '../tasks/followup';
import { getSweepStatus as readSweepStatus, SWEEP_JOB } from '../watch/sweep';
import { RefusedError, viewIssue, visibleIssues, type IssueView } from './access';
import { callingUser, minuteStamp, type SourceViewer } from './view';

/** The newest 50 change events are enough for the two lists; older ones are history. */
const MAX_EVENTS = 50;

export const NOT_AVAILABLE_MESSAGE = 'This is not available to you.';
/** The KVS key that records when a person marked a change resolved. */
export const resolvedKey = (changeEventId: string): string => `st:resolved:${changeEventId}`;

/** Everything the change screens read, loaded once per call. Impacts a person cannot see are never in it. */
interface World {
  events: ChangeEventRow[];
  impacts: Map<string, ImpactRecord[]>; // by change event id, visible only
  sent: Map<string, SentAnswerRow>;
  reviews: Map<string, ReviewRow>;
  issues: Map<string, IssueView>; // visible review issues by upper-case key
  questionOf(sent: SentAnswerRow): Promise<string>;
  titleOf(event: ChangeEventRow): Promise<string>;
  taskFor(eventId: string, reviewId: string, impactTask: string | null): Promise<string | null>;
}

/** "Encryption Policy" for a page, "SEC-412 Rotate backup keys" for a ticket. */
async function sourceTitle(e: ChangeEventRow, pages?: Map<string, string>): Promise<string> {
  if (e.sourceKind === 'page') {
    const title = (pages ?? new Map((await repo.listIndexedPages()).map((p) => [p.pageId, p.pageTitle]))).get(e.sourceRef);
    return title ?? 'A Confluence page';
  }
  const [t] = await repo.getTickets([e.sourceRef]);
  return t ? `${t.issueKey} ${t.summary}`.trim() : e.sourceRef;
}

/** The title of a changed source the viewer can't open: no page title, ticket key or summary. Reads as "… changed". */
export const hiddenSourceTitle = (kind: ChangeEventRow['sourceKind']): string =>
  (kind === 'page' ? "A page you can't open" : "A ticket you can't open");

/**
 * Which changed sources the viewer can open, checked as them (the index and tickets are read as the app): one page
 * list read and one Jira search, as for the source chips. If the check fails, every source counts as hidden.
 */
async function openableSources(events: ChangeEventRow[], viewer: SourceViewer): Promise<(e: ChangeEventRow) => boolean> {
  const refs = (kind: ChangeEventRow['sourceKind']): string[] => [...new Set(events.filter((e) => e.sourceKind === kind).map((e) => e.sourceRef))];
  try {
    const [pages, issues] = await Promise.all([viewer.visiblePages(refs('page')), viewer.visibleIssueKeys(refs('ticket'))]);
    return (e) => (e.sourceKind === 'page' ? pages.has(e.sourceRef) : issues.has(e.sourceRef.toUpperCase()));
  } catch (err) {
    console.error('StillTrue: source access check failed; every change title is hidden', err);
    return () => false;
  }
}

async function loadWorld(viewer: SourceViewer): Promise<World> {
  const events = (await repo.listChangeEvents()).filter((e) => e.detectedBy !== 'proof')
    .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt)).slice(0, MAX_EVENTS);
  const canOpen = await openableSources(events, viewer);
  const allImpacts = new Map<string, ImpactRecord[]>();
  for (const e of events) allImpacts.set(e.id, await repo.listImpacts(e.id));
  const sentRows = await repo.getSentAnswers([...new Set([...allImpacts.values()].flat().map((i) => i.sentAnswerId))]);
  const sent = new Map(sentRows.map((s) => [s.id, s]));
  const reviews = new Map((await repo.listReviews()).map((r) => [r.id, r]));
  const reviewKeys = [...new Set(sentRows.flatMap((s) => (reviews.get(s.reviewId) ? [reviews.get(s.reviewId)!.issueKey] : [])))];
  const issues = await visibleIssues(reviewKeys);

  const impacts = new Map<string, ImpactRecord[]>();
  for (const [eventId, list] of allImpacts) {
    impacts.set(eventId, list.filter((i) => {
      const s = sent.get(i.sentAnswerId);
      const r = s ? reviews.get(s.reviewId) : undefined;
      return r !== undefined && issues.has(r.issueKey.toUpperCase());
    }));
  }

  const questionText = new Map<string, Map<string, string>>(); // review id -> answer id -> question text
  const pages = new Map((await repo.listIndexedPages()).map((p) => [p.pageId, p.pageTitle]));
  return {
    events, impacts, sent, reviews, issues,
    async questionOf(s) {
      let byAnswer = questionText.get(s.reviewId);
      if (!byAnswer) {
        const qs = new Map((await repo.listQuestions(s.reviewId)).map((q) => [q.id, q.text]));
        byAnswer = new Map((await repo.listAnswersForReview(s.reviewId)).map((a) => [a.id, qs.get(a.questionId) ?? '']));
        questionText.set(s.reviewId, byAnswer);
      }
      return byAnswer.get(s.answerId) ?? '';
    },
    titleOf: async (e) => (canOpen(e) ? sourceTitle(e, pages) : hiddenSourceTitle(e.sourceKind)),
    async taskFor(eventId, reviewId, impactTask) {
      return impactTask ?? (await repo.getReviewTask(eventId, reviewId))?.jiraTaskKey ?? null;
    },
  };
}

const isOpen = (i: ImpactRecord, w: World): boolean => i.verdict !== 'wording_only' && w.sent.get(i.sentAnswerId)?.state === 'at_risk';

async function impactRow(i: ImpactRecord, eventId: string, w: World): Promise<ImpactRow> {
  const s = w.sent.get(i.sentAnswerId)!;
  return {
    impactId: i.id, customer: s.customer, question: await w.questionOf(s), answerSent: s.answerTextSent, verdict: i.verdict,
    reason: i.reason, ruleUpgraded: i.ruleUpgraded, suggested: i.suggestedAnswer, taskKey: await w.taskFor(eventId, s.reviewId, i.jiraTaskKey),
  };
}

// The resolver's second argument is the account id, so the viewer is fixed to the calling user, not a parameter.
export async function listChanges(payload: ResolverMap['listChanges'][0]): Promise<ChangeCard[]> {
  const w = await loadWorld(callingUser);
  const cards: ChangeCard[] = [];
  for (const e of w.events) {
    const pick = (w.impacts.get(e.id) ?? []).filter((i) => (payload.list === 'at_risk' ? isOpen(i, w) : i.verdict === 'wording_only'));
    if (pick.length === 0) continue;
    cards.push({
      changeEventId: e.id, sourceTitle: await w.titleOf(e), sourceKind: e.sourceKind, detectedAt: e.detectedAt,
      detectedBy: e.detectedBy, delayMs: e.delayMs, impacts: await Promise.all(pick.map((i) => impactRow(i, e.id, w))),
    });
  }
  return cards;
}

/** The alert cards on one review's panel: open changes that touch this review's sent answers (hero copy, screen A). */
export async function alertsForReview(reviewId: string): Promise<AlertCard[]> {
  const w = await loadWorld(callingUser);
  const alerts: AlertCard[] = [];
  for (const e of w.events) {
    const open = (w.impacts.get(e.id) ?? []).filter((i) => isOpen(i, w));
    if (!open.some((i) => w.sent.get(i.sentAnswerId)?.reviewId === reviewId)) continue;
    const byReview = new Map<string, ImpactRecord[]>();
    for (const i of open) {
      const rid = w.sent.get(i.sentAnswerId)!.reviewId;
      byReview.set(rid, [...(byReview.get(rid) ?? []), i]);
    }
    const affected: AlertCard['affected'] = [];
    for (const [rid, list] of byReview) {
      const r = w.reviews.get(rid)!;
      affected.push({
        customer: r.customer, reviewIssueKey: r.issueKey, reviewDone: w.issues.get(r.issueKey.toUpperCase())?.statusCategory === 'done',
        count: list.length, taskKey: await w.taskFor(e.id, rid, list.find((i) => i.jiraTaskKey)?.jiraTaskKey ?? null),
      });
    }
    alerts.push({ changeEventId: e.id, sourceTitle: await w.titleOf(e), detectedAt: e.detectedAt, detectedBy: e.detectedBy, delayMs: e.delayMs, affected });
  }
  return alerts;
}

async function canViewSource(e: ChangeEventRow): Promise<boolean> {
  if (e.sourceKind === 'ticket') return (await viewIssue(e.sourceRef)) !== null;
  const res = await platform().confluence(`/wiki/api/v2/pages/${encodeURIComponent(e.sourceRef)}`, { asUser: true });
  if (res.status === 404 || res.status === 403 || res.status === 401) return false;
  if (!res.ok) throw new Error(`Confluence page check failed (status ${res.status})`);
  return true;
}

export async function getDiff(payload: ResolverMap['getDiff'][0]): Promise<DiffData> {
  const e = await repo.getChangeEvent(payload.changeEventId);
  if (!e || !(await canViewSource(e))) throw new RefusedError(NOT_AVAILABLE_MESSAGE);
  return {
    sourceTitle: await sourceTitle(e),
    href: e.sourceKind === 'page' ? `/wiki/pages/viewpage.action?pageId=${encodeURIComponent(e.sourceRef)}` : `/browse/${e.sourceRef}`,
    changes: e.changedSections,
  };
}

/** Reopen: a person overrides "Wording only". It becomes Needs review and gets its follow-up task. No model call here. */
export async function reopenImpact(payload: ResolverMap['reopenImpact'][0], accountId: string | null): Promise<{ taskKey: string }> {
  const impact = await repo.getImpact(payload.impactId);
  const [sent] = impact ? await repo.getSentAnswers([impact.sentAnswerId]) : [];
  const review = sent ? await repo.getReview(sent.reviewId) : null;
  const event = impact ? await repo.getChangeEvent(impact.changeEventId) : null;
  if (!impact || !sent || !review || !event || !(await viewIssue(review.issueKey))) throw new RefusedError(NOT_AVAILABLE_MESSAGE);

  if (impact.verdict === 'wording_only') {
    await repo.updateImpact(impact.id, {
      verdict: 'needs_review', reason: `Reopened after it was checked as wording only. ${impact.reason}`.slice(0, 400),
      reopenedBy: accountId ?? 'unknown', reopenedAt: platform().now().toISOString(),
    });
    await repo.setSentState([sent.id], 'at_risk');
  }
  if (impact.jiraTaskKey) return { taskKey: impact.jiraTaskKey };

  // One task per (change, review) lists every open answer of that review for this change.
  const sibling = (await repo.listImpacts(event.id)).filter((i) => i.id === impact.id || i.verdict !== 'wording_only');
  const sentRows = new Map((await repo.getSentAnswers(sibling.map((i) => i.sentAnswerId))).map((s) => [s.id, s]));
  const impactIds = sibling.filter((i) => sentRows.get(i.sentAnswerId)?.reviewId === review.id).map((i) => i.id);
  const keys = await createFollowups(event.id, await sourceTitle(event), [
    { reviewId: review.id, reviewIssueKey: review.issueKey, customer: review.customer, impactIds },
  ]);
  const taskKey = keys[review.id];
  if (!taskKey) throw new Error(`reopenImpact: no follow-up task came back for review ${review.id}`);
  await repo.updateImpact(impact.id, { jiraTaskKey: taskKey });
  return { taskKey };
}

/** Mark resolved: the sent answers this change put at risk are settled (the person updated and re-sent, or decided). */
export async function markResolved(payload: ResolverMap['markResolved'][0]): Promise<{ ok: true }> {
  const e = await repo.getChangeEvent(payload.changeEventId);
  if (!e) throw new RefusedError(NOT_AVAILABLE_MESSAGE);
  const impacts = (await repo.listImpacts(e.id)).filter((i) => i.verdict !== 'wording_only');
  const sent = await repo.getSentAnswers(impacts.map((i) => i.sentAnswerId));
  const reviews = new Map((await repo.listReviews()).map((r) => [r.id, r]));
  const visible = await visibleIssues(sent.flatMap((s) => (reviews.get(s.reviewId) ? [reviews.get(s.reviewId)!.issueKey] : [])));
  // Only answers on reviews the person can see are touched; if there are open answers and none are theirs, refuse.
  const open = sent.filter((s) => s.state === 'at_risk');
  const mine = open.filter((s) => {
    const r = reviews.get(s.reviewId);
    return r !== undefined && visible.has(r.issueKey.toUpperCase());
  });
  if (open.length > 0 && mine.length === 0) throw new RefusedError(NOT_AVAILABLE_MESSAGE);
  if (mine.length > 0) await repo.setSentState(mine.map((s) => s.id), 'resolved');
  await platform().kvs.set(resolvedKey(e.id), platform().now().toISOString());
  return { ok: true };
}

export async function checkNow(_payload?: unknown, accountId: string | null = null): Promise<{ jobId: string }> {
  return kit().enqueue(SWEEP_JOB, {}, `check:${minuteStamp()}`, ownedBy(accountId));
}

export const getSweepStatus = (): Promise<ResolverMap['getSweepStatus'][1]> => readSweepStatus();
export const startProofRun = (_payload?: unknown, accountId: string | null = null): Promise<ResolverMap['startProofRun'][1]> => startProof(accountId);
export const getProofRun = (): Promise<ResolverMap['getProofRun'][1]> => getProofView();
