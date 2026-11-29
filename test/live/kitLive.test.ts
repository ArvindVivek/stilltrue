// One live check of the vendored kit against the real Claude API: draftAnswer on the fast tier (Haiku)
// and judgeChange on the smart tier (Sonnet, inside a job step), through getLlm, caps and the kit's
// Claude adapter. Only @forge/api fetch is swapped for the global fetch; KVS and SQL are the kit fakes.
// Skipped unless ST_LIVE_CHECK=1, so the gate never needs a key. The key is read here from the
// hackathon kit .env and is never printed. Two calls cost well under $0.05.
//   ST_LIVE_CHECK=1 npx vitest run test/live
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/kvs', async () => (await import('../../src/kit/testing/kvs')).kvsModule());
vi.mock('@forge/sql', async () => (await import('../../src/kit/testing/sql')).sqlModule());
vi.mock('@forge/api', async () => (await import('../../src/kit/testing/api')).apiModule());
import { fakeApi } from '../../src/kit/testing';
// Kept deep import: the kit has no public way to run code inside a job step, and the smart tier refuses outside one.
import { runInJob } from '../../src/kit/internal/context';
import { kit, setKit } from '../../src/kitAdapter';
import { draftAnswer, judgeChange } from '../../src/ai/calls';
import { draftSources, inputs } from '../ai/fixtures';

const LIVE = process.env.ST_LIVE_CHECK === '1';
const ENV_FILE = '/Users/arvind/Documents/Hackathons/hackathon-kit/.env';

function readKey(): string {
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/.exec(line);
    const v = m?.[1].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v) return v;
  }
  throw new Error(`no ANTHROPIC_API_KEY in ${ENV_FILE}`);
}

const lines: string[] = [];
let key = '';

beforeAll(() => {
  if (!LIVE) return;
  key = readKey();
  setKit(null);
  fakeApi.reset();
  fakeApi.installId = 'install-live-check';
  fakeApi.fetchHandler = (url, init) => globalThis.fetch(url, init as RequestInit) as never;
  vi.stubEnv('LLM_PROVIDER', 'claude');
  vi.stubEnv('ANTHROPIC_API_KEY', key);
  for (const m of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** One summary line to stdout: never the key, never the prompt. */
function report(name: string, r: Awaited<ReturnType<typeof draftAnswer>> | Awaited<ReturnType<typeof judgeChange>>): void {
  const u = r.ok ? r.usage : null;
  const out = r.ok ? JSON.stringify(r.data).slice(0, 240) : r.reason;
  process.stdout.write(`LIVE ${name}: ok=${r.ok} model=${u?.model ?? '-'} in=${u?.tokensIn ?? 0} out=${u?.tokensOut ?? 0} usd=${u?.costUsd.toFixed(5) ?? '0'} ms=${u?.ms ?? 0} data=${out}\n`);
}

describe.skipIf(!LIVE)('live kit check (ST_LIVE_CHECK=1)', () => {
  const i = inputs();

  it('draftAnswer on Haiku through the real kit', async () => {
    const r = await draftAnswer(i.question, draftSources(i));
    report('draftAnswer', r);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.usage.model).toMatch(/^claude-haiku-5-5/);
  }, 120_000);

  it('judgeChange on Sonnet inside a job step', async () => {
    const r = await runInJob({ jobId: 'live-1', type: 'st.live', step: 0, attempt: 1 }, () => judgeChange(i.judge));
    report('judgeChange', r);
    expect(r.ok).toBe(true);
    if (r.ok) expect(['wording_only', 'needs_review', 'no_longer_true']).toContain(r.data.verdict);
  }, 120_000);

  it('counted the tokens and kept the key out of every log line', async () => {
    const limits = await kit().limits();
    process.stdout.write(`LIVE limits: usedTokens=${limits.usedTokens} dailyLimit=${limits.dailyLimit}\n`);
    expect(limits.usedTokens).toBeGreaterThan(0);
    expect(limits.dailyLimit).toBe(1_300_000); // from init({ dailyTokens }) in src/kitAdapter.ts, no env var
    expect(lines.join('\n')).not.toContain(key);
  });
});
