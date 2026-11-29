// WP-11: the `st.seed` and `st.unseed` jobs (design 4, "Load sample data" / "Remove sample data").
// Kit ensure* helpers, idempotent by external keys ("st-sample:page:encryption", ...), seed tag BRAND.seedTag.
// Send dates are computed when the seeder runs: sent_on = today - sentDaysAgo (seed/reviews.json).
import type { JobStep } from '../kitAdapter';
import { notImplemented } from '../stub';

export const SEED_JOB = 'st.seed';
export const UNSEED_JOB = 'st.unseed';

export interface SeedPage { key: string; title: string; sections: { heading: string; body: string }[]; }
export interface SeedTicket { key: string; summary: string; status: 'Done' | 'In Progress' | 'To Do'; resolution: string | null; comment: string | null; }
export interface SeedReview {
  key: string; customer: string; summary: string; status: 'In Progress' | 'Done'; sentDaysAgo: number;
  answers: { questionId: string; answer: string; cites: string[] }[];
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

/** Loads seed/*.json (pages, tickets, reviews). */
export function loadSeedContent(): SeedContent { notImplemented('WP-11'); }

/** YYYY-MM-DD of `today` minus `daysAgo` days, in the given IANA time zone. */
export function sentOnFor(today: Date, daysAgo: number, timeZone: string): string { notImplemented('WP-11', today, daysAgo, timeZone); }

/** Storage-format body of a seed page, with the "Sample data" info panel at the top. */
export function pageBody(page: SeedPage): string { notImplemented('WP-11', page); }

export const seedSteps: JobStep<Record<string, never>, SeedState>[] = [];
export const unseedSteps: JobStep<Record<string, never>, { removed: number }>[] = [];

export function registerSeedJobs(): void { notImplemented('WP-11'); }
