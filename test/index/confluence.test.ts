import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { findSpaceIds, getPage, getPageVersions, listPages } from '../../src/index/confluence';
import { setPlatform } from '../../src/platform';
import { FakePlatform, installFakePlatform } from '../fakes/platform';

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/wp04/${name}`, import.meta.url), 'utf8'));

afterEach(() => setPlatform(null));

function scriptedSpace(p: FakePlatform): void {
  // The cursor route comes first: routes match in order.
  p.route('confluence', { match: /\/spaces\/98304\/pages\?.*cursor=/, reply: () => fixture('pages-2.json') });
  p.route('confluence', { match: /\/spaces\/98304\/pages\?/, reply: () => fixture('pages-1.json') });
}

describe('findSpaceIds', () => {
  it('maps keys to ids in the order asked and leaves out unknown keys', async () => {
    const p = installFakePlatform().route('confluence', { match: /\/wiki\/api\/v2\/spaces\?keys=/, reply: () => fixture('spaces.json') });
    expect(await findSpaceIds(['MISSING', 'nwsec'])).toEqual([{ key: 'NWSEC', id: '98304' }]);
    expect(p.calls[0].path).toContain('keys=MISSING%2Cnwsec');
  });

  it('returns nothing without calling Confluence for an empty list, and for a 403', async () => {
    const p = installFakePlatform().route('confluence', { match: /spaces\?keys=/, reply: {}, status: 403 });
    expect(await findSpaceIds([])).toEqual([]);
    expect(p.calls).toHaveLength(0);
    expect(await findSpaceIds(['NWSEC'])).toEqual([]);
  });

  it('throws on a 5xx so the job retries', async () => {
    installFakePlatform().route('confluence', { match: /spaces\?keys=/, reply: {}, status: 503 });
    await expect(findSpaceIds(['NWSEC'])).rejects.toThrow(/503/);
  });
});

describe('listPages', () => {
  it('reads storage bodies and follows the next cursor to the end', async () => {
    const p = installFakePlatform();
    scriptedSpace(p);
    const first = await listPages('98304', 'NWSEC', null, 10);
    expect(first.pages).toHaveLength(10);
    expect(first.next).toBe('eyJpZCI6MTAwMTB9');
    expect(first.pages[0]).toMatchObject({ id: '10001', title: 'Encryption Policy', spaceKey: 'NWSEC', version: 1 });
    expect(first.pages[0].bodyStorage).toContain('<h2>Data at rest</h2>');
    expect(first.pages[0].versionCreatedAt).toBe('2026-11-10T14:30:00.000Z');
    const second = await listPages('98304', 'NWSEC', first.next, 10);
    expect(second.pages).toHaveLength(2);
    expect(second.next).toBeNull();
    expect(p.calls[0].path).toBe('/wiki/api/v2/spaces/98304/pages?body-format=storage&status=current&limit=10');
    expect(p.calls[1].path).toContain('&cursor=eyJpZCI6MTAwMTB9');
  });

  it('defaults to 25 pages a call', async () => {
    const p = installFakePlatform();
    scriptedSpace(p);
    await listPages('98304', 'NWSEC', null);
    expect(p.calls[0].path).toContain('limit=25');
  });

  it('reports a space it cannot read (403 or 404) as skipped', async () => {
    for (const status of [403, 404]) {
      installFakePlatform().route('confluence', { match: /pages\?/, reply: {}, status });
      expect(await listPages('1', 'X', null)).toEqual({ pages: [], next: null, skipped: true });
    }
  });

  it('throws on 429 and 5xx', async () => {
    for (const status of [429, 500, 502]) {
      installFakePlatform().route('confluence', { match: /pages\?/, reply: {}, status });
      await expect(listPages('1', 'X', null)).rejects.toThrow(String(status));
    }
  });
});

describe('getPage', () => {
  const single = (p: FakePlatform): void => {
    p.route('confluence', { match: '/wiki/api/v2/pages/10001', reply: () => (fixture('pages-1.json') as { results: unknown[] }).results[0] });
    p.route('confluence', { match: '/wiki/api/v2/spaces/98304', reply: () => (fixture('spaces.json') as { results: unknown[] }).results[0] });
  };

  it('reads the body and turns the space id into the key', async () => {
    single(installFakePlatform());
    const page = await getPage('10001');
    expect(page).toMatchObject({ id: '10001', spaceKey: 'NWSEC', version: 1, title: 'Encryption Policy' });
    expect(page?.bodyStorage).toContain('AES-256');
  });

  it('is null when the page is gone or hidden', async () => {
    installFakePlatform();
    expect(await getPage('99999')).toBeNull(); // no route: the fake answers 404
    installFakePlatform().route('confluence', { match: /pages\/5/, reply: {}, status: 403 });
    expect(await getPage('5')).toBeNull();
  });

  it('throws on a 5xx', async () => {
    installFakePlatform().route('confluence', { match: /pages\/5/, reply: {}, status: 500 });
    await expect(getPage('5')).rejects.toThrow(/500/);
  });
});

describe('getPageVersions', () => {
  it('returns version and time per page and leaves out missing pages', async () => {
    const p = installFakePlatform().route('confluence', {
      match: /\/wiki\/api\/v2\/pages\?id=/,
      reply: () => ({ results: (fixture('pages-1.json') as { results: { id: string }[] }).results.filter((r) => r.id === '10002') }),
    });
    const out = await getPageVersions(['10002', '77777']);
    expect(out).toEqual({ '10002': { version: 3, createdAt: '2026-11-11T14:30:00.000Z' } });
    expect(p.calls[0].path).toContain('id=10002,77777');
    expect(p.calls[0].path).not.toContain('body-format');
  });

  it('falls back to one page at a time when the id list is refused', async () => {
    installFakePlatform()
      .route('confluence', { match: /\/pages\?id=/, reply: {}, status: 403 })
      .route('confluence', { match: '/wiki/api/v2/pages/1', reply: { id: '1', version: { number: 4, createdAt: '2026-12-01T00:00:00.000Z' } } })
      .route('confluence', { match: '/wiki/api/v2/pages/2', reply: {}, status: 403 });
    expect(await getPageVersions(['1', '2'])).toEqual({ '1': { version: 4, createdAt: '2026-12-01T00:00:00.000Z' } });
  });

  it('throws on a 5xx', async () => {
    installFakePlatform().route('confluence', { match: /\/pages\?id=/, reply: {}, status: 500 });
    await expect(getPageVersions(['1'])).rejects.toThrow(/500/);
  });
});
