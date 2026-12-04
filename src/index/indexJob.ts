// WP-04: the `st.index` job. Steps of INDEX_PAGES_PER_STEP pages and INDEX_TICKETS_PER_STEP tickets.
//
// Step design. The kit runs a FIXED list of steps per job type and stores each step's returned state, but the number
// of pages and tickets is not known when the job is defined. So the list is: one "spaces" step, PAGE_STEPS page steps,
// TICKET_STEPS ticket steps and one "finish" step. Each page step reads ONE list call of INDEX_PAGES_PER_STEP pages
// (one v2 call with bodies), and each ticket step reads ONE JQL page of INDEX_TICKETS_PER_STEP tickets. The cursor
// lives in the state (`spaceCursor`, `ticketCursor`); a step with nothing left to do returns its state unchanged.
// A step only reads the state it was given and returns new counters built from it, and every write is an upsert keyed
// by section id or issue key, so a retried step (the kit retries a throwing step twice) never duplicates rows or
// double counts. If the caps run out before the cursors do, `finish` marks the state `truncated`.
//
// This job calls no model. WP-12 `detect` reads the old sections (`getSectionsByPage`) and `listSentCitingPage`
// BEFORE it re-indexes a changed page with `indexPage`, because `indexPage` deletes the sections that no longer exist
// and `listSentCitingPage` joins `st_section`. So while the watch is on (M2), a re-index must not overwrite a page or
// ticket that changed since it was stored AND is cited by a sent answer: that would erase the old text and the change
// would never be flagged. Such a source is handed to `st.detect` instead (same idempotency key as the sweep, so the
// two dedupe), and detect re-indexes it last. Uncited sources are re-indexed here, as detect would do the same.
import { INDEX_PAGES_PER_STEP, isM2Enabled } from '../config';
import type { Ticket } from '../contracts';
import * as repo from '../db/repo';
import { kit, type JobStep } from '../kitAdapter';
import { platform } from '../platform';
import { DETECT_JOB, type DetectPayload } from '../watch/detect';
import { findSpaceIds, listPages, type ConfluencePage } from './confluence';
import { searchTickets } from './jira';
import { splitSections } from './split';

/** The sweep's key format (src/watch/sweep.ts), so a re-index and a sweep finding the same change enqueue one job. */
export const pageDetectKey = (pageId: string, version: number): string => `detect:${pageId}:${version}`;
export const ticketDetectKey = (stored: Ticket, live: Ticket): string =>
  `detect:${live.issueKey}:${stored.statusCategory}-${live.statusCategory}@${stored.resolvedAt ?? ''}`;

async function handToDetect(payload: DetectPayload, idemKey: string): Promise<void> {
  await kit().enqueue(DETECT_JOB, payload, idemKey);
}

export const INDEX_JOB = 'st.index';

export interface IndexPayload {
  spaces: string[];
  projectKey: string | null;
}

export interface IndexState {
  spaceIds: { key: string; id: string }[];
  spaceCursor: { index: number; cursor: string | null } | null; // null when all pages are done
  ticketCursor: string | null | 'done';
  pages: number;
  sections: number;
  tickets: number;
  /** Spaces or projects the app could not read (403 or 404), or that were not found. They are skipped, never fatal. */
  skipped?: number;
  /** True when the step caps ran out before every page or ticket was read. */
  truncated?: boolean;
  /** Every page id the page steps saw, so `finish` can drop the sections of pages that are gone. */
  seenPages?: string[];
  /** Sections of pages no longer found that `finish` deleted. */
  pruned?: number;
}

/** 30 page steps hold 300 pages: a large policy wiki. More than this would pass the daily AI cap of one questionnaire anyway. */
const PAGE_STEPS = 30;
/** 20 ticket steps hold 500 tickets: a year of security work in one project. */
const TICKET_STEPS = 20;

const emptyState = (): IndexState => ({ spaceIds: [], spaceCursor: null, ticketCursor: 'done', pages: 0, sections: 0, tickets: 0, skipped: 0 });

/** Splits and stores one page; deletes its sections that no longer exist. */
export async function indexPage(page: ConfluencePage, indexedAt: string): Promise<{ sections: number }> {
  const sections = splitSections({
    pageId: page.id, pageTitle: page.title, spaceKey: page.spaceKey, pageVersion: page.version, bodyStorage: page.bodyStorage,
  });
  // No "unchanged version" shortcut: the body is already fetched, so skipping would only save one idempotent upsert,
  // and it would leave `indexed_at` stale after a re-index (Setup shows it as "last indexed"). Every row carries
  // `page_version`, which is what the sweep compares against the live version.
  await repo.upsertSections(sections, indexedAt);
  await repo.deleteSectionsNotIn(page.id, sections.map((s) => s.id));
  return { sections: sections.length };
}

const spacesStep: JobStep<IndexPayload, IndexState> = {
  name: 'spaces',
  async run(ctx) {
    await ctx.progress('Finding your spaces');
    const spaces = ctx.payload.spaces ?? [];
    const spaceIds = await findSpaceIds(spaces);
    return {
      ...emptyState(),
      spaceIds,
      spaceCursor: spaceIds.length ? { index: 0, cursor: null } : null,
      ticketCursor: ctx.payload.projectKey ? null : 'done',
      skipped: Math.max(0, spaces.length - spaceIds.length),
    };
  },
};

function pagesStep(n: number): JobStep<IndexPayload, IndexState> {
  return {
    name: `pages-${n}`,
    async run(ctx) {
      const state = ctx.state ?? emptyState();
      const at = state.spaceCursor;
      if (!at) return state;
      const space = state.spaceIds[at.index];
      await ctx.progress(`Reading pages in ${space.key}`);
      const res = await listPages(space.id, space.key, at.cursor, INDEX_PAGES_PER_STEP);
      const indexedAt = platform().now().toISOString();
      const watching = isM2Enabled();
      const storedVersion = new Map(watching ? (await repo.listIndexedPages()).map((p) => [p.pageId, p.pageVersion]) : []);
      let sections = 0;
      for (const page of res.pages) {
        const was = storedVersion.get(page.id);
        if (was !== undefined && was !== page.version && (await repo.listSentCitingPage(page.id)).length > 0) {
          await handToDetect({ sourceKind: 'page', sourceRef: page.id, detectedBy: 'check_now' }, pageDetectKey(page.id, page.version));
          continue;
        }
        sections += (await indexPage(page, indexedAt)).sections;
      }
      const spaceCursor = res.next
        ? { index: at.index, cursor: res.next }
        : at.index + 1 < state.spaceIds.length ? { index: at.index + 1, cursor: null } : null;
      return {
        ...state,
        spaceCursor,
        pages: state.pages + res.pages.length,
        seenPages: [...(state.seenPages ?? []), ...res.pages.map((p) => p.id)],
        sections: state.sections + sections,
        skipped: (state.skipped ?? 0) + (res.skipped ? 1 : 0),
      };
    },
  };
}

function ticketsStep(n: number): JobStep<IndexPayload, IndexState> {
  return {
    name: `tickets-${n}`,
    async run(ctx) {
      const state = ctx.state ?? emptyState();
      const projectKey = ctx.payload.projectKey;
      if (state.ticketCursor === 'done' || !projectKey) return state;
      await ctx.progress(`Reading tickets in ${projectKey}`);
      const res = await searchTickets(projectKey, state.ticketCursor);
      const stored = new Map(isM2Enabled() ? (await repo.getTickets(res.tickets.map((t) => t.issueKey))).map((t) => [t.issueKey, t]) : []);
      const fresh: Ticket[] = [];
      for (const t of res.tickets) {
        const was = stored.get(t.issueKey);
        if (was && was.statusCategory !== t.statusCategory && (await repo.listSentCitingTicket(t.issueKey)).length > 0) {
          await handToDetect({ sourceKind: 'ticket', sourceRef: t.issueKey, detectedBy: 'check_now' }, ticketDetectKey(was, t));
        } else {
          fresh.push(t);
        }
      }
      await repo.upsertTickets(fresh, platform().now().toISOString());
      return {
        ...state,
        ticketCursor: res.next ?? 'done',
        tickets: state.tickets + res.tickets.length,
        skipped: (state.skipped ?? 0) + (res.skipped ? 1 : 0),
      };
    },
  };
}

const finishStep: JobStep<IndexPayload, IndexState> = {
  name: 'finish',
  async run(ctx) {
    const state = ctx.state ?? emptyState();
    const truncated = state.spaceCursor !== null || state.ticketCursor !== 'done';
    await ctx.progress(`Indexed ${state.sections} sections and ${state.tickets} tickets`);
    if (truncated) return { ...state, truncated: true };
    // Only a full read may prune: after a truncated run, or with a space the app could not read, an unseen page
    // may still exist. Sections a citation points at stay, so sent-answer records keep their sources.
    if ((state.skipped ?? 0) > 0) return state;
    return { ...state, pruned: await repo.deleteSectionsOfPagesNotIn(state.seenPages ?? []) };
  },
};

export const indexSteps: JobStep<IndexPayload, IndexState>[] = [
  spacesStep,
  ...Array.from({ length: PAGE_STEPS }, (_, i) => pagesStep(i + 1)),
  ...Array.from({ length: TICKET_STEPS }, (_, i) => ticketsStep(i + 1)),
  finishStep,
];

export function registerIndexJob(): void {
  kit().defineJob(INDEX_JOB, indexSteps);
}
