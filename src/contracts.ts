// Frozen shared types (build-plan 3.2). Main owns this file. Nobody changes it without Main.
export type AnswerStatus = 'supported' | 'policy_only' | 'no_evidence';
export type CitationKind = 'policy' | 'done_work';
export type Verdict = 'wording_only' | 'needs_review' | 'no_longer_true';
export type SentState = 'ok' | 'at_risk' | 'resolved';
export type DetectedBy = 'event' | 'sweep' | 'check_now' | 'proof';
export type SectionChangeKind = 'edited' | 'added' | 'removed' | 'moved';

export interface Section { id: string; pageId: string; pageTitle: string; spaceKey: string; pageVersion: number;
  anchor: string; heading: string; text: string; hash: string; }
export interface Ticket { issueKey: string; summary: string; text: string; status: string;
  statusCategory: 'new' | 'indeterminate' | 'done'; resolvedAt: string | null; }
export interface SourceRef { id: string; kind: CitationKind; title: string; text: string; } // id: "P:<sectionId>" or "T:<issueKey>"
export interface DraftClaim { text: string; citeIds: string[]; }
export interface DraftOut { abstain: boolean; answer: string; claims: DraftClaim[]; }
export interface CheckOut { results: { claimId: string; kept: boolean; reason: string }[]; }
export interface PickOut { sourceIds: string[]; terms: string[]; }
export interface JudgeOut { verdict: Verdict; reason: string; }
export interface FixOut { answer: string; }

export interface SectionChange { anchor: string; heading: string; kind: SectionChangeKind; oldText: string | null; newText: string | null; }
export interface MatchResult { changes: SectionChange[]; reFound: Record<string, string | null>; } // old anchor -> new anchor or null

export interface ParsedQuestions { questions: { ordinal: number; text: string; raw: string[] }[]; warnings: string[]; }

// UI <-> resolver payloads
export interface PanelData { setupDone: boolean; review: { id: string; customer: string; issueKey: string } | null;
  counts: Record<AnswerStatus, number> | null; jobId: string | null;
  sent: { exportedAt: string; count: number; rows: SentRow[] } | null; alerts: AlertCard[]; sample: boolean;
  // Added 2026-11-28 (WP-10 review): who to ask about No evidence rows, from the Setup mapping, then the project lead.
  askExperts?: { name: string; topic: string | null; count: number }[]; }
export interface SentRow { sentAnswerId: string; question: string; answer: string; chips: Chip[]; state: SentState; verdict: Verdict | null;
  origin: 'export' | 'recorded'; sentOn: string; // sentOn is an ISO date; 'recorded' rows come from screen G
  // Added 2026-11-28 (WP-10 review): the impact's reason on at_risk rows; the update date and old text on resolved rows.
  reason?: string | null; resolvedOn?: string | null; oldAnswer?: string | null; }
export interface RecordRowInput { ordinal: number; question: string; answer: string; customer: string | null; sentOn: string | null; }
export interface RecordProposal { ordinal: number; question: string; answer: string; customer: string; sentOn: string;
  suggestions: Chip[]; suggestedBy: 'model' | 'text_match'; error: string | null; } // error e.g. "Row 4 has no answer"
export interface Chip { kind: CitationKind; label: string; href: string; }
export interface AlertCard { changeEventId: string; sourceTitle: string; detectedAt: string; detectedBy: DetectedBy; delayMs: number;
  affected: { customer: string; reviewIssueKey: string; reviewDone: boolean; count: number; taskKey: string | null }[]; }
export interface GridRow { answerId: string; ordinal: number; question: string; draft: string; final: string; status: AnswerStatus;
  dropped: { text: string; reason: string }[]; chips: Chip[]; approved: boolean; askExpert: string | null; } // display name from the Setup mapping
export interface ImpactRow { impactId: string; customer: string; question: string; answerSent: string; verdict: Verdict; reason: string;
  ruleUpgraded: boolean; suggested: string | null; taskKey: string | null; }
export interface ChangeCard { changeEventId: string; sourceTitle: string; sourceKind: 'page' | 'ticket'; detectedAt: string;
  detectedBy: DetectedBy; delayMs: number; impacts: ImpactRow[]; }
export interface DiffData { sourceTitle: string; href: string; changes: SectionChange[]; }
export interface ProofView { ranAt: string; counts: { claimsSupported: [number, number]; abstains: [number, number];
  cosmeticCleared: [number, number]; realFlagged: [number, number]; outOfSection: [number, number]; reopens: [number, number] };
  baselines: { flagAny: { real: [number, number]; cosmetic: [number, number] }; citedOnly: { real: [number, number]; outOfSection: [number, number] } };
  delay: { by: DetectedBy; medianMs: number; worstMs: number; n: number }[]; draftMsPerQuestion: number; costCents: number;
  rows: { caseId: string; label: string; expected: string; got: string; pass: boolean }[]; }
export interface SetupData { spaces: string[]; projectKey: string | null; dealProjectKey: string | null;
  // displayName added 2026-11-28 (Setup people picker): the person's Jira name, or null when Jira no longer knows the account.
  expertMap: { keyword: string; accountId: string; displayName?: string | null }[];
  index: { pages: number; sections: number; tickets: number; at: string | null };
  provider: 'claude' | 'forge-llm' | 'off'; sampleLoaded: boolean; }
/** One person in the Setup people picker. The picker shows the name and stores the account id. Added 2026-11-28. */
export interface UserOption { accountId: string; displayName: string; }

// Resolver map (build-plan 3.3). Moved here from static/ui/src/shared/api.ts on 2026-11-28 so WP-09's resolvers and
// the UI are typed against one map. Key is the resolver name; the tuple is [payload, result].
export interface JobView { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string; }
export interface ReviewSummary { id: string; issueKey: string; customer: string; createdAt: string; counts: Record<AnswerStatus, number>; sentCount: number; atRisk: number;
  issueStatus?: string | null; lastExportedAt?: string | null; } // optional fields added 2026-11-28 for screen C
export interface SetupInput { spaces: string[]; projectKey: string | null; dealProjectKey: string | null; expertMap: { keyword: string; accountId: string }[]; }
export interface UsageView { tokensUsedToday: number; tokensPerDay: number; resetsAt: string; }
/** Returned instead of data when the user cannot view the issue (themed "not available"). */
export interface NotAvailable { notAvailable: true; }
/**
 * What a resolver sends instead of null. Forge delivers a resolver's null to `invoke` as `{}` (seen on cg26-build:
 * the Proof run tab crashed reading the receipt of `{}`), so the resolver wrapper sends this and the UI's `call` turns it back into null.
 */
export interface NullResult { nullResult: true; }
export const NULL_RESULT: NullResult = { nullResult: true };
export const isNullResult = (x: unknown): x is NullResult => typeof x === 'object' && x !== null && (x as NullResult).nullResult === true;

export interface ResolverMap {
  getPanel: [{ issueKey: string }, PanelData | NotAvailable];
  importQuestions: [{ issueKey: string; text: string; format: 'auto' | 'csv' }, { reviewId: string; count: number; warnings: string[] }];
  startDraft: [{ reviewId: string }, { jobId: string } | { limit: true }];
  getJob: [{ jobId: string }, JobView];
  getGrid: [{ reviewId: string }, { review: { id: string; customer: string; issueKey: string }; rows: GridRow[] }];
  saveAnswer: [{ answerId: string; finalText: string }, { ok: true }];
  approve: [{ answerIds: string[] }, { approved: number }];
  exportReview: [{ reviewId: string; format: 'csv' | 'tsv' }, { fileName: string; content: string; sentCount: number }];
  parseRecorded: [{ issueKey: string; text: string; defaultCustomer: string | null; defaultSentOn: string | null }, { rows: RecordRowInput[]; warnings: string[] }];
  startRecord: [{ issueKey: string; rows: RecordRowInput[] }, { jobId: string }];
  getRecordProposals: [{ jobId: string }, RecordProposal[]];
  saveRecorded: [{ issueKey: string; rows: { ordinal: number; confirmed: Chip[] }[] }, { saved: number; unwatched: number }];
  listReviews: [Record<string, never>, ReviewSummary[]];
  listChanges: [{ list: 'at_risk' | 'wording_only' }, ChangeCard[]];
  getDiff: [{ changeEventId: string }, DiffData];
  reopenImpact: [{ impactId: string }, { taskKey: string }];
  markResolved: [{ changeEventId: string }, { ok: true }];
  checkNow: [Record<string, never>, { jobId: string }];
  getSweepStatus: [Record<string, never>, { lastAt: string | null; pagesChecked: number; ticketsChecked: number }];
  startProofRun: [Record<string, never>, { jobId: string } | { refused: 'daily_limit' } | { limit: true }];
  getProofRun: [Record<string, never>, ProofView | null];
  getSetup: [Record<string, never>, SetupData];
  saveSetup: [SetupInput, SetupData];
  searchUsers: [{ query: string }, UserOption[]]; // added 2026-11-28: Jira's user search, as the calling user
  reindex: [Record<string, never>, { jobId: string }];
  loadSample: [Record<string, never>, { jobId: string }];
  removeSample: [Record<string, never>, { jobId: string }];
  getUsage: [Record<string, never>, UsageView];
}
export type ResolverKey = keyof ResolverMap;
