// WP-11: the `st.seed` and `st.unseed` jobs (design 4, "Load sample data" / "Remove sample data").
// Kit ensure* helpers, idempotent by external keys ("st-sample:page:encryption", ...), seed tag BRAND.seedTag.
// Send dates are computed when the seeder runs: sent_on = today - sentDaysAgo (seed/reviews.json).
import { BRAND } from '../brand';
import { splitSections } from '../index/split';
import { kit, type JobStep } from '../kitAdapter';
import { platform } from '../platform';
import * as repo from '../db/repo';
import { KVS_KEY } from '../config';
import type { AnswerStatus, CitationKind } from '../contracts';
import pagesJson from '../../seed/pages.json';
import ticketsJson from '../../seed/tickets.json';
import reviewsJson from '../../seed/reviews.json';

export const SEED_JOB = 'st.seed';
export const UNSEED_JOB = 'st.unseed';

export interface SeedPage { key: string; title: string; sections: { heading: string; body: string }[]; }
export interface SeedTicket {
  key: string; summary: string; status: 'Done' | 'In Progress' | 'To Do'; resolution: string | null; comment: string | null;
  /** Days before the seed day that the work finished; documents the story. Jira sets the real date when the ticket moves to Done. */
  resolvedDaysAgo?: number | null;
}
export interface SeedReview {
  key: string; customer: string; summary: string; status: 'In Progress' | 'Done'; sentDaysAgo: number;
  /** cites: "page:<pageKey>#<anchor>" for policy text, "ticket:<ticket key>" for finished work. */
  answers: { questionId: string; question: string; answer: string; cites: string[] }[];
}
export interface SeedContent {
  pages: SeedPage[];
  tickets: SeedTicket[];
  reviews: SeedReview[];
}

export interface SeedState {
  done: string[];
  ids: Record<string, string>; // external key -> Jira or Confluence id
}

export const SPACE_KEY = 'NWSEC';
export const SPACE_NAME = 'Northwind Cloud Security';
export const SEC_PROJECT_KEY = 'SEC';
export const DEAL_PROJECT_KEY = 'DEAL';
/** Review ids in the st_* tables start with this, so Remove sample data finds them without a lookup table. */
export const SAMPLE_REVIEW_PREFIX = 'st-sample-review-';
/** 10 tickets a step: each ticket is up to 5 REST calls, so a step stays well under the 300 s consumer timeout. */
const TICKETS_PER_STEP = 10;

/** Loads seed/*.json (pages, tickets, reviews). */
export function loadSeedContent(): SeedContent {
  return {
    pages: pagesJson as SeedPage[],
    tickets: ticketsJson as SeedTicket[],
    reviews: reviewsJson as SeedReview[],
  };
}

/** YYYY-MM-DD of `today` minus `daysAgo` days, in the given IANA time zone. */
export function sentOnFor(today: Date, daysAgo: number, timeZone: string): string {
  // Read the calendar date the site sees right now, then subtract on the calendar, not on the clock:
  // 24-hour steps would be off by one across a daylight saving change.
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(today);
  const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const date = new Date(Date.UTC(part('year'), part('month') - 1, part('day') - daysAgo));
  return date.toISOString().slice(0, 10);
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Storage-format body of a seed page, with the "Sample data" info panel at the top. */
export function pageBody(page: SeedPage): string {
  const panel =
    '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:rich-text-body>' +
    '<p>Sample data. Northwind is a made-up company. StillTrue created this page, and Remove sample data deletes it.</p>' +
    '</ac:rich-text-body></ac:structured-macro>';
  const sections = page.sections.map((s) => {
    const paragraphs = s.body.split(/\n\s*\n/).map((p) => `<p>${escapeHtml(p.trim())}</p>`).join('');
    return `<h2>${escapeHtml(s.heading)}</h2>${paragraphs}`;
  });
  return panel + sections.join('');
}

// ---- helpers ----

const tagged = <T>(fn: () => Promise<T>): Promise<T> => kit().withSeedTag(BRAND.seedTag, fn);
const pageExternalKey = (key: string): string => `st-sample:page:${key}`;
const ticketExternalKey = (key: string): string => `st-sample:ticket:${key}`;
const reviewExternalKey = (key: string): string => `st-sample:review:${key}`;

function startState(state: SeedState | undefined): SeedState {
  return state ?? { done: [], ids: {} };
}

function finish(state: SeedState, name: string, ids: Record<string, string>): SeedState {
  return { done: state.done.includes(name) ? state.done : [...state.done, name], ids: { ...state.ids, ...ids } };
}

function validZone(zone: unknown): string {
  if (typeof zone !== 'string' || !zone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

/**
 * The person who clicked Load sample data: the deal owner, the project lead and the time zone for send dates.
 * Read by the resolver, which runs as that person, and passed in the job payload: a queue consumer has no
 * user, and every asUser call there failed on cg26-build with "401 - AUTH_TYPE_UNAVAILABLE".
 */
export interface SeedPayload { accountId?: string | null; timeZone?: string }

/** The clicker's account id and time zone, read as the user. Both fall back quietly. */
export async function readClicker(fallbackAccountId: string | null): Promise<{ accountId: string | null; timeZone: string }> {
  try {
    const r = await platform().jira('/rest/api/3/myself', { asUser: true });
    if (r.ok) {
      const b = (await r.json()) as { accountId?: string; timeZone?: string };
      return { accountId: b.accountId ?? fallbackAccountId, timeZone: validZone(b.timeZone) };
    }
    console.warn(`seed: could not read the current user (status ${r.status})`);
  } catch (e) {
    console.warn('seed: could not read the current user', e instanceof Error ? e.message : e);
  }
  return { accountId: fallbackAccountId, timeZone: 'UTC' };
}

/**
 * Creates the sample project as the app, led by the clicker, and records its id in KVS for removal. Only a recorded
 * project that still exists is reused; a key taken by a project we did not create stops the seed with a plain message.
 * Issues go only into these projects, and the kit reuses an issue only by its own record, never by Jira key.
 * Written before kit v0.2.0, whose `ensureProject` read the lead with asUser, which a queue consumer cannot do
 * (see SeedPayload). It is proven live on cg26-build, so it stays, and kit.config.json leaves the kit's seed/jira-project out.
 */
async function ensureSampleProject(key: string, name: string, lead: string | null | undefined): Promise<string> {
  const recorded = (await platform().kvs.get<Record<string, string>>(KVS_KEY.sampleProjects)) ?? {};
  const known = recorded[key];
  if (known) {
    const r = await platform().jira(`/rest/api/3/project/${known}`);
    if (r.ok) return known;
    if (r.status !== 404) throw new Error(`seed: check project ${key} failed (status ${r.status})`);
  }
  if (!lead) throw kit().userError('Sample data needs to know who you are. Reload the page and try again.');
  const created = await platform().jira('/rest/api/3/project', {
    method: 'POST',
    body: {
      key, name, projectTypeKey: 'software', leadAccountId: lead, assigneeType: 'PROJECT_LEAD',
      projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-agility-kanban',
    },
  });
  if (!created.ok) {
    // A key taken by a project we did not create is the customer's: say so plainly and write nothing there.
    if (created.status === 400 && (await platform().jira(`/rest/api/3/project/${key}`)).ok) {
      throw kit().userError(`A project with key ${key} already exists. StillTrue won't change it.`);
    }
    throw new Error(`seed: create project ${key} failed (status ${created.status})`);
  }
  const { id } = (await created.json()) as { id: number | string };
  const latest = (await platform().kvs.get<Record<string, string>>(KVS_KEY.sampleProjects)) ?? {};
  await platform().kvs.set(KVS_KEY.sampleProjects, { ...latest, [key]: String(id) });
  return String(id);
}

/** Deletes the recorded sample projects (and their issues). A key leaves the record only once its project is gone. */
async function removeSampleProjects(): Promise<number> {
  const recorded = (await platform().kvs.get<Record<string, string>>(KVS_KEY.sampleProjects)) ?? {};
  const left = { ...recorded };
  let removed = 0;
  for (const [key, id] of Object.entries(recorded)) {
    // enableUndo=false skips the Jira trash, so the key is free for the next Load sample data.
    const r = await platform().jira(`/rest/api/3/project/${id}?enableUndo=false`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error(`seed: delete project ${key} failed (status ${r.status})`);
    delete left[key];
    if (r.ok) removed++;
  }
  if (Object.keys(left).length === 0) await platform().kvs.delete(KVS_KEY.sampleProjects);
  else await platform().kvs.set(KVS_KEY.sampleProjects, left);
  return removed;
}

/** The space with the sample key when it is on the site, through the v2 API (the v1 space GET is gone for apps). */
async function findSampleSpace(): Promise<{ id: string; homepageId?: string } | null> {
  const r = await platform().confluence(`/wiki/api/v2/spaces?keys=${SPACE_KEY}`);
  if (!r.ok) throw new Error(`seed: look up space failed (status ${r.status})`);
  const body = (await r.json()) as { results?: { id: string | number; homepageId?: string }[] };
  const hit = body.results?.[0];
  return hit ? { id: String(hit.id), homepageId: hit.homepageId } : null;
}

const spaceTaken = () => kit().userError(`A space with key ${SPACE_KEY} already exists. StillTrue won't change it.`);

/**
 * The sample space, created by us or recorded as ours. A space with the sample key that we did not create is a
 * customer's: the seed stops before it writes anything, so its home page and pages are never touched.
 * Ours means one thing: its id came back from our own create. The create fails when the key is taken, so a space a
 * customer makes between the lookup and the create is refused, never adopted. Nothing is recorded from a lookup, and
 * a record that does not match the space on the site (an old id, or the "creating" marker earlier builds wrote)
 * is cleared and the space refused. A create that succeeded but died before the record leaves a space we refuse
 * too: an orphan is the safe side of the trade, since adopting by key could mean writing into a customer's space.
 * Not kit ensureSpace: it adopts any space it finds by key (kit/seed/index.ts ensure, then exists, then create).
 */
async function ensureSampleSpace(): Promise<{ id: string; homepageId?: string }> {
  const recorded = await platform().kvs.get<string>(KVS_KEY.sampleSpace);
  const found = await findSampleSpace();
  if (found) {
    if (recorded && found.id === recorded) return found;
    if (recorded) await platform().kvs.delete(KVS_KEY.sampleSpace);
    throw spaceTaken();
  }
  // The v1 create answers 400 when the key is taken; the v2 API has no space create for apps.
  const created = await platform().confluence('/wiki/rest/api/space', {
    method: 'POST',
    body: { key: SPACE_KEY, name: SPACE_NAME },
  });
  if (!created.ok) {
    await platform().kvs.delete(KVS_KEY.sampleSpace);
    if (await findSampleSpace()) throw spaceTaken();
    throw new Error(`seed: create space failed (status ${created.status})`);
  }
  const body = (await created.json()) as { id: number | string; homepage?: { id?: number | string } };
  const id = String(body.id);
  await platform().kvs.set(KVS_KEY.sampleSpace, id);
  if (body.homepage?.id !== undefined) return { id, homepageId: String(body.homepage.id) };
  // The home page id only: the lookup never decides what is ours.
  const after = await findSampleSpace();
  return { id, homepageId: after?.id === id ? after.homepageId : undefined };
}

/** Deletes the sample space only when the space on the site is the one our create recorded, then clears the record. */
async function removeSampleSpace(): Promise<number> {
  const recorded = await platform().kvs.get<string>(KVS_KEY.sampleSpace);
  if (!recorded) return 0;
  const found = await findSampleSpace();
  let removed = 0;
  if (found && found.id === recorded) {
    // 202: Confluence deletes the space in the background.
    const r = await platform().confluence(`/wiki/rest/api/space/${SPACE_KEY}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error(`seed: delete space failed (status ${r.status})`);
    if (r.ok) removed = 1;
  }
  await platform().kvs.delete(KVS_KEY.sampleSpace);
  return removed;
}

/** The sample space's home page: one paragraph, no headings, so the index reads it as one short section. */
export const HOMEPAGE_BODY =
  '<p>Sample data. Northwind is a made-up company, and the pages in this space are its made-up security policies. ' +
  'StillTrue created this space, and Remove sample data deletes it.</p>';

/**
 * Confluence gives a new space a home page full of template text ("Need some inspiration?") with 27 headings.
 * The index reads every page in the space, so on cg26-build that filler became 27 policy sections drafts could
 * cite. The seeder replaces it once; a home page that already has our text is left alone.
 */
async function settleHomepage(homepageId: string): Promise<void> {
  const read = await platform().confluence(`/wiki/api/v2/pages/${homepageId}?body-format=storage`);
  if (!read.ok) throw new Error(`seed: read the space home page failed (status ${read.status})`);
  const page = (await read.json()) as { title: string; version: { number: number }; body?: { storage?: { value?: string } } };
  if (page.body?.storage?.value === HOMEPAGE_BODY) return;
  const put = await platform().confluence(`/wiki/api/v2/pages/${homepageId}`, {
    method: 'PUT',
    body: {
      id: homepageId, status: 'current', title: page.title,
      body: { representation: 'storage', value: HOMEPAGE_BODY }, version: { number: page.version.number + 1 },
    },
  });
  if (!put.ok) throw new Error(`seed: update the space home page failed (status ${put.status})`);
}

function adf(text: string): Record<string, unknown> {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

/** Moves the issue to `target` when it is not there yet and returns its Jira key (SEC-12). Safe to run twice. */
async function settleIssue(issueId: string, target: string | null): Promise<void> {
  const read = await platform().jira(`/rest/api/3/issue/${issueId}?fields=status`);
  if (!read.ok) throw new Error(`seed: could not read issue ${issueId} (status ${read.status})`);
  const issue = (await read.json()) as { fields: { status: { name: string } } };
  if (target && issue.fields.status.name.toLowerCase() !== target.toLowerCase()) {
    const list = await platform().jira(`/rest/api/3/issue/${issueId}/transitions`);
    if (!list.ok) throw new Error(`seed: could not list transitions (status ${list.status})`);
    const { transitions } = (await list.json()) as { transitions: { id: string; to: { name: string } }[] };
    const hit = transitions.find((t) => t.to.name.toLowerCase() === target.toLowerCase());
    if (!hit) throw kit().userError(`The sample project has no "${target}" status, so sample data could not be loaded.`);
    const move = await platform().jira(`/rest/api/3/issue/${issueId}/transitions`, { method: 'POST', body: { transition: { id: hit.id } } });
    if (!move.ok) throw new Error(`seed: could not move issue ${issueId} to ${target} (status ${move.status})`);
  }
}

/** Adds the comment once: a retried step finds it and skips. */
async function ensureLastComment(issueId: string, text: string): Promise<void> {
  const list = await platform().jira(`/rest/api/3/issue/${issueId}/comment?maxResults=1`);
  if (!list.ok) throw new Error(`seed: could not read comments (status ${list.status})`);
  const { total } = (await list.json()) as { total: number };
  if (total > 0) return;
  const add = await platform().jira(`/rest/api/3/issue/${issueId}/comment`, { method: 'POST', body: { body: adf(text) } });
  if (!add.ok) throw new Error(`seed: could not add a comment (status ${add.status})`);
}

// ---- seed steps ----

type SeedStep = JobStep<SeedPayload, SeedState>;

const spaceStep: SeedStep = {
  name: 'space',
  async run(ctx) {
    const s = startState(ctx.state);
    await ctx.progress('Creating the policy space');
    // The home page is rewritten only in a space we created (ensureSampleSpace refuses any other).
    const space = await ensureSampleSpace();
    if (space?.homepageId) await settleHomepage(space.homepageId);
    return finish(s, 'space', { [`space:${SPACE_KEY}`]: SPACE_KEY });
  },
};

const pagesStep: SeedStep = {
  name: 'pages',
  async run(ctx) {
    const s = startState(ctx.state);
    const { pages } = loadSeedContent();
    const ids: Record<string, string> = {};
    for (const [i, page] of pages.entries()) {
      await ctx.progress(`Creating policy pages: ${i + 1} of ${pages.length}`);
      ids[`page:${page.key}`] = await tagged(() => kit().ensurePage(pageExternalKey(page.key), SPACE_KEY, page.title, pageBody(page)));
    }
    return finish(s, 'pages', ids);
  },
};

const secProjectStep: SeedStep = {
  name: 'sec-project',
  async run(ctx) {
    const s = startState(ctx.state);
    await ctx.progress('Creating the security project');
    const id = await ensureSampleProject(SEC_PROJECT_KEY, 'Northwind Security', ctx.payload?.accountId);
    return finish(s, 'sec-project', { [`project:${SEC_PROJECT_KEY}`]: id });
  },
};

function ticketStep(index: number): SeedStep {
  const name = `tickets-${index + 1}`;
  return {
    name,
    async run(ctx) {
      const s = startState(ctx.state);
      const all = loadSeedContent().tickets;
      const batch = all.slice(index * TICKETS_PER_STEP, (index + 1) * TICKETS_PER_STEP);
      const ids: Record<string, string> = {};
      for (const [i, t] of batch.entries()) {
        await ctx.progress(`Creating security tickets: ${index * TICKETS_PER_STEP + i + 1} of ${all.length}`);
        const issue = await tagged(() =>
          kit().ensureIssue(ticketExternalKey(t.key), {
            projectKey: SEC_PROJECT_KEY, issueType: 'Task', summary: t.summary,
            description: t.resolution ?? t.summary, labels: ['stilltrue-sample'],
          }),
        );
        ids[`ticket:${t.key}`] = issue.id;
        ids[`jirakey:ticket:${t.key}`] = issue.key;
        // The kit creates issues in the first status. The status and the last comment are set here.
        await settleIssue(issue.id, t.status === 'To Do' ? null : t.status);
        if (t.comment) await ensureLastComment(issue.id, t.comment);
      }
      return finish(s, name, ids);
    },
  };
}

const ticketSteps: SeedStep[] = Array.from({ length: Math.ceil(ticketsJson.length / TICKETS_PER_STEP) }, (_, i) => ticketStep(i));

const dealProjectStep: SeedStep = {
  name: 'deal-project',
  async run(ctx) {
    const s = startState(ctx.state);
    await ctx.progress('Creating the deals project');
    const id = await ensureSampleProject(DEAL_PROJECT_KEY, 'Northwind Deals', ctx.payload?.accountId);
    return finish(s, 'deal-project', { [`project:${DEAL_PROJECT_KEY}`]: id });
  },
};

const reviewIssuesStep: SeedStep = {
  name: 'review-issues',
  async run(ctx) {
    const s = startState(ctx.state);
    const accountId = ctx.payload?.accountId ?? null;
    const ids: Record<string, string> = {};
    for (const review of loadSeedContent().reviews) {
      await ctx.progress(`Creating the ${review.customer} review`);
      const issue = await tagged(() =>
        kit().ensureIssue(reviewExternalKey(review.key), {
          projectKey: DEAL_PROJECT_KEY, issueType: 'Task', summary: review.summary,
          description: `Sample data. Security questionnaire for ${review.customer}.`, labels: ['stilltrue-sample'],
          ...(accountId ? { extra: { assignee: { accountId } } } : {}),
        }),
      );
      ids[`review:${review.key}`] = issue.id;
      ids[`jirakey:review:${review.key}`] = issue.key;
      await settleIssue(issue.id, review.status);
    }
    return finish(s, 'review-issues', ids);
  },
};

/** Writes the sent answers that make the hero work without spending AI on drafting first. */
const recordsStep: SeedStep = {
  name: 'records',
  async run(ctx) {
    const s = startState(ctx.state);
    const content = loadSeedContent();
    const timeZone = validZone(ctx.payload?.timeZone);
    const today = platform().now();

    const sectionsByPage = new Map<string, Map<string, { id: string; text: string; hash: string }>>();
    for (const page of content.pages) {
      const pageId = s.ids[`page:${page.key}`];
      if (!pageId) throw new Error(`seed: page ${page.key} has no id yet`);
      const sections = splitSections({ pageId, pageTitle: page.title, spaceKey: SPACE_KEY, pageVersion: 1, bodyStorage: pageBody(page) });
      sectionsByPage.set(page.key, new Map(sections.map((sec) => [sec.anchor, sec])));
    }
    const ticketByKey = new Map(content.tickets.map((t) => [t.key, t]));

    for (const review of content.reviews) {
      await ctx.progress(`Recording the answers sent to ${review.customer}`);
      const reviewId = `${SAMPLE_REVIEW_PREFIX}${review.key}`;
      const sentOn = sentOnFor(today, review.sentDaysAgo, timeZone);
      // Midday UTC keeps the date the same in every time zone the site could be in.
      const exportedAt = `${sentOn}T12:00:00.000Z`;
      const issueKey = s.ids[`jirakey:review:${review.key}`];
      if (!issueKey) throw new Error(`seed: review ${review.key} has no issue key yet`);

      await repo.ensureReview({ id: reviewId, issueKey, customer: review.customer, createdAt: exportedAt });
      await repo.insertQuestions(review.answers.map((a) => ({
        id: `${reviewId}-${a.questionId}`, reviewId, ordinal: Number(a.questionId.slice(1)), text: a.question, rawRow: [a.question],
      })));

      const sent: repo.SentAnswerRow[] = [];
      for (const a of review.answers) {
        const answerId = `${reviewId}-a-${a.questionId}`;
        const claimId = `${answerId}-c1`;
        const citations: repo.CitationRow[] = a.cites.map((cite, n) => {
          const id = `${claimId}-s${n + 1}`;
          if (cite.startsWith('ticket:')) {
            const ticketKey = cite.slice('ticket:'.length);
            const ticket = ticketByKey.get(ticketKey);
            const jiraKey = s.ids[`jirakey:ticket:${ticketKey}`];
            if (!ticket || !jiraKey) throw new Error(`seed: answer ${a.questionId} cites unknown ticket ${ticketKey}`);
            return { id, claimId, kind: 'done_work' as CitationKind, sectionId: null, issueKey: jiraKey, quote: ticket.summary, hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' };
          }
          const [pageKey, anchor] = cite.slice('page:'.length).split('#');
          const section = sectionsByPage.get(pageKey)?.get(anchor);
          if (!section) throw new Error(`seed: answer ${a.questionId} cites unknown section ${cite}`);
          return { id, claimId, kind: 'policy' as CitationKind, sectionId: section.id, issueKey: null, quote: section.text.slice(0, 200), hashAtCite: section.hash, pageVersionAtCite: 1, statusAtCite: null };
        });
        // Same rule as drafts: finished work among the sources makes the answer Supported, policy text alone is Policy only.
        const status: AnswerStatus = citations.some((c) => c.kind === 'done_work') ? 'supported' : 'policy_only';
        await repo.upsertAnswer({
          id: answerId, questionId: `${reviewId}-${a.questionId}`, draftText: a.answer, finalText: a.answer, status,
          approvedBy: 'sample-data', approvedAt: exportedAt, origin: 'draft', expertTaskKey: null,
        });
        await repo.replaceClaims(answerId, [{ id: claimId, answerId, text: a.answer, kept: true, dropReason: null }], citations);
        sent.push({
          id: `${reviewId}-s-${a.questionId}`, answerId, reviewId, customer: review.customer, exportedAt,
          exportId: `${reviewId}-export`, answerTextSent: a.answer, origin: 'export', sentOn, state: 'ok',
        });
      }
      await repo.insertSentAnswers(sent);
    }
    return finish(s, 'records', {});
  },
};

/** The fixed step list of the seed job. Every step can run twice: ensure* calls are keyed, st_* rows have fixed ids. */
export const seedSteps: JobStep<SeedPayload, SeedState>[] = [
  spaceStep, pagesStep, secProjectStep, ...ticketSteps, dealProjectStep, reviewIssuesStep, recordsStep,
];

export const unseedSteps: JobStep<Record<string, never>, { removed: number }>[] = [
  {
    name: 'remove-records',
    async run(ctx) {
      await ctx.progress('Removing sample answers');
      const ids = (await repo.listReviews()).filter((r) => r.id.startsWith(SAMPLE_REVIEW_PREFIX)).map((r) => r.id);
      const rows = ids.length ? await repo.deleteReviewData(ids) : 0;
      // The index rows of the sample space and project go too, or Setup keeps counting deleted pages and drafts
      // could cite them until the next Re-index.
      const index = await repo.deleteSampleIndex(SPACE_KEY, SEC_PROJECT_KEY);
      return { removed: (ctx.state?.removed ?? 0) + rows + index };
    },
  },
  {
    name: 'remove-objects',
    async run(ctx) {
      await ctx.progress('Removing sample pages, tickets and projects');
      const { removed } = await kit().removeAll(BRAND.seedTag);
      // Space and projects last: the kit deletes the recorded pages and issues first, then the containers go.
      const space = await removeSampleSpace();
      const projects = await removeSampleProjects();
      return { removed: (ctx.state?.removed ?? 0) + removed + space + projects };
    },
  },
];

// The kit's job log names only the error class ("error=Error"), so each step logs its own message;
// without it a failed step on a site cannot be diagnosed.
function logged<P, S>(steps: JobStep<P, S>[]): JobStep<P, S>[] {
  return steps.map((s) => ({
    ...s,
    run: (ctx) =>
      s.run(ctx).catch((e: unknown) => {
        console.error(`seed: step ${s.name} failed:`, e instanceof Error ? e.message : String(e));
        throw e;
      }),
  }));
}

export function registerSeedJobs(): void {
  kit().defineJob(SEED_JOB, logged(seedSteps));
  kit().defineJob(UNSEED_JOB, logged(unseedSteps));
}
