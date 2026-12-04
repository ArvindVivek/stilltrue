import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPlatform } from '../../src/platform';
import { setKit } from '../../src/kitAdapter';
import { installFakeKit } from '../fakes/kit';
import { KVS_KEY } from '../../src/config';
import { collect, erase, privacyAdapter } from '../../src/privacy/adapter';
import type { StoredSetup } from '../../src/resolvers/view';
import * as repo from '../../src/db/repo';
import { installFakePlatform, type FakePlatform } from '../fakes/platform';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

let fp: FakePlatform;

const SETUP: StoredSetup = {
  spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: 'DEAL',
  expertMap: [{ keyword: 'backups', accountId: 'acc-bob' }, { keyword: 'tls', accountId: 'acc-cy' }],
  savedAt: '2026-12-03T08:00:00.000Z',
};

async function seed(): Promise<void> {
  await repo.ensureReview({ id: 'r1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-12-01T10:00:00Z' });
  await repo.insertQuestions([
    { id: 'q1', reviewId: 'r1', ordinal: 1, text: 'Backups?', rawRow: null },
    { id: 'q2', reviewId: 'r1', ordinal: 2, text: 'TLS?', rawRow: null },
    { id: 'q3', reviewId: 'r1', ordinal: 3, text: 'MFA?', rawRow: null },
  ]);
  const answer = (id: string, questionId: string, approvedBy: string | null, approvedAt: string | null) => repo.upsertAnswer({
    id, questionId, draftText: null, finalText: 'Yes.', status: 'supported', approvedBy, approvedAt, origin: 'draft', expertTaskKey: null,
  });
  await answer('a1', 'q1', 'acc-amy', '2026-12-02T09:00:00Z');
  await answer('a2', 'q2', 'acc-amy', '2026-12-04T09:00:00Z');
  await answer('a3', 'q3', 'sample-data', '2026-12-04T09:00:00Z');
  fp.store.set(KVS_KEY.setup, structuredClone(SETUP));
}

beforeEach(async () => {
  resetMemoryRepo();
  fp = installFakePlatform();
  await seed();
});
afterEach(() => setPlatform(null));

describe('personal data adapter (kit C20)', () => {
  it('collect reports every stored account with its latest write, and leaves out sample-data', async () => {
    const refs = await collect();
    expect(refs).toEqual(expect.arrayContaining([
      { accountId: 'acc-amy', updatedAt: '2026-12-04T09:00:00.000Z' },
      { accountId: 'acc-bob', updatedAt: SETUP.savedAt },
      { accountId: 'acc-cy', updatedAt: SETUP.savedAt },
    ]));
    expect(refs.map((r) => r.accountId)).not.toContain('sample-data');
    expect(refs).toHaveLength(3);
  });

  it('collect gives an empty time for a Setup saved before savedAt existed (the kit then uses the run time)', async () => {
    const { savedAt: _drop, ...old } = SETUP;
    fp.store.set(KVS_KEY.setup, old);
    expect(await collect()).toContainEqual({ accountId: 'acc-bob', updatedAt: '' });
  });

  it('erase blanks who approved and drops the person from Who to ask, keeping everything else', async () => {
    await erase(['acc-amy', 'acc-bob']);
    const answers = memoryTables().answers;
    expect(answers.map((a) => a.approvedBy).sort()).toEqual([null, null, 'sample-data']);
    expect(answers.every((a) => a.status === 'supported')).toBe(true);
    const setup = fp.store.get(KVS_KEY.setup) as StoredSetup;
    expect(setup.expertMap).toEqual([{ keyword: 'tls', accountId: 'acc-cy' }]);
    expect(setup.spaces).toEqual(['NWSEC']);
    expect((await collect()).map((r) => r.accountId)).toEqual(['acc-cy']);
  });

  it('erase is idempotent and writes nothing when no one matches', async () => {
    await privacyAdapter.erase(['acc-bob']);
    const after = structuredClone(fp.store.get(KVS_KEY.setup));
    const set = vi.spyOn(fp.kvs, 'set');
    await privacyAdapter.erase(['acc-bob']);
    await privacyAdapter.erase([]);
    expect(set).not.toHaveBeenCalled();
    expect(fp.store.get(KVS_KEY.setup)).toEqual(after);
  });
});

describe('the weekly report wiring', () => {
  afterEach(() => setKit(null));

  it('index.personalData hands the kit this adapter', async () => {
    const k = installFakeKit();
    const { personalData } = await import('../../src/index');
    await personalData({}, {});
    expect(k.personalDataRuns).toEqual([privacyAdapter]);
  });

  it('the manifest runs it weekly under its own trigger key and asks for report:personal-data', () => {
    const manifest = readFileSync(resolve(__dirname, '../../manifest.yml'), 'utf8');
    expect(manifest).toMatch(/- key: privacy-report\b[^\n]*\n\s+function: privacy-report-fn\n\s+interval: week/);
    expect(manifest).toMatch(/- key: privacy-report-fn\n\s+handler: index\.personalData/);
    expect(manifest).toMatch(/^\s*- report:personal-data$/m);
  });
});
