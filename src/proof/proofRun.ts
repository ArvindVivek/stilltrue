// WP-14: the proof run (`st.proof`): the draft set and the change set through the real pipeline on
// in-memory copies, the rule-only baselines, delay stats and real cost. Allowed only when the kit's
// canRerun is true for both EVAL_SET ids (2 runs a day). No app counter.
//
// Nothing here reads or writes the site's reviews, answers or change events: the 40 test questions are
// drafted with draftQuestion against an index built in memory from seed/*.json, and the 24 test changes
// are judged with judgeInMemory on in-memory copies of the seed pages. The one row written is the
// st_proof_run receipt. The work is split into fixed steps (a Forge step must end within 300 s); each
// step keeps its results in KVS under the run id, so a retried step reads them back instead of paying
// for the AI calls again. The last steps hand the stored results to the kit's runEval, which records
// the run (that record is what canRerun counts), and write the receipt.
import type { AnswerStatus, ProofView, Section, SourceRef, Ticket, Verdict } from '../contracts';
import { kit, ownedBy, setKit, type EvalResult, type JobStep, type JobStepContext, type KitRuntime, type LlmRequest, type LlmResult } from '../kitAdapter';
import { platform, todayIso } from '../platform';
import { DRAFT_BATCH, EVAL_SET } from '../config';
import * as repo from '../db/repo';
import { splitSections } from '../index/split';
import { slugify } from '../index/hash';
import { buildLexicalIndex, toSourceRef, type LexicalIndex } from '../draft/lexical';
import { draftQuestion } from '../draft/pipeline';
import { judgeInMemory } from '../watch/detect';
import { limitReached } from '../resolvers/setup';
import { loadSeedContent, pageBody, sentOnFor, SPACE_KEY, type SeedContent, type SeedPage, type SeedReview } from '../seed/seeder';
import { changeCases, citedOnly, editedPage, flagAny, seedChanges, type SeedChange } from './baselines';
import answerKeyJson from '../../seed/answer-key.json';

export const PROOF_JOB = 'st.proof';

export type StartProofResult = { jobId: string } | { refused: 'daily_limit' } | { limit: true };

export interface ProofPayload { runId: string }
export interface ProofState { runId: string; phase: string }

export const MESSAGE_PROOF_CAP = "Today's AI limit is reached, so the proof run stopped. Try again tomorrow.";
const MESSAGE_BAD_PAYLOAD = 'This proof run was started without a run id.';

/**
 * The draft set's 40 questions, as in seed/questions.tsv (a test pins the two equal). They are written
 * out here because a .tsv file cannot be bundled into the Forge function the way seed/*.json can.
 */
export const PROOF_QUESTIONS: readonly { id: string; text: string }[] = [
  ['Q01', 'Is customer data encrypted at rest? If so, with which algorithm?'],
  ['Q02', 'Is customer data encrypted in transit, and which TLS versions do you support?'],
  ['Q03', 'Do you hold a SOC 2 Type II report or an ISO 27001 certificate?'],
  ['Q04', 'Are backups encrypted?'],
  ['Q05', 'Are employee laptops protected with full-disk encryption?'],
  ['Q06', 'Do you require multi-factor authentication on all servers and endpoints that can reach customer data?'],
  ['Q07', 'Do you use single sign-on for business applications?'],
  ['Q08', 'Do you carry cyber insurance, and what is the coverage limit?'],
  ['Q09', 'How often do you review who has access to production systems?'],
  ['Q10', 'How quickly is access removed when an employee leaves the company?'],
  ['Q11', 'Do you allow shared accounts on production systems?'],
  ['Q12', 'How often are production databases backed up, and where are the backups stored?'],
  ['Q13', "Do you support SAML single sign-on for your customers' users?"],
  ['Q14', 'Do you test restoring from backups, and how often?'],
  ['Q15', 'What are your recovery point objective and recovery time objective?'],
  ['Q16', 'Do you have an incident response plan, and when was it last tested?'],
  ['Q17', 'How quickly do you notify customers after a confirmed breach of their data?'],
  ['Q18', 'Do you have an independent penetration test performed, and how are the findings handled?'],
  ['Q19', 'Do you perform security testing on your mobile applications?'],
  ['Q20', 'How often do you scan production systems for vulnerabilities?'],
  ['Q21', 'What are your timelines for patching critical, high and medium vulnerabilities?'],
  ['Q22', 'Do you assess the security of vendors that handle customer data?'],
  ['Q23', 'Do you publish a list of subprocessors, and do you tell customers before adding one?'],
  ['Q24', 'How many employees do you have, and in which countries do they work?'],
  ['Q25', 'Do you log security events, and how long are the logs kept?'],
  ['Q26', 'Do you monitor for suspicious activity and alert on it?'],
  ['Q27', 'Do you run automated security scanning on your source code and dependencies?'],
  ['Q28', 'Do all employees receive security awareness training?'],
  ['Q29', 'Do you use customer data to train machine learning models?'],
  ['Q30', 'Do you run endpoint protection software on employee laptops?'],
  ['Q31', 'Do you run background checks on new employees?'],
  ['Q32', 'What is your uptime commitment, and what service credits do you offer?'],
  ['Q33', 'Do you test failover to your disaster recovery site?'],
  ['Q34', 'How do customers request deletion of their data, and how long does it take?'],
  ['Q35', 'How are encryption keys managed and how often are they rotated?'],
  ['Q36', 'Can customers run their own penetration tests against your production environment?'],
  ['Q37', 'Are development, test and production environments kept separate?'],
  ['Q38', 'Do you hold a PCI DSS attestation of compliance?'],
  ['Q39', 'Do you offer a single-tenant or dedicated deployment option?'],
  ['Q40', 'In which regions is customer data stored?'],
].map(([id, text]) => ({ id, text }));

interface AnswerKeyEntry { id: string; expectedStatus: AnswerStatus; acceptableSourceKeys: string[] }
const ANSWER_KEY = new Map((answerKeyJson as { questions: AnswerKeyEntry[] }).questions.map((q) => [q.id, q]));

/** 5 questions a step, as the draft job: up to 3 AI calls each, so a step stays well under 300 s. */
const DRAFT_STEPS = Math.ceil(PROOF_QUESTIONS.length / DRAFT_BATCH);
/**
 * 6 changes a step. A page change is judged once per sent answer citing that page; the heaviest batch
 * (C01 to C06) is 20 judge calls, about a minute at a few seconds a call.
 */
const CASES_PER_STEP = 6;
const CHANGE_STEPS = Math.ceil(seedChanges().length / CASES_PER_STEP);

// ---- KVS ----
/** The run in flight, so a second click while it runs returns the same job. */
const CURRENT_KEY = 'st:proof:current';
interface CurrentRun { runId: string; jobId: string; startedAt: string }
const batchKey = (runId: string, set: 'draft' | 'change', batch: number): string => `st:proof:${runId}:${set}:${batch}`;
const evalKey = (runId: string, set: 'draft' | 'change'): string => `st:proof:${runId}:eval:${set}`;

// ---- AI use ----
interface Usage { calls: number; tokensIn: number; tokensOut: number; costUsd: number; capReached: boolean }
const noUsage = (): Usage => ({ calls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, capReached: false });

/**
 * Runs `work` with every AI call counted. draftQuestion and judgeInMemory do not return the usage of
 * their calls, so for the length of `work` the kit is swapped for one that delegates everything and
 * tallies generateJSON results (kitAdapter.generateJSON reads `kit().getLlm()` on every call).
 */
async function metered<T>(work: () => Promise<T>): Promise<{ value: T; usage: Usage }> {
  const base = kit();
  const llm = base.getLlm();
  const usage = noUsage();
  const counting: ReturnType<KitRuntime['getLlm']> = {
    async generateJSON<R>(req: LlmRequest): Promise<LlmResult<R>> {
      const r = await llm.generateJSON<R>(req);
      usage.calls++;
      if (r.ok) {
        usage.tokensIn += r.usage.tokensIn;
        usage.tokensOut += r.usage.tokensOut;
        usage.costUsd += r.usage.costUsd;
      } else if (r.reason === 'cap_reached') {
        usage.capReached = true;
      }
      return r;
    },
  };
  // The proxy target is an empty object, so the proxy rules for frozen properties never apply.
  const delegate = new Proxy({} as KitRuntime, {
    get(_t, prop) {
      if (prop === 'getLlm') return () => counting;
      const v: unknown = Reflect.get(base, prop);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(base) : v;
    },
  });
  setKit(delegate);
  try {
    return { value: await work(), usage };
  } finally {
    setKit(base);
  }
}

function addUsage(a: Usage, b: Usage): Usage {
  return { calls: a.calls + b.calls, tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, costUsd: a.costUsd + b.costUsd, capReached: a.capReached || b.capReached };
}

// ---- The in-memory copy of the seed content ----
const pageIdOf = (key: string): string => `proof-${key}`;

const splitSeedPage = (page: SeedPage, version: number): Section[] =>
  splitSections({ pageId: pageIdOf(page.key), pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: version, bodyStorage: pageBody(page) });

interface DraftSources { index: LexicalIndex; sourcesById: Map<string, SourceRef>; keyById: Map<string, string> }

/** The seed pages and finished tickets, indexed the way the indexer would; keyById maps a source id to its seed key. */
function draftSources(content: SeedContent): DraftSources {
  const sections: Section[] = [];
  const keyById = new Map<string, string>();
  for (const page of content.pages) {
    for (const s of splitSeedPage(page, 1)) {
      sections.push(s);
      keyById.set(toSourceRef(s).id, `page:${page.key}#${s.anchor}`);
    }
  }
  const tickets: Ticket[] = content.tickets.filter((t) => t.status === 'Done').map((t) => ({
    issueKey: t.key, summary: t.summary, text: [t.summary, t.resolution, t.comment].filter(Boolean).join('\n'),
    status: t.status, statusCategory: 'done', resolvedAt: null,
  }));
  for (const t of tickets) keyById.set(toSourceRef(t).id, `ticket:${t.issueKey}`);
  const sourcesById = new Map([...sections, ...tickets].map((s) => [toSourceRef(s).id, toSourceRef(s)]));
  return { index: buildLexicalIndex(sections, tickets), sourcesById, keyById };
}

// ---- Draft set ----
interface DraftPrediction { questionId: string; status: AnswerStatus; claimSources: string[][]; ms: number }
interface DraftLabel { status: AnswerStatus; claimSources: string[][]; acceptable: string[] }
interface Batch<T> { items: T[]; usage: Usage }

async function draftBatch(ctx: JobStepContext<ProofPayload, ProofState>, batch: number): Promise<ProofState> {
  const runId = runIdOf(ctx.payload);
  const key = batchKey(runId, 'draft', batch);
  const slice = PROOF_QUESTIONS.slice(batch * DRAFT_BATCH, (batch + 1) * DRAFT_BATCH);
  if (slice.length > 0 && (await platform().kvs.get<Batch<DraftPrediction>>(key)) === undefined) {
    await ctx.progress(`Drafting test answers (${batch * DRAFT_BATCH} of ${PROOF_QUESTIONS.length} done)`);
    const src = draftSources(loadSeedContent());
    const { value: items, usage } = await metered(async () => {
      const out: DraftPrediction[] = [];
      for (const q of slice) {
        const started = platform().now().getTime();
        const d = await draftQuestion(q, src.index, src.sourcesById);
        const ms = platform().now().getTime() - started;
        out.push({ questionId: q.id, status: d.status, claimSources: d.kept.map((c) => c.citeIds.map((id) => src.keyById.get(id) ?? id)), ms });
      }
      return out;
    });
    if (usage.capReached) throw kit().userError(MESSAGE_PROOF_CAP);
    await platform().kvs.set<Batch<DraftPrediction>>(key, { items, usage });
  }
  return { runId, phase: `draft-${batch + 1}` };
}

function scoreDraft(pairs: { predicted: DraftLabel | null; label: DraftLabel }[]): Record<string, number> {
  const m = { claimsKept: 0, claimsSupported: 0, abstainsCorrect: 0, abstainsTotal: 0, statusAgree: 0 };
  for (const { predicted, label } of pairs) {
    const claims = predicted?.claimSources ?? [];
    m.claimsKept += claims.length;
    m.claimsSupported += claims.filter((sources) => sources.some((s) => label.acceptable.includes(s))).length;
    if (label.status === 'no_evidence') {
      m.abstainsTotal++;
      if (predicted?.status === 'no_evidence') m.abstainsCorrect++;
    }
    if (predicted?.status === label.status) m.statusAgree++;
  }
  return m;
}

// ---- Change set ----
interface SentAnswer { ref: string; review: SeedReview; answer: SeedReview['answers'][number] }
interface ChangePrediction { caseId: string; judged: { answer: string; verdict: Verdict }[] }
interface ChangeLabel { group: SeedChange['group']; flagged: boolean }

const sentAnswers = (content: SeedContent): SentAnswer[] =>
  content.reviews.flatMap((review) => review.answers.map((answer) => ({ ref: `${review.key}:${answer.questionId}`, review, answer })));

/** One test change, judged for every sent answer that cites the changed page or ticket, as the change watch would. */
async function judgeCase(c: SeedChange, content: SeedContent, sent: SentAnswer[]): Promise<ChangePrediction> {
  if (c.target.type === 'ticket') {
    // A reopened ticket is Needs review from code alone, with no AI call (as detectTicket does).
    const cite = `ticket:${c.target.ticketKey}`;
    return { caseId: c.id, judged: sent.filter((s) => s.answer.cites.includes(cite)).map((s) => ({ answer: s.ref, verdict: 'needs_review' })) };
  }
  const { pageKey } = c.target;
  const page = content.pages.find((p) => p.key === pageKey);
  if (!page) throw new Error(`proof: ${c.id} names an unknown page ${pageKey}`);
  const oldSections = splitSeedPage(page, 1);
  const newSections = splitSeedPage(editedPage(page, c), 2);
  const byAnchor = new Map(oldSections.map((s) => [s.anchor, s]));
  const prefix = `page:${pageKey}#`;
  const judged: ChangePrediction['judged'] = [];
  for (const s of sent) {
    const citedAnchors = s.answer.cites.filter((x) => x.startsWith(prefix)).map((x) => x.slice(prefix.length));
    if (citedAnchors.length === 0) continue;
    const j = await judgeInMemory(oldSections, newSections, {
      answerTextSent: s.answer.answer,
      // UTC: the proof run has no site user whose time zone would apply.
      sentOn: sentOnFor(platform().now(), s.review.sentDaysAgo, 'UTC'),
      claims: [s.answer.answer], // the seeder records each sent answer as one claim
      citedBefore: citedAnchors.map((a) => byAnchor.get(a)?.text.slice(0, 200) ?? '').filter((q) => q !== ''),
      citedAnchors,
    });
    judged.push({ answer: s.ref, verdict: j.verdict });
  }
  return { caseId: c.id, judged };
}

async function changeBatch(ctx: JobStepContext<ProofPayload, ProofState>, batch: number): Promise<ProofState> {
  const runId = runIdOf(ctx.payload);
  const key = batchKey(runId, 'change', batch);
  const all = seedChanges();
  const slice = all.slice(batch * CASES_PER_STEP, (batch + 1) * CASES_PER_STEP);
  if (slice.length > 0 && (await platform().kvs.get<Batch<ChangePrediction>>(key)) === undefined) {
    await ctx.progress(`Checking test changes (${batch * CASES_PER_STEP} of ${all.length} done)`);
    const content = loadSeedContent();
    const sent = sentAnswers(content);
    const { value: items, usage } = await metered(async () => {
      const out: ChangePrediction[] = [];
      for (const c of slice) out.push(await judgeCase(c, content, sent));
      return out;
    });
    if (usage.capReached) throw kit().userError(MESSAGE_PROOF_CAP);
    await platform().kvs.set<Batch<ChangePrediction>>(key, { items, usage });
  }
  return { runId, phase: `changes-${batch + 1}` };
}

const SEVERITY: Record<Verdict, number> = { wording_only: 0, needs_review: 1, no_longer_true: 2 };

/**
 * The verdict that decides the case. A real change passes when every answer it should flag is flagged,
 * so the weakest of those verdicts decides; a wording change passes when no answer is flagged, so the
 * strongest verdict decides.
 */
function decidingVerdict(c: SeedChange, p: ChangePrediction): Verdict {
  const of = (ref: string): Verdict => p.judged.find((j) => j.answer === ref)?.verdict ?? 'wording_only';
  const verdicts = c.group === 'cosmetic' ? p.judged.map((j) => j.verdict) : c.flagsSentAnswers.map(of);
  const pick = c.group === 'cosmetic' ? Math.max : Math.min;
  if (verdicts.length === 0) return 'wording_only';
  return verdicts.reduce((a, b) => (pick(SEVERITY[a], SEVERITY[b]) === SEVERITY[a] ? a : b));
}

function scoreChanges(pairs: { predicted: ChangeLabel | null; label: ChangeLabel }[]): Record<string, number> {
  const m = { realFlagged: 0, realTotal: 0, outOfSectionFlagged: 0, outOfSectionTotal: 0, reopensFlagged: 0, reopensTotal: 0, cosmeticCleared: 0, cosmeticTotal: 0 };
  for (const { predicted, label } of pairs) {
    if (label.group === 'cosmetic') {
      m.cosmeticTotal++;
      if (predicted?.flagged === false) m.cosmeticCleared++;
      continue;
    }
    const hit = predicted?.flagged === true ? 1 : 0;
    m.realTotal++;
    m.realFlagged += hit;
    if (label.group === 'out_of_section') {
      m.outOfSectionTotal++;
      m.outOfSectionFlagged += hit;
    }
    if (label.group === 'ticket_reopen') {
      m.reopensTotal++;
      m.reopensFlagged += hit;
    }
  }
  return m;
}

// ---- Scoring and the receipt ----
async function readBatches<T>(runId: string, set: 'draft' | 'change', steps: number): Promise<Batch<T>[]> {
  const out: Batch<T>[] = [];
  for (let i = 0; i < steps; i++) {
    const b = await platform().kvs.get<Batch<T>>(batchKey(runId, set, i));
    if (b) out.push(b);
  }
  return out;
}

/** Throws when a prediction is missing, which runEval records as a miss (predicted null). */
function lookup<T>(items: T[], idOf: (t: T) => string): (id: string) => Promise<T> {
  const byId = new Map(items.map((t) => [idOf(t), t]));
  return async (id) => {
    const t = byId.get(id);
    if (!t) throw new Error(`proof: no result for ${id}`);
    return t;
  };
}

/** Runs one kit eval from the stored results, once per run: a retried step reads the stored result back. */
async function evalOnce(runId: string, set: 'draft' | 'change', run: () => Promise<EvalResult>): Promise<void> {
  const key = evalKey(runId, set);
  if ((await platform().kvs.get<EvalResult>(key)) !== undefined) return;
  await platform().kvs.set<EvalResult>(key, await run());
}

async function scoreDraftStep(ctx: JobStepContext<ProofPayload, ProofState>): Promise<ProofState> {
  const runId = runIdOf(ctx.payload);
  await ctx.progress('Scoring the test answers');
  await evalOnce(runId, 'draft', async () => {
    const find = lookup((await readBatches<DraftPrediction>(runId, 'draft', DRAFT_STEPS)).flatMap((b) => b.items), (p) => p.questionId);
    const items = PROOF_QUESTIONS.map((q) => {
      const k = ANSWER_KEY.get(q.id);
      return { input: q.id, label: { status: k?.expectedStatus ?? 'no_evidence', claimSources: [], acceptable: k?.acceptableSourceKeys ?? [] } satisfies DraftLabel };
    });
    return kit().runEval<string, DraftLabel>(EVAL_SET.draft, items, async (id) => {
      const p = await find(id);
      return { status: p.status, claimSources: p.claimSources, acceptable: [] };
    }, scoreDraft);
  });
  return { runId, phase: 'score-draft' };
}

async function scoreChangesStep(ctx: JobStepContext<ProofPayload, ProofState>): Promise<ProofState> {
  const runId = runIdOf(ctx.payload);
  await ctx.progress('Scoring the test changes');
  await evalOnce(runId, 'change', async () => {
    const find = lookup((await readBatches<ChangePrediction>(runId, 'change', CHANGE_STEPS)).flatMap((b) => b.items), (p) => p.caseId);
    const cases = new Map(seedChanges().map((c) => [c.id, c]));
    const items = [...cases.values()].map((c) => ({ input: c.id, label: { group: c.group, flagged: c.group !== 'cosmetic' } satisfies ChangeLabel }));
    return kit().runEval<string, ChangeLabel>(EVAL_SET.change, items, async (id) => {
      const c = cases.get(id)!;
      return { group: c.group, flagged: decidingVerdict(c, await find(id)) !== 'wording_only' };
    }, scoreChanges);
  });
  return { runId, phase: 'score-changes' };
}

const STATUS_WORD: Record<AnswerStatus, string> = { supported: 'Supported', policy_only: 'Policy only', no_evidence: 'No evidence' };
const VERDICT_WORD: Record<Verdict, string> = { wording_only: 'Wording only', needs_review: 'Needs review', no_longer_true: 'No longer true' };
const FLAGGED_WORD = `${VERDICT_WORD.needs_review} or ${VERDICT_WORD.no_longer_true}`;
const GROUP_LABEL: Record<SeedChange['group'], string> = {
  in_section: 'edit to a cited section',
  out_of_section: 'exception added in another section',
  cosmetic: 'wording change',
  ticket_reopen: 'reopened',
};

function caseLabel(c: SeedChange, content: SeedContent): string {
  if (c.target.type === 'ticket') return `${c.target.ticketKey} ${GROUP_LABEL[c.group]}`;
  const { pageKey, anchor } = c.target;
  const page = content.pages.find((p) => p.key === pageKey);
  const heading = page?.sections.find((s) => slugify(s.heading) === anchor)?.heading ?? anchor;
  return `${page?.title ?? pageKey} > ${heading}: ${GROUP_LABEL[c.group]}`;
}

/** What the receipt keeps besides counts and cost; delay lines are read live from the change events. */
interface ProofResults {
  baselines: ProofView['baselines'];
  draftMsPerQuestion: number;
  rows: ProofView['rows'];
  usage: Omit<Usage, 'capReached'>;
}

const pair = (m: Record<string, number>, a: string, b: string): [number, number] => [m[a] ?? 0, m[b] ?? 0];

async function finishStep(ctx: JobStepContext<ProofPayload, ProofState>): Promise<ProofState> {
  const runId = runIdOf(ctx.payload);
  const done = { runId, phase: 'finish' };
  if ((await repo.getLastProofRun())?.id === runId) return done; // a retry after the receipt was written
  const kvs = platform().kvs;
  const [draftEval, changeEval] = [await kvs.get<EvalResult>(evalKey(runId, 'draft')), await kvs.get<EvalResult>(evalKey(runId, 'change'))];
  if (!draftEval || !changeEval) throw new Error(`proof: run ${runId} has no eval results`);
  const drafts = await readBatches<DraftPrediction>(runId, 'draft', DRAFT_STEPS);
  const changes = await readBatches<ChangePrediction>(runId, 'change', CHANGE_STEPS);
  const content = loadSeedContent();

  const usage = [...drafts, ...changes].map((b) => b.usage).reduce(addUsage, noUsage());
  const costCents = Math.round(usage.costUsd * 100);
  const predictions = drafts.flatMap((b) => b.items);
  const draftMs = predictions.reduce((sum, p) => sum + p.ms, 0);

  const rows: ProofView['rows'] = [];
  for (const q of PROOF_QUESTIONS) {
    const p = predictions.find((x) => x.questionId === q.id);
    const expected = STATUS_WORD[ANSWER_KEY.get(q.id)?.expectedStatus ?? 'no_evidence'];
    const got = p ? STATUS_WORD[p.status] : 'Not run';
    rows.push({ caseId: q.id, label: q.text, expected, got, pass: got === expected });
  }
  const judgedById = new Map(changes.flatMap((b) => b.items).map((p) => [p.caseId, p]));
  for (const c of seedChanges()) {
    const p = judgedById.get(c.id);
    const verdict = p ? decidingVerdict(c, p) : null;
    const real = c.group !== 'cosmetic';
    rows.push({
      caseId: c.id, label: caseLabel(c, content), expected: real ? FLAGGED_WORD : VERDICT_WORD.wording_only,
      got: verdict ? VERDICT_WORD[verdict] : 'Not run', pass: verdict !== null && (verdict !== 'wording_only') === real,
    });
  }

  const dm = draftEval.metrics;
  const cm = changeEval.metrics;
  const counts: ProofView['counts'] = {
    claimsSupported: pair(dm, 'claimsSupported', 'claimsKept'),
    abstains: pair(dm, 'abstainsCorrect', 'abstainsTotal'),
    cosmeticCleared: pair(cm, 'cosmeticCleared', 'cosmeticTotal'),
    realFlagged: pair(cm, 'realFlagged', 'realTotal'),
    outOfSection: pair(cm, 'outOfSectionFlagged', 'outOfSectionTotal'),
    reopens: pair(cm, 'reopensFlagged', 'reopensTotal'),
  };
  const cases = changeCases(content);
  const results: ProofResults = {
    baselines: { flagAny: flagAny(cases), citedOnly: citedOnly(cases) },
    draftMsPerQuestion: Math.round(draftMs / PROOF_QUESTIONS.length),
    rows,
    usage: { calls: usage.calls, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, costUsd: usage.costUsd },
  };
  const current = await kvs.get<CurrentRun>(CURRENT_KEY);
  const finishedAt = platform().now().toISOString();
  await repo.insertProofRun({
    id: runId, startedAt: current?.runId === runId ? current.startedAt : finishedAt, finishedAt, results, counts, costCents,
  });
  // The measured total the daily cap is set from (build plan U6).
  console.info(`proof: run ${runId} used ${usage.tokensIn + usage.tokensOut} tokens (${usage.tokensIn} in, ${usage.tokensOut} out) in ${usage.calls} AI calls; cost ${costCents} cents`);
  for (let i = 0; i < DRAFT_STEPS; i++) await kvs.delete(batchKey(runId, 'draft', i));
  for (let i = 0; i < CHANGE_STEPS; i++) await kvs.delete(batchKey(runId, 'change', i));
  await kvs.delete(evalKey(runId, 'draft'));
  await kvs.delete(evalKey(runId, 'change'));
  return done;
}

// ---- Job ----
function runIdOf(payload: unknown): string {
  const runId = (payload as Partial<ProofPayload> | null)?.runId;
  if (typeof runId !== 'string' || runId === '') throw kit().userError(MESSAGE_BAD_PAYLOAD);
  return runId;
}

export const proofSteps: JobStep<ProofPayload, ProofState>[] = [
  ...Array.from({ length: DRAFT_STEPS }, (_, i) => ({ name: `draft-${i + 1}`, run: (ctx: JobStepContext<ProofPayload, ProofState>) => draftBatch(ctx, i) })),
  ...Array.from({ length: CHANGE_STEPS }, (_, i) => ({ name: `changes-${i + 1}`, run: (ctx: JobStepContext<ProofPayload, ProofState>) => changeBatch(ctx, i) })),
  { name: 'score-draft', run: scoreDraftStep },
  { name: 'score-changes', run: scoreChangesStep },
  { name: 'finish', run: finishStep },
];

export function registerProofJob(): void {
  kit().defineJob(PROOF_JOB, proofSteps);
}

/**
 * Starts a run when the kit allows one more run of both sets today; otherwise refuses with no AI call.
 * A click while a run is queued or running returns that run's job. Run ids are `proof:{date}:{n}`,
 * which is also the enqueue idempotency key, so two clicks at once start one job.
 */
export async function startProofRun(accountId: string | null = null): Promise<StartProofResult> {
  const [draftOk, changeOk] = [await kit().canRerun(EVAL_SET.draft), await kit().canRerun(EVAL_SET.change)];
  if (!draftOk || !changeOk) return { refused: 'daily_limit' };
  if (await limitReached()) return { limit: true };
  const kvs = platform().kvs;
  const current = await kvs.get<CurrentRun>(CURRENT_KEY);
  if (current) {
    const job = await kit().getJob(current.jobId);
    if (job.status === 'queued' || job.status === 'running') return { jobId: current.jobId };
  }
  const prefix = `proof:${todayIso()}:`;
  const n = current?.runId.startsWith(prefix) ? Number(current.runId.slice(prefix.length)) + 1 : 1;
  const runId = `${prefix}${n}`;
  const { jobId } = await kit().enqueue<ProofPayload>(PROOF_JOB, { runId }, runId, ownedBy(accountId));
  await kvs.set<CurrentRun>(CURRENT_KEY, { runId, jobId, startedAt: platform().now().toISOString() });
  return { jobId };
}

/** The last finished run, with delay lines from the real (non-proof) change events. Null before any run. */
export async function getProofView(): Promise<ProofView | null> {
  const row = await repo.getLastProofRun();
  if (!row || row.finishedAt === null) return null;
  const r = row.results as ProofResults;
  return {
    ranAt: row.finishedAt, counts: row.counts as ProofView['counts'], baselines: r.baselines,
    delay: delayStats(await repo.listDelays()), draftMsPerQuestion: r.draftMsPerQuestion, costCents: row.costCents ?? 0, rows: r.rows,
  };
}

const DETECTED_ORDER: readonly ProofView['delay'][number]['by'][] = ['event', 'sweep', 'check_now', 'proof'];

/**
 * Median and worst delay per detected_by. An even count takes the mean of the two middle values,
 * rounded to the nearest millisecond. Groups come in a fixed order; a group with no rows is left out.
 */
export function delayStats(rows: { detectedBy: ProofView['delay'][number]['by']; delayMs: number }[]): ProofView['delay'] {
  const out: ProofView['delay'] = [];
  for (const by of DETECTED_ORDER) {
    const ms = rows.filter((r) => r.detectedBy === by).map((r) => r.delayMs).sort((a, b) => a - b);
    if (ms.length === 0) continue;
    const mid = Math.floor(ms.length / 2);
    const medianMs = ms.length % 2 === 1 ? ms[mid] : Math.round((ms[mid - 1] + ms[mid]) / 2);
    out.push({ by, medianMs, worstMs: ms[ms.length - 1], n: ms.length });
  }
  return out;
}
