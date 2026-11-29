// WP-06: pickSources prompt (design 2.7). Exported strings so their hash goes into promptHash.
import type { Candidate } from '../../draft/lexical';
import { CANDIDATE_SNIPPET_CHARS, LEXICAL_TOP_K, MAX_TERMS, SOURCES_PER_QUESTION } from '../../config';
import { DATA_RULE, TITLE_CHAR_CAP, capText, dataTag, questionBlock, sourceAlias } from './shared';

export const PICK_SYSTEM = [
  'You help answer a security questionnaire. Pick the sources most likely to answer the question.',
  `Return up to ${SOURCES_PER_QUESTION} source ids from the candidate list, best first, written exactly as the id attribute shows them.`,
  'Prefer sources that state a fact over ones that only mention a word. If no candidate helps, return an empty list.',
  `Also return up to ${MAX_TERMS} short search terms (synonyms or related words, one to three words each) that would find better sources for this question.`,
  DATA_RULE,
].join('\n');

/** The candidates the model sees, in order: at most LEXICAL_TOP_K. The wrapper maps ids back from this list. */
export function pickCandidates(candidates: Candidate[]): Candidate[] {
  return candidates.slice(0, LEXICAL_TOP_K);
}

export function pickUser(question: string, candidates: Candidate[]): string {
  const lines = pickCandidates(candidates).map((c, i) =>
    dataTag('candidate', { id: sourceAlias(i), kind: c.ref.kind, title: capText(c.ref.title, TITLE_CHAR_CAP) }, capText(c.ref.text, CANDIDATE_SNIPPET_CHARS)),
  );
  return [questionBlock(question), '<candidates>', ...lines, '</candidates>'].join('\n');
}
