// WP-12: the hourly sweep and Check now (`st.sweep`). Compares stored page versions and ticket statuses
// with the live ones and enqueues `st.detect` for each mismatch. Never calls the model.
// It is the only way a page edit is found (there is no page trigger). Each detect job is keyed
// `detect:{sourceRef}:{sourceVersion}`: a ticket change the event already queued gets the same key,
// so the kit runs it once, and uq_change covers the rest.
import { isM2Enabled, KVS_KEY } from '../config';
import * as repo from '../db/repo';
import { getPageVersions } from '../index/confluence';
import { pageDetectKey, ticketDetectKey } from '../index/indexJob';
import { getTicketStatuses } from '../index/jira';
import { kit, type JobStep } from '../kitAdapter';
import { platform } from '../platform';
import { DETECT_JOB, type DetectPayload } from './detect';

export const SWEEP_JOB = 'st.sweep';

export interface SweepStatus {
  lastAt: string | null;
  pagesChecked: number;
  ticketsChecked: number;
}

interface Mismatch {
  payload: DetectPayload;
  idemKey: string;
}

async function scan(detectedBy: 'sweep' | 'check_now'): Promise<{ found: Mismatch[]; pagesChecked: number; ticketsChecked: number }> {
  const found: Mismatch[] = [];
  const pages = await repo.listIndexedPages();
  const live = await getPageVersions(pages.map((p) => p.pageId));
  for (const p of pages) {
    const v = live[p.pageId];
    // A page missing from the answer is deleted or hidden: it is left for a person, not guessed at.
    if (v && v.version !== p.pageVersion) found.push({ payload: { sourceKind: 'page', sourceRef: p.pageId, detectedBy }, idemKey: pageDetectKey(p.pageId, v.version) });
  }
  const stored = await repo.listTickets();
  const storedByKey = new Map(stored.map((t) => [t.issueKey, t]));
  const liveTickets = stored.length > 0 ? await getTicketStatuses(stored.map((t) => t.issueKey)) : [];
  for (const t of liveTickets) {
    const s = storedByKey.get(t.issueKey);
    if (s && s.statusCategory !== t.statusCategory) {
      found.push({ payload: { sourceKind: 'ticket', sourceRef: t.issueKey, detectedBy }, idemKey: ticketDetectKey(s, t) });
    }
  }
  return { found, pagesChecked: pages.length, ticketsChecked: stored.length };
}

/** The mismatches to detect, from one pass over the index. */
export async function findMismatches(detectedBy: 'sweep' | 'check_now'): Promise<DetectPayload[]> {
  return (await scan(detectedBy)).found.map((m) => m.payload);
}

async function runSweep(detectedBy: 'sweep' | 'check_now'): Promise<SweepStatus> {
  const { found, pagesChecked, ticketsChecked } = await scan(detectedBy);
  for (const m of found) await kit().enqueue(DETECT_JOB, m.payload, m.idemKey);
  const status: SweepStatus = { lastAt: platform().now().toISOString(), pagesChecked, ticketsChecked };
  await platform().kvs.set(KVS_KEY.sweepLast, status);
  console.info(`sweep: ${pagesChecked} pages and ${ticketsChecked} tickets checked; ${found.length} changes queued (${detectedBy})`);
  return status;
}

/** The scheduled trigger handler. */
export async function sweep(_event: unknown, _context: unknown): Promise<void> {
  if (!isM2Enabled()) return;
  await runSweep('sweep');
}

export async function getSweepStatus(): Promise<SweepStatus> {
  const raw = (await platform().kvs.get<unknown>(KVS_KEY.sweepLast)) ?? {};
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  return { lastAt: typeof r.lastAt === 'string' ? r.lastAt : null, pagesChecked: count(r.pagesChecked), ticketsChecked: count(r.ticketsChecked) };
}

export const sweepSteps: JobStep<Record<string, never>, SweepStatus>[] = [
  {
    name: 'sweep',
    async run(ctx) {
      if (!isM2Enabled()) return getSweepStatus();
      await ctx.progress('Checking pages and tickets for changes');
      return runSweep('check_now');
    },
  },
];

export function registerSweepJob(): void {
  kit().defineJob(SWEEP_JOB, sweepSteps);
}
