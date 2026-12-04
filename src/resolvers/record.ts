// WP-23: parseRecorded, startRecord, getRecordProposals, saveRecorded (build-plan 3.3) and the
// `st.record` job (batches of RECORD_BATCH rows; proposals live in the job state, not in tables).
// The model never confirms a source: saveRecorded writes only the chips a person confirmed.
//
// Where the proposals live: the kit has no call that returns a job's state (only status and message), so each step
// also writes its batch to KVS under `st:record:job:{jobId}:{batch}`. getRecordProposals and saveRecorded read those
// keys. A batch holds at most RECORD_BATCH rows of at most MAX_ANSWER_CHARS each, far under the KVS value limit.
// To keep the kit's stored state small the state carries only the latest batch, not every proposal so far.
import { createHash } from 'node:crypto';
import type Resolver from '@forge/resolver';
import { MAX_RECORD_ROWS, RECORD_BATCH, RECORD_SUGGESTIONS, SECTION_TEXT_CAP } from '../config';
import type { Chip, CitationKind, RecordProposal, RecordRowInput, Section, SourceRef, Ticket } from '../contracts';
import * as repo from '../db/repo';
import { buildLexicalIndex, searchLexical, type Candidate, type LexicalIndex } from '../draft/lexical';
import { statusFromSourceKinds } from '../draft/status';
import { pickSources } from '../ai/calls';
import { sentAnswerId, writeSentRecord } from '../export/export';
import { parseRecorded, parseSentDate, rowProblem } from '../import/sent';
import { defineResolver } from '../kit';
import { kit, ownedBy, type JobStep, type JobStepContext } from '../kitAdapter';
import { platform } from '../platform';

export const RECORD_JOB = 'st.record';

export interface RecordPayload {
  issueKey: string;
  rows: RecordRowInput[];
}
export interface RecordState {
  /** The proposals this step produced (the full list is in KVS, see the file comment). */
  proposals: RecordProposal[];
  /** Set when an AI call hit the daily cap: the later rows are text match only, with no call made. */
  stopped?: 'cap_reached';
}

/** What a stored proposal remembers beyond the screen payload: which source each chip stands for. */
interface StoredProposal extends RecordProposal {
  sources: { kind: CitationKind; href: string; sourceId: string }[];
}
interface StoredBatch {
  issueKey: string;
  proposals: StoredProposal[];
}
interface IssuePointer {
  jobId: string;
  total: number;
}

const batchKey = (jobId: string, batch: number): string => `st:record:job:${jobId}:${batch}`;
const issueKeyKey = (issueKey: string): string => `st:record:issue:${issueKey}`;
/** One step per RECORD_BATCH rows up to the row cap. */
const BATCHES = Math.ceil(MAX_RECORD_ROWS / RECORD_BATCH);

// ---- Shared helpers ----

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
export const NOT_AVAILABLE = 'You cannot view this issue.';

/** The calling user must be able to view the issue (design 2.2). Anything else is "not available". */
async function assertCanView(issueKey: string): Promise<void> {
  if (!ISSUE_KEY.test(issueKey)) throw new Error(NOT_AVAILABLE);
  const res = await platform().jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`, { asUser: true });
  if (!res.ok) throw new Error(NOT_AVAILABLE);
}

/** A UUID-shaped id from a hash, so a retried write hits the same primary key (the id columns are VARCHAR(36)). */
function uuidFrom(...parts: (string | number)[]): string {
  const h = createHash('sha1').update(parts.join('\u0000'), 'utf8').digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const STATUS_AT_CITE_MAX = 16; // st_citation.status_at_cite is VARCHAR(16)

interface Indexed {
  index: LexicalIndex;
  sections: Map<string, Section>;
  tickets: Map<string, Ticket>;
}

/** Sections and finished tickets from the index, keyed by source id ("P:..." and "T:..."). */
async function loadIndex(): Promise<Indexed> {
  const sections = await repo.listSections();
  const tickets = (await repo.listTickets()).filter((t) => t.statusCategory === 'done');
  return {
    index: buildLexicalIndex(sections, tickets),
    sections: new Map(sections.map((s) => [`P:${s.id}`, s])),
    tickets: new Map(tickets.map((t) => [`T:${t.issueKey}`, t])),
  };
}

/** Relative links: the panel opens them on the customer's own site. */
function chipFor(sourceId: string, src: Indexed): Chip | null {
  const s = src.sections.get(sourceId);
  if (s) return { kind: 'policy', label: `${s.pageTitle} › ${s.heading}`, href: `/wiki/pages/viewpage.action?pageId=${encodeURIComponent(s.pageId)}#${s.anchor}` };
  const t = src.tickets.get(sourceId);
  if (t) return { kind: 'done_work', label: `${t.issueKey} ${t.summary}`, href: `/browse/${t.issueKey}` };
  return null;
}

// ---- parseRecorded ----

export async function parseRecordedResolver(p: { issueKey: string; text: string; defaultCustomer: string | null; defaultSentOn: string | null }) {
  return parseRecorded(String(p.text ?? ''), p.defaultCustomer ?? null, p.defaultSentOn ?? null);
}

// ---- startRecord ----

/** Rows from the screen are not trusted: clean every field and keep at most MAX_RECORD_ROWS. */
function cleanRows(rows: RecordRowInput[], fallbackCustomer: string | null): RecordRowInput[] {
  const list = (Array.isArray(rows) ? rows : []).slice(0, MAX_RECORD_ROWS);
  const cleaned = list.map((r, i) => ({
    ordinal: Number.isInteger(r?.ordinal) && r.ordinal >= 1 ? r.ordinal : i + 1,
    question: String(r?.question ?? '').trim(),
    answer: String(r?.answer ?? '').trim(),
    customer: String(r?.customer ?? '').trim() || fallbackCustomer,
    sentOn: typeof r?.sentOn === 'string' ? parseSentDate(r.sentOn) : null,
  }));
  // Ordinals name rows on screen and in the save: they must be unique.
  return new Set(cleaned.map((r) => r.ordinal)).size === cleaned.length ? cleaned : cleaned.map((r, i) => ({ ...r, ordinal: i + 1 }));
}

export async function startRecordResolver(p: { issueKey: string; rows: RecordRowInput[] }, accountId: string | null = null): Promise<{ jobId: string }> {
  await assertCanView(p.issueKey);
  const review = await repo.getReviewByIssue(p.issueKey);
  const rows = cleanRows(p.rows, review?.customer ?? null);
  if (rows.length === 0) throw new Error('There are no rows to record.');
  // Idempotency key (build-plan 3.4): the same paste for the same review is the same job.
  const hash = createHash('sha256').update(JSON.stringify(rows), 'utf8').digest('hex');
  const { jobId } = await kit().enqueue<RecordPayload>(RECORD_JOB, { issueKey: p.issueKey, rows }, `record:${review?.id ?? p.issueKey}:${hash}`, ownedBy(accountId));
  await platform().kvs.set<IssuePointer>(issueKeyKey(p.issueKey), { jobId, total: rows.length });
  return { jobId };
}

// ---- The job ----

function proposalBase(row: RecordRowInput, error: string | null): RecordProposal {
  return {
    ordinal: row.ordinal, question: row.question, answer: row.answer, customer: row.customer ?? '', sentOn: row.sentOn ?? '',
    suggestions: [], suggestedBy: 'text_match', error,
  };
}

/**
 * The text a row is searched with: the answer as sent (design 2.4). A very short answer ("Yes.") says nothing about
 * the topic, so the question is added; 60 characters is about one short sentence.
 */
const SHORT_ANSWER_CHARS = 60;
const queryFor = (row: RecordRowInput): string => (row.answer.length < SHORT_ANSWER_CHARS ? `${row.question}\n${row.answer}` : row.answer);

interface Proposed {
  stored: StoredProposal;
  capReached: boolean;
}

async function proposeRow(row: RecordRowInput, src: Indexed, stopped: boolean): Promise<Proposed> {
  const problem = rowProblem(row);
  if (problem) return { stored: { ...proposalBase(row, problem), sources: [] }, capReached: false };

  const query = queryFor(row);
  const candidates: Candidate[] = searchLexical(src.index, query);
  let picked: SourceRef[] | null = null; // null: the model did not choose, use the top lexical hits
  let capReached = false;
  if (!stopped) {
    const pick = await pickSources(query, candidates);
    if (pick.ok) {
      const byId = new Map(candidates.map((c) => [c.ref.id, c.ref]));
      picked = pick.data.sourceIds.map((id) => byId.get(id)).filter((r): r is SourceRef => r !== undefined);
    } else if (pick.reason === 'cap_reached') {
      capReached = true;
    }
  }
  const refs = (picked ?? candidates.map((c) => c.ref)).slice(0, RECORD_SUGGESTIONS);
  const stored: StoredProposal = { ...proposalBase(row, null), suggestedBy: picked ? 'model' : 'text_match', sources: [] };
  for (const ref of refs) {
    const chip = chipFor(ref.id, src);
    if (!chip || stored.suggestions.some((c) => c.href === chip.href)) continue;
    stored.suggestions.push(chip);
    stored.sources.push({ kind: chip.kind, href: chip.href, sourceId: ref.id });
  }
  return { stored, capReached };
}

async function runBatch(ctx: JobStepContext<RecordPayload, RecordState>, batch: number): Promise<RecordState> {
  const prior: RecordState = ctx.state ?? { proposals: [] };
  const rows = ctx.payload.rows;
  const slice = rows.slice(batch * RECORD_BATCH, (batch + 1) * RECORD_BATCH);
  const carry = prior.stopped ? { stopped: prior.stopped } : {};
  if (slice.length === 0) return { proposals: [], ...carry };

  const total = rows.length;
  if (batch === 0) await ctx.progress(`Finding sources: 0 of ${total}`);
  const src = await loadIndex();
  let stopped = prior.stopped === 'cap_reached';
  const out: StoredProposal[] = [];
  for (const row of slice) {
    const r = await proposeRow(row, src, stopped);
    out.push(r.stored);
    if (r.capReached) stopped = true;
    await ctx.progress(`Finding sources: ${batch * RECORD_BATCH + out.length} of ${total}`);
  }
  // Written after the whole batch: a retried step redoes the batch and overwrites the same key.
  await platform().kvs.set<StoredBatch>(batchKey(ctx.jobId, batch), { issueKey: ctx.payload.issueKey, proposals: out });
  if (batch === Math.ceil(total / RECORD_BATCH) - 1) await ctx.progress(`Found sources for ${total} ${total === 1 ? 'answer' : 'answers'}.`);
  return { proposals: out.map(({ sources: _s, ...p }) => p), ...(stopped ? { stopped: 'cap_reached' as const } : {}) };
}

export const recordSteps: JobStep<RecordPayload, RecordState>[] = Array.from({ length: BATCHES }, (_, i) => ({
  name: `record-batch-${i + 1}`,
  run: (ctx: JobStepContext<RecordPayload, RecordState>) => runBatch(ctx, i),
}));

export function registerRecordJob(): void {
  kit().defineJob(RECORD_JOB, recordSteps);
}

// ---- getRecordProposals ----

async function readBatches(jobId: string, total: number): Promise<StoredBatch[] | null> {
  const out: StoredBatch[] = [];
  for (let b = 0; b < Math.ceil(total / RECORD_BATCH); b += 1) {
    const stored = await platform().kvs.get<StoredBatch>(batchKey(jobId, b));
    if (!stored) return null;
    out.push(stored);
  }
  return out;
}

export async function getRecordProposalsResolver(p: { jobId: string }): Promise<RecordProposal[]> {
  const jobId = String(p.jobId ?? '');
  // The first batch names the issue, so a user who cannot view it gets nothing.
  const first = await platform().kvs.get<StoredBatch>(batchKey(jobId, 0));
  if (!first) return [];
  await assertCanView(first.issueKey);
  const pointer = await platform().kvs.get<IssuePointer>(issueKeyKey(first.issueKey));
  const total = pointer && pointer.jobId === jobId ? pointer.total : first.proposals.length;
  const batches = (await readBatches(jobId, total)) ?? [first];
  return batches.flatMap((b) => b.proposals).map(({ sources: _s, ...proposal }) => proposal);
}

// ---- saveRecorded ----

/** Writes happen in chunks of this many rows, one chunk after the other (build-plan 3.3). */
async function inChunks<T>(items: T[], size: number, fn: (chunk: T[]) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await fn(items.slice(i, i + size));
}

export async function saveRecordedResolver(
  p: { issueKey: string; rows: { ordinal: number; confirmed: Chip[] }[] },
  accountId: string | null,
): Promise<{ saved: number; unwatched: number }> {
  await assertCanView(p.issueKey);
  const pointer = await platform().kvs.get<IssuePointer>(issueKeyKey(p.issueKey));
  if (!pointer) throw new Error('There is nothing to save. Start again.');
  const batches = await readBatches(pointer.jobId, pointer.total);
  if (!batches) throw new Error('The sources are not ready yet.');
  const stored = new Map(batches.flatMap((b) => b.proposals).map((x) => [x.ordinal, x]));

  const src = await loadIndex();
  const now = platform().now().toISOString();
  const recordId = uuidFrom('record', pointer.jobId);

  // A row is saved only when a person confirmed at least one chip that the job itself suggested for that row.
  // Anything else (no chip, "do not watch", a chip we never offered, a source that left the index) is not watched.
  interface Plan { proposal: StoredProposal; sourceIds: string[]; }
  const plans: Plan[] = [];
  let unwatched = 0;
  const seen = new Set<number>();
  for (const row of Array.isArray(p.rows) ? p.rows : []) {
    const proposal = stored.get(row?.ordinal);
    if (!proposal || proposal.error !== null || seen.has(proposal.ordinal)) continue;
    seen.add(proposal.ordinal);
    const ids: string[] = [];
    for (const chip of Array.isArray(row.confirmed) ? row.confirmed : []) {
      const match = proposal.sources.find((s) => s.kind === chip?.kind && s.href === chip?.href);
      if (match && (src.sections.has(match.sourceId) || src.tickets.has(match.sourceId)) && !ids.includes(match.sourceId)) ids.push(match.sourceId);
    }
    if (ids.length === 0) unwatched += 1;
    else plans.push({ proposal, sourceIds: ids });
  }
  if (plans.length === 0) return { saved: 0, unwatched };

  const firstCustomer = plans[0]!.proposal.customer;
  const review = await repo.ensureReview({ id: uuidFrom('review', p.issueKey), issueKey: p.issueKey, customer: firstCustomer.slice(0, 120), createdAt: now });
  // Recorded questions go after the review's own questions. Questions from this record are left out of the count,
  // so a second click on Save computes the same ordinals.
  const ownQuestionIds = new Set(plans.map((x) => uuidFrom(recordId, 'q', x.proposal.ordinal)));
  const base = Math.max(0, ...(await repo.listQuestions(review.id)).filter((q) => !ownQuestionIds.has(q.id)).map((q) => q.ordinal));

  await inChunks(plans, 25, async (chunk) => {
    // Order: question, then claim and citations, then the answer, and the sent row last. A crash leaves rows that the
    // retry completes; the sent row is what the change watch reads, so a half-saved answer is never watched.
    await repo.insertQuestions(chunk.map((x) => ({
      id: uuidFrom(recordId, 'q', x.proposal.ordinal), reviewId: review.id, ordinal: base + x.proposal.ordinal, text: x.proposal.question, rawRow: null,
    })));
    const sentRows: repo.SentAnswerRow[] = [];
    for (const x of chunk) {
      const questionId = uuidFrom(recordId, 'q', x.proposal.ordinal);
      const answerId = uuidFrom(recordId, 'a', x.proposal.ordinal);
      const claimId = uuidFrom(recordId, 'c', x.proposal.ordinal);
      const citations: repo.CitationRow[] = x.sourceIds.map((sourceId, i) => {
        const id = uuidFrom(recordId, 's', x.proposal.ordinal, i);
        const section = src.sections.get(sourceId);
        if (section) {
          return { id, claimId, kind: 'policy', sectionId: section.id, issueKey: null, quote: section.text.slice(0, SECTION_TEXT_CAP), hashAtCite: section.hash, pageVersionAtCite: section.pageVersion, statusAtCite: null };
        }
        const ticket = src.tickets.get(sourceId)!;
        return { id, claimId, kind: 'done_work', sectionId: null, issueKey: ticket.issueKey, quote: ticket.text.slice(0, SECTION_TEXT_CAP), hashAtCite: null, pageVersionAtCite: null, statusAtCite: ticket.status.slice(0, STATUS_AT_CITE_MAX) };
      });
      await repo.replaceClaims(answerId, [{ id: claimId, answerId, text: x.proposal.answer, kept: true, dropReason: null }], citations);
      await repo.upsertAnswer({
        id: answerId, questionId, draftText: null, finalText: x.proposal.answer, status: statusFromSourceKinds(citations.map((c) => c.kind)),
        approvedBy: accountId, approvedAt: now, origin: 'recorded', expertTaskKey: null,
      });
      sentRows.push({
        id: sentAnswerId(recordId, answerId), answerId, reviewId: review.id, customer: x.proposal.customer.slice(0, 120), exportedAt: now, exportId: recordId,
        answerTextSent: x.proposal.answer, origin: 'recorded', sentOn: x.proposal.sentOn, state: 'ok',
      });
    }
    await writeSentRecord(sentRows);
  });
  return { saved: plans.length, unwatched };
}

// ---- Registration ----

const accountOf = (context: unknown) => (context as { accountId?: string } | undefined)?.accountId ?? null;

/** Through the kit's defineResolver, like every other key, so the UI's invokeResolver unwraps one reply shape. */
export function registerRecordResolvers(resolver: Resolver): void {
  defineResolver(resolver, 'parseRecorded', ({ payload }) => parseRecordedResolver(payload as Parameters<typeof parseRecordedResolver>[0]));
  defineResolver(resolver, 'startRecord', ({ payload, context }) => startRecordResolver(payload as Parameters<typeof startRecordResolver>[0], accountOf(context)));
  defineResolver(resolver, 'getRecordProposals', ({ payload }) => getRecordProposalsResolver(payload as Parameters<typeof getRecordProposalsResolver>[0]));
  defineResolver(resolver, 'saveRecorded', ({ payload, context }) => saveRecordedResolver(payload as Parameters<typeof saveRecordedResolver>[0], accountOf(context)));
}
