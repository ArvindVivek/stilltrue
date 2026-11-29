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

  it('refuses the proof run at the cap and at the daily limit', async () => {
    await expect(mockInvoke('startProofRun', {}, 'cap')).resolves.toEqual({ limit: true });
    await expect(mockInvoke('startProofRun', {}, 'daily')).resolves.toEqual({ refused: 'daily_limit' });
  });
});
