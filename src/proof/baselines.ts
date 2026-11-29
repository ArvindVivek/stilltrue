// WP-14: the two rule-only baselines the proof receipt compares against (design 4). Code only, no AI.
// "Flag any edit": every change to a cited page is flagged. "Cited sentence only": flagged only when
// the exact cited sentences changed, so exceptions added elsewhere on the page are missed.
// This file also holds the change set itself (seed/changes.json) and the in-memory page edit both the
// baselines and the proof run apply, so the two always see the same 24 cases.
import { slugify } from '../index/hash';
import type { SeedContent, SeedPage } from '../seed/seeder';
import changesJson from '../../seed/changes.json';

export interface ChangeCase {
  id: string;
  kind: 'in_section' | 'out_of_section' | 'cosmetic' | 'reopen';
  oldText: string;
  newText: string;
  citedText: string;
}

/** One scripted change from seed/changes.json (its `about` field explains every field). */
export interface SeedChange {
  id: string;
  group: 'in_section' | 'out_of_section' | 'cosmetic' | 'ticket_reopen';
  kind: string;
  target: { type: 'page'; pageKey: string; anchor: string; field: 'body' | 'heading' } | { type: 'ticket'; ticketKey: string };
  edit: { oldText: string; newText: string } | { fromStatus: string; toStatus: string };
  affectedQuestionIds: string[];
  /** "review key:question id" of the sent answers that should end up Needs review or No longer true. */
  flagsSentAnswers: string[];
  expected: { verdict: string; eventExpected: boolean; ruleTriggers: boolean };
}

export function seedChanges(): SeedChange[] {
  return (changesJson as { changes: SeedChange[] }).changes;
}

export const caseKind = (c: SeedChange): ChangeCase['kind'] => (c.group === 'ticket_reopen' ? 'reopen' : c.group);

/** A copy of the page with the case's edit applied to one section's body or heading. Throws on a seed typo. */
export function editedPage(page: SeedPage, change: SeedChange): SeedPage {
  const { target, edit } = change;
  if (target.type !== 'page' || !('oldText' in edit)) throw new Error(`proof: ${change.id} is not a page edit`);
  const at = page.sections.findIndex((s) => slugify(s.heading) === target.anchor);
  const old = at < 0 ? undefined : page.sections[at][target.field];
  if (old === undefined || !old.includes(edit.oldText)) throw new Error(`proof: ${change.id} does not match ${page.key}#${target.anchor}`);
  const sections = page.sections.map((s, i) => (i === at ? { ...s, [target.field]: old.replace(edit.oldText, edit.newText) } : s));
  return { ...page, sections };
}

/** The page as a reader sees it, before any normalizing: an edit of a single space still shows here. */
const rawSection = (s: SeedPage['sections'][number]): string => `${s.heading}\n${s.body}`;
const rawPage = (page: SeedPage): string => page.sections.map(rawSection).join('\n');

/**
 * The 24 seed changes as baseline cases. A page case compares the raw page text before and after the
 * edit; its cited text is every section of that page that some sent answer cites. A reopen compares the
 * ticket status, and the cited text is the status the answer relied on.
 */
export function changeCases(content: SeedContent, changes: SeedChange[] = seedChanges()): ChangeCase[] {
  const cites = content.reviews.flatMap((r) => r.answers.flatMap((a) => a.cites));
  return changes.map((c): ChangeCase => {
    const kind = caseKind(c);
    if (c.target.type === 'ticket' || !('oldText' in c.edit)) {
      const e = c.edit as { fromStatus: string; toStatus: string };
      return { id: c.id, kind, oldText: e.fromStatus, newText: e.toStatus, citedText: e.fromStatus };
    }
    const { pageKey } = c.target;
    const page = content.pages.find((p) => p.key === pageKey);
    if (!page) throw new Error(`proof: ${c.id} names an unknown page ${pageKey}`);
    const cited = page.sections.filter((s) => cites.includes(`page:${pageKey}#${slugify(s.heading)}`));
    return { id: c.id, kind, oldText: rawPage(page), newText: rawPage(editedPage(page, c)), citedText: cited.map(rawSection).join('\n') };
  });
}

const isReal = (c: ChangeCase): boolean => c.kind !== 'cosmetic';
const count = (cases: ChangeCase[], flagged: (c: ChangeCase) => boolean): [number, number] => [cases.filter(flagged).length, cases.length];

/** Flags every case where the source changed at all. */
export function flagAny(cases: ChangeCase[]): { real: [number, number]; cosmetic: [number, number] } {
  const changed = (c: ChangeCase): boolean => c.oldText !== c.newText;
  return { real: count(cases.filter(isReal), changed), cosmetic: count(cases.filter((c) => !isReal(c)), changed) };
}

/** Flags a case only when a line of the cited text is no longer in the new text, word for word. */
export function citedOnly(cases: ChangeCase[]): { real: [number, number]; outOfSection: [number, number] } {
  const citedChanged = (c: ChangeCase): boolean => c.citedText.split('\n').some((line) => line.trim() !== '' && !c.newText.includes(line));
  return { real: count(cases.filter(isReal), citedChanged), outOfSection: count(cases.filter((c) => c.kind === 'out_of_section'), citedChanged) };
}
