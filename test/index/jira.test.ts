import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { TICKET_TEXT_CAP } from '../../src/config';
import { adfToText, getTicketStatuses, searchTickets, toTicket } from '../../src/index/jira';
import { setPlatform, type RequestOptions } from '../../src/platform';
import { installFakePlatform, jsonResponse } from '../fakes/platform';

const fixture = (name: string): { issues: { key: string; fields: Record<string, unknown> }[]; nextPageToken?: string } =>
  JSON.parse(readFileSync(new URL(`../fixtures/wp04/${name}`, import.meta.url), 'utf8'));

afterEach(() => setPlatform(null));

const adf = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const issue = (over: Record<string, unknown> = {}) => ({
  key: 'SEC-1',
  fields: { summary: 'S', status: { name: 'Done', statusCategory: { key: 'done' } }, resolutiondate: '2026-06-01T10:00:00.000+0000', ...over },
});

describe('adfToText', () => {
  it('reads paragraphs, lists, mentions and hard breaks as plain text', () => {
    const doc = {
      type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Hello ' }, { type: 'mention', attrs: { text: '@Sam' } }, { type: 'hardBreak' }, { type: 'text', text: 'there' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] },
      ],
    };
    expect(adfToText(doc).split('\n').map((l) => l.trim()).filter(Boolean)).toEqual(['Hello @Sam', 'there', 'one']);
  });

  it('is empty for null and unknown input', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText({ type: 'mystery' })).toBe('');
  });
});

describe('toTicket', () => {
  it('maps status category and resolved time in code, and builds text from summary, description and comments', () => {
    const t = toTicket(issue({
      summary: 'Rotate keys', description: adf('Rotated all keys.'),
      comment: { comments: [{ body: adf('Next rotation in 12 months.') }] },
    }));
    expect(t).toEqual({
      issueKey: 'SEC-1', summary: 'Rotate keys', text: 'Rotate keys\nRotated all keys.\nNext rotation in 12 months.',
      status: 'Done', statusCategory: 'done', resolvedAt: '2026-06-01T10:00:00.000Z',
    });
  });

  it('keeps no resolved time for a reopened ticket, even if Jira still sends a date', () => {
    const t = toTicket(issue({ status: { name: 'To Do', statusCategory: { key: 'new' } } }));
    expect(t.statusCategory).toBe('new');
    expect(t.resolvedAt).toBeNull();
  });

  it('treats an unknown category as new and tolerates missing fields', () => {
    expect(toTicket({ key: 'X-1', fields: { status: { name: 'Odd', statusCategory: { key: 'undefined' } } } })).toMatchObject({ statusCategory: 'new', text: '', resolvedAt: null });
    expect(toTicket({ key: 'X-2' })).toMatchObject({ issueKey: 'X-2', status: '', statusCategory: 'new' });
  });

  it('caps the text and the summary, and keeps the last comments when the description is long', () => {
    const comments = ['one', 'two', 'three', 'four'].map((w) => ({ body: adf(w.repeat(200)) }));
    const t = toTicket(issue({ summary: 'x'.repeat(400), description: adf('d'.repeat(5000)), comment: { comments } }));
    expect(t.summary).toHaveLength(255);
    expect(t.text.length).toBeLessThanOrEqual(TICKET_TEXT_CAP);
    expect(t.text).toContain('four');
    expect(t.text).not.toContain('one');
  });
});

describe('searchTickets', () => {
  it('pages with nextPageToken until the last page and reads the seed tickets', async () => {
    const p = installFakePlatform();
    p.route('jira', { method: 'POST', match: '/rest/api/3/search/jql', reply: (_path: string, opts: RequestOptions) => ((opts.body as { nextPageToken?: string }).nextPageToken ? fixture('jira-search-2.json') : fixture('jira-search-1.json')) });
    const first = await searchTickets('SEC', null);
    expect(first.tickets).toHaveLength(25);
    expect(first.next).toBe('Ch0jU0VDLTE5NA==');
    const second = await searchTickets('SEC', first.next);
    expect(second.tickets).toHaveLength(5);
    expect(second.next).toBeNull();
    const body = p.calls[0].opts.body as { jql: string; fields: string[]; maxResults: number };
    expect(body.jql).toBe('project = "SEC" ORDER BY key ASC');
    expect(body.fields).toEqual(expect.arrayContaining(['summary', 'status', 'resolution', 'resolutiondate', 'comment']));
    expect(body.maxResults).toBe(25);
    expect((p.calls[1].opts.body as { nextPageToken: string }).nextPageToken).toBe('Ch0jU0VDLTE5NA==');
    const sec147 = first.tickets.find((t) => t.issueKey === 'SEC-147')!;
    expect(sec147).toMatchObject({ status: 'Done', statusCategory: 'done', resolvedAt: '2026-04-24T15:00:00.000Z' });
    expect(sec147.text).toContain('encrypted with AES-256');
  });

  it('skips a project the app cannot read and refuses a key that is not a plain project key', async () => {
    installFakePlatform().route('jira', { method: 'POST', match: '/rest/api/3/search/jql', reply: {}, status: 400 });
    expect(await searchTickets('NOPE', null)).toEqual({ tickets: [], next: null, skipped: true });
    const p = installFakePlatform();
    expect(await searchTickets('SEC" OR 1=1', null)).toMatchObject({ skipped: true });
    expect(p.calls).toHaveLength(0);
  });

  it('throws on 429 and 5xx', async () => {
    for (const status of [429, 500]) {
      installFakePlatform().route('jira', { method: 'POST', match: '/rest/api/3/search/jql', reply: {}, status });
      await expect(searchTickets('SEC', null)).rejects.toThrow(String(status));
    }
  });
});

describe('getTicketStatuses', () => {
  it('reads the current status of the given tickets in one JQL call', async () => {
    const p = installFakePlatform().route('jira', {
      method: 'POST', match: '/rest/api/3/search/jql',
      reply: () => ({ issues: fixture('jira-search-1.json').issues.filter((i) => ['SEC-147', 'SEC-118'].includes(i.key)), isLast: true }),
    });
    const out = await getTicketStatuses(['SEC-147', 'SEC-118', 'SEC-147', 'bad key']);
    expect(out.map((t) => t.issueKey).sort()).toEqual(['SEC-118', 'SEC-147']);
    expect((p.calls[0].opts.body as { jql: string }).jql).toBe('key in ("SEC-147","SEC-118")');
    expect(p.calls).toHaveLength(1);
  });

  it('asks one key at a time when the list is refused, so one deleted ticket hides nothing', async () => {
    // A fake route has one fixed status, so this test replaces the Jira call: 400 for a list, 200 for one key.
    const q = installFakePlatform();
    let call = 0;
    q.jira = async (_path, opts) => {
      call += 1;
      const jql = (opts?.body as { jql: string }).jql;
      return jql.includes(',')
        ? jsonResponse({ errorMessages: ['issue does not exist'] }, 400)
        : jsonResponse({ issues: [{ ...issue(), key: jql.match(/SEC-\d+/)![0] }], isLast: true });
    };
    const out = await getTicketStatuses(['SEC-1', 'SEC-2']);
    expect(out.map((t) => t.issueKey)).toEqual(['SEC-1', 'SEC-2']);
    expect(call).toBe(3);
  });
});
