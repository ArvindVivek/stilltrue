// Plain-English copy for the hero screens (design section 1 copy rules): every number is a computed
// sentence, times are "8 minutes after the edit", money is dollars. Pure functions so tests pin the words.
import type { AlertCard, DetectedBy, ProofView } from '../../../../src/contracts';
import { plural } from '../shared/format';

/** "Dec 10, 2026, 3:00 PM" in the viewer's zone. */
export function dateTimeText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** "A", "A and B", "A, B, and C". */
export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** "8 minutes after the edit", "less than a minute after the edit", "3 hours after the edit". */
export function afterEditText(delayMs: number): string {
  if (delayMs < 60000) return 'less than a minute after the edit';
  const mins = Math.round(delayMs / 60000);
  if (mins < 120) return `${plural(mins, 'minute', 'minutes')} after the edit`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${plural(hours, 'hour', 'hours')} after the edit`;
  return `${plural(Math.round(hours / 24), 'day', 'days')} after the edit`;
}

/** Who found the change, in words. The source kind is known on the Changes tab, not on the panel alert. */
export function detectedByText(by: DetectedBy, sourceKind?: 'page' | 'ticket'): string {
  switch (by) {
    case 'event':
      return sourceKind === 'ticket' ? 'the ticket update event' : sourceKind === 'page' ? 'the page edit event' : 'the edit event';
    case 'sweep':
      return 'the hourly check';
    case 'check_now':
      return 'Check now';
    case 'proof':
      return 'the proof run';
  }
}

/** "Found by the page edit event, 8 minutes after the edit." */
export function foundText(by: DetectedBy, delayMs: number, sourceKind?: 'page' | 'ticket'): string {
  return `Found by ${detectedByText(by, sourceKind)}, ${afterEditText(delayMs)}.`;
}

/** Sum of sent answers across every affected review of one alert. */
export function alertAnswerCount(alert: AlertCard): number {
  return alert.affected.reduce((n, a) => n + a.count, 0);
}

/** "Encryption Policy changed. 2 sent answers may no longer be true." */
export function alertHeadline(alert: AlertCard): string {
  return `${alert.sourceTitle} changed. ${plural(alertAnswerCount(alert), 'sent answer', 'sent answers')} may no longer be true.`;
}

/** "Sent to Globex (review open) and Initech (3 answers, review done)." */
export function alertCustomersLine(alert: AlertCard): string {
  const parts = alert.affected.map((a) => {
    const review = a.reviewDone ? 'review done' : 'review open';
    return `${a.customer} (${a.count > 1 ? `${a.count} answers, ` : ''}${review})`;
  });
  return `Sent to ${joinAnd(parts)}.`;
}

/** "$0.63". */
export function dollars(cents: number): string {
  return `$${(Math.max(0, cents) / 100).toFixed(2)}`;
}

/** Measured durations on the proof receipt: "2 min 10 s", "40 s", "1 h 5 min". */
export function durationText(ms: number): string {
  const totalSec = Math.round(Math.max(0, ms) / 1000);
  if (totalSec < 60) return `${totalSec} s`;
  const mins = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (mins < 60) return sec === 0 ? `${mins} min` : `${mins} min ${sec} s`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hours} h` : `${hours} h ${rem} min`;
}

export function ofText(pair: [number, number]): string {
  return `${pair[0]} of ${pair[1]}`;
}

/** The counts at the top of the receipt, each a plain sentence. */
export function proofCountSentences(c: ProofView['counts']): string[] {
  return [
    `${ofText(c.claimsSupported)} claims were backed by a correct source.`,
    `${ofText(c.abstains)} questions with no evidence were correctly answered No evidence.`,
    `${ofText(c.cosmeticCleared)} cosmetic edits were cleared as Wording only.`,
    `Flagged ${ofText(c.realFlagged)} real changes, including ${ofText(c.outOfSection)} edits elsewhere on the cited page.`,
    `Flagged ${ofText(c.reopens)} finished tickets that were reopened.`,
  ];
}

/** The rule-based baselines (no AI), on the same change set. */
export function baselineSentences(b: ProofView['baselines']): { intro: string; lines: string[] } {
  const total = b.flagAny.real[1] + b.flagAny.cosmetic[1];
  return {
    intro: `Compared with simpler checks (plain rules, no AI, on the same ${plural(total, 'change', 'changes')}):`,
    lines: [
      `Flag any edit: flagged ${ofText(b.flagAny.real)} real changes, but also flagged ${ofText(b.flagAny.cosmetic)} cosmetic edits.`,
      `Watch just the cited sentence: flagged ${ofText(b.citedOnly.real)} real changes and caught ${ofText(b.citedOnly.outOfSection)} edits elsewhere on the page.`,
    ],
  };
}

const DELAY_LABEL: Record<DetectedBy, string> = {
  event: 'edit events', sweep: 'the hourly check', check_now: 'Check now', proof: 'the proof run',
};

/** "Time to flag a real change (edit events): median 2 min 10 s, worst 3 min 40 s, over 12 changes." */
export function delaySentences(delay: ProofView['delay']): string[] {
  return delay
    .filter((d) => d.n > 0)
    .map((d) => `Time to flag a real change (${DELAY_LABEL[d.by]}): median ${durationText(d.medianMs)}, worst ${durationText(d.worstMs)}, over ${plural(d.n, 'change', 'changes')}.`);
}

export function draftTimeSentence(msPerQuestion: number): string {
  return `Draft time, before human review: ${(Math.max(0, msPerQuestion) / 1000).toFixed(1)} s per question.`;
}

/** Proof-run limits (design screen E). The cap line says what the kit's SampleLimitReached says, for this screen. */
export const PROOF_DAILY_REFUSED = "You've used today's 2 runs. Try again tomorrow.";
export const PROOF_CAP_REFUSED = "Today's AI limit for this site is used up. It resets at midnight UTC.";
