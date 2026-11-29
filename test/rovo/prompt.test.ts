import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const prompt = readFileSync(new URL('../../prompts/can-we-say.md', import.meta.url), 'utf8');

describe('prompts/can-we-say.md', () => {
  it('leads with "Careful:" when anything is at risk', () => {
    expect(prompt).toContain('Careful:');
    expect(prompt).toContain('Careful: N matching answers may no longer be true');
  });

  it('names both actions and the three fixed verdict words', () => {
    expect(prompt).toContain('`can_we_say`');
    expect(prompt).toContain('`promises_at_risk`');
    for (const word of ['Wording only', 'Needs review', 'No longer true']) expect(prompt).toContain(word);
  });

  it('tells the agent to cite by title and link, and to say plainly when nothing was found', () => {
    expect(prompt).toMatch(/title and link/);
    expect(prompt).toMatch(/found nothing/);
  });

  it('uses none of the banned words (design 1, copy rules)', () => {
    // "only" is allowed inside the fixed verdict and status words.
    // The one rule that names "promises" tells the agent not to say it.
    const text = prompt.replace(/Wording only|Policy only/g, '').replace('Do not call them promises or commitments.', '');
    for (const banned of [/\bsecure\b/i, /\bprivate\b/i, /never leaves/i, /\bfirst\b/i, /\bonly\b/i, /\bpromises?\b/i, /real time/i, /\bseconds\b/i]) {
      expect(text).not.toMatch(banned);
    }
  });
});
