// Word-level diff for the change view: a longest-common-subsequence over word and whitespace tokens.
// Each side gets segments to render: the old side shows kept and removed words, the new side kept and added.

export type DiffOp = 'same' | 'del' | 'ins';
export interface DiffSegment { op: DiffOp; text: string; }
export interface WordDiff { before: DiffSegment[]; after: DiffSegment[]; }

/**
 * Upper bound on LCS table cells. 250,000 is about 500 by 500 tokens, far above one policy section
 * (sections end at the next heading), and keeps the table near 1 MB so the panel never stalls. Above it
 * the whole old text is marked removed and the whole new text added, which is still correct, just coarse.
 */
export const MAX_DIFF_CELLS = 250_000;

export function tokenize(text: string): string[] {
  return text.split(/(\s+)/).filter((t) => t.length > 0);
}

function push(list: DiffSegment[], op: DiffOp, text: string): void {
  const last = list[list.length - 1];
  if (last && last.op === op) last.text += text;
  else list.push({ op, text });
}

export function wordDiff(oldText: string, newText: string): WordDiff {
  const a = tokenize(oldText);
  const b = tokenize(newText);
  const before: DiffSegment[] = [];
  const after: DiffSegment[] = [];
  if ((a.length + 1) * (b.length + 1) > MAX_DIFF_CELLS) {
    if (oldText) before.push({ op: 'del', text: oldText });
    if (newText) after.push({ op: 'ins', text: newText });
    return { before, after };
  }
  const w = b.length + 1;
  // lcs[i * w + j] = LCS length of a[i..] and b[j..]
  const lcs = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(before, 'same', a[i]);
      push(after, 'same', b[j]);
      i++;
      j++;
    } else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) {
      push(before, 'del', a[i++]);
    } else {
      push(after, 'ins', b[j++]);
    }
  }
  while (i < a.length) push(before, 'del', a[i++]);
  while (j < b.length) push(after, 'ins', b[j++]);
  return { before, after };
}
