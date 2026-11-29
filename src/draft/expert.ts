// WP-07: the expert to name on a "No evidence" row (design 2.4 draft step 5). Name lookup only:
// no Jira task is created (cut 2026-11-28).
import { notImplemented } from '../stub';

export interface ExpertMapEntry {
  keyword: string;
  accountId: string;
}

/** The first map entry whose keyword appears in the question (whole word, any case), else the project lead. */
export function expertFor(question: string, expertMap: ExpertMapEntry[], projectLeadAccountId: string | null): string | null { notImplemented('WP-07', question, expertMap, projectLeadAccountId); }
