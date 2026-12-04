// Flags and tuning constants. Main owns this file. Every constant says why it has its value
// (design 2.8 holds the longer reasons).

/** The change watch (M2) stays off in production until Dec 13 (build-plan, Marketplace release rule 3). */
export function isM2Enabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.M2_ENABLED === 'true';
}

// ---- Import ----
/** The CSV spike (S2) covers 300 rows; larger files are rare and would exceed a day's AI cap. */
export const MAX_QUESTIONS = 300;
/** 2 MB holds 300 long rows with room to spare and stays far below the Forge payload limits. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
/** Screen G records at most 100 rows a time: 10 batches of 10, so one record job stays short. */
export const MAX_RECORD_ROWS = 100;

// ---- Index ----
/** Keeps a draft call under about 7k input tokens with 6 sources (design 2.8). */
export const SECTION_TEXT_CAP = 4000;
/** Summary, resolution and last comment fit in 2,000 characters for nearly every ticket. */
export const TICKET_TEXT_CAP = 2000;
/** One index step reads 10 pages: each page is one v2 call, so a step stays well under a minute. */
export const INDEX_PAGES_PER_STEP = 10;
/** One JQL page of 25 tickets per step, matching the Confluence page size. */
export const INDEX_TICKETS_PER_STEP = 25;

// ---- Draft ----
/** pickSources sees 40 candidates: enough recall (WP-05 target 36 of 40) at about 3k input tokens. */
export const LEXICAL_TOP_K = 40;
/** Candidates show the heading and the first 200 characters, so 40 of them stay small. */
export const CANDIDATE_SNIPPET_CHARS = 200;
/** Up to 6 sources per question: the draft call stays under about 7k input tokens (design 2.8). */
export const SOURCES_PER_QUESTION = 6;
/** pickSources returns at most 8 expanded terms (schema). */
export const MAX_TERMS = 8;
/** 5 questions per job step: 15 calls a step, well inside the 300 s consumer timeout. */
export const DRAFT_BATCH = 5;

// ---- Record answers you already sent (screen G) ----
/** Up to 3 suggested chips per row: a person can judge three at a glance. */
export const RECORD_SUGGESTIONS = 3;
/** 10 rows per job step: 10 fast calls, well inside the consumer timeout. */
export const RECORD_BATCH = 10;
/** saveRecorded writes 25 rows per transaction, under the Forge SQL request size limit. */
export const RECORD_SAVE_CHUNK = 25;

// ---- Change watch ----
/** Old and new sections match by sentence overlap at or above 0.6 Jaccard (design 2.5 step 2). */
export const MATCH_JACCARD = 0.6;
/** The seeded hero affects 2 answers; 20 covers a real page cited by a full questionnaire (design 2.8). */
export const JUDGE_CAP_PER_EVENT = 20;
/** Changed text sent to judgeChange is capped at about 4k tokens; 3.5 characters per token errs high. */
export const CHANGED_TEXT_CHAR_CAP = 14000;

// ---- AI calls (design 2.7) ----
export const MAX_OUTPUT_TOKENS = {
  /** 6 ids and 8 terms fit in a few hundred tokens; 600 leaves room. */
  pickSources: 600,
  /** An 800-character answer plus up to 6 claims with ids. */
  draft: 900,
  /** Up to 6 results with 200-character reasons. */
  check: 700,
  /** Sonnet 5.5 thinking cannot be turned off, so the answer needs room beyond its 300-character reason. */
  judgeChange: 2500,
  /** One 800-character answer. */
  suggestFix: 500,
} as const;

/** Job names for the kit trace table (design 2.7). */
export const AI_JOB = {
  pickSources: 'st.pickSources',
  draft: 'st.draft',
  check: 'st.check',
  judgeChange: 'st.judgeChange',
  suggestFix: 'st.suggestFix',
} as const;

// ---- Proof run ----
/** Eval set ids. The proof run starts only when the kit's canRerun is true for both. */
export const EVAL_SET = { draft: 'st-draft-40', change: 'st-change-24' } as const;

/**
 * Proof runs per site per day, given to the kit as `init({ evalRerunsPerDay })` (the kit default is 1).
 * 2 because a judge may run once, change something, and run again; a third is not needed and costs money
 * (design 2.8 and screen E).
 */
export const PROOF_RUNS_PER_DAY = 2;

/**
 * Daily token cap per install, given to the kit as `init({ dailyTokens })` (design 2.8):
 * 1.2 x (2 proof runs + one 40-question draft + record runs + 10 judgeChange calls).
 * Measured on cg26-build, Dec 4: a proof run is 272k tokens (156 calls, $0.17); a 40-question draft plus two
 * 10-row record runs is 274k; a judgeChange call is about 1.1k. 1.2 x (544k + 274k + 11k) = about 1.0M, so
 * 1.3M covers a judge's day with room for a retry. The Forge variable LLM_DAILY_TOKENS_PER_INSTALL still
 * overrides it without a new build.
 */
export const PROVISIONAL_DAILY_TOKENS = 1_300_000;

// ---- Storage keys ----
/**
 * Values the account columns hold that are not Atlassian accounts, so the personal data report leaves them out:
 * the seeder approves sample answers as 'sample-data' (seeder.ts), and a reopen with no user context is 'unknown'
 * (changes.ts reopenImpact).
 */
export const NOT_ACCOUNT_IDS: readonly string[] = ['sample-data', 'unknown'];

export const KVS_KEY = {
  setup: 'st:setup',
  sweepLast: 'st:sweep:last',
  /** Sample projects the seeder created, key to project id; Remove sample data deletes only these. */
  sampleProjects: 'st:sample:projects',
  /**
   * The v2 id of the sample space the seeder created. Load sample data reuses a space with the sample key only
   * when its id matches, so it never writes into a customer's own space. Space ids are never reused, so a
   * record left after the space is deleted cannot match a new space.
   */
  sampleSpace: 'st:sample:space',
  judgeCount: (changeEventId: string) => `st:judge:${changeEventId}`,
} as const;
