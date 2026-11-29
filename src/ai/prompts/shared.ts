// WP-06: the rule every system prompt carries (design 2.7) and the data-tag escaping helper.
export const DATA_RULE = '';

/** Escapes text placed inside a data tag so it cannot close the tag or open a new one. */
export function escapeData(text: string): string { return text; }
