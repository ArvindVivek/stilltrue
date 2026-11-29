// WP-12: the Forge event triggers. They parse defensively, ignore what they do not know, and only
// enqueue st.detect (keyed by source and version, so a repeat event runs once).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { DETECT_JOB, registerDetectJob } from '../../src/watch/detect';
import { onIssueUpdated, onPageUpdated, parseIssueEvent, parsePageEvent } from '../../src/watch/triggers';
import { installFakeKit, type FakeKit } from '../fakes/kit';
import { resetMemoryRepo } from '../fakes/memoryRepo';
import { installFakePlatform } from '../fakes/platform';
import { World } from './world';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

const pageEvent = (id: unknown, version: unknown) => ({ eventType: 'avi:confluence:updated:page', content: { id, type: 'page', version: { number: version } } });
const issueEvent = (key: string, category: string, changelogId: unknown = '10001', field = 'status') => ({
  issue: { key, fields: { status: { name: 'x', statusCategory: { key: category } } } },
  changelog: { id: changelogId, items: [{ field, fromString: 'Done', toString: 'In Progress' }] },
});

describe('parsePageEvent', () => {
  it('reads the page id and version', () => {
    expect(parsePageEvent(pageEvent('1001', 3))).toEqual({ pageId: '1001', version: 3 });
    expect(parsePageEvent(pageEvent(1001, '3'))).toEqual({ pageId: '1001', version: 3 });
  });

  it.each([
    ['null', null],
    ['a string', 'page'],
    ['no content', {}],
    ['a blog post', { content: { id: '1', type: 'blogpost', version: { number: 2 } } }],
    ['no version', { content: { id: '1' } }],
    ['version 0', pageEvent('1', 0)],
    ['a fractional version', pageEvent('1', 1.5)],
    ['a non-numeric id', pageEvent('abc', 2)],
    ['an array', [1, 2]],
  ])('returns null for %s', (_name, event) => {
    expect(parsePageEvent(event)).toBeNull();
  });
});

describe('parseIssueEvent', () => {
  it('flags a status change that leaves Done', () => {
    expect(parseIssueEvent(issueEvent('SEC-412', 'indeterminate'))).toEqual({ issueKey: 'SEC-412', leftDone: true });
    expect(parseIssueEvent(issueEvent('SEC-412', 'done'))).toEqual({ issueKey: 'SEC-412', leftDone: false });
  });

  it('treats an unknown new category as maybe left Done', () => {
    expect(parseIssueEvent({ issue: { key: 'SEC-1' }, changelog: { items: [{ fieldId: 'status' }] } })).toEqual({ issueKey: 'SEC-1', leftDone: true });
  });

  it.each([
    ['null', null],
    ['no issue key', { changelog: { items: [{ field: 'status' }] } }],
    ['a bad key', issueEvent('not a key', 'done')],
    ['no changelog', { issue: { key: 'SEC-1' } }],
    ['a summary change', issueEvent('SEC-1', 'done', '1', 'summary')],
    ['items not an array', { issue: { key: 'SEC-1' }, changelog: { items: 'status' } }],
  ])('returns null for %s', (_name, event) => {
    expect(parseIssueEvent(event)).toBeNull();
  });
});

describe('the handlers', () => {
  let k: FakeKit;
  let world: World;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.stubEnv('M2_ENABLED', 'true');
    resetMemoryRepo();
    const p = installFakePlatform();
    k = installFakeKit();
    registerDetectJob();
    world = new World();
    await world.load(p.now());
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    setPlatform(null);
    setKit(null);
  });

  const queued = () => [...k.jobs.values()].filter((j) => j.type === DETECT_JOB);

  it('a page edit enqueues one detect job, and a repeat event is deduped', async () => {
    const id = world.pageId('encryption');
    await onPageUpdated(pageEvent(id, 2), {});
    await onPageUpdated(pageEvent(id, 2), {});
    expect(queued()).toHaveLength(1);
    expect(queued()[0].payload).toEqual({ sourceKind: 'page', sourceRef: id, detectedBy: 'event' });
    expect(k.llmCalls).toHaveLength(0);
  });

  it('ignores a version the index already holds, and pages it never indexed', async () => {
    await onPageUpdated(pageEvent(world.pageId('encryption'), 1), {});
    await onPageUpdated(pageEvent('424242', 5), {});
    expect(queued()).toHaveLength(0);
  });

  it('logs and ignores an unknown page shape without throwing', async () => {
    await expect(onPageUpdated({ surprise: true }, {})).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    expect(queued()).toHaveLength(0);
  });

  it('a Done ticket that is reopened enqueues detect', async () => {
    await onIssueUpdated(issueEvent('SEC-412', 'indeterminate'), {});
    expect(queued()).toHaveLength(1);
    expect(queued()[0].payload).toEqual({ sourceKind: 'ticket', sourceRef: 'SEC-412', detectedBy: 'event' });
  });

  it('ignores a Done ticket moving to another Done status, and tickets it never indexed', async () => {
    await onIssueUpdated(issueEvent('SEC-412', 'done'), {});
    await onIssueUpdated(issueEvent('OPS-9', 'indeterminate'), {});
    expect(queued()).toHaveLength(0);
  });

  it('ignores non-status issue updates quietly, and warns on a missing key', async () => {
    await onIssueUpdated(issueEvent('SEC-412', 'done', '1', 'summary'), {});
    expect(warn).not.toHaveBeenCalled();
    await onIssueUpdated({ changelog: {} }, {});
    expect(warn).toHaveBeenCalledOnce();
    expect(queued()).toHaveLength(0);
  });

  it('does nothing when M2 is off', async () => {
    vi.stubEnv('M2_ENABLED', 'false');
    await onPageUpdated(pageEvent(world.pageId('encryption'), 2), {});
    await onIssueUpdated(issueEvent('SEC-412', 'indeterminate'), {});
    expect(queued()).toHaveLength(0);
  });
});
