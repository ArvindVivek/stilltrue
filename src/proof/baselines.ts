// WP-14: the two rule-only baselines the proof receipt compares against (design 4). Code only, no AI.
// "Flag any edit": every change to a cited page is flagged. "Cited sentence only": flagged only when
// the exact cited sentences changed, so exceptions added elsewhere on the page are missed.
import { notImplemented } from '../stub';

export interface ChangeCase {
  id: string;
  kind: 'in_section' | 'out_of_section' | 'cosmetic' | 'reopen';
  oldText: string;
  newText: string;
  citedText: string;
}

export function flagAny(cases: ChangeCase[]): { real: [number, number]; cosmetic: [number, number] } { notImplemented('WP-14', cases); }

export function citedOnly(cases: ChangeCase[]): { real: [number, number]; outOfSection: [number, number] } { notImplemented('WP-14', cases); }
