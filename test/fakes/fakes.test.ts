// The fakes stand in for the kit and Forge in every other test, so their job model is pinned here.
import { afterEach, describe, expect, it } from 'vitest';
import { generateJSON, kit, setKit } from '../../src/kitAdapter';
import { platform, setPlatform, todayIso } from '../../src/platform';
import { installFakeKit } from './kit';
import { installFakePlatform } from './platform';

afterEach(() => {
  setKit(null);
  setPlatform(null);
});

const req = { job: 'st.test', tier: 'fast' as const, system: 's', user: 'u', schema: {}, maxOutputTokens: 10 };

describe('FakeKit', () => {
  it('replays queued replies in order, then the default, then ai_off', async () => {
    const k = installFakeKit().reply('st.test', { data: { n: 1 } }).reply('st.test', { fail: 'timeout' });
    expect(await generateJSON(req)).toMatchObject({ ok: true, data: { n: 1 } });
    expect(await generateJSON(req)).toEqual({ ok: false, reason: 'timeout' });
    expect(await generateJSON(req)).toEqual({ ok: false, reason: 'ai_off' });
    k.replyAlways('st.test', { data: { n: 2 } });
    expect(await generateJSON(req)).toMatchObject({ ok: true, data: { n: 2 } });
    expect(k.llmCalls).toHaveLength(4);
  });

  it('runs steps in order, passes state, and dedupes by idempotency key', async () => {
    const k = installFakeKit();
    k.defineJob<{ add: number }, number>('st.sum', [
      { name: 'a', run: async (c) => (c.state ?? 0) + c.payload.add },
      { name: 'b', run: async (c) => (c.state ?? 0) * 10 },
    ]);
    const { jobId } = await kit().enqueue('st.sum', { add: 4 }, 'x');
    expect((await kit().enqueue('st.sum', { add: 9 }, 'x')).jobId).toBe(jobId);
    const r = await k.run(jobId);
    expect(r.status).toMatchObject({ status: 'done', step: 2, total: 2 });
    expect(r.state).toBe(40);
  });

  it('retries a throwing step twice, then fails; a user error fails at once with its message', async () => {
    const k = installFakeKit();
    let attempts = 0;
    k.defineJob('st.flaky', [{ name: 'a', run: async () => { attempts++; if (attempts < 3) throw new Error('boom'); return 1; } }]);
    k.defineJob('st.user', [{ name: 'a', run: async () => { throw kit().userError('Pick a space first.'); } }]);
    k.defineJob('st.dead', [{ name: 'a', run: async () => { throw new Error('boom'); } }]);
    expect((await k.run((await kit().enqueue('st.flaky', {}, '1')).jobId)).status.status).toBe('done');
    expect(attempts).toBe(3);
    expect((await k.run((await kit().enqueue('st.user', {}, '1')).jobId)).status).toMatchObject({ status: 'failed', message: 'Pick a space first.' });
    expect((await k.run((await kit().enqueue('st.dead', {}, '1')).jobId)).status.status).toBe('failed');
  });

  it('allows two eval runs of a set per day', async () => {
    const k = installFakeKit();
    for (let i = 0; i < 2; i++) {
      expect(await k.canRerun('set')).toBe(true);
      await k.runEval('set', [{ input: 1, label: 1 }], async (x) => x, () => ({ acc: 1 }));
    }
    expect(await k.canRerun('set')).toBe(false);
    expect((await k.lastEval('set'))?.metrics).toEqual({ acc: 1 });
  });
});

describe('FakePlatform', () => {
  it('serves scripted routes, logs calls, and fixes the clock', async () => {
    const p = installFakePlatform();
    p.route('confluence', { match: '/wiki/api/v2/pages/1', reply: { id: '1' } });
    const res = await platform().confluence('/wiki/api/v2/pages/1?body-format=storage');
    expect(await res.json()).toEqual({ id: '1' });
    expect((await platform().jira('/rest/api/3/issue/X-1')).status).toBe(404);
    expect(p.calls.map((c) => c.product)).toEqual(['confluence', 'jira']);
    expect(todayIso()).toBe('2026-12-10');
    await platform().kvs.set('k', { a: 1 });
    expect(await platform().kvs.get('k')).toEqual({ a: 1 });
  });
});
