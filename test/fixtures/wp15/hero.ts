// WP-15 fixture: the seeded sample (seed/*.json) written into the in-memory repo the way the seeder writes it, then the
// hero change C01 from seed/changes.json applied the way detect would leave it: the encryption page's Backups section
// changed, and three sent answers are at risk (globex Q04, globex Q12, initech Q04). One more Globex answer carries a
// Wording only impact and stays ok.
import type { CitationKind, Section, Ticket } from '../../../src/contracts';
import * as repo from '../../../src/db/repo';
import { sectionHash, sectionId, slugify } from '../../../src/index/hash';
import { loadSeedContent } from '../../../src/seed/seeder';

export const HERO_CHANGE_ID = 'chg-hero';
export const GLOBEX_TASK = 'DEAL-90';
export const INITECH_TASK = 'DEAL-91';
/** Deal issue per customer, so a test can script which ones the caller may view. */
export const DEAL_ISSUES: Record<string, string> = { globex: 'DEAL-1', initech: 'DEAL-2' };

const pageIdOf = (pageKey: string): string => `page-${pageKey}`;

export async function loadHero(): Promise<void> {
  const content = loadSeedContent();
  const indexedAt = '2026-12-01T10:00:00.000Z';

  const sections: Section[] = content.pages.flatMap((page) =>
    page.sections.map((s) => {
      const anchor = slugify(s.heading);
      return {
        id: sectionId(pageIdOf(page.key), anchor), pageId: pageIdOf(page.key), pageTitle: page.title, spaceKey: 'NWSEC', pageVersion: 1,
        anchor, heading: s.heading, text: s.body, hash: sectionHash(s.body),
      };
    }),
  );
  await repo.upsertSections(sections, indexedAt);

  const tickets: Ticket[] = content.tickets.map((t) => ({
    issueKey: t.key, summary: t.summary, text: [t.summary, t.resolution ?? '', t.comment ?? ''].join('\n').trim(), status: t.status,
    statusCategory: t.status === 'Done' ? 'done' : t.status === 'In Progress' ? 'indeterminate' : 'new',
    resolvedAt: t.status === 'Done' ? '2026-11-01T10:00:00.000Z' : null,
  }));
  await repo.upsertTickets(tickets, indexedAt);

  for (const review of content.reviews) {
    const reviewId = `rv-${review.key}`;
    const sentOn = `2026-12-0${review.key === 'globex' ? 2 : 1}`;
    await repo.ensureReview({ id: reviewId, issueKey: DEAL_ISSUES[review.key] ?? `DEAL-${review.key}`, customer: review.customer, createdAt: `${sentOn}T09:00:00.000Z` });
    await repo.insertQuestions(review.answers.map((a, i) => ({ id: `${reviewId}-${a.questionId}`, reviewId, ordinal: i + 1, text: a.question, rawRow: null })));
    for (const a of review.answers) {
      const answerId = `ans-${review.key}-${a.questionId}`;
      const claimId = `clm-${review.key}-${a.questionId}`;
      const citations: repo.CitationRow[] = a.cites.map((cite, n) => {
        const id = `cit-${review.key}-${a.questionId}-${n}`;
        if (cite.startsWith('ticket:')) {
          const key = cite.slice('ticket:'.length);
          const t = tickets.find((x) => x.issueKey === key);
          if (!t) throw new Error(`fixture: unknown ticket ${key}`);
          return { id, claimId, kind: 'done_work' as CitationKind, sectionId: null, issueKey: key, quote: t.summary, hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' };
        }
        const [pageKey, anchor] = cite.slice('page:'.length).split('#');
        const s = sections.find((x) => x.id === sectionId(pageIdOf(pageKey!), anchor!));
        if (!s) throw new Error(`fixture: unknown section ${cite}`);
        return { id, claimId, kind: 'policy' as CitationKind, sectionId: s.id, issueKey: null, quote: s.text.slice(0, 200), hashAtCite: s.hash, pageVersionAtCite: 1, statusAtCite: null };
      });
      await repo.upsertAnswer({
        id: answerId, questionId: `${reviewId}-${a.questionId}`, draftText: a.answer, finalText: a.answer,
        status: citations.some((c) => c.kind === 'done_work') ? 'supported' : 'policy_only',
        approvedBy: 'user-1', approvedAt: `${sentOn}T10:00:00.000Z`, origin: 'draft', expertTaskKey: null,
      });
      await repo.replaceClaims(answerId, [{ id: claimId, answerId, text: a.answer, kept: true, dropReason: null }], citations);
      await repo.insertSentAnswers([{
        id: `sent-${review.key}-${a.questionId}`, answerId, reviewId, customer: review.customer, exportedAt: `${sentOn}T12:00:00.000Z`,
        exportId: `${reviewId}-export`, answerTextSent: a.answer, origin: 'export', sentOn, state: 'ok',
      }]);
    }
  }

  // The hero change: the Backups section of the encryption page now has an exception.
  await repo.insertChangeEvent({
    id: HERO_CHANGE_ID, sourceKind: 'page', sourceRef: pageIdOf('encryption'), sourceVersion: '2', detectedBy: 'event',
    changedSections: [{ anchor: 'backups', heading: 'Backups', kind: 'edited', oldText: 'All backups are encrypted with AES-256 before they leave the production network.', newText: 'Backups are encrypted, except legacy archives created before 2024.' }],
    sourceChangedAt: '2026-12-10T13:58:00.000Z', detectedAt: '2026-12-10T14:00:00.000Z', delayMs: 120000,
  });
  const impact = (id: string, sentId: string, verdict: repo.ImpactRecord['verdict'], reason: string, jiraTaskKey: string | null = null): repo.ImpactRecord => ({
    id, changeEventId: HERO_CHANGE_ID, sentAnswerId: sentId, verdict, reason, ruleUpgraded: false, suggestedAnswer: null, jiraTaskKey, reopenedBy: null, reopenedAt: null,
  });
  await repo.insertImpacts([
    impact('imp-globex-q04', 'sent-globex-Q04', 'no_longer_true', 'The answer says all backups are encrypted, but the policy now excepts legacy archives.'),
    impact('imp-globex-q12', 'sent-globex-Q12', 'needs_review', 'The policy now has an exception for older backups.'),
    impact('imp-initech-q04', 'sent-initech-Q04', 'no_longer_true', 'The answer says all backups are encrypted, but the policy now excepts legacy archives.', INITECH_TASK),
    impact('imp-globex-q02', 'sent-globex-Q02', 'wording_only', 'Only the order of two sentences changed.'),
  ]);
  await repo.setSentState(['sent-globex-Q04', 'sent-globex-Q12', 'sent-initech-Q04'], 'at_risk');
  await repo.lockReviewTask(HERO_CHANGE_ID, 'rv-globex', 'PENDING');
  await repo.setReviewTaskKey(HERO_CHANGE_ID, 'rv-globex', GLOBEX_TASK);
  await repo.lockReviewTask(HERO_CHANGE_ID, 'rv-initech', 'PENDING');
  await repo.setReviewTaskKey(HERO_CHANGE_ID, 'rv-initech', INITECH_TASK);
}
