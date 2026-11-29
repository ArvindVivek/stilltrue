import { describe, expect, it } from 'vitest';
import { parseDelimited } from '../../src/import/csv';
import { BOM } from '../../src/import/paste';
import { exportFileName, formatExport, statusWord, type ExportLine } from '../../src/export/format';

const line = (over: Partial<ExportLine> = {}): ExportLine => ({
  ordinal: 1, question: 'Do you encrypt backups?', answer: 'Yes, with AES-256.', status: 'supported', sources: ['Encryption Policy › Backups', 'SEC-412'], ...over,
});

describe('statusWord', () => {
  it('uses the fixed status words', () => {
    expect(statusWord('supported')).toBe('Supported');
    expect(statusWord('policy_only')).toBe('Policy only');
    expect(statusWord('no_evidence')).toBe('No evidence');
  });
});

describe('formatExport', () => {
  it('CSV starts with a byte order mark, a header row and CRLF line ends', () => {
    const out = formatExport([line()], 'csv');
    expect(out.startsWith(BOM)).toBe(true);
    expect(out).toBe(`${BOM}#,Question,Answer,Status,Sources\r\n1,Do you encrypt backups?,"Yes, with AES-256.",Supported,Encryption Policy › Backups; SEC-412\r\n`);
  });

  it('TSV has no byte order mark and uses tabs', () => {
    const out = formatExport([line()], 'tsv');
    expect(out.startsWith(BOM)).toBe(false);
    expect(out).toBe('#\tQuestion\tAnswer\tStatus\tSources\r\n1\tDo you encrypt backups?\tYes, with AES-256.\tSupported\tEncryption Policy › Backups; SEC-412\r\n');
  });

  it('quotes cells with quotes, commas and line breaks (RFC 4180)', () => {
    const out = formatExport([line({ answer: 'He said "yes", then\nleft' })], 'csv');
    expect(out).toContain('"He said ""yes"", then\nleft"');
  });

  it('quotes TSV cells that hold a tab or a line break', () => {
    const rows = parseDelimited(formatExport([line({ answer: 'a\tb\nc' })], 'tsv'), '\t');
    expect(rows[1]![2]).toBe('a\tb\nc');
    expect(rows[1]).toHaveLength(5);
  });

  it('puts a leading quote on cells that a spreadsheet would run as a formula', () => {
    const rows = parseDelimited(
      formatExport([line({ question: '=HYPERLINK("x")', answer: '+1 call', sources: ['@home'] }), line({ ordinal: 2, answer: '-3', question: '\tx' })], 'csv'),
      ',',
    );
    expect(rows[1]!.slice(1, 3)).toEqual(['\'=HYPERLINK("x")', "'+1 call"]);
    expect(rows[1]![4]).toBe("'@home");
    expect(rows[2]![2]).toBe("'-3");
    expect(rows[2]![1]).toBe("'\tx");
    // A header cell and a number cell are untouched.
    expect(rows[0]![0]).toBe('#');
    expect(rows[1]![0]).toBe('1');
  });

  it('writes only the header for no lines', () => {
    expect(formatExport([], 'tsv')).toBe('#\tQuestion\tAnswer\tStatus\tSources\r\n');
  });

  it('writes an empty source list as an empty cell', () => {
    const rows = parseDelimited(formatExport([line({ sources: [], status: 'no_evidence', answer: '' })], 'csv'), ',');
    expect(rows[1]).toEqual(['1', 'Do you encrypt backups?', '', 'No evidence', '']);
  });
});

describe('exportFileName', () => {
  it('gives customer, review and date', () => {
    expect(exportFileName('Globex', '2026-12-01', 'csv')).toBe('Globex-security-review-2026-12-01.csv');
    expect(exportFileName('Globex', '2026-12-01', 'tsv')).toBe('Globex-security-review-2026-12-01.tsv');
  });

  it('keeps only plain safe characters', () => {
    expect(exportFileName('Acme / Co. "East"', '2026-12-01', 'csv')).toBe('Acme-Co-East-security-review-2026-12-01.csv');
    expect(exportFileName('../../etc/passwd', '2026-12-01', 'csv')).toBe('etc-passwd-security-review-2026-12-01.csv');
    expect(exportFileName('Müller & Söhne', '2026-12-01', 'csv')).toBe('Muller-Sohne-security-review-2026-12-01.csv');
  });

  it('falls back when nothing is left, shortens long names, and takes the date part of a timestamp', () => {
    expect(exportFileName('日本語', '2026-12-01', 'csv')).toBe('Customer-security-review-2026-12-01.csv');
    expect(exportFileName('x'.repeat(100), '2026-12-01T15:00:00.000Z', 'csv')).toBe(`${'x'.repeat(40)}-security-review-2026-12-01.csv`);
  });
});
