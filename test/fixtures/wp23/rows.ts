// Test inputs for screen G: a pasted Google Sheets block and the index content the job searches.
import type { Section, Ticket } from '../../../src/contracts';

/** A TSV block like Google Sheets copies it: a header, then N rows with customer and date. Answers contain commas. */
export function sheetsBlock(n: number, customer = 'Globex', date = '11/20/2026'): string {
  const lines = ['Question\tAnswer\tCustomer\tDate sent'];
  for (let i = 1; i <= n; i += 1) {
    lines.push(`Question ${i}: how do you handle topic ${i}?\tAnswer ${i}, with a comma.\t${customer}\t${date}`);
  }
  return `${lines.join('\n')}\n`;
}

const T0 = '2026-12-01T10:00:00.000Z';

export const SECTIONS: Section[] = [
  { id: 'sec-backups', pageId: 'p-enc', pageTitle: 'Encryption Policy', spaceKey: 'SEC', pageVersion: 7, anchor: 'backups', heading: 'Backups',
    text: 'Backups are encrypted with AES-256 and copied nightly to a second region.', hash: 'b'.repeat(64) },
  { id: 'sec-mfa', pageId: 'p-acc', pageTitle: 'Access Control', spaceKey: 'SEC', pageVersion: 3, anchor: 'mfa', heading: 'Multi-factor authentication',
    text: 'All staff must use multi-factor authentication for every production system.', hash: 'c'.repeat(64) },
];

export const TICKETS: Ticket[] = [
  { issueKey: 'SEC-118', summary: 'Rotate backup encryption keys', text: 'Rotate backup encryption keys every 90 days. Done.', status: 'Done', statusCategory: 'done', resolvedAt: T0 },
  { issueKey: 'SEC-300', summary: 'Evaluate backup vendor', text: 'Evaluate backup vendor. Still open.', status: 'In Progress', statusCategory: 'indeterminate', resolvedAt: null },
];

export const INDEXED_AT = T0;
