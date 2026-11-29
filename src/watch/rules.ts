// WP-12: the rule upgrade in code (design 2.5 step 7). If the model says wording_only but the diff adds,
// removes or changes a number, a date, a percentage, or a limiting word, the verdict becomes needs_review.
import type { JudgeOut, SectionChange, Verdict } from '../contracts';
import { notImplemented } from '../stub';

export const LIMITING_WORDS = ['not', 'no', 'never', 'except', 'unless', 'only', 'excluding', 'until', 'before', 'after', 'without'] as const;
export const RULE_REASON = 'A number or a limiting word changed.';

/** True when old and new text differ in a number, date, percentage or limiting word (as a multiset). */
export function limitingChange(oldText: string | null, newText: string | null): boolean { notImplemented('WP-12', oldText, newText); }

export function applyRules(judge: JudgeOut, changes: SectionChange[]): { verdict: Verdict; reason: string; ruleUpgraded: boolean } { notImplemented('WP-12', judge, changes); }
