// Loads the shared AI inputs and the recorded replies in test/fixtures/llm/<job>/<name>.json.
import { readFileSync } from 'node:fs';
import type { SourceRef } from '../../src/contracts';
import type { Candidate } from '../../src/draft/lexical';
import type { JudgeInput } from '../../src/ai/calls';
import type { LlmReply } from '../fakes/kit';

const DIR = new URL('../fixtures/llm/', import.meta.url);

export interface AiInputs {
  question: string;
  candidates: Candidate[];
  claims: { id: string; text: string; citeIds: string[] }[];
  /** Carries `customer` and `alsoSentTo` on purpose: the judge prompt must ignore them. */
  judge: JudgeInput & { customer: string; alsoSentTo: string[] };
  judgeCosmetic: JudgeInput;
  fix: { oldAnswer: string; newSourceText: string };
}

export function inputs(): AiInputs {
  return JSON.parse(readFileSync(new URL('inputs.json', DIR), 'utf8')) as AiInputs;
}

/** The draft and check calls see these sources, in this order: S1 Backups, S2 SEC-207, S3 Schedule. */
export function draftSources(i: AiInputs = inputs()): SourceRef[] {
  const byId = new Map(i.candidates.map((c) => [c.ref.id, c.ref]));
  return ['P:enc-backups', 'T:SEC-207', 'P:bcp-schedule'].map((id) => byId.get(id) as SourceRef);
}

export function recorded(job: string, name: string): LlmReply {
  return JSON.parse(readFileSync(new URL(`${job}/${name}.json`, DIR), 'utf8')) as LlmReply;
}
