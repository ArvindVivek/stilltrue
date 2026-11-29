// Plain-English formatting helpers shared by the panel and the app page (design copy rules: every number
// is a computed sentence, US English).
import type { AnswerStatus } from '../../../../src/contracts';

/** "Dec 2, 2026". A date-only ISO string is read as UTC so it never slips a day; a timestamp uses the viewer's zone. */
export function formatDate(iso: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', ...(dateOnly ? { timeZone: 'UTC' } : {}) });
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * "31 supported · 5 policy only · 4 no evidence" (the fixed status words, lower-cased in a sentence).
 * A status with no answers is left out ("9 supported · 1 policy only"), so the line never prints a zero.
 * With no answers at all it keeps all three, so it is never empty; the callers show a word instead in that case.
 */
export function countsLine(counts: Record<AnswerStatus, number>): string {
  const all = [`${counts.supported} supported`, `${counts.policy_only} policy only`, `${counts.no_evidence} no evidence`];
  const some = all.filter((part) => !part.startsWith('0 '));
  return (some.length > 0 ? some : all).join(' · ');
}

/** "2 min ago", "3 hours ago", "5 days ago". `now` is a parameter so tests stay deterministic. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return plural(hours, 'hour', 'hours') + ' ago';
  return plural(Math.round(hours / 24), 'day', 'days') + ' ago';
}

/** Saves text as a file in the browser. Swappable so tests do not need object URLs. */
export type FileSaver = (fileName: string, content: string, mime: string) => void;

const browserSaver: FileSaver = (fileName, content, mime) => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

let saver: FileSaver = browserSaver;
export function setFileSaver(s: FileSaver | null): void {
  saver = s ?? browserSaver;
}
export function saveFile(fileName: string, content: string, mime: string): void {
  saver(fileName, content, mime);
}
