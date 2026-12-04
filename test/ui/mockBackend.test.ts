import { describe, expect, it } from 'vitest';
import { PEOPLE, STATES, jobView, kitLimits, mockInvoke, readParams, searchPeople } from '../../static/ui/src/mock/backend';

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

  it('tells one sample story: Reviews, Changes and the panel agree on what is at risk', async () => {
    const reviews = (await mockInvoke('listReviews', {}, '')) as { customer: string; issueKey: string; sentCount: number; atRisk: number }[];
    const cards = (await mockInvoke('listChanges', { list: 'at_risk' }, '')) as { changeEventId: string; impacts: { customer: string }[] }[];
    const impacts = cards.flatMap((c) => c.impacts);
    // Each review's at-risk count on Reviews is its number of lines on Changes, and no line belongs to an unknown review.
    for (const r of reviews) expect(impacts.filter((i) => i.customer === r.customer)).toHaveLength(r.atRisk);
    expect(impacts).toHaveLength(reviews.reduce((n, r) => n + r.atRisk, 0));
    expect(impacts.length).toBeGreaterThan(0);
    // The panel for Globex lists what Reviews counts, and its alert names what the same change shows on Changes.
    const panel = (await mockInvoke('getPanel', { issueKey: 'DEAL-12' }, 'sent')) as {
      alerts: { changeEventId: string; affected: { customer: string; count: number }[] }[];
      sent: { count: number; rows: { state: string }[] };
    };
    const globex = reviews.find((r) => r.issueKey === 'DEAL-12')!;
    expect(panel.sent.count).toBe(globex.sentCount);
    expect(panel.sent.rows.filter((r) => r.state === 'at_risk')).toHaveLength(globex.atRisk);
    const alert = panel.alerts[0]!;
    const card = cards.find((c) => c.changeEventId === alert.changeEventId)!;
    for (const a of alert.affected) expect(card.impacts.filter((i) => i.customer === a.customer)).toHaveLength(a.count);
    expect(alert.affected.reduce((n, a) => n + a.count, 0)).toBe(card.impacts.length);
  });

  it('dates every change after the answers it affects were sent, and every exported row on the day of the export', async () => {
    const reviews = (await mockInvoke('listReviews', {}, '')) as { customer: string; lastExportedAt: string | null }[];
    const lists = await Promise.all((['at_risk', 'wording_only'] as const).map((list) => mockInvoke('listChanges', { list }, '')));
    const cards = lists.flat() as { detectedAt: string; impacts: { customer: string }[] }[];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      for (const impact of card.impacts) {
        const sentAt = reviews.find((r) => r.customer === impact.customer)?.lastExportedAt;
        expect(sentAt).toBeTruthy();
        expect(Date.parse(card.detectedAt)).toBeGreaterThan(Date.parse(sentAt!));
      }
    }
    // The hourly check ran before the newest change, which Check now found (a page has no edit event).
    const sweep = (await mockInvoke('getSweepStatus', {}, '')) as { lastAt: string };
    expect(cards.some((c) => Date.parse(c.detectedAt) > Date.parse(sweep.lastAt))).toBe(true);
    // The panel heading names one export day; a row with another day is one the user recorded by hand.
    const panel = (await mockInvoke('getPanel', { issueKey: 'DEAL-12' }, 'sent')) as { sent: { exportedAt: string; rows: { origin: string; sentOn: string }[] } };
    for (const row of panel.sent.rows.filter((r) => r.origin === 'export')) expect(row.sentOn).toBe(panel.sent.exportedAt.slice(0, 10));
  });

  it('names every person on Setup, and the person the grid and the panel say to ask is one of them', async () => {
    const setup = (await mockInvoke('getSetup', {}, '')) as { expertMap: { keyword: string; accountId: string; displayName: string | null }[] };
    expect(setup.expertMap.length).toBeGreaterThan(0);
    for (const e of setup.expertMap) expect(e.displayName).toBe(PEOPLE.find((p) => p.accountId === e.accountId)?.displayName);
    const panel = (await mockInvoke('getPanel', {}, 'drafted')) as { askExperts: { name: string; topic: string }[] };
    const asked = panel.askExperts[0]!;
    expect(setup.expertMap.find((e) => e.keyword === asked.topic)?.displayName).toBe(asked.name);
    // A save sends account ids; the answer carries the names again.
    const saved = (await mockInvoke('saveSetup', { spaces: [], projectKey: null, dealProjectKey: null, expertMap: [{ keyword: 'backup', accountId: PEOPLE[2]!.accountId }, { keyword: 'x', accountId: 'gone' }] }, '')) as typeof setup;
    expect(saved.expertMap).toEqual([{ keyword: 'backup', accountId: PEOPLE[2]!.accountId, displayName: PEOPLE[2]!.displayName }, { keyword: 'x', accountId: 'gone', displayName: null }]);
  });

  it('searches people by the start of any word in the name, in any case', async () => {
    expect(searchPeople('DAN').map((p) => p.displayName)).toEqual(['Dana Lee', 'Daniel Ortiz', 'Danielle Moreau']);
    expect(searchPeople('lee').map((p) => p.displayName)).toEqual(['Dana Lee']);
    expect(searchPeople('ana')).toEqual([]); // the middle of a word does not match
    expect(searchPeople('  ')).toEqual([]);
    await expect(mockInvoke('searchUsers', { query: 'dana l' }, '')).resolves.toEqual([{ accountId: 'mock-dana-lee', displayName: 'Dana Lee' }]);
  });

  it('holds the people search in people-loading and fails it in people-error, while Setup still loads', async () => {
    const late = Symbol('late');
    const raced = await Promise.race([mockInvoke('searchUsers', { query: 'dan' }, 'people-loading'), new Promise((r) => setTimeout(() => r(late), 300))]);
    expect(raced).toBe(late);
    await expect(mockInvoke('searchUsers', { query: 'dan' }, 'people-error')).rejects.toThrow();
    for (const state of ['people-loading', 'people-error'] as const) {
      expect(STATES).toContain(state);
      await expect(mockInvoke('getSetup', {}, state)).resolves.toMatchObject({ spaces: ['NWSEC'] });
    }
  });

  it('fails the At risk list alone in list-error, so the Changes page shows one list and one section error', async () => {
    expect(STATES).toContain('list-error');
    await expect(mockInvoke('listChanges', { list: 'at_risk' }, 'list-error')).rejects.toThrow();
    await expect(mockInvoke('listChanges', { list: 'wording_only' }, 'list-error')).resolves.toHaveLength(1);
    await expect(mockInvoke('getSweepStatus', {}, 'list-error')).resolves.toMatchObject({ pagesChecked: 12 });
  });

  it('refuses the proof run at the cap and at the daily limit', async () => {
    await expect(mockInvoke('startProofRun', {}, 'cap')).resolves.toEqual({ limit: true });
    await expect(mockInvoke('startProofRun', {}, 'daily')).resolves.toEqual({ refused: 'daily_limit' });
  });
});
