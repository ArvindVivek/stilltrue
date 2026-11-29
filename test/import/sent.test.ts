import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_RECORD_ROWS } from '../../src/config';
import { MAX_ANSWER_CHARS, parseRecorded, parseSentDate, rowProblem } from '../../src/import/sent';
import { sheetsBlock } from '../fixtures/wp23/rows';

const row = (o: Partial<Parameters<typeof rowProblem>[0]> = {}) => ({
  ordinal: 4, question: 'Do you encrypt backups?', answer: 'Yes.', customer: 'Globex', sentOn: '2026-11-20', ...o,
});

describe('parseSentDate', () => {
  it.each([
    ['2026-11-20', '2026-11-20'],
    ['2026/11/20', '2026-11-20'],
    ['11/20/2026', '2026-11-20'],
    ['11-20-26', '2026-11-20'],
    ['Nov 20 2026', '2026-11-20'],
    ['Nov 20, 2026', '2026-11-20'],
    ['November 20th, 2026', '2026-11-20'],
    ['Fri, Nov 20, 2026', '2026-11-20'],
    ['20 Nov 2026', '2026-11-20'],
    ['20th of November 2026', '2026-11-20'],
    ['2026-11-20T10:30:00Z', '2026-11-20'],
    ['  Sept 3 2026 ', '2026-09-03'],
  ])('reads %s', (input, expected) => {
    expect(parseSentDate(input)).toBe(expected);
  });

  it('reads an ambiguous day and month as US month/day', () => {
    expect(parseSentDate('03/04/2026')).toBe('2026-03-04');
    expect(parseSentDate('11/12/2026')).toBe('2026-11-12');
  });

  it('reads a first number above 12 as the day', () => {
    expect(parseSentDate('20/11/2026')).toBe('2026-11-20');
  });

  it.each(['', 'soon', '2026-02-30', '13/45/2026', 'Foo 20 2026', 'Nov 31 2026', '99'])('rejects %j', (input) => {
    expect(parseSentDate(input)).toBeNull();
  });
});

describe('rowProblem', () => {
  it('says which row has no answer, in plain words', () => {
    expect(rowProblem(row({ answer: '   ' }))).toBe('Row 4 has no answer');
  });
  it('flags a missing question, customer, date and an oversized answer', () => {
    expect(rowProblem(row({ question: '' }))).toBe('Row 4 has no question');
    expect(rowProblem(row({ customer: null }))).toBe('Row 4 has no customer');
    expect(rowProblem(row({ sentOn: null }))).toBe('Row 4 has no date sent');
    expect(rowProblem(row({ sentOn: '11/20/2026' }))).toBe('Row 4 has no date sent'); // must already be ISO
    expect(rowProblem(row({ answer: 'x'.repeat(MAX_ANSWER_CHARS + 1) }))).toMatch(/^Row 4 has an answer longer than/);
  });
  it('accepts a complete row', () => {
    expect(rowProblem(row())).toBeNull();
  });
});

describe('parseRecorded', () => {
  it('reads a 40-row Sheets block with a header, customer and date', () => {
    const out = parseRecorded(sheetsBlock(40), null, null);
    expect(out.rows).toHaveLength(40);
    expect(out.rows[0]).toEqual({ ordinal: 1, question: 'Question 1: how do you handle topic 1?', answer: 'Answer 1, with a comma.', customer: 'Globex', sentOn: '2026-11-20' });
    expect(out.rows[39]!.ordinal).toBe(40);
    expect(out.rows.every((r) => rowProblem(r) === null)).toBe(true);
    expect(out.warnings).toEqual(['Left out the heading row.']);
  });

  it('keeps a multi-line answer in a quoted cell as one row', () => {
    const text = 'Question\tAnswer\n"Do you back up?"\t"Yes.\nNightly, to two regions."\n';
    const out = parseRecorded(text, 'Acme', '2026-11-01');
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]!.answer).toBe('Yes.\nNightly, to two regions.');
    expect(out.rows[0]!.customer).toBe('Acme');
    expect(out.rows[0]!.sentOn).toBe('2026-11-01');
  });

  it('reads the date formats a spreadsheet gives, per row, and falls back to the default for a bad one', () => {
    const text = [
      'Question\tAnswer\tCustomer\tDate sent',
      'Q one?\tA one\tGlobex\t11/20/2026',
      'Q two?\tA two\tGlobex\tNov 21 2026',
      'Q three?\tA three\tGlobex\t22 Nov 2026',
      'Q four?\tA four\tGlobex\tlast week',
    ].join('\n');
    const out = parseRecorded(text, null, '2026-10-01');
    expect(out.rows.map((r) => r.sentOn)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22', '2026-10-01']);
    expect(out.warnings).toContain('Row 4: we could not read the date "last week", so we used 2026-10-01.');
  });

  it('works without a header: question, answer, then a customer and a date column', () => {
    const text = 'Do you use MFA?\tYes, for everyone.\tInitech\t2026-11-05\nIs data encrypted?\tYes, AES-256.\tInitech\t2026-11-05\n';
    const out = parseRecorded(text, 'Default Co', '2026-01-01');
    expect(out.rows).toEqual([
      { ordinal: 1, question: 'Do you use MFA?', answer: 'Yes, for everyone.', customer: 'Initech', sentOn: '2026-11-05' },
      { ordinal: 2, question: 'Is data encrypted?', answer: 'Yes, AES-256.', customer: 'Initech', sentOn: '2026-11-05' },
    ]);
  });

  it('reads "question | answer" lines and uses the defaults', () => {
    const text = 'Do you use MFA? | Yes, for all staff, with an authenticator app.\nIs data encrypted? | Yes, AES-256.';
    const out = parseRecorded(text, 'Globex', '2026-11-20');
    expect(out.rows).toEqual([
      { ordinal: 1, question: 'Do you use MFA?', answer: 'Yes, for all staff, with an authenticator app.', customer: 'Globex', sentOn: '2026-11-20' },
      { ordinal: 2, question: 'Is data encrypted?', answer: 'Yes, AES-256.', customer: 'Globex', sentOn: '2026-11-20' },
    ]);
  });

  it('reads a CSV with a header', () => {
    const text = 'Question,Answer,Client\n"Do you use MFA?","Yes, for all staff.",Initech\n"Is data encrypted?","Yes, AES-256.",Initech\n';
    const out = parseRecorded(text, null, '2026-11-20');
    expect(out.rows.map((r) => [r.question, r.answer, r.customer])).toEqual([
      ['Do you use MFA?', 'Yes, for all staff.', 'Initech'],
      ['Is data encrypted?', 'Yes, AES-256.', 'Initech'],
    ]);
  });

  it('keeps a row with no answer so the screen can say "Row N has no answer"', () => {
    const text = 'Question\tAnswer\nQ one?\tA one\nQ two?\t\nQ three?\tA three\n';
    const out = parseRecorded(text, 'Globex', '2026-11-20');
    expect(out.rows).toHaveLength(3);
    expect(rowProblem(out.rows[1]!)).toBe('Row 2 has no answer');
    expect(rowProblem(out.rows[2]!)).toBeNull();
  });

  it('says so when a paste has questions but no answers', () => {
    const out = parseRecorded('Do you use MFA?\nIs data encrypted?\n', 'Globex', '2026-11-20');
    expect(out.rows).toHaveLength(2);
    expect(out.warnings[0]).toMatch(/no answers/);
  });

  it('caps the paste at the row limit and says so', () => {
    const out = parseRecorded(sheetsBlock(MAX_RECORD_ROWS + 5), null, null);
    expect(out.rows).toHaveLength(MAX_RECORD_ROWS);
    expect(out.warnings.some((w) => w.includes(`kept rows 1 to ${MAX_RECORD_ROWS}`))).toBe(true);
  });

  it('gives a plain warning for an empty paste', () => {
    expect(parseRecorded('  \n ', 'Globex', null)).toEqual({ rows: [], warnings: ['We did not find any rows in that text.'] });
  });

  it('reads the 10-row demo file (judge guide 4b, video 0:52, acceptance 6.3 step 7) with no problems', () => {
    const text = readFileSync(new URL('../fixtures/wp23/globex-old.tsv', import.meta.url), 'utf8');
    const r = parseRecorded(text, 'Globex', '2026-10-29');
    expect(r.warnings).toEqual(['Left out the heading row.']);
    expect(r.rows).toHaveLength(10);
    expect(r.rows.every((x) => x.customer === 'Globex' && x.sentOn === '2026-10-29' && rowProblem(x) === null)).toBe(true);
    // None of them cites the Encryption Policy, so recording them leaves the demo's "2 answers sent to Globex" unchanged.
    expect(r.rows.some((x) => /encrypt/i.test(`${x.question} ${x.answer}`))).toBe(false);
  });
});
