import { describe, expect, it } from 'vitest';
import { boldChangedWords, buildTaskDescription, type AdfDoc, type AdfNode, type TaskAnswer, type TaskBodyInput } from '../../src/tasks/adf';
import hero from '../fixtures/wp13/hero.json';

/** [text, bold] pairs, to read a diff at a glance. */
const runs = (nodes: AdfNode[]): [string, boolean][] => nodes.map((n) => [n.text as string, Array.isArray(n.marks) && n.marks.some((m: { type: string }) => m.type === 'strong')]);

describe('boldChangedWords', () => {
  it('bolds exactly the words that are not in the old text', () => {
    expect(runs(boldChangedWords(hero.change.oldText, hero.change.newText))).toEqual([
      ['Backups are encrypted, ', false],
      ['except legacy archives created before 2024.', true],
    ]);
  });

  it('bolds one changed token and nothing else', () => {
    expect(runs(boldChangedWords('Keys rotate every 12 months with AES-256.', 'Keys rotate every 12 months with AES-128.'))).toEqual([
      ['Keys rotate every 12 months with ', false],
      ['AES-128.', true],
    ]);
  });

  it('ignores case and edge punctuation', () => {
    expect(runs(boldChangedWords('Backups are encrypted.', 'backups are "encrypted"'))).toEqual([['backups are "encrypted"', false]]);
  });

  it('bolds everything when there is no old text and nothing when the text is unchanged', () => {
    expect(runs(boldChangedWords('', 'A new rule.'))).toEqual([['A new rule.', true]]);
    expect(runs(boldChangedWords('Same text here.', 'Same text here.'))).toEqual([['Same text here.', false]]);
    expect(boldChangedWords('Old text.', '')).toEqual([]);
  });

  it('keeps every character of the new text', () => {
    const next = 'Data  is kept\n90 days, then deleted.';
    expect(boldChangedWords('Data is kept 30 days, then deleted.', next).map((n) => n.text).join('')).toBe(next);
  });

  it('still returns a result for very long texts', () => {
    const big = Array.from({ length: 3000 }, (_, i) => `w${i}`).join(' ');
    const changed = Array.from({ length: 3000 }, (_, i) => `x${i}`).join(' ');
    expect(runs(boldChangedWords(big, changed))).toEqual([[changed, true]]);
  });
});

const ALLOWED_NODES = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'listItem']);
const ALLOWED_MARKS = new Set(['strong', 'link']);

/** A small structural check of the ADF subset we write. */
function assertValidAdf(root: AdfNode | AdfDoc, parent = ''): void {
  const node = root as AdfNode;
  expect(ALLOWED_NODES.has(node.type), `node type ${node.type}`).toBe(true);
  if (node.type === 'text') {
    expect(typeof node.text).toBe('string');
    expect((node.text as string).length, 'text node must not be empty').toBeGreaterThan(0);
    expect(parent === 'paragraph' || parent === 'heading').toBe(true);
    for (const m of (node.marks ?? []) as { type: string }[]) expect(ALLOWED_MARKS.has(m.type)).toBe(true);
    return;
  }
  const kids = (node.content ?? []) as AdfNode[];
  if (node.type === 'bulletList') for (const k of kids) expect(k.type).toBe('listItem');
  if (node.type === 'listItem') for (const k of kids) expect(['paragraph', 'bulletList']).toContain(k.type);
  if (node.type === 'doc') for (const k of kids) expect(['paragraph', 'heading', 'bulletList']).toContain(k.type);
  for (const k of kids) assertValidAdf(k, node.type);
}

const answers = (): TaskAnswer[] =>
  hero.answers.map((a, i) => ({
    question: a.question,
    sentOn: '2026-12-02',
    answerSent: a.answerSent,
    verdict: a.verdict as TaskAnswer['verdict'],
    reason: a.reason,
    changes: [{ anchor: hero.change.anchor, heading: hero.change.heading, kind: 'edited' as const, oldText: hero.change.oldText, newText: hero.change.newText }],
    suggested: i === 0 ? hero.suggestion : null,
  }));

const input = (over: Partial<TaskBodyInput> = {}): TaskBodyInput => ({
  reviewIssueKey: 'DEAL-1',
  reviewUrl: 'https://example.atlassian.net/browse/DEAL-1',
  customer: 'Globex',
  answers: answers(),
  ...over,
});

const allText = (n: AdfNode | AdfDoc): string => {
  const x = n as AdfNode;
  return x.type === 'text' ? (x.text as string) : ((x.content ?? []) as AdfNode[]).map(allText).join('');
};

describe('buildTaskDescription', () => {
  it('matches the snapshot and is valid ADF', () => {
    const doc = buildTaskDescription(input());
    expect(doc.type).toBe('doc');
    expect(doc.version).toBe(1);
    assertValidAdf(doc);
    expect(doc).toMatchSnapshot();
  });

  it('lists each answer with sent text, verdict word, reason, old and new source text and the suggestion', () => {
    const text = allText(buildTaskDescription(input()));
    expect(text).toContain('Sent 2026-12-02: Yes. All backups are encrypted with AES-256.');
    expect(text).toContain('Verdict: No longer true. The policy now allows');
    expect(text).toContain('Verdict: Needs review.');
    expect(text).toContain('Before: All backups are encrypted with AES-256.');
    expect(text).toContain('Now: Backups are encrypted, except legacy archives created before 2024.');
    expect(text).toContain(`Suggested answer: ${hero.suggestion}`);
    expect(text).toContain('Suggested answer: none this time.');
    expect(text).toContain('export again to update what Globex was sent.');
  });

  it('bolds the changed words of the new text', () => {
    const doc = JSON.stringify(buildTaskDescription(input()));
    expect(doc).toContain('{"type":"text","text":"except legacy archives created before 2024.","marks":[{"type":"strong"}]}');
  });

  it('links the review issue, or shows the bare key when there is no address', () => {
    expect(JSON.stringify(buildTaskDescription(input()))).toContain('"marks":[{"type":"link","attrs":{"href":"https://example.atlassian.net/browse/DEAL-1"}}]');
    const plain = JSON.stringify(buildTaskDescription(input({ reviewUrl: '' })));
    expect(plain).not.toContain('"link"');
    expect(plain).toContain('DEAL-1');
  });

  it('says what a removed or added section means', () => {
    const base = answers()[0];
    const removed = allText(buildTaskDescription(input({ answers: [{ ...base, changes: [{ anchor: 'a', heading: 'Old rule', kind: 'removed', oldText: 'Gone.', newText: null }] }] })));
    expect(removed).toContain('Now: This section was removed.');
    const added = allText(buildTaskDescription(input({ answers: [{ ...base, changes: [{ anchor: 'a', heading: 'New rule', kind: 'added', oldText: null, newText: 'Fresh.' }] }] })));
    expect(added).toContain('Before: This section is new.');
  });

  it('shrinks a huge description under the Jira limit and stays valid', () => {
    const long = 'word '.repeat(4000);
    const many: TaskAnswer[] = Array.from({ length: 40 }, (_, i) => ({
      ...answers()[0],
      question: `Question ${i}`,
      changes: [{ anchor: 'a', heading: 'Big', kind: 'edited', oldText: long, newText: `${long} extra` }],
    }));
    const doc = buildTaskDescription(input({ answers: many }));
    expect(JSON.stringify(doc).length).toBeLessThanOrEqual(30000);
    assertValidAdf(doc);
    // 30 s, not the 5 s default: this takes about 1 s alone but ran 5.3 to 8 s in the full suite while other
    // repos' tests shared the CPU (load average 42 to 54, Dec 4), failing the gate with nothing wrong.
  }, 30_000);

  it('never uses the banned word "promise"', () => {
    expect(JSON.stringify(buildTaskDescription(input())).toLowerCase()).not.toContain('promise');
  });
});
