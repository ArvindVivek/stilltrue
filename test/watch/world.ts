// WP-12 test world: the sample pages, tickets and sent answers (seed/*.json) loaded into the memory repo
// the way the seeder records them, plus fake Confluence and Jira routes that serve the live state, so a
// test can edit a page or move a ticket and run detect against it. The test file must mock src/db/repo
// with test/fakes/memoryRepo before importing this.
import type { Ticket } from '../../src/contracts';
import * as repo from '../../src/db/repo';
import type { RequestOptions } from '../../src/platform';
import { splitSections } from '../../src/index/split';
import { loadSeedContent, pageBody, sentOnFor, SAMPLE_REVIEW_PREFIX, SPACE_KEY, type SeedPage } from '../../src/seed/seeder';
import type { FakePlatform } from '../fakes/platform';

const SPACE_ID = '77';
/** The edits in the scripted changes were made one hour before the fake clock (2026-12-10T15:00:00Z). */
export const EDITED_AT = '2026-12-10T14:00:00.000Z';
const INDEXED_AT = '2026-12-01T00:00:00.000Z';
const RESOLVED_AT = '2026-11-01T09:00:00.000Z';

const CATEGORY: Record<string, Ticket['statusCategory']> = { Done: 'done', 'In Progress': 'indeterminate', 'To Do': 'new' };

interface LivePage { id: string; page: SeedPage; version: number; createdAt: string; }

export class World {
  readonly pages = new Map<string, LivePage>(); // by page key
  readonly tickets = new Map<string, Ticket>(); // live tickets, by key
  /** "globex:Q04" -> sent answer id. */
  readonly sentIds = new Map<string, string>();

  constructor() {
    const content = loadSeedContent();
    content.pages.forEach((p, i) => this.pages.set(p.key, { id: String(1001 + i), page: structuredClone(p), version: 1, createdAt: INDEXED_AT }));
    for (const t of content.tickets) {
      const statusCategory = CATEGORY[t.status] ?? 'new';
      this.tickets.set(t.key, { issueKey: t.key, summary: t.summary, text: t.summary, status: t.status, statusCategory, resolvedAt: statusCategory === 'done' ? RESOLVED_AT : null });
    }
  }

  pageId(key: string): string {
    const p = this.pages.get(key);
    if (!p) throw new Error(`world: no page ${key}`);
    return p.id;
  }

  /** "globex:Q04" -> the sent answer id the seeder gives it. */
  sentId(ref: string): string {
    const [review, q] = ref.split(':');
    return `${SAMPLE_REVIEW_PREFIX}${review}-s-${q}`;
  }

  /** The reverse of sentId. */
  refOf(sentId: string): string {
    const m = sentId.slice(SAMPLE_REVIEW_PREFIX.length).match(/^(.+)-s-(Q\d+)$/);
    return m ? `${m[1]}:${m[2]}` : sentId;
  }

  private sections(lp: LivePage) {
    return splitSections({ pageId: lp.id, pageTitle: lp.page.title, spaceKey: SPACE_KEY, pageVersion: lp.version, bodyStorage: pageBody(lp.page) });
  }

  /** Index every page and ticket, then record the sample sent answers exactly as the seeder's records step does. */
  async load(today: Date): Promise<void> {
    const content = loadSeedContent();
    const byAnchor = new Map<string, Map<string, { id: string; text: string; hash: string }>>();
    for (const lp of this.pages.values()) {
      const sections = this.sections(lp);
      await repo.upsertSections(sections, INDEXED_AT);
      byAnchor.set(lp.page.key, new Map(sections.map((s) => [s.anchor, s])));
    }
    await repo.upsertTickets([...this.tickets.values()], INDEXED_AT);
    for (const review of content.reviews) {
      const reviewId = `${SAMPLE_REVIEW_PREFIX}${review.key}`;
      const sentOn = sentOnFor(today, review.sentDaysAgo, 'UTC');
      const exportedAt = `${sentOn}T12:00:00.000Z`;
      await repo.ensureReview({ id: reviewId, issueKey: `DEAL-${review.key.length}`, customer: review.customer, createdAt: exportedAt });
      await repo.insertQuestions(review.answers.map((a) => ({ id: `${reviewId}-${a.questionId}`, reviewId, ordinal: Number(a.questionId.slice(1)), text: a.question, rawRow: [a.question] })));
      const sent: repo.SentAnswerRow[] = [];
      for (const a of review.answers) {
        const answerId = `${reviewId}-a-${a.questionId}`;
        const claimId = `${answerId}-c1`;
        const citations: repo.CitationRow[] = a.cites.map((cite, n) => {
          const id = `${claimId}-s${n + 1}`;
          if (cite.startsWith('ticket:')) {
            const key = cite.slice('ticket:'.length);
            const t = this.tickets.get(key);
            if (!t) throw new Error(`world: unknown ticket ${key}`);
            return { id, claimId, kind: 'done_work', sectionId: null, issueKey: key, quote: t.summary, hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' };
          }
          const [pageKey, anchor] = cite.slice('page:'.length).split('#');
          const s = byAnchor.get(pageKey)?.get(anchor);
          if (!s) throw new Error(`world: unknown section ${cite}`);
          return { id, claimId, kind: 'policy', sectionId: s.id, issueKey: null, quote: s.text.slice(0, 200), hashAtCite: s.hash, pageVersionAtCite: 1, statusAtCite: null };
        });
        await repo.upsertAnswer({ id: answerId, questionId: `${reviewId}-${a.questionId}`, draftText: a.answer, finalText: a.answer, status: 'supported', approvedBy: 'sample-data', approvedAt: exportedAt, origin: 'draft', expertTaskKey: null });
        await repo.replaceClaims(answerId, [{ id: claimId, answerId, text: a.answer, kept: true, dropReason: null }], citations);
        const id = `${reviewId}-s-${a.questionId}`;
        this.sentIds.set(`${review.key}:${a.questionId}`, id);
        sent.push({ id, answerId, reviewId, customer: review.customer, exportedAt, exportId: `${reviewId}-export`, answerTextSent: a.answer, origin: 'export', sentOn, state: 'ok' });
      }
      await repo.insertSentAnswers(sent);
    }
  }

  /** Replace text in one section's body (or its heading) and publish a new page version. */
  editPage(pageKey: string, anchor: string, field: 'body' | 'heading', oldText: string, newText: string, at = EDITED_AT): void {
    const lp = this.pages.get(pageKey);
    if (!lp) throw new Error(`world: no page ${pageKey}`);
    const anchors = this.sections(lp).filter((s) => s.anchor !== 'intro').map((s) => s.anchor);
    const idx = anchors.indexOf(anchor);
    const section = lp.page.sections[idx];
    if (!section) throw new Error(`world: no section ${pageKey}#${anchor}`);
    if (!section[field].includes(oldText)) throw new Error(`world: ${pageKey}#${anchor} ${field} has no "${oldText}"`);
    section[field] = section[field].replace(oldText, newText);
    lp.version += 1;
    lp.createdAt = at;
  }

  setTicketStatus(key: string, status: 'Done' | 'In Progress' | 'To Do'): void {
    const t = this.tickets.get(key);
    if (!t) throw new Error(`world: no ticket ${key}`);
    const statusCategory = CATEGORY[status];
    this.tickets.set(key, { ...t, status, statusCategory, resolvedAt: statusCategory === 'done' ? EDITED_AT : null });
  }

  /** Fake Confluence (page, space, version list) and Jira (JQL search) routes over the live state. */
  routes(p: FakePlatform): FakePlatform {
    const byId = (id: string) => [...this.pages.values()].find((x) => x.id === id);
    const pageJson = (lp: LivePage) => ({
      id: lp.id, title: lp.page.title, spaceId: SPACE_ID, version: { number: lp.version, createdAt: lp.createdAt }, body: { storage: { value: pageBody(lp.page) } },
    });
    p.route('confluence', { match: /^\/wiki\/api\/v2\/pages\?id=/, reply: (path: string) => {
      const ids = decodeURIComponent(new URL(`https://x${path}`).searchParams.get('id') ?? '').split(',');
      return { results: ids.map(byId).filter((x): x is LivePage => x !== undefined).map((lp) => ({ id: lp.id, version: { number: lp.version, createdAt: lp.createdAt } })) };
    } });
    p.route('confluence', { match: /^\/wiki\/api\/v2\/pages\/\d+/, reply: (path: string) => {
      const lp = byId(path.match(/pages\/(\d+)/)?.[1] ?? '');
      return lp ? pageJson(lp) : {};
    } });
    p.route('confluence', { match: `/wiki/api/v2/spaces/${SPACE_ID}`, reply: { id: SPACE_ID, key: SPACE_KEY } });
    p.route('jira', { method: 'POST', match: '/rest/api/3/search/jql', reply: (_path: string, opts: RequestOptions) => {
      const jql = String((opts.body as { jql?: string }).jql ?? '');
      const keys = [...jql.matchAll(/"([A-Z]+-\d+)"/g)].map((m) => m[1]);
      return {
        isLast: true,
        issues: keys.map((k) => this.tickets.get(k)).filter((t): t is Ticket => t !== undefined).map((t) => ({
          key: t.issueKey, fields: { summary: t.summary, status: { name: t.status, statusCategory: { key: t.statusCategory } }, resolutiondate: t.resolvedAt },
        })),
      };
    } });
    return p;
  }
}
