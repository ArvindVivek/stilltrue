// The one way UI code calls the backend (build-plan 3.3). Every resolver key is typed here.
// Tests swap the transport with `setTransport` (no @forge/bridge in jsdom).
import type {
  AnswerStatus, ChangeCard, DiffData, GridRow, PanelData, ProofView, RecordProposal, RecordRowInput, SetupData, Chip,
} from '../../../../src/contracts';

export interface JobView { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string; }
export interface ReviewSummary { id: string; issueKey: string; customer: string; createdAt: string; counts: Record<AnswerStatus, number>; sentCount: number; atRisk: number; }
export interface SetupInput { spaces: string[]; projectKey: string | null; dealProjectKey: string | null; expertMap: { keyword: string; accountId: string }[]; }
export interface UsageView { tokensUsedToday: number; tokensPerDay: number; resetsAt: string; }
/** Returned instead of data when the user cannot view the issue (themed "not available"). */
export interface NotAvailable { notAvailable: true; }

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
  reindex: [Record<string, never>, { jobId: string }];
  loadSample: [Record<string, never>, { jobId: string }];
  removeSample: [Record<string, never>, { jobId: string }];
  getUsage: [Record<string, never>, UsageView];
}
export type ResolverKey = keyof ResolverMap;

export type Transport = (key: string, payload: unknown) => Promise<unknown>;

const bridgeTransport: Transport = async (key, payload) => {
  const { invoke } = await import('@forge/bridge');
  return invoke(key, payload as Record<string, unknown>);
};

let transport: Transport = bridgeTransport;

export function setTransport(t: Transport | null): void {
  transport = t ?? bridgeTransport;
}

export async function call<K extends ResolverKey>(key: K, payload: ResolverMap[K][0]): Promise<ResolverMap[K][1]> {
  return (await transport(key, payload)) as ResolverMap[K][1];
}

export function isNotAvailable(x: unknown): x is NotAvailable {
  return typeof x === 'object' && x !== null && (x as NotAvailable).notAvailable === true;
}
