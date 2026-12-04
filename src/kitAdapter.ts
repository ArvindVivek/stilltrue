// The one place app code reaches the kit at runtime. The default runtime is the vendored kit in
// src/kit/ (forge-agent-kit, see src/kit/KIT_VERSION). Tests install a fake with `setKit`
// (test/fakes/kit.ts), or run the real kit over the kit's Forge fakes (src/kit/testing).
import type Resolver from '@forge/resolver';
import * as realKit from './kit';
import { BRAND } from './brand';
import { PROOF_RUNS_PER_DAY, PROVISIONAL_DAILY_TOKENS } from './config';
import type {
  EnqueueOptions,
  EvalResult,
  IssueFields,
  JobStatus,
  JobStep,
  KitResolverOptions,
  LimitsInfo,
  LlmProvider,
  LlmRequest,
  LlmResult,
  PrivacyAdapter,
  Scorer,
} from './kit';

// The app's kit settings (contract C17), set once at load so every handler and test that reaches the
// vendored kit sees the same daily cap, proof-run count and app name.
realKit.init({ dailyTokens: PROVISIONAL_DAILY_TOKENS, evalRerunsPerDay: PROOF_RUNS_PER_DAY, appName: BRAND.name });

export type { EnqueueOptions, KitResolverOptions, EvalResult, IssueFields, JobProgressCounts, JobStatus, JobStep, JobStepContext, LimitsInfo, LlmRequest, LlmResult, LlmUsage, Scorer, JsonSchema } from './kit';

export type LlmFailReason = Extract<LlmResult<unknown>, { ok: false }>['reason'];

export interface KitRuntime {
  getLlm(): LlmProvider;
  defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void;
  /** `options.owner` is who may read the job's state through `kit.getJob`; resolvers pass `req.context.accountId`. */
  enqueue<P>(type: string, payload: P, idemKey: string, options?: EnqueueOptions): Promise<{ jobId: string }>;
  getJob(jobId: string): Promise<JobStatus>;
  /** C21: the owner's newest queued or running, not stale, job of this type. `owner` is only ever req.context.accountId. */
  findActiveJob(type: string, owner: string): Promise<{ jobId: string } | null>;
  runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Scorer<L>): Promise<EvalResult>;
  lastEval(setId: string): Promise<EvalResult | null>;
  canRerun(setId: string): Promise<boolean>;
  ensureIssue(externalKey: string, fields: IssueFields): Promise<{ id: string; key: string }>;
  ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string>;
  removeAll(seedTag: string): Promise<{ removed: number }>;
  withSeedTag<T>(tag: string, fn: () => Promise<T>): Promise<T>;
  runInRovoAction<T>(fn: () => Promise<T>): Promise<T>;
  /** Builds the kit's KitUserError: a job that throws it fails with this sentence as its message. */
  userError(message: string): Error;
  registerMigrations(appMigrations: { name: string; ddl: string }[]): void;
  registerKitResolvers(resolver: Resolver, options?: KitResolverOptions): void;
  /** Manifest handlers (C10), re-exported from src/index.ts as kitJobConsumer, kitReaper, kitInstall. */
  jobConsumer(event: unknown, context: unknown): Promise<unknown>;
  reaperTrigger(event: unknown, context: unknown): Promise<unknown>;
  installTrigger(event: unknown, context: unknown): Promise<unknown>;
  /** The weekly personal data report (C20): reports the adapter's accounts and erases the closed ones. Never throws. */
  personalDataReport(adapter: PrivacyAdapter): Promise<void>;
  /** Today's AI use for this site: used plus reserved tokens, the daily cap, and the next reset. */
  limits(): Promise<LimitsInfo>;
}

const vendored: KitRuntime = {
  getLlm: realKit.getLlm,
  defineJob: realKit.defineJob,
  enqueue: realKit.enqueue,
  getJob: realKit.getJob,
  findActiveJob: realKit.findActiveJob,
  runEval: realKit.runEval,
  lastEval: realKit.lastEval,
  canRerun: realKit.canRerun,
  ensureIssue: realKit.ensureIssue,
  ensurePage: realKit.ensurePage,
  removeAll: realKit.removeAll,
  withSeedTag: realKit.withSeedTag,
  runInRovoAction: realKit.runInRovoAction,
  userError: (message) => new realKit.KitUserError(message),
  registerMigrations: realKit.registerMigrations,
  registerKitResolvers: realKit.registerKitResolvers,
  jobConsumer: realKit.jobConsumer as KitRuntime['jobConsumer'],
  reaperTrigger: realKit.reaperTrigger as KitRuntime['reaperTrigger'],
  installTrigger: realKit.installTrigger as KitRuntime['installTrigger'],
  personalDataReport: (adapter) => realKit.makePersonalDataHandler(adapter)(),
  limits: realKit.limits,
};

let current: KitRuntime = vendored;

/** Swap in a fake runtime for a test; `null` puts the vendored kit back. */
export function setKit(k: KitRuntime | null): void {
  current = k ?? vendored;
}

export function kit(): KitRuntime {
  return current;
}

/**
 * Enqueue options for a job a person starts from a resolver: they become its owner, the one person
 * `kit.getJob` shows its messages and state to. With no account id the kit reads the invoking user itself.
 */
export function ownedBy(accountId: string | null): EnqueueOptions {
  return accountId ? { owner: accountId } : {};
}

/** Shorthand for the only way app code calls a model. */
export function generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
  return current.getLlm().generateJSON<T>(req);
}
