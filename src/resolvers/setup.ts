// WP-09: Setup (screen F) and the kit-job starters behind it: getSetup, saveSetup, searchUsers, reindex, loadSample,
// removeSample, getUsage. Setup lives in KVS under `st:setup`; `clearSetup()` is for the seeder's Remove.
import { KVS_KEY } from '../config';
import type { ResolverMap, SetupData, UserOption } from '../contracts';
import * as repo from '../db/repo';
import { INDEX_JOB, type IndexPayload } from '../index/indexJob';
import { kit, ownedBy, type KitResolverOptions, type LimitsInfo } from '../kitAdapter';
import { platform } from '../platform';
import {
  DEAL_PROJECT_KEY, readClicker, SAMPLE_REVIEW_PREFIX, SEC_PROJECT_KEY, SEED_JOB, SPACE_KEY, UNSEED_JOB, type SeedPayload,
} from '../seed/seeder';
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
  const names = await displayNames(setup.expertMap.map((e) => e.accountId));
  return {
    spaces: setup.spaces, projectKey: setup.projectKey, dealProjectKey: setup.dealProjectKey,
    // Setup stores account ids; the screen shows names. A person Jira no longer knows comes back as null.
    expertMap: setup.expertMap.map((e) => ({ keyword: e.keyword, accountId: e.accountId, displayName: names.get(e.accountId) ?? null })),
    index, provider, sampleLoaded: reviews.some((r) => r.id.startsWith(SAMPLE_REVIEW_PREFIX)),
  };
}

// ---- People (the "Who to ask" picker) ----
type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

/**
 * The Jira names of these accounts, from one bulk read (the same app read the grid uses to name who to ask).
 * A failure gives no names instead of an error: Setup still loads, and the screen says the person was not found.
 */
async function displayNames(accountIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(accountIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return out;
  try {
    // maxResults is spelled out because Jira's default page is 10 and Setup holds up to MAX_EXPERTS people.
    const query = ids.map((id) => `accountId=${encodeURIComponent(id)}`).join('&');
    const res = await platform().jira(`/rest/api/3/user/bulk?maxResults=${ids.length}&${query}`);
    if (!res.ok) throw new Error(`Jira user lookup failed (status ${res.status})`);
    const values = rec(await res.json()).values;
    for (const v of Array.isArray(values) ? values : []) {
      const u = rec(v);
      if (typeof u.accountId === 'string' && typeof u.displayName === 'string' && u.displayName.trim()) out.set(u.accountId, u.displayName.trim());
    }
  } catch (e) {
    console.error('StillTrue: user name lookup failed', e);
  }
  return out;
}

/** People shown per search. A short list reads at a glance; a longer name narrows it. */
export const MAX_PEOPLE = 8;
/** People asked of Jira per search: more than are shown, because app and switched-off accounts are dropped after. */
const SEARCH_PAGE = 20;
/** No one's name is longer than this; it keeps a pasted paragraph out of the Jira URL. */
const MAX_QUERY = 60;

/**
 * Jira's user search for the Setup people picker. It runs as the calling user, so a person sees only the
 * people Jira would show them anyway. It returns names and account ids and nothing else (no email, no avatar).
 */
export async function searchUsers(input: ResolverMap['searchUsers'][0]): Promise<UserOption[]> {
  const query = String(input?.query ?? '').trim().slice(0, MAX_QUERY);
  if (!query) return [];
  const res = await platform().jira(`/rest/api/3/user/search?query=${encodeURIComponent(query)}&maxResults=${SEARCH_PAGE}`, { asUser: true });
  if (!res.ok) throw new Error(`Jira user search failed (status ${res.status})`);
  const body = await res.json();
  const out: UserOption[] = [];
  for (const item of Array.isArray(body) ? body : []) {
    const u = rec(item);
    const accountId = typeof u.accountId === 'string' ? u.accountId : '';
    const displayName = typeof u.displayName === 'string' ? u.displayName.trim() : '';
    // People only: Jira's search also returns app and customer accounts, and accounts that are switched off.
    const person = u.active !== false && (typeof u.accountType !== 'string' || u.accountType === 'atlassian');
    if (!accountId || !displayName || !person || out.some((x) => x.accountId === accountId)) continue;
    out.push({ accountId, displayName });
    if (out.length === MAX_PEOPLE) break;
  }
  return out;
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
  const setup: StoredSetup = {
    spaces, projectKey: cleanProject(input.projectKey), dealProjectKey: cleanProject(input.dealProjectKey), expertMap,
    savedAt: platform().now().toISOString(),
  };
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
  // Read here, as the user: the seed job runs in a queue consumer, where asUser calls fail (SeedPayload).
  const payload: SeedPayload = await readClicker(accountId);
  return kit().enqueue(SEED_JOB, payload, `seed:${minuteStamp()}`, ownedBy(accountId));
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
