// WP-12: the rule upgrade in code (design 2.5 step 7). If the model says wording_only but the diff adds,
// removes or changes a number, a date, a percentage, or a limiting word, the verdict becomes needs_review.
// The caller passes only the changes to the sections the answer cites (design 2.5 step 2: a cited section
// that cannot be re-found is a "removed" change), so an exception added in another section is left to the
// model, which sees every changed section; a rule over the whole page would flag every answer on it.
import type { JudgeOut, SectionChange, Verdict } from '../contracts';

export const LIMITING_WORDS = ['not', 'no', 'never', 'except', 'unless', 'only', 'excluding', 'until', 'before', 'after', 'without'] as const;
export const RULE_REASON = 'A number or a limiting word changed.';
/** A cited section that is gone is never Wording only (design 2.5 step 2). */
export const REMOVED_REASON = 'A section this answer cites was removed or could not be found.';

// A unit written right after a number belongs to it, so "90 days" -> "90 hours" is a change even though the
// number stayed. Bare unit words ("once a year") are not counted: they change in ordinary rewording.
const UNITS = [
  'percent', 'ms', 'milliseconds?', 'seconds?', 'secs?', 'minutes?', 'mins?', 'hours?', 'hrs?', 'days?', 'weeks?',
  'months?', 'years?', 'yrs?', 'kb', 'mb', 'gb', 'tb', 'bits?', 'bytes?',
].join('|');
const NUMBER = new RegExp(`\\d+(?:[.,:]\\d+)*(?:\\s*(?:%|(?:${UNITS})\\b))?`, 'g');
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// "May" is also a verb ("you may"), so month names count only next to a number ("May 2025", "3 May").
const MONTH_DATE = new RegExp(`(?:\\b(?:${MONTHS.join('|')})\\s+\\d)|(?:\\d\\s+(?:${MONTHS.join('|')})\\b)`, 'g');
const LIMITING = new RegExp(`\\b(?:${LIMITING_WORDS.join('|')})\\b`, 'g');

/** The number, date, percentage and limiting-word tokens of a text, lowercased. */
function tokens(text: string | null): string[] {
  const t = (text ?? '')
    .toLowerCase()
    .replace(/\bcannot\b/g, 'can not')
    .replace(/n['’]t\b/g, ' not');
  const numbers = (t.match(NUMBER) ?? []).map((n) => n.replace(/\s+/g, ' '));
  const months = (t.match(MONTH_DATE) ?? []).map((m) => (m.match(/[a-z]+/) ?? [''])[0]);
  return [...numbers, ...months, ...(t.match(LIMITING) ?? [])];
}

function counts(list: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

/** True when old and new text differ in a number, date, percentage or limiting word (as a multiset). */
export function limitingChange(oldText: string | null, newText: string | null): boolean {
  const a = counts(tokens(oldText));
  const b = counts(tokens(newText));
  if (a.size !== b.size) return true;
  for (const [k, n] of a) if (b.get(k) !== n) return true;
  return false;
}

/**
 * The verdict after the code rules. Only ever raises a verdict: a model's needs_review or no_longer_true
 * passes through, and wording_only becomes needs_review when a cited section was removed or a change
 * touched a number or limiting word.
 */
export function applyRules(judge: JudgeOut, changes: SectionChange[]): { verdict: Verdict; reason: string; ruleUpgraded: boolean } {
  if (judge.verdict !== 'wording_only') return { verdict: judge.verdict, reason: judge.reason, ruleUpgraded: false };
  if (changes.some((c) => c.kind === 'removed')) return { verdict: 'needs_review', reason: REMOVED_REASON, ruleUpgraded: true };
  if (changes.some((c) => limitingChange(c.oldText, c.newText))) return { verdict: 'needs_review', reason: RULE_REASON, ruleUpgraded: true };
  return { verdict: 'wording_only', reason: judge.reason, ruleUpgraded: false };
}
