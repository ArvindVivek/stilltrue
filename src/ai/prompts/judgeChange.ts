// WP-06: judgeChange prompt (design 2.7). It has no customer field, and must never get one
// (design 2.9; pinned by a unit test). judgeUser reads only the JudgeInput fields named below, so an
// object carrying extra fields (a customer name, a deal) still cannot leak them into the prompt.
import type { JudgeInput } from '../calls';
import { CHANGED_TEXT_CHAR_CAP } from '../../config';
import { JUDGE_REASON_MAX_CHARS } from '../schemas';
import { ANSWER_TEXT_CHAR_CAP, CLAIM_TEXT_CHAR_CAP, DATA_RULE, TITLE_CHAR_CAP, capText, dataTag, escapeAttr } from './shared';

export const JUDGE_SYSTEM = [
  'A company told a customer the answer below. Since then, the policy page or ticket it relied on changed.',
  'Decide if the answer may no longer be true.',
  '- wording_only: the meaning of what the answer relies on did not change (typos, formatting, reordering, rewording with the same meaning).',
  '- needs_review: the change might affect the answer, or you are not sure.',
  '- no_longer_true: the new text contradicts the answer.',
  'Consider every changed section, not only the cited one: an exception added elsewhere on the page can change the answer.',
  'A changed number, date, time limit, scope, or limiting word (all, only, never, except, unless, must, may) is never wording_only.',
  'When in doubt, choose needs_review. A person reviews every result; you never clear a change on their behalf.',
  `Give a reason in one or two plain sentences (under ${JUDGE_REASON_MAX_CHARS} characters) that names what changed.`,
  DATA_RULE,
].join('\n');

/** Shown when some changed sections did not fit under CHANGED_TEXT_CHAR_CAP. */
export const CHANGES_LEFT_OUT_NOTE = 'more changed sections were left out to keep this short. Because you cannot see them, do not choose wording_only.';

/** Renders the changes, spending at most CHANGED_TEXT_CHAR_CAP characters of old and new text in total. */
function changesBlock(changes: JudgeInput['changes']): string {
  let budget = CHANGED_TEXT_CHAR_CAP;
  let leftOut = 0;
  const lines: string[] = [];
  const spend = (text: string): string => {
    const cut = capText(text, budget);
    budget -= Math.min(text.length, budget);
    return cut;
  };
  for (const c of changes) {
    if (budget <= 0) {
      leftOut++;
      continue;
    }
    const parts: string[] = [`<change section="${escapeAttr(capText(c.section, TITLE_CHAR_CAP))}" kind="${escapeAttr(c.kind)}">`];
    if (c.oldText !== null) parts.push(dataTag('old', {}, spend(c.oldText)));
    if (c.newText !== null) parts.push(dataTag('new', {}, spend(c.newText)));
    parts.push('</change>');
    lines.push(parts.join('\n'));
  }
  if (leftOut > 0) lines.push(`<note>${leftOut} ${CHANGES_LEFT_OUT_NOTE}</note>`);
  return ['<changes>', ...lines, '</changes>'].join('\n');
}

export function judgeUser(input: JudgeInput): string {
  const { sentOn, answerTextSent, claims, citedBefore, changes } = input;
  return [
    dataTag('answer', { sent: sentOn }, capText(answerTextSent, ANSWER_TEXT_CHAR_CAP)),
    '<claims>',
    ...claims.map((c) => dataTag('claim', {}, capText(c, CLAIM_TEXT_CHAR_CAP))),
    '</claims>',
    '<cited_before>',
    ...citedBefore.map((q) => dataTag('quote', {}, capText(q, ANSWER_TEXT_CHAR_CAP))),
    '</cited_before>',
    changesBlock(changes),
  ].join('\n');
}
