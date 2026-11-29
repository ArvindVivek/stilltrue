// WP-06: draft prompt (design 2.7).
import type { SourceRef } from '../../contracts';
import { ANSWER_MAX_CHARS, MAX_CLAIMS } from '../schemas';
import { DATA_RULE, capSources, questionBlock, sourceBlock } from './shared';

export const DRAFT_SYSTEM = [
  'Write a short answer to a security questionnaire question for a customer, using ONLY the sources given.',
  `Keep the answer under ${ANSWER_MAX_CHARS} characters, in plain sentences a customer can read.`,
  `Split your answer into claims (at most ${MAX_CLAIMS}). Each claim must cite one or more source ids that directly state it, written exactly as the id attribute of the <source> tag shows them.`,
  'If the sources do not answer the question, set abstain to true and leave the answer empty and the claims empty.',
  'Do not add numbers, dates, standards or product names that are not in the sources.',
  'Kinds: "policy" sources say what should happen; "done_work" sources are finished Jira work showing it happened.',
  DATA_RULE,
].join('\n');

export function draftUser(question: string, sources: SourceRef[]): string {
  return [questionBlock(question), ...capSources(sources).map(sourceBlock)].join('\n');
}
