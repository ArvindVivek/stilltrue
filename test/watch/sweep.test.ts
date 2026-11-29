// WP-12: the hourly sweep and Check now. They compare the index with live Confluence and Jira,
// enqueue st.detect per mismatch, store the last-sweep status, and never call the model.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_JOB, KVS_KEY } from '../../src/config';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { DETECT_JOB, registerDetectJob } from '../../src/watch/detect';
import { SWEEP_JOB, findMismatches, getSweepStatus, registerSweepJob, sweep } from '../../src/watch/sweep';
import { installFakeKit, type FakeKit } from '../fakes/kit';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { installFakePlatform, type FakePlatform } from '../fakes/platform';
import { World } from './world';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));
vi.mock('../../src/tasks/followup', () => ({ createFollowups: vi.fn(async () => ({})) }));

let p: FakePlatform;
let k: FakeKit;
let world: World;

beforeEach(async () => {
  vi.stubEnv('M2_ENABLED', 'true');
  resetMemoryRepo();
  p = installFakePlatform();
  k = installFakeKit();
  registerDetectJob();
  registerSweepJob();
  world = new World();
  world.routes(p);
  await world.load(p.now());
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  setPlatform(null);
  setKit(null);
});

const queued = () => [...k.jobs.values()].filter((j) => j.type === DETECT_JOB);

describe('findMismatches', () => {
  it('finds nothing when the index is current', async () => {
    expect(await findMismatches('sweep')).toEqual([]);
  });

  it('finds an edited page and a reopened ticket', async () => {
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    world.setTicketStatus('SEC-412', 'In Progress');
    expect(await findMismatches('sweep')).toEqual([
      { sourceKind: 'page', sourceRef: world.pageId('encryption'), detectedBy: 'sweep' },
      { sourceKind: 'ticket', sourceRef: 'SEC-412', detectedBy: 'sweep' },
    ]);
  });

  it('skips a page Confluence no longer returns', async () => {
    world.pages.delete('encryption');
    expect(await findMismatches('sweep')).toEqual([]);
  });
});

describe('sweep', () => {
  it('enqueues detect per mismatch, stores its status, and never calls the model', async () => {
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    world.setTicketStatus('SEC-412', 'In Progress');
    await sweep({}, {});
    expect(queued().map((j) => j.payload)).toEqual([
      { sourceKind: 'page', sourceRef: world.pageId('encryption'), detectedBy: 'sweep' },
      { sourceKind: 'ticket', sourceRef: 'SEC-412', detectedBy: 'sweep' },
    ]);
    expect(k.llmCalls).toHaveLength(0);
    expect(await getSweepStatus()).toEqual({ lastAt: p.now().toISOString(), pagesChecked: world.pages.size, ticketsChecked: world.tickets.size });
  });

  it('a second sweep before detect runs is deduped by the job key', async () => {
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    await sweep({}, {});
    await sweep({}, {});
    expect(queued()).toHaveLength(1);
  });

  it('event and sweep on the same change give 1 change event', async () => {
    k.replyAlways(AI_JOB.judgeChange, { data: { verdict: 'wording_only', reason: 'Same meaning.' } });
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    const v = world.pages.get('encryption')!.version;
    await k.enqueue(DETECT_JOB, { sourceKind: 'page', sourceRef: world.pageId('encryption'), detectedBy: 'event' }, `detect:${world.pageId('encryption')}:${v}`);
    await sweep({}, {});
    await k.drain();
    await sweep({}, {}); // the index is current now: nothing more to queue
    await k.drain();
    expect(queued()).toHaveLength(1);
    expect(memoryTables().changeEvents).toHaveLength(1);
    expect(memoryTables().changeEvents[0].detectedBy).toBe('event');
  });

  it('Check now runs as the st.sweep job', async () => {
    world.setTicketStatus('SEC-412', 'In Progress');
    const { jobId } = await k.enqueue(SWEEP_JOB, {}, 'check:1');
    const run = await k.run(jobId);
    expect(run.status.status).toBe('done');
    expect(queued().map((j) => j.payload)).toEqual([{ sourceKind: 'ticket', sourceRef: 'SEC-412', detectedBy: 'check_now' }]);
  });

  it('does nothing when M2 is off', async () => {
    vi.stubEnv('M2_ENABLED', 'false');
    world.editPage('encryption', 'data-at-rest', 'body', 'AES-256', 'AES-128');
    await sweep({}, {});
    expect(queued()).toHaveLength(0);
    expect(p.store.has(KVS_KEY.sweepLast)).toBe(false);
  });
});

describe('getSweepStatus', () => {
  it('defaults when nothing or a bad value is stored', async () => {
    const empty = { lastAt: null, pagesChecked: 0, ticketsChecked: 0 };
    expect(await getSweepStatus()).toEqual(empty);
    p.store.set(KVS_KEY.sweepLast, 'garbage');
    expect(await getSweepStatus()).toEqual(empty);
    p.store.set(KVS_KEY.sweepLast, { lastAt: 5, pagesChecked: -1, ticketsChecked: 'x' });
    expect(await getSweepStatus()).toEqual(empty);
  });
});
