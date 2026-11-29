import { describe, expect, it } from 'vitest';
import { STATES, jobView, kitLimits, mockInvoke, readParams } from '../../static/ui/src/mock/backend';

// The fake backend behind scripts/screens.mjs. It is typed against the frozen ResolverMap; these tests pin the URL
// switches the screenshot script relies on.
describe('screenshot mock backend', () => {
  it('reads the module, issue, path and state from the URL', () => {
    expect(readParams('')).toEqual({ module: 'app', issue: 'DEAL-12', path: '', state: '' });
    expect(readParams('?module=panel&issue=DEAL-14&state=cap')).toEqual({ module: 'panel', issue: 'DEAL-14', path: '', state: 'cap' });
    expect(readParams('?state=nonsense').state).toBe('');
    expect(STATES).toContain('ai-off');
  });

  it('answers every read the screens make in the normal state', async () => {
    const keys = ['getPanel', 'listReviews', 'getGrid', 'listChanges', 'getDiff', 'getSweepStatus', 'getProofRun', 'getSetup', 'getRecordProposals', 'getUsage'];
    for (const key of keys) await expect(mockInvoke(key, { list: 'at_risk', reviewId: 'r', changeEventId: 'c', issueKey: 'DEAL-12', jobId: 'j' }, '')).resolves.toBeDefined();
  });

  it('fails every call in the error state and rejects unknown keys', async () => {
    await expect(mockInvoke('listReviews', {}, 'error')).rejects.toThrow();
    await expect(mockInvoke('nope', {}, '')).rejects.toThrow('no handler');
  });

  it('empties the lists in the empty state', async () => {
    await expect(mockInvoke('listReviews', {}, 'empty')).resolves.toEqual([]);
    await expect(mockInvoke('getProofRun', {}, 'empty')).resolves.toBeNull();
  });

  it('reports the AI cap and AI off through the kit limits', () => {
    expect(kitLimits('cap').usedTokens).toBe(kitLimits('cap').dailyLimit);
    expect(kitLimits('ai-off').aiOn).toBe(false);
    expect(kitLimits('').aiOn).toBe(true);
  });

  it('holds jobs when running, fails them when job-failed, and finishes them otherwise', () => {
    expect(jobView('hold', '').status).toBe('running');
    expect(jobView('job-9', 'running').status).toBe('running');
    expect(jobView('job-9', 'job-failed').status).toBe('failed');
    expect(jobView('never-started', '').status).toBe('running');
  });

  it('words a running job by what it is, so a check or a proof run never reads "Drafting answers"', async () => {
    const messageFor = async (key: string): Promise<string> => {
      const { jobId } = (await mockInvoke(key, {}, 'running')) as { jobId: string };
      return jobView(jobId, 'running').message;
    };
    expect(await messageFor('startDraft')).toBe('Drafting answers');
    expect(jobView('hold', '').message).toBe('Drafting answers'); // the panel's held draft job
    const others = await Promise.all(['checkNow', 'startProofRun', 'reindex', 'loadSample', 'startRecord'].map(messageFor));
    for (const m of others) expect(m).not.toMatch(/draft/i);
    expect(new Set(others).size).toBe(others.length);
  });

  it('keeps the rule note and the verdict lozenge in step in the sample changes', async () => {
    const cards = (await mockInvoke('listChanges', { list: 'at_risk' }, '')) as { impacts: { verdict: string; ruleUpgraded: boolean }[] }[];
    const upgraded = cards.flatMap((c) => c.impacts).filter((i) => i.ruleUpgraded);
    expect(upgraded.length).toBeGreaterThan(0);
    for (const i of upgraded) expect(i.verdict).toBe('needs_review'); // the note says "set to Needs review"
  });

  it('refuses the proof run at the cap and at the daily limit', async () => {
    await expect(mockInvoke('startProofRun', {}, 'cap')).resolves.toEqual({ limit: true });
    await expect(mockInvoke('startProofRun', {}, 'daily')).resolves.toEqual({ refused: 'daily_limit' });
  });
});
