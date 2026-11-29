// src/kitAdapter.ts with no fake installed is the vendored kit. limits() runs the kit's own cap
// reader over the kit's KVS and app-context fakes (test/fakes/kit/).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KitUserError } from '../../src/kit';
import { kit, setKit } from '../../src/kitAdapter';
import { getUsage, limitReached } from '../../src/resolvers/setup';
import { installFakeClock, type FakeClock } from '../fakes/kit/clock';
import { fakeKvs } from '../fakes/kit/kvs';
import { fakeApi } from '../fakes/kit/api';
import { installFakeKit } from '../fakes/kit';

vi.mock('@forge/kvs', async () => (await import('../fakes/kit/kvs')).kvsModule());
vi.mock('@forge/api', async () => (await import('../fakes/kit/api')).apiModule());

const ENV_KEYS = ['LLM_PROVIDER', 'ANTHROPIC_API_KEY', 'LLM_DAILY_TOKENS_PER_INSTALL'] as const;
let saved: Record<string, string | undefined> = {};
let clock: FakeClock;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  fakeKvs.reset();
  fakeApi.reset();
  clock = installFakeClock('2026-12-10T15:30:00.000Z');
  setKit(null);
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  clock.restore();
  setKit(null);
});

describe('the default kit runtime', () => {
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
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
    process.env.LLM_DAILY_TOKENS_PER_INSTALL = '1300000';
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

  it('says the cap is reached once used tokens meet it', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
    process.env.LLM_DAILY_TOKENS_PER_INSTALL = '500';
    await fakeKvs.set('llm:install-test-1:2026-12-10', { usedTokens: 500, reservedTokens: 0, calls: 1 });
    expect(await limitReached()).toBe(true);
  });
});
