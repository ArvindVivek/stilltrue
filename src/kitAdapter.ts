// The one place app code reaches the kit at runtime.
// Until the kit is synced into src/kit/ (Dec 1, tag v0.1.0), the default runtime mirrors the kit's
// rc1 stubs (contract C15): AI is off, getJob says "not found", lastEval is null, canRerun is true,
// and everything else throws. Tests install a fake with `setKit` (test/fakes/kit.ts).
// On the sync, Main replaces `rc1Stub` with the real `./kit/index` exports and nothing else changes.
import type Resolver from '@forge/resolver';
import type {
  EvalResult,
  IssueFields,
  JobStep,
  LlmProvider,
  LlmRequest,
  LlmResult,
  Scorer,
} from './kit';

export type { EvalResult, IssueFields, JobStep, JobStepContext, LlmRequest, LlmResult, LlmUsage, Scorer, JsonSchema } from './kit';

export type JobStatus = { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string };
export type LlmFailReason = Extract<LlmResult<unknown>, { ok: false }>['reason'];

export interface KitRuntime {
  getLlm(): LlmProvider;
  defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void;
  enqueue<P>(type: string, payload: P, idemKey: string): Promise<{ jobId: string }>;
  getJob(jobId: string): Promise<JobStatus>;
  runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Scorer<L>): Promise<EvalResult>;
  lastEval(setId: string): Promise<EvalResult | null>;
  canRerun(setId: string): Promise<boolean>;
  ensureProject(key: string, name: string, type: 'software' | 'service_desk'): Promise<string>;
  ensureIssue(externalKey: string, fields: IssueFields): Promise<string>;
  ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string>;
  ensureSpace(key: string, name: string): Promise<string>;
  removeAll(seedTag: string): Promise<{ removed: number }>;
  withSeedTag<T>(tag: string, fn: () => Promise<T>): Promise<T>;
  runInRovoAction<T>(fn: () => Promise<T>): Promise<T>;
  /** Builds the kit's KitUserError: a job that throws it fails with this sentence as its message. */
  userError(message: string): Error;
  registerMigrations(appMigrations: { name: string; ddl: string }[]): void;
  registerKitResolvers(resolver: Resolver): void;
  /** Manifest handlers (C10), re-exported from src/index.ts as kitJobConsumer, kitReaper, kitInstall. */
  jobConsumer(event: unknown, context: unknown): Promise<unknown>;
  reaperTrigger(event: unknown, context: unknown): Promise<unknown>;
  installTrigger(event: unknown, context: unknown): Promise<unknown>;
}

const notSynced = (): never => {
  throw new Error('forge-agent-kit is not synced yet (src/kit/ arrives Dec 1)');
};

const rc1Stub: KitRuntime = {
  getLlm: () => ({ generateJSON: async <T>(_req: LlmRequest): Promise<LlmResult<T>> => ({ ok: false, reason: 'ai_off' }) }),
  defineJob: () => undefined,
  enqueue: async () => notSynced(),
  getJob: async () => ({ status: 'failed', step: 0, total: 0, message: 'This job was not found.' }),
  runEval: async () => notSynced(),
  lastEval: async () => null,
  canRerun: async () => true,
  ensureProject: async () => notSynced(),
  ensureIssue: async () => notSynced(),
  ensurePage: async () => notSynced(),
  ensureSpace: async () => notSynced(),
  removeAll: async () => notSynced(),
  withSeedTag: async (_tag, fn) => fn(),
  runInRovoAction: async (fn) => fn(),
  userError: (message) => new Error(message),
  registerMigrations: () => undefined,
  registerKitResolvers: () => undefined,
  jobConsumer: async () => notSynced(),
  reaperTrigger: async () => notSynced(),
  installTrigger: async () => notSynced(),
};

let current: KitRuntime = rc1Stub;

export function setKit(k: KitRuntime | null): void {
  current = k ?? rc1Stub;
}

export function kit(): KitRuntime {
  return current;
}

/** Shorthand for the only way app code calls a model. */
export function generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
  return current.getLlm().generateJSON<T>(req);
}
