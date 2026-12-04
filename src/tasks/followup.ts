// WP-13: one follow-up Jira task per (change event, customer review), design 2.6 and 2.5 step 9.
// Insert-first locking with st_review_task; on a failed create the row is deleted and the step retries.
import { suggestFix } from '../ai/calls';
import { TASK_PREFIX } from '../brand';
import type { SectionChange } from '../contracts';
import {
  getAnswer, getChangeEvent, getReviewTask, getSectionsByIds, getSentAnswers, listCitations, listClaims, listImpacts, listQuestions, lockReviewTask,
  setReviewTaskKey, unlockReviewTask, updateImpact, type ImpactRecord,
} from '../db/repo';
import { sectionId } from '../index/hash';
import { platform } from '../platform';
import { buildTaskDescription, type TaskAnswer } from './adf';

type SourceKind = 'page' | 'ticket';

export interface ReviewImpacts {
  reviewId: string;
  reviewIssueKey: string;
  customer: string;
  impactIds: string[];
}

/** Stored in the lock row until Jira returns the real key. A row that still holds it means a create is in flight or died. */
const PENDING_KEY = 'PENDING';
/** Jira rejects a summary over 255 characters. */
const SUMMARY_MAX_CHARS = 255;

/** Creates the missing tasks for this change event. Returns the task key per review id. */
export async function createFollowups(changeEventId: string, sourceTitle: string, reviews: ReviewImpacts[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const event = await getChangeEvent(changeEventId);
  for (const review of reviews) {
    if (review.impactIds.length === 0) continue;
    const key = await followupForReview(changeEventId, sourceTitle, review, event?.sourceKind ?? 'page', event?.sourceKind === 'page' ? event.sourceRef : null, event?.changedSections ?? []);
    if (key !== null) out[review.reviewId] = key;
  }
  return out;
}

/** "StillTrue: Check 2 answers sent to Globex after Encryption Policy changed". */
export function taskSummary(count: number, customer: string, sourceTitle: string): string {
  const what = count === 1 ? '1 answer' : `${count} answers`;
  const summary = `${TASK_PREFIX} Check ${what} sent to ${customer} after ${sourceTitle} changed`;
  return summary.length <= SUMMARY_MAX_CHARS ? summary : `${summary.slice(0, SUMMARY_MAX_CHARS - 3).trimEnd()}...`;
}

async function followupForReview(changeEventId: string, sourceTitle: string, review: ReviewImpacts, kind: SourceKind, pageId: string | null, changes: SectionChange[]): Promise<string | null> {
  // The primary key makes this the one place that decides who creates the task. A second caller sees false and stops.
  if (!(await lockReviewTask(changeEventId, review.reviewId, PENDING_KEY))) {
    const row = await getReviewTask(changeEventId, review.reviewId);
    return row !== null && row.jiraTaskKey !== PENDING_KEY ? row.jiraTaskKey : null;
  }
  let key: string;
  let impacts: ImpactRecord[];
  try {
    impacts = (await listImpacts(changeEventId)).filter((i) => review.impactIds.includes(i.id));
    key = await createTask(sourceTitle, review, impacts, kind, pageId, changes);
  } catch (e) {
    // Nothing exists in Jira yet, so freeing the lock lets the retried step try again without a duplicate.
    try {
      await unlockReviewTask(changeEventId, review.reviewId);
    } catch (u) {
      console.error('followup: could not free the lock after a failed create', u instanceof Error ? u.message : u);
    }
    throw e;
  }
  // The task exists now. A failure below must not free the lock (that would make a second task), so each step is best effort.
  try {
    await setReviewTaskKey(changeEventId, review.reviewId, key);
    for (const i of impacts) await updateImpact(i.id, { jiraTaskKey: key });
  } catch (e) {
    console.error(`followup: ${key} was created but its key was not saved`, e instanceof Error ? e.message : e);
  }
  return key;
}

interface ReviewIssue { projectKey: string; assigneeId: string | null; origin: string }

/** The review issue's project and assignee (fallback: reporter), and the site address for the link back. */
async function readReviewIssue(issueKey: string): Promise<ReviewIssue> {
  const fallback: ReviewIssue = { projectKey: issueKey.slice(0, issueKey.lastIndexOf('-')), assigneeId: null, origin: '' };
  const res = await platform().jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=assignee,reporter,project`);
  if (res.status === 404) return fallback; // the review issue is gone: still tell someone, just not as a link
  if (!res.ok) throw new Error(`Could not read ${issueKey} (HTTP ${res.status})`);
  const body = (await res.json()) as { self?: string; fields?: { project?: { key?: string }; assignee?: { accountId?: string } | null; reporter?: { accountId?: string } | null } };
  let origin: string;
  try {
    origin = body.self ? new URL(body.self).origin : '';
  } catch {
    origin = ''; // an unreadable address just means the description shows the bare key
  }
  return {
    projectKey: body.fields?.project?.key ?? fallback.projectKey,
    assigneeId: body.fields?.assignee?.accountId ?? body.fields?.reporter?.accountId ?? null,
    origin,
  };
}

async function createTask(sourceTitle: string, review: ReviewImpacts, impacts: ImpactRecord[], kind: SourceKind, pageId: string | null, changes: SectionChange[]): Promise<string> {
  const issue = await readReviewIssue(review.reviewIssueKey);
  const answers = await loadAnswers(review, impacts, kind, pageId, changes);
  const description = buildTaskDescription({
    reviewIssueKey: review.reviewIssueKey,
    reviewUrl: issue.origin === '' ? '' : `${issue.origin}/browse/${review.reviewIssueKey}`,
    customer: review.customer,
    answers,
  });
  const fields = {
    project: { key: issue.projectKey },
    issuetype: { name: 'Task' },
    summary: taskSummary(answers.length, review.customer, sourceTitle),
    description,
  };
  let res = await platform().jira('/rest/api/3/issue', { method: 'POST', body: { fields: issue.assigneeId ? { ...fields, assignee: { accountId: issue.assigneeId } } : fields } });
  // An owner who cannot be assigned in this project (400) must not block the task: create it unassigned.
  if (res.status === 400 && issue.assigneeId) res = await platform().jira('/rest/api/3/issue', { method: 'POST', body: { fields } });
  if (!res.ok) throw new Error(`Jira refused the follow-up task for ${review.reviewIssueKey} (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
  const key = ((await res.json()) as { key?: string }).key;
  if (!key) throw new Error('Jira created the follow-up task but returned no key');
  // A missing link is better than a second task, so a link failure is logged and the task stands.
  try {
    const link = await platform().jira('/rest/api/3/issueLink', {
      method: 'POST',
      body: { type: { name: 'Relates' }, inwardIssue: { key }, outwardIssue: { key: review.reviewIssueKey } },
    });
    if (!link.ok) console.error(`followup: could not link ${key} to ${review.reviewIssueKey} (HTTP ${link.status})`);
  } catch (e) {
    console.error(`followup: could not link ${key} to ${review.reviewIssueKey}`, e instanceof Error ? e.message : e);
  }
  return key;
}

/** One entry per affected answer, in questionnaire order, with the changed sections that answer cites. */
async function loadAnswers(review: ReviewImpacts, impacts: ImpactRecord[], kind: SourceKind, pageId: string | null, changes: SectionChange[]): Promise<TaskAnswer[]> {
  const sent = new Map((await getSentAnswers(impacts.map((i) => i.sentAnswerId))).map((s) => [s.id, s]));
  const questions = new Map((await listQuestions(review.reviewId)).map((q) => [q.id, q]));
  const rows: { ordinal: number; answer: TaskAnswer }[] = [];
  for (const impact of impacts) {
    const s = sent.get(impact.sentAnswerId);
    if (!s) continue;
    const answer = await getAnswer(s.answerId);
    const question = answer ? questions.get(answer.questionId) : undefined;
    const relevant = await citedChanges(s.answerId, pageId, changes);
    const reopened = kind === 'ticket';
    let suggested = impact.suggestedAnswer;
    // A reopened ticket's "new text" is only its status, so a rewrite from it is nonsense (cg26-build: "In Progress").
    if (suggested === null && !reopened) suggested = await suggest(impact, s.answerTextSent, relevant);
    rows.push({
      ordinal: question?.ordinal ?? Number.MAX_SAFE_INTEGER,
      answer: { question: question?.text ?? 'Question', sentOn: s.sentOn, answerSent: s.answerTextSent, verdict: impact.verdict, reason: impact.reason, changes: relevant, suggested, reopened },
    });
  }
  return rows.sort((a, b) => a.ordinal - b.ordinal).map((r) => r.answer);
}

/**
 * The changed sections this answer's kept claims cite. A cited section that was renamed or moved and edited is
 * reported under its new anchor, so it is found by its old text instead (this runs before detect updates the
 * index, so the index still holds the old text). An answer whose cited sections did not change gets none: it was
 * flagged because another section of the same page changed (design 2.5 step 6), and rewriting it from that other
 * section's text gave a wrong suggestion (on cg26-build the TLS answer was "fixed" to the Backups text).
 */
async function citedChanges(answerId: string, pageId: string | null, changes: SectionChange[]): Promise<SectionChange[]> {
  if (pageId === null || changes.length === 0) return changes;
  const claims = (await listClaims([answerId])).filter((c) => c.kept);
  const cited = new Set((await listCitations(claims.map((c) => c.id))).flatMap((c) => (c.sectionId ? [c.sectionId] : [])));
  const own = changes.filter((c) => cited.has(sectionId(pageId, c.anchor)));
  if (own.length > 0) return own;
  const oldTexts = new Set((await getSectionsByIds([...cited])).filter((s) => s.pageId === pageId).map((s) => s.text));
  return changes.filter((c) => c.oldText !== null && oldTexts.has(c.oldText));
}

/**
 * A suggested corrected answer. A wording-only change leaves the answer true, so none is asked for. The prompt sees
 * only the sent answer and the new source text, never the customer. A failed call just leaves the suggestion out.
 */
async function suggest(impact: ImpactRecord, answerSent: string, changes: SectionChange[]): Promise<string | null> {
  if (impact.verdict === 'wording_only') return null;
  const newText = changes.flatMap((c) => (c.newText ? [c.newText] : [])).join('\n\n');
  if (newText === '') return null;
  const r = await suggestFix(answerSent, newText);
  if (!r.ok) {
    console.warn(`followup: no suggested answer (${r.reason})`);
    return null;
  }
  try {
    await updateImpact(impact.id, { suggestedAnswer: r.data.answer }); // a retried step then reuses it instead of asking again
  } catch (e) {
    console.warn('followup: could not save the suggested answer', e instanceof Error ? e.message : e);
  }
  return r.data.answer;
}
