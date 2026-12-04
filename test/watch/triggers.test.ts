// WP-12: the Jira issue trigger. It parses defensively, ignores what it does not know, and only
// enqueues st.detect (keyed by source and version, so a repeat event runs once).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { DETECT_JOB, registerDetectJob } from '../../src/watch/detect';
import { onIssueUpdated, parseIssueEvent } from '../../src/watch/triggers';
import { installFakeKit, type FakeKit } from '../fakes/kit';
import { resetMemoryRepo } from '../fakes/memoryRepo';
import { installFakePlatform } from '../fakes/platform';
import { World } from './world';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

const issueEvent = (key: string, category: string, changelogId: unknown = '10001', field = 'status') => ({
  issue: { key, fields: { status: { name: 'x', statusCategory: { key: category } } } },
  changelog: { id: changelogId, items: [{ field, fromString: 'Done', toString: 'In Progress' }] },
});

describe('the manifest', () => {
  it('has no Confluence event trigger: it would run in the Confluence installation, whose database is empty', () => {
    const manifest = readFileSync(resolve(__dirname, '../../manifest.yml'), 'utf8');
    expect(manifest).not.toMatch(/^\s*-\s*avi:confluence:/m);
    expect(manifest).toMatch(/^\s*-\s*avi:jira:updated:issue$/m);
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

  it('a Done ticket that is reopened enqueues detect once, without calling the model', async () => {
    await onIssueUpdated(issueEvent('SEC-412', 'indeterminate'), {});
    await onIssueUpdated(issueEvent('SEC-412', 'indeterminate'), {});
    expect(queued()).toHaveLength(1);
    expect(queued()[0].payload).toEqual({ sourceKind: 'ticket', sourceRef: 'SEC-412', detectedBy: 'event' });
    expect(k.llmCalls).toHaveLength(0);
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
    await onIssueUpdated(issueEvent('SEC-412', 'indeterminate'), {});
    expect(queued()).toHaveLength(0);
  });
});
