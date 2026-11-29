import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../../src/db/repo';
import { canWeSay, claimCoverage, promisesAtRisk, rovoActions, supportingSources, VERDICT_WORDS } from '../../src/rovo/actions';
import { setKit } from '../../src/kitAdapter';
import { setPlatform } from '../../src/platform';
import { installFakeKit } from '../fakes/kit';
import { resetMemoryRepo } from '../fakes/memoryRepo';
import { FakePlatform, installFakePlatform } from '../fakes/platform';
import { DEAL_ISSUES, GLOBEX_TASK, HERO_CHANGE_ID, INITECH_TASK, loadHero } from '../fixtures/wp15/hero';

vi.mock('../../src/db/repo', () => import('../fakes/memoryRepo'));

let platform: FakePlatform;

/** Every deal issue and the encryption, backup pages and security tickets are viewable unless a test says otherwise. */
function allowViews(except: RegExp | null = null): void {
  // Routes are tried in order: the denied ones answer 404 (what the product says when the user cannot see it).
  if (except) {
    platform.route('jira', { match: except, reply: { message: 'no' }, status: 404 });
    platform.route('confluence', { match: except, reply: { message: 'no' }, status: 404 });
  }
  platform.route('jira', { match: /^\/rest\/api\/3\/issue\//, reply: { key: 'X' } });
  platform.route('confluence', { match: /^\/wiki\/api\/v2\/pages\//, reply: { id: 'p' } });
}

beforeEach(async () => {
  resetMemoryRepo();
  installFakeKit();
  platform = installFakePlatform();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await loadHero();
});

afterEach(() => {
  setPlatform(null);
  setKit(null);
  vi.restoreAllMocks();
});

describe('promisesAtRisk', () => {
  it('gives the 2 at-risk Globex answers on the seeded data', async () => {
    const items = await promisesAtRisk('Globex');
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.question)).toEqual([
      'Are backups encrypted?',
      'How often are production databases backed up, and where are the backups stored?',
    ]);
    expect(items.every((i) => i.customer === 'Globex')).toBe(true);
  });

  it('fills every field of an item from code, with the fixed verdict words', async () => {
    const [q04, q12] = await promisesAtRisk('Globex');
    expect(q04).toMatchObject({
      customer: 'Globex', verdict: 'no_longer_true', verdictWord: 'No longer true', source: 'Encryption Policy', sentOn: '2026-12-02',
      detectedAt: '2026-12-10T14:00:00.000Z', taskKey: GLOBEX_TASK, issueKey: DEAL_ISSUES.globex, sourceHref: '/wiki/pages/viewpage.action?pageId=page-encryption',
    });
    expect(q04!.answerSent).toContain('All backups are encrypted with AES-256');
    expect(q04!.reason).toContain('legacy archives');
    expect(q12).toMatchObject({ verdict: 'needs_review', verdictWord: 'Needs review' });
    expect(Object.values(VERDICT_WORDS)).toEqual(['Wording only', 'Needs review', 'No longer true']);
  });

  it('matches the customer name without regard to case or spaces', async () => {
    expect(await promisesAtRisk('globex')).toHaveLength(2);
    expect(await promisesAtRisk('  GLOBEX ')).toHaveLength(2);
    expect(await promisesAtRisk('Initech')).toHaveLength(1);
  });

  it('lists every at-risk answer when no customer is given', async () => {
    const items = await promisesAtRisk();
    expect(items.map((i) => i.customer).sort()).toEqual(['Globex', 'Globex', 'Initech']);
    expect(await promisesAtRisk(undefined)).toHaveLength(3);
  });

  it('gives an empty list for an unknown customer, and leaves out a Wording only answer that stays ok', async () => {
    expect(await promisesAtRisk('Hooli')).toEqual([]);
    expect((await promisesAtRisk('Globex')).map((i) => i.question).join(' ')).not.toContain('TLS');
  });

  it('prefers the impact task key, then the review task, and never shows the PENDING lock', async () => {
    expect((await promisesAtRisk('Initech'))[0]!.taskKey).toBe(INITECH_TASK);
    await repo.unlockReviewTask(HERO_CHANGE_ID, 'rv-globex');
    await repo.lockReviewTask(HERO_CHANGE_ID, 'rv-globex', 'PENDING');
    expect((await promisesAtRisk('Globex')).map((i) => i.taskKey)).toEqual([null, null]);
  });

  it('shows a reopened Wording only impact as Needs review', async () => {
    await repo.updateImpact('imp-globex-q02', { reopenedBy: 'user-1', reopenedAt: '2026-12-10T15:00:00.000Z' });
    await repo.setSentState(['sent-globex-Q02'], 'at_risk');
    const items = await promisesAtRisk('Globex');
    expect(items).toHaveLength(3);
    expect(items.find((i) => i.question.includes('TLS'))).toMatchObject({ verdict: 'needs_review', verdictWord: 'Needs review' });
  });
});

describe('canWeSay', () => {
  it('returns the sent answers that match, with sources and the open change', async () => {
    const items = await canWeSay('All backups are encrypted with AES-256');
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items.length).toBeLessThanOrEqual(5);
    const atRisk = items.filter((i) => i.state === 'at_risk');
    expect(atRisk.map((i) => i.customer).sort()).toContain('Globex');
    for (const i of atRisk) expect(i.openChange).toEqual({ sourceTitle: 'Encryption Policy', detectedAt: '2026-12-10T14:00:00.000Z' });
    const globexBackups = items.find((i) => i.customer === 'Globex' && i.question === 'Are backups encrypted?')!;
    expect(globexBackups.answer).toContain('AES-256');
    expect(globexBackups.sentOn).toBe('2026-12-02');
    expect(globexBackups.sources.map((c) => c.label)).toEqual(['Encryption Policy: Backups', 'SEC-118: Rotate backup encryption keys']);
    expect(globexBackups.sources.map((c) => c.kind)).toEqual(['policy', 'done_work']);
    expect(globexBackups.sources.every((c) => c.href.startsWith('/'))).toBe(true);
  });

  it('has no open change on an answer that is still ok', async () => {
    const items = await canWeSay('We test restoring from backup every quarter');
    const ok = items.filter((i) => i.state === 'ok');
    expect(ok.length).toBeGreaterThan(0);
    expect(ok.every((i) => i.openChange === null)).toBe(true);
  });

  it('gives an empty list for a claim nobody was told, and for an empty claim', async () => {
    expect(await canWeSay('We hold ISO 14001 environmental certification for our offices')).toEqual([]);
    expect(await canWeSay('   ')).toEqual([]);
    expect(await canWeSay('the of and')).toEqual([]);
  });

  it('gives an empty list when nothing has been sent', async () => {
    resetMemoryRepo();
    expect(await canWeSay('All backups are encrypted with AES-256')).toEqual([]);
  });
});

describe('supportingSources', () => {
  it('cites a policy section and finished work for a supported claim', async () => {
    const found = await supportingSources('Backups are encrypted with AES-256 and the keys are rotated');
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThanOrEqual(3);
    expect(found.map((s) => s.kind)).toContain('policy');
    const policy = found.find((s) => s.title.startsWith('Encryption Policy'))!;
    expect(policy).toMatchObject({ kind: 'policy', product: 'confluence', href: '/wiki/pages/viewpage.action?pageId=page-encryption' });
    expect(policy.excerpt.length).toBeGreaterThan(20);
    expect(policy.excerpt.length).toBeLessThanOrEqual(224);
    for (const s of found.filter((x) => x.kind === 'done_work')) expect(s.href).toMatch(/^\/browse\/SEC-\d+$/);
  });

  it('never offers an unfinished ticket as support', async () => {
    const open = (await repo.listTickets()).filter((t) => t.statusCategory !== 'done').map((t) => t.issueKey);
    expect(open.length).toBeGreaterThan(0);
    const found = await supportingSources('multi-factor authentication on production servers', 10);
    expect(found.filter((s) => s.kind === 'done_work').every((s) => !open.includes(s.ref))).toBe(true);
  });

  it('gives an empty list for an unsupported claim', async () => {
    expect(await supportingSources('We hold ISO 14001 environmental certification for our offices')).toEqual([]);
    expect(await supportingSources('')).toEqual([]);
  });
});

describe('claimCoverage', () => {
  it('counts a synonym phrase as covering the claim words', () => {
    expect(claimCoverage('MFA is required', 'Multi-factor authentication is required for all staff')).toBe(1);
    expect(claimCoverage('MFA is required', 'Passwords are rotated')).toBeLessThan(0.5);
  });
});

describe('rovoActions dispatch', () => {
  it('runs can-we-say by action key and returns matches, a count and sources', async () => {
    allowViews();
    const out = (await rovoActions({ claim: 'All backups are encrypted with AES-256' }, { moduleKey: 'can-we-say' })) as {
      matches: { customer: string; state: string }[]; atRiskCount: number; supportingSources: { title: string }[];
    };
    expect(out.matches.length).toBeGreaterThanOrEqual(2);
    expect(out.atRiskCount).toBe(out.matches.filter((m) => m.state === 'at_risk').length);
    expect(out.atRiskCount).toBeGreaterThanOrEqual(2);
    expect(out.supportingSources.length).toBeGreaterThan(0);
    // Every permission check ran as the user, not as the app.
    expect(platform.calls.length).toBeGreaterThan(0);
    expect(platform.calls.every((c) => c.opts.asUser === true)).toBe(true);
  });

  it('runs promises-at-risk with the customer, and reads inputs nested under "inputs"', async () => {
    allowViews();
    const a = (await rovoActions({ customer: 'Globex' }, { moduleKey: 'promises-at-risk' })) as { count: number; items: unknown[] };
    expect(a.count).toBe(2);
    expect(a.items).toHaveLength(2);
    const b = (await rovoActions({ inputs: { customer: 'globex' } }, { actionKey: 'promises_at_risk' })) as { count: number };
    expect(b.count).toBe(2);
    const all = (await rovoActions({}, { moduleKey: 'promises-at-risk' })) as { count: number };
    expect(all.count).toBe(3);
  });

  it('infers the action when Forge gives no key', async () => {
    allowViews();
    expect(((await rovoActions({ claim: 'backups are encrypted' }, {})) as { matches: unknown[] }).matches.length).toBeGreaterThan(0);
    expect(((await rovoActions({ customer: 'Globex' }, undefined)) as { count: number }).count).toBe(2);
  });

  it('hides sent answers whose deal issue the caller cannot view', async () => {
    allowViews(new RegExp(`/${DEAL_ISSUES.globex}\\?`));
    const out = (await rovoActions({}, { moduleKey: 'promises-at-risk' })) as { count: number; items: { customer: string }[] };
    expect(out.count).toBe(1);
    expect(out.items[0]!.customer).toBe('Initech');
    const claim = (await rovoActions({ claim: 'All backups are encrypted with AES-256' }, { moduleKey: 'can-we-say' })) as { matches: { customer: string }[] };
    expect(claim.matches.some((m) => m.customer === 'Globex')).toBe(false);
  });

  it('hides supporting sources the caller cannot view', async () => {
    allowViews(/pages\//);
    const out = (await rovoActions({ claim: 'Backups are encrypted with AES-256' }, { moduleKey: 'can-we-say' })) as { supportingSources: { kind: string }[] };
    expect(out.supportingSources.every((s) => s.kind === 'done_work')).toBe(true);
  });

  it('shows nothing when the caller has no user context (checks fail closed)', async () => {
    // No routes: every asUser lookup answers 404.
    const out = (await rovoActions({}, { moduleKey: 'promises-at-risk' })) as { count: number };
    expect(out.count).toBe(0);
  });

  it('returns an empty result, not an error, when nothing matches', async () => {
    allowViews();
    const out = (await rovoActions({ claim: 'We hold ISO 14001 environmental certification for our offices' }, { moduleKey: 'can-we-say' })) as {
      matches: unknown[]; atRiskCount: number; supportingSources: unknown[];
    };
    expect(out).toEqual({ matches: [], atRiskCount: 0, supportingSources: [] });
  });

  it('returns a plain error object, and logs, for a bad payload', async () => {
    for (const bad of [null, undefined, 'claim', 42, ['claim']]) {
      const out = (await rovoActions(bad, { moduleKey: 'can-we-say' })) as { error: string };
      expect(typeof out.error).toBe('string');
    }
    expect(await rovoActions({ claim: '' }, { moduleKey: 'can-we-say' })).toHaveProperty('error');
    expect(await rovoActions({ claim: 7 }, { moduleKey: 'can-we-say' })).toHaveProperty('error');
    expect(await rovoActions({ customer: 7 }, { moduleKey: 'promises-at-risk' })).toHaveProperty('error');
    expect(await rovoActions({ claim: 'x' }, { moduleKey: 'answer-with-evidence' })).toHaveProperty('error');
    expect(console.error).toHaveBeenCalled();
  });

  it('returns a plain error, not a throw, when a read fails', async () => {
    allowViews();
    vi.spyOn(repo, 'listAllSent').mockRejectedValueOnce(new Error('SQL down'));
    const out = (await rovoActions({ claim: 'backups are encrypted' }, { moduleKey: 'can-we-say' })) as { error: string };
    expect(out.error).toMatch(/could not look that up/);
  });

  it('keeps raw error text out of the reply', async () => {
    allowViews();
    vi.spyOn(repo, 'listSentAtRisk').mockRejectedValueOnce(new Error('ECONNRESET secret-host'));
    const out = JSON.stringify(await rovoActions({}, { moduleKey: 'promises-at-risk' }));
    expect(out).not.toContain('ECONNRESET');
  });
});
