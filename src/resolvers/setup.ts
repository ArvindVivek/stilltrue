// WP-09: Setup (screen F) and the kit-job starters behind it: getSetup, saveSetup, reindex, loadSample,
// removeSample, getUsage. Setup lives in KVS under `st:setup`; `clearSetup()` is for the seeder's Remove.
import { KVS_KEY } from '../config';
import type { ResolverMap, SetupData } from '../contracts';
import * as repo from '../db/repo';
import { INDEX_JOB, type IndexPayload } from '../index/indexJob';
import { kit, ownedBy, type KitResolverOptions, type LimitsInfo } from '../kitAdapter';
import { platform } from '../platform';
import { DEAL_PROJECT_KEY, SAMPLE_REVIEW_PREFIX, SEC_PROJECT_KEY, SEED_JOB, SPACE_KEY, UNSEED_JOB } from '../seed/seeder';
import { isJiraAdmin, RefusedError, requireJiraAdmin } from './access';
import { emptySetup, loadSetup, minuteStamp, type StoredSetup } from './view';

/** Every KVS key Setup owns. The seeder's Remove calls `clearSetup()`, which deletes these. */
export const SETUP_KEYS: readonly string[] = [KVS_KEY.setup];

export async function clearSetup(): Promise<void> {
  for (const key of SETUP_KEYS) await platform().kvs.delete(key);
}

// ---- Usage (kit limits) ----
/**
 * Today's AI use from the kit (used plus reserved tokens against the daily limit set in kitAdapter's init(),
 * which LLM_DAILY_TOKENS_PER_INSTALL still overrides). This only decides
 * what the UI shows and whether a job starts at all; every model call still checks the cap itself (design 2.8).
 */
export function readLimits(): Promise<LimitsInfo> {
  return kit().limits();
}

export async function getUsage(): Promise<ResolverMap['getUsage'][1]> {
  const l = await readLimits();
  return { tokensUsedToday: l.usedTokens, tokensPerDay: l.dailyLimit, resetsAt: l.resetsAt };
}

/** True when today's cap is used up, so no model call would be allowed. */
export async function limitReached(): Promise<boolean> {
  const l = await readLimits();
  return l.aiOn && l.usedTokens >= l.dailyLimit;
}

// ---- Setup ----
async function providerNow(): Promise<SetupData['provider']> {
  const l = await readLimits();
  if (!l.aiOn) return 'off';
  return process.env.LLM_PROVIDER === 'forge-llm' ? 'forge-llm' : 'claude';
}

export async function getSetup(): Promise<SetupData> {
  const [setup, index, reviews, provider] = await Promise.all([loadSetup(), repo.countIndex(), repo.listReviews(), providerNow()]);
  return {
    spaces: setup.spaces, projectKey: setup.projectKey, dealProjectKey: setup.dealProjectKey, expertMap: setup.expertMap,
    index, provider, sampleLoaded: reviews.some((r) => r.id.startsWith(SAMPLE_REVIEW_PREFIX)),
  };
}

// Jira project keys are 2 to 10 characters, start with a letter and use capitals, digits and underscores.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;
// Confluence space keys are letters and digits (a personal space starts with ~).
const SPACE_KEY_RE = /^~?[A-Za-z0-9]{1,255}$/;
/** 50 keyword rows is far more than a security team has topics; it stops a runaway save. */
const MAX_EXPERTS = 50;
const MAX_SPACES = 20;
export const BAD_SETUP = 'Check the space and project keys. Spaces are letters and numbers; project keys look like SEC.';

function cleanProject(v: string | null): string | null {
  const key = (v ?? '').trim().toUpperCase();
  if (!key) return null;
  if (!PROJECT_KEY.test(key)) throw new RefusedError(BAD_SETUP);
  return key;
}

export async function saveSetup(input: ResolverMap['saveSetup'][0]): Promise<SetupData> {
  await requireJiraAdmin();
  const spaces = [...new Set(input.spaces.map((s) => s.trim()).filter(Boolean))];
  if (spaces.length > MAX_SPACES || spaces.some((s) => !SPACE_KEY_RE.test(s))) throw new RefusedError(BAD_SETUP);
  const expertMap = input.expertMap
    .map((e) => ({ keyword: e.keyword.trim().slice(0, 60), accountId: e.accountId.trim().slice(0, 128) }))
    .filter((e) => e.keyword && e.accountId)
    .slice(0, MAX_EXPERTS);
  const setup: StoredSetup = { spaces, projectKey: cleanProject(input.projectKey), dealProjectKey: cleanProject(input.dealProjectKey), expertMap };
  await platform().kvs.set(KVS_KEY.setup, setup);
  return getSetup();
}

// ---- Jobs ----
export const CHOOSE_SPACE_FIRST = 'To start, choose a policy space and a security project in Setup.';

/** Re-index. The plan keys this by hour; the minute lets a person re-run it right after fixing Setup. */
export async function reindex(_payload?: unknown, accountId: string | null = null): Promise<{ jobId: string }> {
  await requireJiraAdmin();
  const setup = await loadSetup();
  if (setup.spaces.length === 0 && !setup.projectKey) throw new RefusedError(CHOOSE_SPACE_FIRST);
  const payload: IndexPayload = { spaces: setup.spaces, projectKey: setup.projectKey };
  return kit().enqueue(INDEX_JOB, payload, `index:${minuteStamp()}`, ownedBy(accountId));
}

/** Loads the sample data. Fills Setup with the sample space and projects when it is empty, so the index can follow. */
export async function loadSample(_payload?: unknown, accountId: string | null = null): Promise<{ jobId: string }> {
  await requireJiraAdmin();
  const setup = await loadSetup();
  if (setup.spaces.length === 0 && setup.projectKey === null) {
    await platform().kvs.set(KVS_KEY.setup, { ...emptySetup(), spaces: [SPACE_KEY], projectKey: SEC_PROJECT_KEY, dealProjectKey: DEAL_PROJECT_KEY });
  }
  return kit().enqueue(SEED_JOB, {}, `seed:${minuteStamp()}`, ownedBy(accountId));
}

/** The jobs Setup starts. Any Jira admin runs them, so any Jira admin may watch them. */
export const SETUP_JOB_TYPES: readonly string[] = [INDEX_JOB, SEED_JOB, UNSEED_JOB];

/**
 * Options for the kit's own resolvers. `kit.setAiEnabled` uses the same Jira admin check as Setup. `kit.getJob`
 * shows a job's messages and state to its starter; for a Setup job, another Jira admin on Setup may see them too
 * (two admins in the same minute share one job, because the idempotency key is per minute).
 */
export const KIT_RESOLVER_OPTIONS: KitResolverOptions = {
  isAdmin: () => isJiraAdmin(),
  canViewJob: async (_req, job) => SETUP_JOB_TYPES.includes(job.type) && (await isJiraAdmin()),
};

export async function removeSample(_payload?: unknown, accountId: string | null = null): Promise<{ jobId: string }> {
  await requireJiraAdmin();
  return kit().enqueue(UNSEED_JOB, {}, `unseed:${minuteStamp()}`, ownedBy(accountId));
}
