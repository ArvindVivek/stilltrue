import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_BYTES, MAX_QUESTIONS } from '../../src/config';
import { BOM, parseLines } from '../../src/import/paste';

const texts = (input: string): string[] => parseLines(input).questions.map((q) => q.text);

describe('parseLines', () => {
  it('parses the numbered fixture: markers stripped, wrapped line joined, blank line skipped', () => {
    const text = readFileSync(new URL('../fixtures/csv/numbered.txt', import.meta.url), 'utf8');
    const out = parseLines(text);
    expect(out.questions.map((q) => q.text)).toEqual([
      'Do you encrypt customer data at rest?',
      'Describe how you handle a security incident, from the first alert to the message you send to affected customers.',
      'Do you review vendor access every quarter?',
      'Who can approve a change to production?',
      'Do you keep logs for at least a year?',
    ]);
    expect(out.questions.map((q) => q.ordinal)).toEqual([1, 2, 3, 4, 5]);
    expect(out.warnings).toEqual([]);
    expect(out.questions[0].raw).toEqual(['1. Do you encrypt customer data at rest?']);
  });

  it('strips every marker style', () => {
    expect(texts('1. A one\n2) A two\n(3) A three\nQ4: A four\nQ5. A five\nQuestion 6: A six\n1.2 A seven\n1.2.3. A eight\n- A nine\n* A ten\n• A eleven'))
      .toEqual(['A one', 'A two', 'A three', 'A four', 'A five', 'A six', 'A seven', 'A eight', 'A nine', 'A ten', 'A eleven']);
  });

  it('does not strip a year or a number that is part of the question', () => {
    expect(texts('2026 audit scope: is it covered?\n12 monthly backups kept?')).toEqual(['2026 audit scope: is it covered?', '12 monthly backups kept?']);
  });

  it('keeps a line that does not end in a question mark', () => {
    expect(texts('Describe your backup process\nList your sub-processors')).toEqual(['Describe your backup process', 'List your sub-processors']);
  });

  it('joins a lowercase continuation in an unmarked paste only when the line above is unfinished', () => {
    expect(texts('Do you encrypt data\nat rest and in transit?\nDo you test backups?')).toEqual(['Do you encrypt data at rest and in transit?', 'Do you test backups?']);
    // a finished sentence above: a lowercase start is a new item, not a continuation
    expect(texts('Do you encrypt data?\nbackups tested yearly?')).toEqual(['Do you encrypt data?', 'backups tested yearly?']);
    // a capital start is always a new question
    expect(texts('Describe your process\nDescribe your tools')).toEqual(['Describe your process', 'Describe your tools']);
  });

  it('joins any unmarked line into the numbered item above, unless that item already ended in a question mark', () => {
    expect(texts('1. Describe the process\n   Include owners\n2. Next question?\nNote for reviewers')).toEqual(['Describe the process Include owners', 'Next question?', 'Note for reviewers']);
  });

  it('handles CRLF, CR and a BOM', () => {
    expect(texts(`${BOM}A?\r\nB?\rC?\r\n`)).toEqual(['A?', 'B?', 'C?']);
  });

  it('skips blank lines and repeated questions with counted warnings', () => {
    const out = parseLines('Do you encrypt data?\n\n   \ndo you  encrypt data?\nDo you test backups?\nDo you encrypt data?\n');
    expect(out.questions.map((q) => q.text)).toEqual(['Do you encrypt data?', 'Do you test backups?']);
    expect(out.warnings).toEqual(['Skipped 2 repeated questions.']);
  });

  it('drops a pasted column heading and says so', () => {
    const out = parseLines('Question\nDo you encrypt data?\nDo you test backups?');
    expect(out.questions).toHaveLength(2);
    expect(out.warnings).toEqual(['Left out the heading "Question".']);
  });

  it('keeps 300 and warns when the paste has more', () => {
    const lines = Array.from({ length: 305 }, (_, i) => `${i + 1}. Question number ${i + 1}?`).join('\n');
    const out = parseLines(lines);
    expect(out.questions).toHaveLength(MAX_QUESTIONS);
    expect(out.questions[299].text).toBe('Question number 300?');
    expect(out.warnings).toEqual(['This file has 305 questions, so we kept 300 and left out the rest. Import the rest in a second batch.']);
  });

  it('refuses text over 2 MB', () => {
    const out = parseLines('Do you encrypt data?\n'.repeat(Math.ceil(MAX_IMPORT_BYTES / 20)));
    expect(out.questions).toEqual([]);
    expect(out.warnings).toEqual(['That file is larger than 2 MB, so nothing was imported. Split it into smaller files and try again.']);
  });

  it('says so when it finds nothing', () => {
    expect(parseLines('  \n\n')).toEqual({ questions: [], warnings: ['We did not find any questions in that text.'] });
  });
});
