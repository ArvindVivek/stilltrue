// WP-13: the follow-up task description in Atlassian Document Format (design 2.6).
import type { SectionChange, Verdict } from '../contracts';
import { notImplemented } from '../stub';

export type AdfNode = { type: string; [key: string]: unknown };
export interface AdfDoc { type: 'doc'; version: 1; content: AdfNode[]; }

export interface TaskAnswer {
  question: string;
  sentOn: string;
  answerSent: string;
  verdict: Verdict;
  reason: string;
  changes: SectionChange[];
  suggested: string | null;
}

export interface TaskBodyInput {
  reviewIssueKey: string;
  reviewUrl: string;
  customer: string;
  answers: TaskAnswer[];
}

export function buildTaskDescription(input: TaskBodyInput): AdfDoc { notImplemented('WP-13', input); }

/** ADF text nodes for the new text with words not in the old text marked bold. */
export function boldChangedWords(oldText: string, newText: string): AdfNode[] { notImplemented('WP-13', oldText, newText); }
