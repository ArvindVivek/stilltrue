// WP-06: suggestFix prompt (design 2.7).
import { CHANGED_TEXT_CHAR_CAP } from '../../config';
import { ANSWER_MAX_CHARS } from '../schemas';
import { ANSWER_TEXT_CHAR_CAP, DATA_RULE, capText, dataTag } from './shared';

export const FIX_SYSTEM = [
  // "Matches the new source text exactly" made the model return the source text itself, dropping every part of
  // the answer the change did not touch (cg26-build, Dec 4: "backed up daily, copied to a second region" vanished).
  'Rewrite the answer so it agrees with the new source text. Change only the parts the new text contradicts or no longer supports, and keep every other part of the answer as it was. Keep it short and in the same style.',
  'Do not add anything the new text does not say.',
  `Keep the answer under ${ANSWER_MAX_CHARS} characters.`,
  DATA_RULE,
].join('\n');

export function fixUser(oldAnswer: string, newSourceText: string): string {
  return [dataTag('answer', {}, capText(oldAnswer, ANSWER_TEXT_CHAR_CAP)), dataTag('source_new', {}, capText(newSourceText, CHANGED_TEXT_CHAR_CAP))].join('\n');
}
