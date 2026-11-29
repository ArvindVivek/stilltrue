// Row builders for the repo tests. Every builder takes overrides, so a test names only what it cares about.
import type { Section, Ticket } from '../../../src/contracts';
import type {
  AnswerRow, ChangeEventRow, CitationRow, ClaimRow, ImpactRecord, ProofRunRow, QuestionRow, ReviewRow, SentAnswerRow,
} from '../../../src/db/repo';

export const T0 = '2026-12-01T10:00:00.000Z';
export const T1 = '2026-12-02T11:30:00.000Z';

export const section = (o: Partial<Section> = {}): Section => ({
  id: 'sec-1', pageId: 'p1', pageTitle: 'Backup policy', spaceKey: 'SEC', pageVersion: 3, anchor: 'backups-1', heading: 'Backups',
  text: 'We back up nightly and keep copies for 35 days.', hash: 'a'.repeat(64), ...o,
});

export const ticket = (o: Partial<Ticket> = {}): Ticket => ({
  issueKey: 'SEC-10', summary: 'Enable MFA', text: 'Enable MFA. Done for all staff.', status: 'Done', statusCategory: 'done', resolvedAt: T0, ...o,
});

export const review = (o: Partial<ReviewRow> = {}): ReviewRow => ({ id: 'rev-1', issueKey: 'DEAL-1', customer: 'Acme', createdAt: T0, ...o });

export const question = (o: Partial<QuestionRow> = {}): QuestionRow => ({
  id: 'q-1', reviewId: 'rev-1', ordinal: 1, text: 'How often do you back up?', rawRow: ['1', 'How often do you back up?'], ...o,
});

export const answer = (o: Partial<AnswerRow> = {}): AnswerRow => ({
  id: 'a-1', questionId: 'q-1', draftText: 'Nightly.', finalText: null, status: 'supported', approvedBy: null, approvedAt: null,
  origin: 'draft', expertTaskKey: null, ...o,
});

export const claim = (o: Partial<ClaimRow> = {}): ClaimRow => ({ id: 'c-1', answerId: 'a-1', text: 'We back up nightly.', kept: true, dropReason: null, ...o });

export const citation = (o: Partial<CitationRow> = {}): CitationRow => ({
  id: 'ci-1', claimId: 'c-1', kind: 'policy', sectionId: 'sec-1', issueKey: null, quote: 'back up nightly', hashAtCite: 'a'.repeat(64),
  pageVersionAtCite: 3, statusAtCite: null, ...o,
});

export const sent = (o: Partial<SentAnswerRow> = {}): SentAnswerRow => ({
  id: 's-1', answerId: 'a-1', reviewId: 'rev-1', customer: 'Acme', exportedAt: T0, exportId: 'x-1', answerTextSent: 'Nightly.', origin: 'export',
  sentOn: '2026-12-01', state: 'ok', ...o,
});

export const change = (o: Partial<ChangeEventRow> = {}): ChangeEventRow => ({
  id: 'ce-1', sourceKind: 'page', sourceRef: 'p1', sourceVersion: '4', detectedBy: 'event',
  changedSections: [{ anchor: 'backups-1', heading: 'Backups', kind: 'edited', oldText: 'nightly', newText: 'weekly' }],
  sourceChangedAt: T0, detectedAt: T1, delayMs: 90_000, ...o,
});

export const impact = (o: Partial<ImpactRecord> = {}): ImpactRecord => ({
  id: 'im-1', changeEventId: 'ce-1', sentAnswerId: 's-1', verdict: 'needs_review', reason: 'Backups moved from nightly to weekly.',
  ruleUpgraded: false, suggestedAnswer: null, jiraTaskKey: null, reopenedBy: null, reopenedAt: null, ...o,
});

export const proofRun = (o: Partial<ProofRunRow> = {}): ProofRunRow => ({
  id: 'pr-1', startedAt: T0, finishedAt: null, results: null, counts: null, costCents: null, ...o,
});

/** A full chain for one review: review, question, answer, one kept claim with one citation, one sent answer. */
export function chain(n: number, customer = 'Acme') {
  return {
    review: review({ id: `rev-${n}`, issueKey: `DEAL-${n}`, customer }),
    question: question({ id: `q-${n}`, reviewId: `rev-${n}` }),
    answer: answer({ id: `a-${n}`, questionId: `q-${n}` }),
    claim: claim({ id: `c-${n}`, answerId: `a-${n}` }),
    citation: citation({ id: `ci-${n}`, claimId: `c-${n}` }),
    sent: sent({ id: `s-${n}`, answerId: `a-${n}`, reviewId: `rev-${n}`, customer }),
  };
}
