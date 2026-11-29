// WP-07: the expert to name on a "No evidence" row (design 2.4 draft step 5). Name lookup only:
// no Jira task is created (cut 2026-11-28).

export interface ExpertMapEntry {
  keyword: string;
  accountId: string;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A whole-word, any-case pattern for a keyword; inner spaces match any run of whitespace. */
function keywordPattern(keyword: string): RegExp | null {
  const words = keyword.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  // Letters and digits in any script count as word characters, so "mfa" does not match inside "mfas".
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.map(escapeRegExp).join('\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
}

/** The first map entry whose keyword appears in the question (whole word, any case), else the project lead. */
export function expertFor(question: string, expertMap: ExpertMapEntry[], projectLeadAccountId: string | null): string | null {
  for (const entry of expertMap) {
    const accountId = entry.accountId.trim();
    if (!accountId) continue;
    const pattern = keywordPattern(entry.keyword);
    if (pattern && pattern.test(question)) return accountId;
  }
  const lead = projectLeadAccountId?.trim();
  return lead ? lead : null;
}
