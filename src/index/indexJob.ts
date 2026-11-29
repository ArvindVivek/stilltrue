// WP-04: the `st.index` job. Steps of INDEX_PAGES_PER_STEP pages and INDEX_TICKETS_PER_STEP tickets.
// Kit job steps are a fixed list per job type, so the job registers enough steps for the caps and a
// step with nothing left to do returns its state unchanged.
import type { JobStep } from '../kitAdapter';
import type { ConfluencePage } from './confluence';
import { notImplemented } from '../stub';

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
}

export const indexSteps: JobStep<IndexPayload, IndexState>[] = [];

export function registerIndexJob(): void { notImplemented('WP-04'); }

/** Splits and stores one page; deletes its sections that no longer exist. */
export async function indexPage(page: ConfluencePage, indexedAt: string): Promise<{ sections: number }> { notImplemented('WP-04', page, indexedAt); }
