// Local eval runner with the real models (never part of the gate; tests never need a key).
//   tsx eval/run-local.ts spike   runs each of the five AI calls once on test/fixtures/llm/inputs.json
//                                 and prints tokens in/out and the estimated cost per call
//   tsx eval/run-local.ts draft   the draft gold set (needs WP-07 and WP-14)
//   tsx eval/run-local.ts all     every gold set (needs WP-07 and WP-14)
// It installs a direct Claude Messages API client as the kit's LLM provider through setKit, so the
// spike exercises the same wrappers (src/ai/calls.ts) the app uses. Structured output goes through
// output_config.format; there is no forced tool_choice, no assistant prefill and no thinking param.
// The API key is read from the hackathon kit's .env file; it is never printed and headers are never logged.
import { existsSync, readFileSync } from 'node:fs';
import { kit, setKit, type JsonSchema, type KitRuntime, type LlmRequest, type LlmResult, type LlmUsage } from '../src/kitAdapter';
import { checkClaims, draftAnswer, judgeChange, pickSources, suggestFix } from '../src/ai/calls';
import type { SourceRef } from '../src/contracts';
import type { Candidate } from '../src/draft/lexical';
import type { JudgeInput } from '../src/ai/calls';

const ENV_FILE = '/Users/arvind/Documents/Hackathons/hackathon-kit/.env';
const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const MODELS = { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' } as const;
/** USD per million tokens (in, out), prompts of 100K tokens or fewer. */
const PRICE = { 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10] } as const;
/** Design 2.7: low effort for the fast extraction-style calls, medium for judgeChange. */
const EFFORT = { fast: 'low', smart: 'medium' } as const;
/** A judgeChange call with thinking can take a while; anything slower is treated as a timeout. */
const TIMEOUT_MS = 90_000;

function readKey(): string | null {
  if (!existsSync(ENV_FILE)) return null;
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const v = m[1].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v) return v;
  }
  return null;
}

/**
 * Claude structured output rejects length and item limits (maxLength, minLength, maxItems, and
 * minItems above 1). They stay in our schemas and are enforced in code (src/ai/schemas.ts conforms).
 */
function toProviderSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'maxLength' || k === 'minLength' || k === 'maxItems') continue;
    if (k === 'minItems' && typeof v === 'number' && v > 1) continue;
    if (k === 'properties') out[k] = Object.fromEntries(Object.entries(v as Record<string, JsonSchema>).map(([p, s]) => [p, toProviderSchema(s)]));
    else if (k === 'items') out[k] = toProviderSchema(v as JsonSchema);
    else out[k] = v;
  }
  return out;
}

interface ApiResponse {
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  usage?: { input_tokens: number; output_tokens: number };
}

/** One record per call, for the spike table. */
const log: { job: string; model: string; usage: LlmUsage | null; stop: string; result: string }[] = [];

function claudeProvider(apiKey: string): ReturnType<KitRuntime['getLlm']> {
  return {
    async generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
      const model = MODELS[req.tier];
      const started = Date.now();
      const body = {
        model,
        max_tokens: req.maxOutputTokens,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
        output_config: { format: { type: 'json_schema', schema: toProviderSchema(req.schema) }, effort: EFFORT[req.tier] },
      };
      let res: Response;
      try {
        res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'x-api-key': apiKey, 'anthropic-version': API_VERSION, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        const reason = (err as Error).name === 'TimeoutError' ? 'timeout' : 'provider_error';
        log.push({ job: req.job, model, usage: null, stop: '-', result: reason });
        return { ok: false, reason };
      }
      if (!res.ok) {
        // The error body names the bad field; it never contains the key.
        console.error(`HTTP ${res.status} for ${req.job}: ${(await res.text()).slice(0, 1200)}`);
        log.push({ job: req.job, model, usage: null, stop: `http ${res.status}`, result: 'provider_error' });
        return { ok: false, reason: 'provider_error' };
      }
      const json = (await res.json()) as ApiResponse;
      const [inPrice, outPrice] = PRICE[model];
      const tokensIn = json.usage?.input_tokens ?? 0;
      const tokensOut = json.usage?.output_tokens ?? 0;
      const usage: LlmUsage = { provider: 'claude', model, tokensIn, tokensOut, costUsd: (tokensIn * inPrice + tokensOut * outPrice) / 1e6, cached: false, ms: Date.now() - started };
      const stop = json.stop_reason ?? '?';
      const fail = (reason: 'refused' | 'invalid_output'): LlmResult<T> => {
        log.push({ job: req.job, model, usage, stop, result: reason });
        return { ok: false, reason };
      };
      if (stop === 'refusal') return fail('refused');
      // max_tokens means the JSON was cut off (thinking counts toward max_tokens).
      if (stop === 'max_tokens') return fail('invalid_output');
      const text = json.content?.find((b) => b.type === 'text')?.text;
      if (text === undefined) return fail('invalid_output');
      try {
        const data = JSON.parse(text) as T;
        log.push({ job: req.job, model, usage, stop, result: 'ok' });
        return { ok: true, data, usage };
      } catch {
        return fail('invalid_output');
      }
    },
  };
}

interface Inputs {
  question: string;
  candidates: Candidate[];
  claims: { id: string; text: string; citeIds: string[] }[];
  judge: JudgeInput;
  fix: { oldAnswer: string; newSourceText: string };
}

async function spike(): Promise<void> {
  const i = JSON.parse(readFileSync(new URL('../test/fixtures/llm/inputs.json', import.meta.url), 'utf8')) as Inputs;
  const byId = new Map(i.candidates.map((c) => [c.ref.id, c.ref]));
  const sources = ['P:enc-backups', 'T:SEC-207', 'P:bcp-schedule'].map((id) => byId.get(id) as SourceRef);
  const results: [string, LlmResult<unknown>][] = [
    ['pickSources', await pickSources(i.question, i.candidates)],
    ['draft', await draftAnswer(i.question, sources)],
    ['check', await checkClaims(i.claims, sources)],
    ['judgeChange', await judgeChange(i.judge)],
    ['suggestFix', await suggestFix(i.fix.oldAnswer, i.fix.newSourceText)],
  ];
  console.log('\nAPI calls (a wrapper retries once on invalid output):');
  let total = 0;
  for (const l of log) {
    const u = l.usage;
    total += u?.costUsd ?? 0;
    console.log(`  ${l.job.padEnd(15)} ${l.model.padEnd(18)} in ${String(u?.tokensIn ?? '-').padStart(5)}  out ${String(u?.tokensOut ?? '-').padStart(5)}  $${(u?.costUsd ?? 0).toFixed(5)}  ${String(u?.ms ?? '-').padStart(6)} ms  stop=${l.stop}  ${l.result}`);
  }
  console.log(`  total estimated cost: $${total.toFixed(5)}\n`);
  console.log('Wrapper results:');
  for (const [name, r] of results) console.log(`  ${name}: ${JSON.stringify(r.ok ? r.data : { failed: r.reason })}`);
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'all';
  if (mode === 'draft' || mode === 'all') {
    console.log(`TODO: "${mode}" mode runs the gold sets through the draft pipeline and the change watch, which arrive with WP-07 and WP-14. Use "spike" for now.`);
    return;
  }
  if (mode !== 'spike') {
    console.log(`Unknown mode "${mode}". Use spike, draft or all.`);
    return;
  }
  const apiKey = readKey();
  if (!apiKey) {
    console.log('No API key found; skipping.');
    return;
  }
  setKit({ ...kit(), getLlm: () => claudeProvider(apiKey) });
  try {
    await spike();
  } finally {
    setKit(null);
  }
}

await main();
