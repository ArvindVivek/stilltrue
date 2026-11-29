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
// This job does no change detection and calls no model. WP-12 `detect` reads the old sections (`getSectionsByPage`)
// and `listSentCitingPage` BEFORE it re-indexes a changed page with `indexPage`, because `indexPage` deletes the
// sections that no longer exist and `listSentCitingPage` joins `st_section`.
import { INDEX_PAGES_PER_STEP } from '../config';
import * as repo from '../db/repo';
import { kit, type JobStep } from '../kitAdapter';
import { platform } from '../platform';
import { findSpaceIds, listPages, type ConfluencePage } from './confluence';
import { searchTickets } from './jira';
import { splitSections } from './split';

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
      let sections = 0;
      for (const page of res.pages) sections += (await indexPage(page, indexedAt)).sections;
      const spaceCursor = res.next
        ? { index: at.index, cursor: res.next }
        : at.index + 1 < state.spaceIds.length ? { index: at.index + 1, cursor: null } : null;
      return {
        ...state,
        spaceCursor,
        pages: state.pages + res.pages.length,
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
      await repo.upsertTickets(res.tickets, platform().now().toISOString());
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
    return truncated ? { ...state, truncated: true } : state;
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
