// A fake backend for the screenshot script (scripts/screens.mjs). It is never part of the Forge build: vite aliases
// '@forge/bridge' to ./bridge.ts only when STILLTRUE_MOCK=1. Every handler is typed against the frozen ResolverMap,
// so a contract change fails the typecheck here too. The page state comes from the URL:
//   ?module=panel|app   which Forge module to show (default app)
//   &issue=DEAL-12      the issue the panel is on
//   &path=/setup        the app deep link (as Forge passes it)
//   &state=<name>       see STATES below
import type { AlertCard, ChangeCard, DiffData, GridRow, PanelData, ProofView, RecordProposal, ResolverKey, ResolverMap, ReviewSummary, SentRow, SetupData, UserOption } from '../../../../src/contracts';

/** What each ?state= does. '' is the normal data. */
export const STATES = [
  'loading', // every call hangs, so the skeleton stays
  'error', // every call fails, so the themed error shows
  'empty', // no reviews, no changes, no proof run, a blank Setup
  'cap', // the daily AI limit is used up
  'ai-off', // AI is switched off for the site
  'daily', // the proof run refuses: two runs a day
  'running', // background jobs start and never finish
  'job-failed', // background jobs end as failed
  'save-error', // every save or action fails, reads still work
  'list-error', // Changes: the At risk list fails, the rest of the page loads
  'people-loading', // Setup: the people search never answers, so its skeleton stays
  'people-error', // Setup: the people search fails
  'grid-empty', // a review with no questions
  'notsetup', // panel: setup not done
  'notavailable', // panel: the viewer cannot see the issue
  'paste', // panel: no questionnaire yet
  'drafting', // panel: a draft job is running
  'drafted', // panel: drafted, counts shown
  'sent', // panel: sent ledger with the at-risk alert
  'sent-quiet', // panel: sent ledger, nothing at risk
] as const;
export type MockState = (typeof STATES)[number] | '';

export interface MockParams { module: 'panel' | 'app'; issue: string; path: string; state: MockState }

export function readParams(search: string): MockParams {
  const q = new URLSearchParams(search);
  const state = q.get('state') ?? '';
  return {
    module: q.get('module') === 'panel' ? 'panel' : 'app',
    issue: q.get('issue') ?? 'DEAL-12',
    path: q.get('path') ?? '',
    state: (STATES as readonly string[]).includes(state) ? (state as MockState) : '',
  };
}

const HOUR = 3_600_000;
const iso = (msAgo: number): string => new Date(Date.now() - msAgo).toISOString();
const wiki = (title: string, anchor: string): { kind: 'policy'; label: string; href: string } => ({ kind: 'policy', label: title, href: `https://example.atlassian.net/wiki/spaces/NWSEC/pages/1#${anchor}` });
const jira = (key: string, summary: string): { kind: 'done_work'; label: string; href: string } => ({ kind: 'done_work', label: `${key} ${summary}`, href: `https://example.atlassian.net/browse/${key}` });

const COUNTS = { supported: 5, policy_only: 2, no_evidence: 1 };

// The change dates are fixed and later than the sent dates (Dec 2 and Dec 4), so every capture reads in order: sent
// first, then changed. A change dated before its answers went out would undo the story the screens tell.
const CHANGED = { backup: '2026-12-08T09:49:00Z', runbook: '2026-12-08T05:15:00Z', wording: '2026-12-06T08:15:00Z', lastCheck: '2026-12-08T09:35:00Z' };

// One sample story across the screens: the Backup Policy change puts 2 Globex answers and 1 Initech answer at risk, and
// the SEC-142 ticket puts 1 more Initech answer at risk. So Reviews says 4 at risk (2 + 2), Changes says "2 changes
// affect 4 sent answers", and the panel for Globex shows 5 sent answers with 2 of them at risk.
const REVIEWS: ReviewSummary[] = [
  { id: 'r-globex', issueKey: 'DEAL-12', customer: 'Globex Corporation', createdAt: '2026-12-01T10:00:00Z', counts: COUNTS, sentCount: 5, atRisk: 2, issueStatus: 'Sent to customer', lastExportedAt: '2026-12-02T15:30:00Z' },
  { id: 'r-initech', issueKey: 'DEAL-14', customer: 'Initech', createdAt: '2026-12-03T09:00:00Z', counts: { supported: 9, policy_only: 1, no_evidence: 0 }, sentCount: 10, atRisk: 2, issueStatus: 'Done', lastExportedAt: '2026-12-04T11:00:00Z' },
  { id: 'r-umbrella', issueKey: 'DEAL-19', customer: 'Umbrella Logistics International Holdings', createdAt: '2026-12-05T09:00:00Z', counts: { supported: 0, policy_only: 0, no_evidence: 0 }, sentCount: 0, atRisk: 0, issueStatus: null, lastExportedAt: null },
];

const ROWS: GridRow[] = [
  { answerId: 'a1', ordinal: 1, question: 'Do you encrypt customer data at rest?', draft: 'Yes. All customer data is encrypted at rest with AES-256.', final: 'Yes. All customer data is encrypted at rest with AES-256.', status: 'supported', dropped: [], approved: true, askExpert: null, chips: [wiki('Encryption Policy > At rest', 'at-rest'), jira('SEC-118', 'Rotate backup keys')] },
  { answerId: 'a2', ordinal: 2, question: 'How often are backups taken and how long are they kept?', draft: 'Backups run daily and are kept for 35 days. Restores are tested quarterly.', final: 'Backups run daily and are kept for 35 days. Restores are tested quarterly.', status: 'supported', dropped: [{ text: 'Backups are stored in three regions.', reason: 'No source says this.' }], approved: false, askExpert: null, chips: [wiki('Backup Policy > Retention', 'retention'), jira('SEC-131', 'Quarterly restore test')] },
  { answerId: 'a3', ordinal: 3, question: 'Do you require multi-factor authentication for all employees?', draft: 'Our policy requires multi-factor authentication for all employees.', final: 'Our policy requires multi-factor authentication for all employees.', status: 'policy_only', dropped: [], approved: false, askExpert: null, chips: [wiki('Access Control Policy > MFA', 'mfa')] },
  { answerId: 'a4', ordinal: 4, question: 'Describe your incident response process, including how quickly customers are notified of a confirmed breach affecting their data.', draft: 'We follow a documented incident response plan. Affected customers are notified within 72 hours of a confirmed breach.', final: 'We follow a documented incident response plan. Affected customers are notified within 72 hours of a confirmed breach.', status: 'supported', dropped: [], approved: false, askExpert: null, chips: [wiki('Incident Response Plan > Notification', 'notification'), jira('SEC-142', 'Breach notification runbook'), wiki('Customer Communications Standard > Timelines', 'timelines')] },
  { answerId: 'a5', ordinal: 5, question: 'Do you perform annual penetration tests?', draft: 'A penetration test is required each year by policy.', final: 'A penetration test is required each year by policy.', status: 'policy_only', dropped: [], approved: false, askExpert: null, chips: [wiki('Security Testing Standard > Pen tests', 'pen-tests')] },
  { answerId: 'a6', ordinal: 6, question: 'Is customer data ever stored outside the EU?', draft: '', final: '', status: 'no_evidence', dropped: [], approved: false, askExpert: 'Dana Lee', chips: [] },
  { answerId: 'a7', ordinal: 7, question: 'Do you have a SOC 2 Type II report?', draft: 'Yes. Our latest SOC 2 Type II report is available under NDA.', final: 'Yes. Our latest SOC 2 Type II report is available under NDA.', status: 'supported', dropped: [], approved: false, askExpert: null, chips: [jira('SEC-160', 'SOC 2 Type II audit complete')] },
  { answerId: 'a8', ordinal: 8, question: 'Are employees given security awareness training?', draft: 'All employees complete security awareness training when they join and every year after.', final: 'All employees complete security awareness training when they join and every year after.', status: 'supported', dropped: [], approved: false, askExpert: null, chips: [wiki('Security Training Standard', 'training')] },
];

const ALERT: AlertCard = {
  changeEventId: 'c1', sourceTitle: 'Backup Policy', detectedAt: CHANGED.backup, detectedBy: 'check_now', delayMs: 8 * 60_000,
  affected: [
    { customer: 'Globex Corporation', reviewIssueKey: 'DEAL-12', reviewDone: false, count: 2, taskKey: 'DEAL-31' },
    { customer: 'Initech', reviewIssueKey: 'DEAL-14', reviewDone: true, count: 1, taskKey: null },
  ],
};

const SENT_ROWS: SentRow[] = [
  { sentAnswerId: 's1', question: 'How often are backups taken and how long are they kept?', answer: 'Backups run daily and are kept for 35 days.', chips: [wiki('Backup Policy > Retention', 'retention')], state: 'at_risk', verdict: 'no_longer_true', origin: 'export', sentOn: '2026-12-02', reason: 'The page now says backups are kept for 14 days, not 35.' },
  { sentAnswerId: 's5', question: 'Are backups tested, and how often?', answer: 'Restores are tested every quarter.', chips: [wiki('Backup Policy > Restore tests', 'restore-tests')], state: 'at_risk', verdict: 'needs_review', origin: 'export', sentOn: '2026-12-02', reason: 'The page no longer mentions restore tests.' },
  { sentAnswerId: 's2', question: 'Do you encrypt customer data at rest?', answer: 'Yes. All customer data is encrypted at rest with AES-256.', chips: [wiki('Encryption Policy > At rest', 'at-rest'), jira('SEC-118', 'Rotate backup keys')], state: 'ok', verdict: null, origin: 'export', sentOn: '2026-12-02' },
  { sentAnswerId: 's3', question: 'Do you require multi-factor authentication for all employees?', answer: 'Yes, MFA is required for every employee account.', chips: [wiki('Access Control Policy > MFA', 'mfa')], state: 'ok', verdict: null, origin: 'recorded', sentOn: '2026-11-20' },
  { sentAnswerId: 's4', question: 'Where is customer data hosted?', answer: 'In AWS eu-west-1.', chips: [wiki('Hosting Standard', 'hosting')], state: 'resolved', verdict: 'needs_review', origin: 'export', sentOn: '2026-12-02', resolvedOn: '2026-12-06', oldAnswer: 'In AWS eu-west-1 and eu-central-1.' },
];

const CHANGES_AT_RISK: ChangeCard[] = [
  {
    changeEventId: 'c1', sourceTitle: 'Backup Policy', sourceKind: 'page', detectedAt: CHANGED.backup, detectedBy: 'check_now', delayMs: 8 * 60_000,
    impacts: [
      { impactId: 'i1', customer: 'Globex Corporation', question: 'How often are backups taken and how long are they kept?', answerSent: 'Backups run daily and are kept for 35 days.', verdict: 'no_longer_true', reason: 'The page now says backups are kept for 14 days, not 35.', ruleUpgraded: false, suggested: 'Backups run daily and are kept for 14 days.', taskKey: 'DEAL-31' },
      { impactId: 'i2', customer: 'Initech', question: 'What is your backup retention period?', answerSent: 'Daily backups are kept for 35 days.', verdict: 'needs_review', reason: 'The sentence was reworded, and the number of days went from 35 to 14.', ruleUpgraded: true, suggested: null, taskKey: null },
      { impactId: 'i3', customer: 'Globex Corporation', question: 'Are backups tested, and how often?', answerSent: 'Restores are tested every quarter.', verdict: 'needs_review', reason: 'The page no longer mentions restore tests.', ruleUpgraded: false, suggested: null, taskKey: 'DEAL-31' },
    ],
  },
  {
    changeEventId: 'c2', sourceTitle: 'SEC-142 Breach notification runbook', sourceKind: 'ticket', detectedAt: CHANGED.runbook, detectedBy: 'sweep', delayMs: 41 * 60_000,
    impacts: [
      { impactId: 'i4', customer: 'Initech', question: 'How quickly are customers told about a confirmed breach?', answerSent: 'Affected customers are notified within 72 hours.', verdict: 'needs_review', reason: 'The ticket was reopened after the runbook was found out of date.', ruleUpgraded: false, suggested: null, taskKey: null },
    ],
  },
];

const CHANGES_WORDING: ChangeCard[] = [
  {
    changeEventId: 'c3', sourceTitle: 'Encryption Policy', sourceKind: 'page', detectedAt: CHANGED.wording, detectedBy: 'check_now', delayMs: 12_000,
    impacts: [
      { impactId: 'i5', customer: 'Initech', question: 'Do you encrypt customer data at rest?', answerSent: 'Yes. All customer data is encrypted at rest with AES-256.', verdict: 'wording_only', reason: 'The heading and a typo changed. The meaning is the same.', ruleUpgraded: false, suggested: null, taskKey: null },
      { impactId: 'i6', customer: 'Globex Corporation', question: 'How are encryption keys managed?', answerSent: 'Keys are held in a managed key service and rotated yearly.', verdict: 'wording_only', reason: 'The sentence was reordered. Nothing was added or removed.', ruleUpgraded: false, suggested: null, taskKey: null },
    ],
  },
];

const DIFF: DiffData = {
  sourceTitle: 'Backup Policy', href: 'https://example.atlassian.net/wiki/spaces/NWSEC/pages/1',
  changes: [
    { anchor: 'retention', heading: 'Retention', kind: 'edited', oldText: 'Backups run daily. Each backup is kept for 35 days. Restores are tested every quarter.', newText: 'Backups run daily. Each backup is kept for 14 days.' },
    { anchor: 'offsite', heading: 'Off-site copies', kind: 'added', oldText: null, newText: 'A weekly copy is stored in a second region.' },
    { anchor: 'legacy', heading: 'Tape archive', kind: 'removed', oldText: 'Quarterly tape archives are kept for seven years.', newText: null },
    { anchor: 'owners', heading: 'Owners', kind: 'moved', oldText: 'The platform team owns backups.', newText: 'The platform team owns backups.' },
  ],
};

const PROOF: ProofView = {
  ranAt: '2026-12-10T15:00:00Z',
  counts: { claimsSupported: [46, 48], abstains: [9, 10], cosmeticCleared: [7, 8], realFlagged: [6, 6], outOfSection: [5, 5], reopens: [3, 3] },
  baselines: { flagAny: { real: [6, 6], cosmetic: [8, 8] }, citedOnly: { real: [3, 6], outOfSection: [0, 5] } },
  delay: [
    { by: 'event', medianMs: 40_000, worstMs: 90_000, n: 4 },
    { by: 'sweep', medianMs: 1_800_000, worstMs: 3_300_000, n: 3 },
    { by: 'check_now', medianMs: 12_000, worstMs: 20_000, n: 2 },
  ],
  draftMsPerQuestion: 4200, costCents: 14,
  rows: [
    { caseId: 'p1', label: 'Retention cut from 35 to 14 days', expected: 'No longer true', got: 'No longer true', pass: true },
    { caseId: 'p2', label: 'Heading renamed', expected: 'Wording only', got: 'Wording only', pass: true },
    { caseId: 'p3', label: 'Section moved on the page', expected: 'Wording only', got: 'Wording only', pass: true },
    { caseId: 'p4', label: 'Ticket reopened', expected: 'Needs review', got: 'Needs review', pass: true },
    { caseId: 'p5', label: 'Unrelated section edited', expected: 'Not flagged', got: 'Not flagged', pass: true },
    { caseId: 'p6', label: 'A number in a limit changed from 72 hours to 48 hours', expected: 'Needs review', got: 'Wording only', pass: false },
  ],
};

/** The people the mock Jira knows. Every name is made up. Dana Lee is who the grid and the panel say to ask about hosting. */
export const PEOPLE: UserOption[] = [
  { accountId: 'mock-sam-okafor', displayName: 'Sam Okafor' },
  { accountId: 'mock-dana-lee', displayName: 'Dana Lee' },
  { accountId: 'mock-daniel-ortiz', displayName: 'Daniel Ortiz' },
  { accountId: 'mock-danielle-moreau', displayName: 'Danielle Moreau' },
  { accountId: 'mock-priya-raman', displayName: 'Priya Raman' },
  { accountId: 'mock-marcus-chen', displayName: 'Marcus Chen' },
  { accountId: 'mock-aiko-tanaka', displayName: 'Aiko Tanaka' },
  { accountId: 'mock-noor-haddad', displayName: 'Noor Haddad' },
];

const nameOf = (accountId: string): string | null => PEOPLE.find((p) => p.accountId === accountId)?.displayName ?? null;

/** Like Jira's search: the start of the name or of any word in it, in any case. */
export function searchPeople(query: string): UserOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return PEOPLE.filter((p) => {
    const name = p.displayName.toLowerCase();
    return name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
  });
}

const SETUP: SetupData = {
  spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: 'DEAL',
  expertMap: [
    { keyword: 'encryption', accountId: 'mock-sam-okafor', displayName: 'Sam Okafor' },
    { keyword: 'hosting', accountId: 'mock-dana-lee', displayName: 'Dana Lee' },
  ],
  index: { pages: 12, sections: 64, tickets: 30, at: iso(3 * HOUR) }, provider: 'claude', sampleLoaded: true,
};

const PROPOSALS: RecordProposal[] = [
  { ordinal: 1, question: 'Do you encrypt backups?', answer: 'Yes, all backups use AES-256.', customer: 'Globex Corporation', sentOn: '2026-11-20', suggestions: [wiki('Backup Policy > Encryption', 'encryption'), jira('SEC-118', 'Rotate backup keys')], suggestedBy: 'model', error: null },
  { ordinal: 2, question: 'Do you have a SOC 2 Type II report?', answer: 'Yes, available under NDA.', customer: 'Globex Corporation', sentOn: '2026-11-20', suggestions: [jira('SEC-160', 'SOC 2 Type II audit complete')], suggestedBy: 'text_match', error: null },
  { ordinal: 3, question: 'Where is data hosted?', answer: 'In the EU.', customer: 'Globex Corporation', sentOn: '2026-11-20', suggestions: [], suggestedBy: 'model', error: null },
  { ordinal: 4, question: 'Do you run phishing drills?', answer: '', customer: 'Globex Corporation', sentOn: '2026-11-20', suggestions: [], suggestedBy: 'model', error: 'Row 4 has no answer' },
];

type Handlers = { [K in ResolverKey]: (p: ResolverMap[K][0], s: MockState) => ResolverMap[K][1] };

/** What each kind of job says while it runs, so a check never reads "Drafting answers". Six steps each. */
type JobKind = 'draft' | 'record' | 'check' | 'proof' | 'index' | 'sample';
const JOB_MESSAGES: Record<JobKind, string[]> = {
  draft: ['Reading the questions', 'Finding sources', 'Drafting answers', 'Checking each claim', 'Matching citations', 'Saving'],
  record: ['Reading your rows', 'Reading the policy pages', 'Finding sources', 'Checking each match', 'Ranking the suggestions', 'Saving'],
  check: ['Reading the cited pages', 'Reading the cited tickets', 'Checking for changes', 'Judging each change', 'Updating the lists', 'Saving'],
  proof: ['Drafting the sample questions', 'Checking each claim', 'Judging the sample changes', 'Running the simpler checks', 'Adding up the results', 'Saving'],
  index: ['Reading the policy spaces', 'Reading the pages', 'Splitting pages into sections', 'Reading finished tickets', 'Updating the index', 'Saving'],
  sample: ['Creating the policy space', 'Creating the security project', 'Creating the sample content', 'Creating the reviews', 'Indexing the sample', 'Saving'],
};

const jobStarts = new Map<string, number>();
const jobKinds = new Map<string, JobKind>();
let jobSeq = 0;
function startJob(kind: JobKind): { jobId: string } {
  const jobId = `job-${++jobSeq}`;
  jobStarts.set(jobId, Date.now());
  jobKinds.set(jobId, kind);
  return { jobId };
}

/** Normal jobs finish after about 1.6 s; 'running' ones hold at step 3 of 6. */
export function jobView(jobId: string, state: MockState): ResolverMap['getJob'][1] {
  const started = jobStarts.get(jobId) ?? Date.now();
  const total = 6;
  const messages = JOB_MESSAGES[jobKinds.get(jobId) ?? 'draft'];
  if (jobId === 'hold' || state === 'running') return { status: 'running', step: 3, total, message: messages[2]! };
  if (state === 'job-failed') return { status: 'failed', step: 3, total, message: 'This task stopped before it finished.' };
  const step = Math.min(total, 1 + Math.floor((Date.now() - started) / 260));
  return step >= total ? { status: 'done', step: total, total, message: 'Done' } : { status: 'running', step, total, message: messages[step - 1]! };
}

export function kitLimits(state: MockState): { aiOn: boolean; usedTokens: number; dailyLimit: number; resetsAt: string } {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 0);
  const used = state === 'cap' ? 1_000_000 : 120_000;
  return { aiOn: state !== 'ai-off', usedTokens: used, dailyLimit: 1_000_000, resetsAt: next.toISOString() };
}

const SAVE_KEYS: ResolverKey[] = ['saveAnswer', 'approve', 'exportReview', 'saveSetup', 'markResolved', 'reopenImpact', 'checkNow', 'startRecord', 'saveRecorded', 'startDraft', 'importQuestions', 'startProofRun', 'reindex', 'loadSample', 'removeSample', 'parseRecorded'];

const handlers: Handlers = {
  getPanel: (_p, s) => {
    const base: PanelData = { setupDone: true, review: { id: 'r-globex', customer: 'Globex Corporation', issueKey: 'DEAL-12' }, counts: null, jobId: null, sent: null, alerts: [], sample: false };
    if (s === 'notavailable') return { notAvailable: true };
    if (s === 'notsetup' || s === 'empty') return { ...base, setupDone: false, review: null };
    if (s === 'drafting') return { ...base, jobId: 'hold' };
    if (s === 'drafted') return { ...base, counts: COUNTS, askExperts: [{ name: 'Dana Lee', topic: 'hosting', count: 1 }] };
    if (s === 'sent') return { ...base, counts: COUNTS, alerts: [ALERT], sent: { exportedAt: '2026-12-02T15:30:00Z', count: SENT_ROWS.length, rows: SENT_ROWS } };
    if (s === 'sent-quiet') return { ...base, counts: COUNTS, sample: true, sent: { exportedAt: '2026-12-02T15:30:00Z', count: 2, rows: SENT_ROWS.filter((r) => r.state === 'ok') } };
    return { ...base, review: null }; // 'paste' and the default: no questionnaire yet
  },
  importQuestions: () => ({ reviewId: 'r-globex', count: 8, warnings: ['2 lines were empty and were skipped.'] }),
  startDraft: (_p, s) => (s === 'cap' ? { limit: true } : startJob('draft')),
  getJob: (p, s) => jobView(p.jobId, s),
  getGrid: (_p, s) => ({ review: { id: 'r-globex', customer: 'Globex Corporation', issueKey: 'DEAL-12' }, rows: s === 'grid-empty' ? [] : ROWS }),
  saveAnswer: () => ({ ok: true }),
  approve: (p) => ({ approved: p.answerIds.length }),
  exportReview: (p) => ({ fileName: `globex-${p.format}.${p.format}`, content: 'question,answer\n', sentCount: 7 }),
  parseRecorded: () => ({ rows: PROPOSALS.map((r) => ({ ordinal: r.ordinal, question: r.question, answer: r.answer, customer: r.customer, sentOn: r.sentOn })), warnings: [] }),
  startRecord: () => startJob('record'),
  getRecordProposals: () => PROPOSALS,
  saveRecorded: (p) => ({ saved: p.rows.filter((r) => r.confirmed.length > 0).length, unwatched: p.rows.filter((r) => r.confirmed.length === 0).length }),
  listReviews: (_p, s) => (s === 'empty' ? [] : REVIEWS),
  listChanges: (p, s) => (s === 'empty' ? [] : p.list === 'at_risk' ? CHANGES_AT_RISK : CHANGES_WORDING),
  getDiff: () => DIFF,
  reopenImpact: () => ({ taskKey: 'DEAL-34' }),
  markResolved: () => ({ ok: true }),
  checkNow: () => startJob('check'),
  getSweepStatus: (_p, s) => (s === 'empty' ? { lastAt: null, pagesChecked: 0, ticketsChecked: 0 } : { lastAt: CHANGED.lastCheck, pagesChecked: 12, ticketsChecked: 30 }),
  startProofRun: (_p, s) => (s === 'cap' ? { limit: true } : s === 'daily' ? { refused: 'daily_limit' } : startJob('proof')),
  getProofRun: (_p, s) => (s === 'empty' ? null : PROOF),
  getSetup: (_p, s) => {
    if (s === 'empty') return { spaces: [], projectKey: null, dealProjectKey: null, expertMap: [], index: { pages: 0, sections: 0, tickets: 0, at: null }, provider: 'claude', sampleLoaded: false };
    return { ...SETUP, provider: s === 'ai-off' ? 'off' : 'claude' };
  },
  // Like the real resolver: the screen sends account ids, and the answer carries each person's name.
  saveSetup: (p) => ({ ...SETUP, spaces: p.spaces, projectKey: p.projectKey, dealProjectKey: p.dealProjectKey, expertMap: p.expertMap.map((e) => ({ keyword: e.keyword, accountId: e.accountId, displayName: nameOf(e.accountId) })) }),
  searchUsers: (p) => searchPeople(p.query),
  reindex: () => startJob('index'),
  loadSample: () => startJob('sample'),
  removeSample: () => startJob('sample'),
  getUsage: () => ({ tokensUsedToday: 120_000, tokensPerDay: 1_000_000, resetsAt: new Date().toISOString() }),
  // No job left running from before a reload; the resume path is pinned by the resolver and page tests.
  resumeJob: () => null,
};

const hang = (): Promise<never> => new Promise<never>(() => undefined);

/** The transport the page sees in mock mode: the same keys the real bridge takes. */
export async function mockInvoke(key: string, payload: unknown, state: MockState): Promise<unknown> {
  if (state === 'loading') return hang();
  if (state === 'error') throw new Error(`mock: ${key} failed on purpose`);
  await new Promise((r) => setTimeout(r, 120));
  if (key === 'kit.limits') return kitLimits(state);
  if (key === 'kit.getJob') return jobView((payload as { jobId: string }).jobId, state);
  if (!(key in handlers)) throw new Error(`mock: no handler for ${key}`);
  const k = key as ResolverKey;
  if (state === 'save-error' && SAVE_KEYS.includes(k)) throw new Error(`mock: ${key} failed on purpose`);
  if (k === 'listChanges' && state === 'list-error' && (payload as { list?: string }).list === 'at_risk') throw new Error(`mock: ${key} failed on purpose`);
  if (k === 'searchUsers' && state === 'people-loading') return hang();
  if (k === 'searchUsers' && state === 'people-error') throw new Error(`mock: ${key} failed on purpose`);
  const h = handlers[k] as (p: unknown, s: MockState) => unknown;
  return h(payload, state);
}
