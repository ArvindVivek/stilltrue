import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_BYTES, MAX_QUESTIONS } from '../../src/config';
import { BOM } from '../../src/import/paste';
import { detectDelimiter, formulaSafe, parseDelimited, parseQuestions, pickQuestionColumn, writeDelimited, type Delimiter } from '../../src/import/csv';

const fixture = (name: string): string => readFileSync(new URL(`../fixtures/csv/${name}`, import.meta.url), 'utf8');

describe('parseDelimited', () => {
  it('handles quotes, doubled quotes, quoted line breaks, BOM and CRLF', () => {
    const text = `${BOM}a,"b,1","say ""hi"""\r\n"line one\r\nline two",x,\r\n`;
    expect(parseDelimited(text, ',')).toEqual([['a', 'b,1', 'say "hi"'], ['line one\r\nline two', 'x', '']]);
  });

  it('accepts LF, CR and CRLF line ends and drops trailing blank lines', () => {
    expect(parseDelimited('a,b\nc,d\n\n\n', ',')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseDelimited('a,b\rc,d\r', ',')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseDelimited('a,b\r\nc,d', ',')).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('keeps ragged rows as they are and keeps a quoted empty last line', () => {
    expect(parseDelimited('a,b,c\nd\ne,f\n', ',')).toEqual([['a', 'b', 'c'], ['d'], ['e', 'f']]);
    expect(parseDelimited('a\n""\n', ',')).toEqual([['a'], ['']]);
  });

  it('handles an unterminated quote by taking the rest of the text', () => {
    expect(parseDelimited('a,"b\nc', ',')).toEqual([['a', 'b\nc']]);
  });

  it('parses tabs and semicolons', () => {
    expect(parseDelimited('a\tb;c\n', '\t')).toEqual([['a', 'b;c']]);
    expect(parseDelimited('a\tb;c\n', ';')).toEqual([['a\tb', 'c']]);
  });
});

describe('detectDelimiter', () => {
  it('detects tab, comma and semicolon', () => {
    expect(detectDelimiter(fixture('excel.tsv'))).toBe('\t');
    expect(detectDelimiter(fixture('vendor.csv'))).toBe(',');
    expect(detectDelimiter(fixture('semicolon.csv'))).toBe(';');
  });

  it('returns null for plain lines, including a numbered list with commas', () => {
    expect(detectDelimiter('Do you encrypt data?\nDo you test backups?\n')).toBeNull();
    expect(detectDelimiter(fixture('numbered.txt'))).toBeNull();
    expect(detectDelimiter('1. Do you encrypt data, and how?\n2. Do you test backups, and when?\n3. Who signs off, and why?\n')).toBeNull();
  });

  it('does not mistake prose with one comma per line for a table', () => {
    expect(detectDelimiter('Do you encrypt data, and how do you do it?\nDo you test backups, and when does that happen?\n')).toBeNull();
  });

  it('is not fooled by commas inside quoted fields', () => {
    expect(detectDelimiter('Question;Note\n"a, b, c";x\n"d, e";y\n')).toBe(';');
  });
});

describe('pickQuestionColumn', () => {
  it('prefers a question header word', () => {
    expect(pickQuestionColumn(['ID', 'Question', 'Answer'], [['1', 'q', 'a']])).toBe(1);
    expect(pickQuestionColumn(['Requirement', 'Notes'], [['r', 'a much longer note than the requirement']])).toBe(0);
    expect(pickQuestionColumn(['Item', 'Detail'], [['x', 'y']])).toBe(0);
  });

  it('skips ID-like headers that contain a question word', () => {
    expect(pickQuestionColumn(['Control ID', 'Control Question', 'Response'], [['AC-1', 'Do you?', '']])).toBe(1);
    expect(pickQuestionColumn(['Question No.', 'Text', 'Question'], [['1', 'x', 'y']])).toBe(2);
  });

  it('uses description or query only when no stronger word exists', () => {
    expect(pickQuestionColumn(['Ref', 'Description', 'Notes'], [['1', 'a', 'b']])).toBe(1);
    expect(pickQuestionColumn(['Description', 'Requirement'], [['a', 'b']])).toBe(1);
    expect(pickQuestionColumn(['Query', 'Answer'], [['a', 'b']])).toBe(0);
  });

  it('falls back to the column with the longest average text', () => {
    const rows = [['1', 'Do you encrypt customer data at rest?', 'Yes'], ['2', 'Describe your backup process in detail.', 'n/a']];
    expect(pickQuestionColumn(['A', 'B', 'C'], rows)).toBe(1);
    expect(pickQuestionColumn([], rows)).toBe(1);
  });
});

describe('parseQuestions', () => {
  it('parses a 300-row file with quoted line breaks, BOM and CRLF into 300 questions', () => {
    const text = fixture('questions-300.csv');
    expect(text.startsWith(BOM)).toBe(true);
    expect(text).toContain('\r\n');
    const out = parseQuestions(text, 'auto');
    expect(out.questions).toHaveLength(300);
    expect(out.warnings).toEqual([]);
    expect(out.questions[0].ordinal).toBe(1);
    expect(out.questions[299].ordinal).toBe(300);
    // item 7 had a quoted line break: it becomes one tidy line and keeps its ID in raw
    const seven = out.questions[6];
    expect(seven.text).toBe('Describe how your team handles access reviews, including who signs off. Item 7: say how often this is checked.');
    expect(seven.raw[0]).toBe('R-007');
    expect(seven.raw[1]).toContain('\n');
    // item 11 had doubled quotes
    expect(out.questions[10].text).toBe('Do you say "yes" to incident response for all customers? (item 11)');
  });

  it('warns and keeps 300 when the file has 301 rows', () => {
    const out = parseQuestions(fixture('questions-301.csv'), 'csv');
    expect(out.questions).toHaveLength(MAX_QUESTIONS);
    expect(out.warnings).toEqual(['This file has 301 questions, so we kept 300 and left out the rest. Import the rest in a second batch.']);
    expect(out.questions[299].raw[0]).toBe('R-300');
  });

  it('refuses a file over 2 MB with a warning and no rows', () => {
    const big = `Question\n${'Do you encrypt data?\n'.repeat(Math.ceil(MAX_IMPORT_BYTES / 20))}`;
    const out = parseQuestions(big, 'auto');
    expect(out.questions).toEqual([]);
    expect(out.warnings).toEqual(['That file is larger than 2 MB, so nothing was imported. Split it into smaller files and try again.']);
    expect(parseQuestions(big, 'csv').questions).toEqual([]);
  });

  it('counts bytes, not characters, for the 2 MB cap', () => {
    const text = `Question\n${'é'.repeat(MAX_IMPORT_BYTES / 2 + 1)}`; // 2 bytes each
    expect(parseQuestions(text, 'auto').questions).toEqual([]);
  });

  it('parses an Excel TSV with a quoted line break', () => {
    const out = parseQuestions(fixture('excel.tsv'), 'auto');
    expect(out.questions.map((q) => q.text)).toEqual([
      'Do you encrypt customer data at rest?',
      'Describe your backup process, including how often restores are tested.',
      'Do you run a bug bounty program, or use outside testers?',
    ]);
    expect(out.questions[1].raw).toEqual(['Describe your backup process,\nincluding how often restores are tested.', 'IT', 'Quarterly']);
    expect(out.warnings).toEqual([]);
  });

  it('parses a semicolon CSV whose questions contain commas', () => {
    const out = parseQuestions(fixture('semicolon.csv'), 'auto');
    expect(out.questions.map((q) => q.text)).toEqual([
      'Do you encrypt data at rest, and with which algorithm?',
      'Is customer data stored in the EU; if not, where?',
      'Do you test restores from backup at least once a year?',
    ]);
    expect(out.questions.map((q) => q.raw[0])).toEqual(['1', '2', '3']);
  });

  it('skips vendor section heading rows and counts them', () => {
    const out = parseQuestions(fixture('vendor.csv'), 'auto');
    expect(out.questions).toHaveLength(5);
    expect(out.questions[0]).toMatchObject({ ordinal: 1, text: 'Do you enforce multi-factor sign-in for all staff?' });
    expect(out.questions[0].raw[0]).toBe('AC-1');
    expect(out.warnings).toEqual(['Skipped 3 section heading rows.']);
  });

  it('does not treat every row as a section heading when the question is in column one', () => {
    const out = parseQuestions('Question,Answer\nDo you encrypt data?,\nDo you test backups?,\n', 'auto');
    expect(out.questions.map((q) => q.text)).toEqual(['Do you encrypt data?', 'Do you test backups?']);
    expect(out.warnings).toEqual([]);
  });

  it('skips empty and repeated questions with counted warnings', () => {
    const text = 'ID,Question\n1,Do you encrypt data?\n2,\n3,do you encrypt  data?\n4,Do you test backups?\n5,\n6,Do you encrypt data?\n';
    const out = parseQuestions(text, 'auto');
    expect(out.questions.map((q) => q.text)).toEqual(['Do you encrypt data?', 'Do you test backups?']);
    expect(out.questions.map((q) => q.ordinal)).toEqual([1, 2]);
    expect(out.warnings).toEqual(['Skipped 2 rows with no question text.', 'Skipped 2 repeated questions.']);
  });

  it('uses the longest column when the file has no header', () => {
    const text = 'R1,Do you encrypt customer data at rest and in transit?,yes\nR2,Describe the process you use to restore from backup.,no\n';
    const out = parseQuestions(text, 'auto');
    expect(out.questions).toHaveLength(2);
    expect(out.questions[0].text).toBe('Do you encrypt customer data at rest and in transit?');
  });

  it('forces CSV for a single column and falls back to lines in auto mode', () => {
    const text = 'Question\nDo you encrypt data?\nDo you test backups?\n';
    expect(parseQuestions(text, 'csv').questions.map((q) => q.text)).toEqual(['Do you encrypt data?', 'Do you test backups?']);
    const auto = parseQuestions(text, 'auto');
    expect(auto.questions.map((q) => q.text)).toEqual(['Do you encrypt data?', 'Do you test backups?']);
  });

  it('falls back to plain lines for a numbered paste', () => {
    const out = parseQuestions(fixture('numbered.txt'), 'auto');
    expect(out.questions).toHaveLength(5);
  });

  it('returns a plain warning for empty input', () => {
    const out = parseQuestions('', 'auto');
    expect(out.questions).toEqual([]);
    expect(out.warnings).toEqual(['We did not find any questions in that text.']);
  });

  it('never uses banned copy words in warnings', () => {
    const all = [
      parseQuestions(fixture('questions-301.csv'), 'auto'),
      parseQuestions(fixture('vendor.csv'), 'auto'),
      parseQuestions('x'.repeat(MAX_IMPORT_BYTES + 1), 'auto'),
      parseQuestions('', 'auto'),
    ].flatMap((r) => r.warnings).join(' ');
    expect(all).not.toMatch(/\b(secure|private|first|only|never leaves)\b/i);
  });

  it('reads the judge guide file seed/questions.tsv pasted whole: header dropped, 40 questions from the question column', () => {
    const text = readFileSync(new URL('../../seed/questions.tsv', import.meta.url), 'utf8');
    const out = parseQuestions(text, 'auto');
    expect(out.questions).toHaveLength(40);
    expect(out.questions[0].text).toBe('Is customer data encrypted at rest? If so, with which algorithm?');
    expect(out.questions.some((q) => q.text === 'question')).toBe(false);
    expect(out.warnings).toEqual([]);
  });
});

describe('formulaSafe', () => {
  it('prefixes cells a spreadsheet would run as formulas', () => {
    for (const bad of ['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\tx', '\rx', '=HYPERLINK("http://x","y")']) {
      expect(formulaSafe(bad)).toBe(`'${bad}`);
    }
  });

  it('leaves other cells alone', () => {
    for (const ok of ['', 'plain', 'a=b', "'already", ' =x', '1+1']) expect(formulaSafe(ok)).toBe(ok);
  });
});

describe('writeDelimited', () => {
  it('ends every line in CRLF and quotes only where needed', () => {
    expect(writeDelimited([['a', 'b,c', 'say "hi"'], ['x\ny', '', 'z']], ',')).toBe('a,"b,c","say ""hi"""\r\n"x\ny",,z\r\n');
    expect(writeDelimited([['a,b', 'c\td']], '\t')).toBe('a,b\t"c\td"\r\n');
  });

  it('makes formula cells safe', () => {
    expect(writeDelimited([['=1+1', '@x', 'ok']], ',')).toBe("'=1+1,'@x,ok\r\n");
  });

  it('keeps a row with one empty cell as a line of its own', () => {
    expect(parseDelimited(writeDelimited([['a'], [''], ['b']], ','), ',')).toEqual([['a'], [''], ['b']]);
  });
});

describe('round trip', () => {
  // Small deterministic generator, so the test needs no property-testing library and never flakes.
  let seed = 12345;
  const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  // The first character is never one a spreadsheet treats as a formula, because the writer would add a quote.
  const first = ['a', 'Z', '7', ' ', '"', ',', '\n', ';', '.'];
  const rest = ['a', 'b', ' ', '"', ',', '\t', '\n', '\r', ';', '=', '-', 'é'];
  const cell = (): string => {
    if (rand(6) === 0) return '';
    let s = first[rand(first.length)];
    for (let n = rand(8); n > 0; n -= 1) s += rest[rand(rest.length)];
    return s;
  };

  for (const delimiter of [',', '\t', ';'] as Delimiter[]) {
    it(`parseDelimited(writeDelimited(rows)) returns the rows for ${JSON.stringify(delimiter)}`, () => {
      for (let round = 0; round < 200; round += 1) {
        const rows: string[][] = [];
        const cols = 1 + rand(4);
        for (let r = 1 + rand(6); r > 0; r -= 1) rows.push(Array.from({ length: cols }, cell));
        expect(parseDelimited(writeDelimited(rows, delimiter), delimiter)).toEqual(rows);
      }
    });
  }
});
