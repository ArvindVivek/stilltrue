// WP-06: suggestFix prompt (design 2.7).
export const FIX_SYSTEM = '';

export function fixUser(oldAnswer: string, newSourceText: string): string { return oldAnswer + newSourceText; }
