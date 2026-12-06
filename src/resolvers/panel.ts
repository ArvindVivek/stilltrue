// WP-09: the issue panel (screen A): getPanel, importQuestions, startDraft.
import { createHash } from 'node:crypto';
import { MAX_QUESTIONS } from '../config';
import type { AnswerStatus, PanelData, ResolverMap, SentRow, Verdict } from '../contracts';
import * as repo from '../db/repo';
import type { ImpactRecord, SentAnswerRow } from '../db/repo';
import { DRAFT_JOB, type DraftPayload } from '../draft/pipeline';
import { parseQuestions } from '../import/csv';
import { JOB_NOT_FOUND_MESSAGE } from '../kit/config';
import { kit, ownedBy } from '../kitAdapter';
import { platform } from '../platform';
import { SAMPLE_REVIEW_PREFIX } from '../seed/seeder';
import { customerFromSummary, RefusedError, viewIssue } from './access';
import { alertsForReview, resolvedKey } from './changes';
import { limitReached } from './setup';
import { callingUser, chipsForAnswers, expertLookup, isSetupDone, loadSetup, stableId } from './view';

export const NO_QUESTIONS = 'No questions were found. Paste one question per line, or upload a CSV.';
export const NOT_AVAILABLE = 'This review is not available to you.';

/** What the panel remembers about a review's draft: which import it is for and the kit job running it. */
interface DraftRecord { importId: string; attempt: number; jobId: string | null; }
export const draftRecordKey = (reviewId: string): string => `st:draft:${reviewId}`;

const SEVERITY: Record<Verdict, number> = { no_longer_true: 2, needs_review: 1, wording_only: 0 };

/** The impact that explains an at-risk row: the most serious one (No longer true before Needs review). */
function worstImpact(list: ImpactRecord[]): ImpactRecord | null {
  const open = list.filter((i) => i.verdict !== 'wording_only');
  return open.sort((a, b) => SEVERITY[b.verdict] - SEVERITY[a.verdict])[0] ?? null;
}

async function jobStatus(jobId: string | null): Promise<'queued' | 'running' | 'done' | 'failed' | null> {
  if (!jobId) return null;
  try {
    const job = await kit().getJob(jobId);
    // A deleted job (kit v0.3.2 erases a closed account's finished jobs) reads as failed with this message.
    // It is gone, not stopped: treat it as no job, so the panel shows the drafted counts, not a retry.
    if (job.status === 'failed' && job.message === JOB_NOT_FOUND_MESSAGE) return null;
    return job.status;
  } catch (e) {
    console.error('StillTrue: job lookup failed', e);
    return null;
  }
}

/** The ledger: the latest sent row of each answer, in question order. */
async function buildSent(reviewId: string): Promise<PanelData['sent']> {
  const all = await repo.listSentForReview(reviewId);
  if (all.length === 0) return null;
  const byAnswer = new Map<string, SentAnswerRow[]>();
  for (const s of all) byAnswer.set(s.answerId, [...(byAnswer.get(s.answerId) ?? []), s]); // listed oldest first
  const questions = new Map((await repo.listQuestions(reviewId)).map((q) => [q.id, q]));
  const answers = new Map((await repo.listAnswersForReview(reviewId)).map((a) => [a.id, a]));
  const chips = await chipsForAnswers([...byAnswer.keys()], callingUser);
  const latest = [...byAnswer.values()].map((rows) => rows[rows.length - 1]!);
  const impacts = await repo.listImpactsForSent(all.map((s) => s.id));
  const impactsOf = (id: string): ImpactRecord[] => impacts.filter((i) => i.sentAnswerId === id);

  const rows: (SentRow & { ordinal: number })[] = [];
  for (const s of latest) {
    const history = byAnswer.get(s.answerId)!;
    const older = history.slice(0, -1).filter((h) => h.state === 'resolved');
    const question = questions.get(answers.get(s.answerId)?.questionId ?? '');
    const row: SentRow & { ordinal: number } = {
      ordinal: question?.ordinal ?? 0, sentAnswerId: s.id, question: question?.text ?? '', answer: s.answerTextSent,
      chips: chips.get(s.answerId) ?? [], state: s.state, verdict: null, origin: s.origin, sentOn: s.sentOn,
    };
    if (s.state === 'at_risk') {
      const w = worstImpact(impactsOf(s.id));
      row.verdict = w?.verdict ?? 'needs_review';
      row.reason = w?.reason ?? null;
    } else if (older.length > 0) {
      // Re-sent after a change: the new text is shown as Resolved and the old text sits under a disclosure.
      row.state = 'resolved';
      row.resolvedOn = s.sentOn;
      row.oldAnswer = older[older.length - 1]!.answerTextSent;
    } else if (s.state === 'resolved') {
      const dates: string[] = [];
      for (const i of impactsOf(s.id)) {
        const at = await platform().kvs.get<string>(resolvedKey(i.changeEventId));
        if (at) dates.push(at.slice(0, 10));
      }
      row.resolvedOn = dates.sort().pop() ?? null;
    }
    rows.push(row);
  }
  rows.sort((a, b) => a.ordinal - b.ordinal || a.sentAnswerId.localeCompare(b.sentAnswerId));
  const exportedAt = latest.map((s) => s.exportedAt).sort().pop()!;
  return { exportedAt, count: rows.length, rows: rows.map(({ ordinal: _ordinal, ...r }) => r) };
}

async function buildAskExperts(reviewId: string): Promise<PanelData['askExperts']> {
  const answers = (await repo.listAnswersForReview(reviewId)).filter((a) => a.origin === 'draft' && a.status === 'no_evidence');
  if (answers.length === 0) return [];
  const questions = new Map((await repo.listQuestions(reviewId)).map((q) => [q.id, q.text]));
  const lookup = expertLookup(await loadSetup());
  const groups = new Map<string, { name: string; topic: string | null; count: number }>();
  for (const a of answers) {
    const pick = await lookup.pick(questions.get(a.questionId) ?? '');
    if (!pick) continue;
    const key = `${pick.name}\u0000${pick.topic ?? ''}`;
    const g = groups.get(key) ?? { ...pick, count: 0 };
    g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()];
}

export async function getPanel(payload: ResolverMap['getPanel'][0]): Promise<ResolverMap['getPanel'][1]> {
  const view = await viewIssue(payload.issueKey);
  if (!view) return { notAvailable: true };
  const setupDone = isSetupDone(await loadSetup());
  const data: PanelData = { setupDone, review: null, counts: null, jobId: null, sent: null, alerts: [], sample: false };
  const review = await repo.getReviewByIssue(view.key.toUpperCase()) ?? await repo.getReviewByIssue(payload.issueKey);
  if (!review) return data;

  data.review = { id: review.id, customer: review.customer, issueKey: review.issueKey };
  data.sample = review.id.startsWith(SAMPLE_REVIEW_PREFIX);

  const record = await platform().kvs.get<DraftRecord>(draftRecordKey(review.id));
  const job = await jobStatus(record?.jobId ?? null);
  if (job === 'queued' || job === 'running' || job === 'failed') {
    // Not drafted yet (or stopped): the panel shows progress or the retry, never a half-filled count.
    data.jobId = record?.jobId ?? null;
  } else {
    // Draft counts cover drafted answers; recorded ones (screen G) show in the Sent ledger.
    const answers = (await repo.listAnswersForReview(review.id)).filter((a) => a.origin === 'draft');
    if (answers.length > 0) {
      const counts: Record<AnswerStatus, number> = { supported: 0, policy_only: 0, no_evidence: 0 };
      for (const a of answers) counts[a.status] += 1;
      data.counts = counts;
      if (counts.no_evidence > 0) data.askExperts = await buildAskExperts(review.id);
    }
  }

  data.sent = await buildSent(review.id);
  if (data.sent) {
    try {
      data.alerts = await alertsForReview(review.id);
    } catch (e) {
      // The ledger is still useful when the change rows cannot be read; the alert comes back on the next load.
      console.error('StillTrue: could not build the at-risk alerts', e);
    }
  }
  return data;
}

export async function importQuestions(payload: ResolverMap['importQuestions'][0]): Promise<ResolverMap['importQuestions'][1]> {
  const view = await viewIssue(payload.issueKey);
  if (!view) throw new RefusedError(NOT_AVAILABLE);
  const issueKey = (view.key || payload.issueKey).toUpperCase();
  const parsed = parseQuestions(payload.text, payload.format);
  if (parsed.questions.length === 0) throw new RefusedError(parsed.warnings[0] ?? NO_QUESTIONS);

  const review = await repo.ensureReview({
    id: stableId('r-', issueKey), issueKey, customer: customerFromSummary(view.summary, issueKey), createdAt: platform().now().toISOString(),
  });
  const importId = createHash('sha1').update(payload.text, 'utf8').digest('hex').slice(0, 12);
  const existing = await repo.listQuestions(review.id);
  const warnings = [...parsed.warnings];

  const room = Math.max(0, MAX_QUESTIONS - existing.length);
  const incoming = parsed.questions.slice(0, room);
  if (incoming.length < parsed.questions.length) warnings.push(`One review holds up to ${MAX_QUESTIONS} questions, so the extra ones were left out.`);

  // Questions are appended after the existing ones. Ids come from (review, import, ordinal), so pressing the
  // button twice with the same text adds nothing the second time.
  const ids = new Set(existing.map((q) => q.id));
  const fresh = incoming.filter((q) => !ids.has(stableId('q-', review.id, importId, q.ordinal)));
  if (fresh.length > 0) {
    const shift = existing.length > 0 ? Math.max(...existing.map((q) => q.ordinal)) + 1 - Math.min(...incoming.map((q) => q.ordinal)) : 0;
    await repo.insertQuestions(fresh.map((q) => ({
      id: stableId('q-', review.id, importId, q.ordinal), reviewId: review.id, ordinal: q.ordinal + shift, text: q.text, rawRow: q.raw,
    })));
  }

  const prior = await platform().kvs.get<DraftRecord>(draftRecordKey(review.id));
  if (prior?.importId !== importId) {
    await platform().kvs.set<DraftRecord>(draftRecordKey(review.id), { importId, attempt: 0, jobId: null });
  }
  return { reviewId: review.id, count: incoming.length, warnings };
}

/** `accountId` (the caller) becomes the job's owner, the one person `kit.getJob` shows its messages and state to. */
export async function startDraft(payload: ResolverMap['startDraft'][0], accountId: string | null = null): Promise<ResolverMap['startDraft'][1]> {
  const review = await repo.getReview(payload.reviewId);
  if (!review || !(await viewIssue(review.issueKey))) throw new RefusedError(NOT_AVAILABLE);

  const record = (await platform().kvs.get<DraftRecord>(draftRecordKey(review.id))) ?? { importId: 'first', attempt: 0, jobId: null };
  const status = await jobStatus(record.jobId);
  // A job that is running or finished is the answer; a failed one is restarted under a new key (the kit would
  // hand back the failed job for the old key).
  if (record.jobId && status !== null && status !== 'failed') return { jobId: record.jobId };
  const attempt = record.jobId ? record.attempt + 1 : record.attempt;

  if (await limitReached()) return { limit: true };
  const key = `draft:${review.id}:${record.importId}${attempt > 0 ? `:${attempt}` : ''}`;
  const payloadOut: DraftPayload = { reviewId: review.id, importId: record.importId };
  const { jobId } = await kit().enqueue(DRAFT_JOB, payloadOut, key, ownedBy(accountId));
  await platform().kvs.set<DraftRecord>(draftRecordKey(review.id), { importId: record.importId, attempt, jobId });
  return { jobId };
}
