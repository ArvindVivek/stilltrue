// In-memory kit for tests. It mirrors the kit's job model (kit design: a fixed step list per type,
// each step's returned state is stored, a throwing step is retried twice and then the job fails, and
// a KitUserError's message becomes the job message) without timers: `drain()` runs queued jobs.
// LLM replies are scripted per job name (from test/fixtures/llm/ or inline); every request is logged.
import { PROOF_RUNS_PER_DAY, PROVISIONAL_DAILY_TOKENS } from '../../src/config';
import { setKit, type EnqueueOptions, type JobProgressCounts, type JobStatus, type JobStep, type KitRuntime, type LimitsInfo, type LlmRequest, type LlmResult, type LlmUsage } from '../../src/kitAdapter';
import type { EvalResult } from '../../src/kitAdapter';
import { platform } from '../../src/platform';

export class FakeUserError extends Error {
  readonly userFacing = true;
}

export type LlmReply = { data: unknown } | { fail: Extract<LlmResult<unknown>, { ok: false }>['reason'] };
type LlmScript = LlmReply | ((req: LlmRequest) => LlmReply | Promise<LlmReply>);

/** `owner` is what the caller passed to enqueue (undefined: left out, so the kit would read the invoking user). */
interface FakeJob { id: string; type: string; payload: unknown; state: unknown; status: JobStatus; owner?: string | null; }

/** What the app gives the kit with init({ evalRerunsPerDay }). */
const EVAL_RUNS_PER_DAY = PROOF_RUNS_PER_DAY;
/** Matches the kit: attempt 1, then two retries (30 s and 120 s in production). */
const MAX_ATTEMPTS = 3;

export const FAKE_USAGE: LlmUsage = { provider: 'claude', model: 'fake', tokensIn: 100, tokensOut: 50, costUsd: 0, cached: false, ms: 1 };

export class FakeKit implements KitRuntime {
  readonly llmCalls: LlmRequest[] = [];
  readonly jobs = new Map<string, FakeJob>();
  readonly evals = new Map<string, EvalResult[]>();
  readonly seeded = new Map<string, { kind: string; args: unknown[]; id: string }>();
  readonly migrations: { name: string; ddl: string }[] = [];
  private scripts = new Map<string, LlmScript[]>();
  private defaults = new Map<string, LlmScript>();
  private steps = new Map<string, JobStep<unknown, unknown>[]>();
  private idem = new Map<string, string>();
  private nextId = 1;

  /** Queue one reply for a job name; queued replies are used in order, then the default. */
  reply(job: string, script: LlmScript): this {
    const list = this.scripts.get(job) ?? [];
    list.push(script);
    this.scripts.set(job, list);
    return this;
  }

  /** The reply for every call to this job name once the queue is empty. */
  replyAlways(job: string, script: LlmScript): this {
    this.defaults.set(job, script);
    return this;
  }

  getLlm() {
    return {
      generateJSON: async <T>(req: LlmRequest): Promise<LlmResult<T>> => {
        this.llmCalls.push(req);
        const script = this.scripts.get(req.job)?.shift() ?? this.defaults.get(req.job);
        if (!script) return { ok: false, reason: 'ai_off' };
        const r = typeof script === 'function' ? await script(req) : script;
        return 'fail' in r ? { ok: false, reason: r.fail } : { ok: true, data: structuredClone(r.data) as T, usage: FAKE_USAGE };
      },
    };
  }

  defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void {
    this.steps.set(type, steps as JobStep<unknown, unknown>[]);
  }

  async enqueue<P>(type: string, payload: P, idemKey: string, options?: EnqueueOptions): Promise<{ jobId: string }> {
    const key = `${type}:${idemKey}`;
    const existing = this.idem.get(key);
    if (existing) return { jobId: existing };
    const steps = this.steps.get(type);
    if (!steps) throw new Error(`FakeKit: job type ${type} is not defined`);
    const id = `job-${this.nextId++}`;
    this.idem.set(key, id);
    this.jobs.set(id, {
      id, type, payload: structuredClone(payload), state: undefined, owner: options?.owner,
      status: { status: 'queued', step: 0, total: steps.length, message: '' },
    });
    return { jobId: id };
  }

  async getJob(jobId: string): Promise<JobStatus> {
    const j = this.jobs.get(jobId);
    return j ? { ...j.status } : { status: 'failed', step: 0, total: 0, message: 'This job was not found.' };
  }

  /** Like the kit's C21 lookup: the newest queued or running job of this type that this owner started. */
  async findActiveJob(type: string, owner: string): Promise<{ jobId: string } | null> {
    if (!owner) return null;
    const live = [...this.jobs.values()].filter((j) => j.type === type && j.owner === owner && (j.status.status === 'queued' || j.status.status === 'running'));
    const newest = live.at(-1);
    return newest ? { jobId: newest.id } : null;
  }

  /** Runs one job to the end. Returns its final status and state. */
  async run(jobId: string): Promise<{ status: JobStatus; state: unknown }> {
    const j = this.jobs.get(jobId);
    if (!j) throw new Error(`FakeKit: no job ${jobId}`);
    const steps = this.steps.get(j.type)!;
    j.status.status = 'running';
    for (let i = j.status.step; i < steps.length; i++) {
      let done = false;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !done; attempt++) {
        try {
          j.state = await steps[i].run({
            jobId, payload: j.payload, state: j.state, step: i, attempt,
            progress: async (message: string, counts?: JobProgressCounts) => {
              if (counts) j.status.progress = counts;
              j.status.message = message;
            },
          });
          done = true;
        } catch (e) {
          if (e instanceof FakeUserError || attempt === MAX_ATTEMPTS) {
            j.status = { ...j.status, status: 'failed', message: e instanceof FakeUserError ? e.message : 'Something went wrong. Please try again.' };
            return { status: { ...j.status }, state: j.state };
          }
        }
      }
      j.status.step = i + 1;
    }
    j.status.status = 'done';
    return { status: { ...j.status }, state: j.state };
  }

  /** Runs every queued job, including jobs enqueued by other jobs. */
  async drain(): Promise<void> {
    for (;;) {
      const next = [...this.jobs.values()].find((j) => j.status.status === 'queued');
      if (!next) return;
      await this.run(next.id);
    }
  }

  state(jobId: string): unknown {
    return this.jobs.get(jobId)?.state;
  }

  async runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: (pairs: { predicted: L | null; label: L }[]) => Record<string, number>): Promise<EvalResult> {
    const pairs: { predicted: L | null; label: L }[] = [];
    for (const it of items) {
      let predicted: L | null;
      try {
        predicted = await run(it.input);
      } catch {
        predicted = null;
      }
      pairs.push({ predicted, label: it.label });
    }
    const result: EvalResult = { setId, n: items.length, metrics: score(pairs), labelsHash: 'fake', promptHash: 'fake', ranAt: new Date().toISOString() };
    this.evals.set(setId, [...(this.evals.get(setId) ?? []), result]);
    return result;
  }

  async lastEval(setId: string): Promise<EvalResult | null> {
    return this.evals.get(setId)?.at(-1) ?? null;
  }

  async canRerun(setId: string): Promise<boolean> {
    return (this.evals.get(setId)?.length ?? 0) < EVAL_RUNS_PER_DAY;
  }

  /** Idempotent by external key, like the kit's seeder helpers: a second call returns the first id. */
  private seed(kind: string, externalKey: string, args: unknown[], id: string): string {
    const prior = this.seeded.get(externalKey);
    if (prior) return prior.id;
    this.seeded.set(externalKey, { kind, args, id });
    return id;
  }

  /** Like the kit (v0.1.0): `{ id, key }`. The fake's issue id is its Jira key, as the platform fakes answer. */
  async ensureIssue(externalKey: string, fields: Parameters<KitRuntime['ensureIssue']>[1]): Promise<{ id: string; key: string }> {
    const n = [...this.seeded.values()].filter((s) => s.kind === 'issue').length + 1;
    const id = this.seed('issue', externalKey, [fields], `${fields.projectKey}-${n}`);
    return { id, key: id };
  }

  async ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string> {
    return this.seed('page', externalKey, [spaceKey, title, bodyStorage], `page-${externalKey}`);
  }

  async removeAll(): Promise<{ removed: number }> {
    const removed = this.seeded.size;
    this.seeded.clear();
    return { removed };
  }

  withSeedTag<T>(_tag: string, fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  runInRovoAction<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  userError(message: string): Error {
    return new FakeUserError(message);
  }

  registerMigrations(appMigrations: { name: string; ddl: string }[]): void {
    this.migrations.push(...appMigrations);
  }

  registerKitResolvers(): void {}

  async jobConsumer(): Promise<unknown> {
    await this.drain();
    return undefined;
  }

  async reaperTrigger(): Promise<unknown> {
    return 0;
  }

  async installTrigger(): Promise<unknown> {
    return undefined;
  }

  /** The adapter of each weekly personal data report run, in order. */
  personalDataRuns: unknown[] = [];

  async personalDataReport(adapter: unknown): Promise<void> {
    this.personalDataRuns.push(adapter);
  }

  /** What limits() reports; null means AI on, nothing used, the provisional cap, reset at the next UTC midnight. */
  limitsInfo: LimitsInfo | null = null;

  async limits(): Promise<LimitsInfo> {
    if (this.limitsInfo) return { ...this.limitsInfo };
    const next = new Date(platform().now());
    next.setUTCHours(24, 0, 0, 0);
    return { aiOn: true, usedTokens: 0, dailyLimit: PROVISIONAL_DAILY_TOKENS, resetsAt: next.toISOString() };
  }
}

export function installFakeKit(k: FakeKit = new FakeKit()): FakeKit {
  setKit(k);
  return k;
}
