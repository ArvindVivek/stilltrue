// WP-13: the follow-up task description in Atlassian Document Format (design 2.6).
import type { SectionChange, SectionChangeKind, Verdict } from '../contracts';

export type AdfNode = { type: string; [key: string]: unknown };
export interface AdfDoc { type: 'doc'; version: 1; content: AdfNode[]; }

export interface TaskAnswer {
  question: string;
  sentOn: string;
  answerSent: string;
  verdict: Verdict;
  reason: string;
  changes: SectionChange[];
  suggested: string | null;
  /** The change is finished work that left Done: there is no new source text to rewrite the answer from. */
  reopened?: boolean;
}

export interface TaskBodyInput {
  reviewIssueKey: string;
  reviewUrl: string;
  customer: string;
  answers: TaskAnswer[];
}

const VERDICT_WORDS: Record<Verdict, string> = { wording_only: 'Wording only', needs_review: 'Needs review', no_longer_true: 'No longer true' };
const KIND_WORDS: Record<SectionChangeKind, string> = { edited: 'edited', added: 'added', removed: 'removed', moved: 'moved' };

/** Jira rejects a description over 32,767 characters; stay under it with room for the JSON wrapper. */
const MAX_DOC_CHARS = 30000;
/** Three changes show what moved; a page rewrite would otherwise bury the answer. The rest is in the app. */
const MAX_CHANGES_PER_ANSWER = 3;
/** Start generous (a whole policy paragraph), then halve until the document fits. 60 is a sentence. */
const START_TEXT_CHARS = 2000;
const MIN_TEXT_CHARS = 60;

// ---- Small ADF builders ----
const text = (value: string, strong = false): AdfNode => (strong ? { type: 'text', text: value, marks: [{ type: 'strong' }] } : { type: 'text', text: value });
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content: content.filter((n) => n.type !== 'text' || n.text !== '') });
const listItem = (...content: AdfNode[]): AdfNode => ({ type: 'listItem', content });

// ---- Word-level diff ----

/** Words compare without case or edge punctuation, so "encrypted," and "Encrypted" match but "2024." and "2025." do not. */
function wordKey(word: string): string {
  const core = word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return core === '' ? word : core;
}

/** Above this many cells the exact diff is skipped (about 16 MB of table) and the whole middle counts as changed. */
const MAX_DIFF_CELLS = 4_000_000;

/** For each new word, true when it is not part of the longest common run of words with the old text. */
function changedFlags(oldWords: string[], newWords: string[]): boolean[] {
  const a = oldWords.map(wordKey);
  const b = newWords.map(wordKey);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const flags = new Array<boolean>(b.length).fill(false);
  const n = endA - start;
  const m = endB - start;
  if (m === 0) return flags;
  if (n === 0 || n * m > MAX_DIFF_CELLS) {
    for (let j = start; j < endB; j++) flags[j] = true;
    return flags;
  }
  // dp[i][j]: common words of the old middle from i and the new middle from j.
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[start + i] === b[start + j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (j < m) {
    if (i < n && a[start + i] === b[start + j]) {
      i++;
      j++;
    } else if (i < n && dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      i++;
    } else {
      flags[start + j] = true;
      j++;
    }
  }
  return flags;
}

/** ADF text nodes for the new text with words not in the old text marked bold. */
export function boldChangedWords(oldText: string, newText: string): AdfNode[] {
  const tokens = newText.match(/\s+|\S+/g) ?? [];
  const isSpace = tokens.map((t) => /^\s/.test(t));
  const oldWords = oldText.match(/\S+/g) ?? [];
  const wordIdx = tokens.flatMap((_t, k) => (isSpace[k] ? [] : [k]));
  const flags = changedFlags(oldWords, wordIdx.map((k) => tokens[k]));
  const bold = tokens.map(() => false);
  wordIdx.forEach((k, w) => {
    bold[k] = flags[w];
  });
  // Spaces between two bold words stay inside the bold run, so "AES-128 and AES-256" reads as one run.
  for (let k = 0; k < tokens.length; k++) {
    if (isSpace[k] && k > 0 && k < tokens.length - 1 && bold[k - 1] && bold[k + 1]) bold[k] = true;
  }
  const nodes: AdfNode[] = [];
  let run = '';
  let runBold = false;
  const flush = (): void => {
    if (run !== '') nodes.push(text(run, runBold));
    run = '';
  };
  tokens.forEach((t, k) => {
    if (run !== '' && bold[k] !== runBold) flush();
    runBold = bold[k];
    run += t;
  });
  flush();
  return nodes;
}

/** Cuts a node list to `max` characters, ending in "..." when it was cut. */
function clipNodes(nodes: AdfNode[], max: number): AdfNode[] {
  const total = nodes.reduce((n, x) => n + String(x.text ?? '').length, 0);
  if (total <= max) return nodes;
  const out: AdfNode[] = [];
  let left = max;
  for (const node of nodes) {
    if (left <= 0) break;
    const t = String(node.text ?? '');
    out.push(t.length <= left ? node : { ...node, text: t.slice(0, left) });
    left -= t.length;
  }
  const last = out[out.length - 1];
  if (last) out[out.length - 1] = { ...last, text: `${String(last.text).trimEnd()}...` };
  return out;
}

const clipText = (value: string, max: number): string => (value.length <= max ? value : `${value.slice(0, max).trimEnd()}...`);

// ---- Document ----

function changeItem(c: SectionChange, cap: number): AdfNode {
  const head = paragraph(text(c.heading, true), text(` (${KIND_WORDS[c.kind]})`));
  const before = paragraph(text('Before: ', true), text(c.oldText === null ? 'This section is new.' : clipText(c.oldText, cap)));
  if (c.newText === null) return listItem(head, before, paragraph(text('Now: ', true), text('This section was removed.')));
  const now = clipNodes(c.oldText === null ? [text(c.newText, true)] : boldChangedWords(c.oldText, c.newText), cap);
  return listItem(head, before, paragraph(text('Now: ', true), ...now));
}

function answerBlock(a: TaskAnswer, n: number, cap: number): AdfNode[] {
  const out: AdfNode[] = [
    { type: 'heading', attrs: { level: 3 }, content: [text(`${n}. ${clipText(a.question, 300)}`)] },
    paragraph(text(`Sent ${a.sentOn}: `, true), text(a.answerSent)),
    paragraph(text('Verdict: ', true), text(`${VERDICT_WORDS[a.verdict]}. ${a.reason}`)),
  ];
  const shown = a.changes.slice(0, MAX_CHANGES_PER_ANSWER);
  if (shown.length > 0) {
    out.push(paragraph(text('What changed in the source:', true)));
    out.push({ type: 'bulletList', content: shown.map((c) => changeItem(c, cap)) });
    if (a.changes.length > shown.length) out.push(paragraph(text(`${a.changes.length - shown.length} more changes are in StillTrue.`)));
  }
  const none = a.reopened
    ? 'none. The finished work this answer relies on was reopened, so check whether it is done before you tell the customer anything.'
    : a.changes.length === 0
    ? 'none. The sections this answer cites did not change; another part of the same page did, so check the answer against the page.'
    : 'none this time. Write the new answer from the changed text above.';
  out.push(paragraph(text('Suggested answer: ', true), text(a.suggested ?? none)));
  return out;
}

function build(input: TaskBodyInput, cap: number, shownCount: number): AdfDoc {
  const key = input.reviewUrl === ''
    ? text(input.reviewIssueKey)
    : { type: 'text', text: input.reviewIssueKey, marks: [{ type: 'link', attrs: { href: input.reviewUrl } }] };
  const content: AdfNode[] = [
    paragraph(text('Review issue: ', true), key),
    paragraph(text(`These answers were sent to ${input.customer}. A source they rely on changed, so they may no longer be true. Check each one and tell ${input.customer} if it needs correcting.`)),
  ];
  input.answers.slice(0, shownCount).forEach((a, i) => content.push(...answerBlock(a, i + 1, cap)));
  if (shownCount < input.answers.length) content.push(paragraph(text(`${input.answers.length - shownCount} more sent answers are listed in StillTrue.`)));
  content.push(paragraph(text(`Approve the new answer in StillTrue and export again to update what ${input.customer} was sent.`)));
  return { type: 'doc', version: 1, content };
}

export function buildTaskDescription(input: TaskBodyInput): AdfDoc {
  let cap = START_TEXT_CHARS;
  let shown = input.answers.length;
  let doc = build(input, cap, shown);
  while (JSON.stringify(doc).length > MAX_DOC_CHARS && shown > 1) {
    if (cap > MIN_TEXT_CHARS) cap = Math.max(MIN_TEXT_CHARS, Math.floor(cap / 2));
    else shown--;
    doc = build(input, cap, shown);
  }
  return doc;
}
