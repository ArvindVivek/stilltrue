// src/kitAdapter.ts with no fake installed is the vendored kit. limits() runs the kit's own cap
// reader over the kit's KVS and app-context fakes (src/kit/testing/).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appConfig, KitUserError } from '../../src/kit';
import { fakeApi, fakeKvs, installFakeClock, type FakeClock } from '../../src/kit/testing';
import { BRAND } from '../../src/brand';
import { PROOF_RUNS_PER_DAY, PROVISIONAL_DAILY_TOKENS } from '../../src/config';
import { kit, ownedBy, setKit } from '../../src/kitAdapter';
import { getUsage, limitReached } from '../../src/resolvers/setup';
import { installFakeKit } from '../fakes/kit';

vi.mock('@forge/kvs', async () => (await import('../../src/kit/testing/kvs')).kvsModule());
vi.mock('@forge/api', async () => (await import('../../src/kit/testing/api')).apiModule());

let clock: FakeClock;

beforeEach(() => {
  vi.stubEnv('LLM_PROVIDER', '');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('LLM_DAILY_TOKENS_PER_INSTALL', '');
  fakeKvs.reset();
  fakeApi.reset();
  clock = installFakeClock('2026-12-10T15:30:00.000Z');
  setKit(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  clock.restore();
  setKit(null);
});

describe('the default kit runtime', () => {
  it('sets the kit up at load with our daily tokens, two proof runs a day and the app name', () => {
    expect(appConfig()).toEqual({ dailyTokens: PROVISIONAL_DAILY_TOKENS, evalRerunsPerDay: PROOF_RUNS_PER_DAY, appName: BRAND.name });
    expect(PROVISIONAL_DAILY_TOKENS).toBe(1_300_000);
    expect(PROOF_RUNS_PER_DAY).toBe(2);
  });

  it('names the job owner only when there is a user', () => {
    expect(ownedBy('acc-1')).toEqual({ owner: 'acc-1' });
    expect(ownedBy(null)).toEqual({});
  });

  it('builds the kit\'s KitUserError, so a failed job shows its sentence', () => {
    const e = kit().userError('Pick a space first.');
    expect(e).toBeInstanceOf(KitUserError);
    expect(e.message).toBe('Pick a space first.');
  });

  it('setKit(null) puts the vendored kit back after a fake', () => {
    const before = kit();
    installFakeKit();
    expect(kit()).not.toBe(before);
    setKit(null);
    expect(kit()).toBe(before);
  });

  it('limits() reads this site\'s used plus reserved tokens and the daily cap from the kit', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real');
    fakeApi.installId = 'install-st';
    await fakeKvs.set('llm:install-st:2026-12-10', { usedTokens: 1_000, reservedTokens: 250, calls: 2 });
    expect(await kit().limits()).toEqual({ aiOn: true, usedTokens: 1_250, dailyLimit: 1_300_000, resetsAt: '2026-12-11T00:00:00.000Z' });
    expect(await getUsage()).toEqual({ tokensUsedToday: 1_250, tokensPerDay: 1_300_000, resetsAt: '2026-12-11T00:00:00.000Z' });
    expect(await limitReached()).toBe(false);
  });

  it('reports AI off with no Claude key, so nothing starts', async () => {
    expect((await kit().limits()).aiOn).toBe(false);
    expect(await limitReached()).toBe(false);
  });

  it('says the cap is reached once used tokens meet it (the env var still overrides init for the owner)', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real');
    vi.stubEnv('LLM_DAILY_TOKENS_PER_INSTALL', '500');
    await fakeKvs.set('llm:install-test-1:2026-12-10', { usedTokens: 500, reservedTokens: 0, calls: 1 });
    expect(await limitReached()).toBe(true);
  });
});
