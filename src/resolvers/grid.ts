// WP-09: the full grid (screen B) and the Reviews list (screen C): getGrid, saveAnswer, approve, exportReview,
// listReviews. Every key checks that the person can view the review's Jira issue; a person who cannot gets a
// refusal, which the UI shows as its themed error.
import type { AnswerStatus, GridRow, ResolverMap, ReviewSummary } from '../contracts';
import * as repo from '../db/repo';
import type { AnswerRow, ReviewRow } from '../db/repo';
import { exportReview as runExport } from '../export/export';
import { platform } from '../platform';
import { RefusedError, viewIssue, visibleIssues } from './access';
import { NOT_AVAILABLE } from './panel';
import { callingUser, chipsForAnswers, expertLookup, loadSetup } from './view';

async function viewableReview(reviewId: string): Promise<ReviewRow> {
  const review = await repo.getReview(reviewId);
  if (!review || !(await viewIssue(review.issueKey))) throw new RefusedError(NOT_AVAILABLE);
  return review;
}

export async function getGrid(payload: ResolverMap['getGrid'][0]): Promise<ResolverMap['getGrid'][1]> {
  const review = await viewableReview(payload.reviewId);
  const questions = new Map((await repo.listQuestions(review.id)).map((q) => [q.id, q]));
  // Screen G's recorded answers live in the same review but were sent with another tool: they belong to the
  // panel's Sent ledger, not the draft grid (and must not be approved or exported a second time).
  const answers = (await repo.listAnswersForReview(review.id)).filter((a) => a.origin === 'draft');
  const chips = await chipsForAnswers(answers.map((a) => a.id), callingUser);
  const claims = await repo.listClaims(answers.map((a) => a.id));
  const experts = expertLookup(await loadSetup());

  const rows: GridRow[] = [];
  for (const a of answers) {
    const q = questions.get(a.questionId);
    if (!q) continue;
    const expert = a.status === 'no_evidence' ? await experts.pick(q.text) : null;
    rows.push({
      answerId: a.id, ordinal: q.ordinal, question: q.text, draft: a.draftText ?? '', final: a.finalText ?? a.draftText ?? '',
      status: a.status, dropped: claims.filter((c) => c.answerId === a.id && !c.kept).map((c) => ({ text: c.text, reason: c.dropReason ?? '' })),
      chips: chips.get(a.id) ?? [], approved: a.approvedAt !== null, askExpert: expert?.name ?? null,
    });
  }
  rows.sort((x, y) => x.ordinal - y.ordinal);
  return { review: { id: review.id, customer: review.customer, issueKey: review.issueKey }, rows };
}

/** Finds the review each answer belongs to (a few reviews per site, so one pass over them is cheap). */
async function ownersOf(answerIds: string[]): Promise<Map<string, { review: ReviewRow; answer: AnswerRow }>> {
  const wanted = new Set(answerIds);
  const found = new Map<string, { review: ReviewRow; answer: AnswerRow }>();
  for (const review of await repo.listReviews()) {
    if (found.size === wanted.size) break;
    for (const answer of await repo.listAnswersForReview(review.id)) {
      if (wanted.has(answer.id)) found.set(answer.id, { review, answer });
    }
  }
  return found;
}

/** The owners of these answers, with the view check done once per review. Refuses if any answer is missing or hidden. */
async function checkedOwners(answerIds: string[]): Promise<Map<string, { review: ReviewRow; answer: AnswerRow }>> {
  const owners = await ownersOf(answerIds);
  if (owners.size !== new Set(answerIds).size) throw new RefusedError(NOT_AVAILABLE);
  const keys = [...new Set([...owners.values()].map((o) => o.review.issueKey))];
  const visible = await visibleIssues(keys);
  if (keys.some((k) => !visible.has(k.toUpperCase()))) throw new RefusedError(NOT_AVAILABLE);
  return owners;
}

/** Answer text is capped so one save cannot fill a table row (TEXT holds 64 KB; a customer answer is far shorter). */
const MAX_ANSWER_CHARS = 8000;

export async function saveAnswer(payload: ResolverMap['saveAnswer'][0]): Promise<{ ok: true }> {
  await checkedOwners([payload.answerId]);
  await repo.setFinalText(payload.answerId, payload.finalText.slice(0, MAX_ANSWER_CHARS));
  return { ok: true };
}

export async function approve(payload: ResolverMap['approve'][0], accountId: string | null): Promise<{ approved: number }> {
  const ids = [...new Set(payload.answerIds)];
  if (ids.length === 0) return { approved: 0 };
  const owners = await checkedOwners(ids);
  // An empty answer (No evidence) is never approved: nothing would be sent.
  const ready = ids.filter((id) => (owners.get(id)!.answer.finalText ?? '').trim() !== '');
  if (ready.length === 0) return { approved: 0 };
  return { approved: await repo.approveAnswers(ready, accountId ?? 'unknown', platform().now().toISOString()) };
}

export async function exportReview(payload: ResolverMap['exportReview'][0]): Promise<ResolverMap['exportReview'][1]> {
  const review = await viewableReview(payload.reviewId);
  return runExport(review.id, payload.format);
}

export async function listReviews(): Promise<ReviewSummary[]> {
  const reviews = await repo.listReviews();
  const issues = await visibleIssues(reviews.map((r) => r.issueKey));
  const sentAll = await repo.listAllSent();
  const out: ReviewSummary[] = [];
  for (const r of reviews) {
    const issue = issues.get(r.issueKey.toUpperCase());
    if (!issue) continue; // a person only sees the reviews they can open
    const counts: Record<AnswerStatus, number> = { supported: 0, policy_only: 0, no_evidence: 0 };
    for (const a of await repo.listAnswersForReview(r.id)) if (a.origin === 'draft') counts[a.status] += 1;
    const sent = sentAll.filter((s) => s.reviewId === r.id);
    // Sent answers are counted once per answer, by its latest send, the way the panel's ledger shows them.
    const latest = new Map(sent.map((s) => [s.answerId, s])); // listAllSent is oldest first, so the last one wins
    const exports = sent.filter((s) => s.origin === 'export').map((s) => s.exportedAt).sort();
    out.push({
      id: r.id, issueKey: r.issueKey, customer: r.customer, createdAt: r.createdAt, counts, sentCount: latest.size,
      atRisk: [...latest.values()].filter((s) => s.state === 'at_risk').length,
      issueStatus: issue.status, lastExportedAt: exports.pop() ?? null,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
