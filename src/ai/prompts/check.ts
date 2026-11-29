// WP-06: check prompt (design 2.7).
import type { SourceRef } from '../../contracts';

export const CHECK_SYSTEM = '';

export function checkUser(claims: { id: string; text: string; citeIds: string[] }[], sources: SourceRef[]): string { return [claims.length, sources.length].join(''); }
