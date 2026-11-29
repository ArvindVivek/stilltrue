// WP-06: draft prompt (design 2.7).
import type { SourceRef } from '../../contracts';

export const DRAFT_SYSTEM = '';

export function draftUser(question: string, sources: SourceRef[]): string { return [question, sources.length].join(''); }
