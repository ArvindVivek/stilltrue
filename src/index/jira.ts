// WP-04: Jira ticket reads through `platform().jira` (as the app).
// POST /rest/api/3/search/jql with fields summary,status,resolution,resolutiondate,description,comment.
import { INDEX_TICKETS_PER_STEP, TICKET_TEXT_CAP } from '../config';
import type { Ticket } from '../contracts';
import { platform, type HttpResponse } from '../platform';

/**
 * `description` is read on top of the planned fields: in Jira the resolution wording ("All production database volumes
 * are encrypted ...") lives in the description, and the `resolution` field only holds a name such as "Done".
 */
const FIELDS = ['summary', 'status', 'resolution', 'resolutiondate', 'description', 'comment'];
/** The sweep asks for the status of many tickets at once; Jira allows up to 100 per search page. */
const STATUS_PAGE = 100;

// Text budget inside TICKET_TEXT_CAP (2,000): summary at most 255 (the DDL column), description 1,000,
// the last three comments 300 each. The parts add up to under the cap, so the last comment is never the one cut.
const SUMMARY_MAX = 255;
const DESCRIPTION_MAX = 1000;
const COMMENT_MAX = 300;
const COMMENTS_KEPT = 3;

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function fail(what: string, res: HttpResponse): never {
  throw new Error(`Jira ${what} failed (status ${res.status})`);
}

/** Plain text of an Atlassian Document Format node. Blocks end in a newline; unknown nodes contribute their children. */
export function adfToText(node: unknown): string {
  if (typeof node === 'string') return node;
  const n = asRecord(node);
  const attrs = asRecord(n.attrs);
  switch (n.type) {
    case 'text':
      return typeof n.text === 'string' ? n.text : '';
    case 'hardBreak':
      return '\n';
    case 'mention':
      return typeof attrs.text === 'string' ? attrs.text : '';
    case 'emoji':
      return typeof attrs.text === 'string' ? attrs.text : typeof attrs.shortName === 'string' ? attrs.shortName : '';
    case 'inlineCard':
      return typeof attrs.url === 'string' ? attrs.url : '';
    default: {
      const inner = asArray(n.content).map(adfToText).join('');
      const block = ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote', 'tableRow', 'panel'].includes(String(n.type));
      return block && inner && !inner.endsWith('\n') ? `${inner}\n` : inner;
    }
  }
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
const clip = (s: string, max: number): string => (s.length <= max ? s : s.slice(0, max).trimEnd());

/** Jira dates look like "2026-06-01T10:00:00.000+0000"; some runtimes want "+00:00". Returns ISO UTC or null. */
function toIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  let d = new Date(value);
  if (Number.isNaN(d.getTime())) d = new Date(value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const CATEGORIES = ['new', 'indeterminate', 'done'] as const;

/**
 * Maps one search/jql issue to a Ticket. Text = summary + description (the resolution wording) + the last comments,
 * capped at TICKET_TEXT_CAP. Done-ness comes only from the status category, set here in code.
 */
export function toTicket(issue: unknown): Ticket {
  const raw = asRecord(issue);
  const f = asRecord(raw.fields);
  const status = asRecord(f.status);
  const key = asRecord(status.statusCategory).key;
  // Jira's "undefined" category (a status with no category) is treated as not started.
  const statusCategory = CATEGORIES.find((c) => c === key) ?? 'new';
  const summary = clip(squash(typeof f.summary === 'string' ? f.summary : ''), SUMMARY_MAX);
  const description = clip(squash(adfToText(f.description)), DESCRIPTION_MAX);
  const comments = asArray(asRecord(f.comment).comments)
    .slice(-COMMENTS_KEPT)
    .map((c) => clip(squash(adfToText(asRecord(c).body)), COMMENT_MAX))
    .filter(Boolean);
  const text = clip([summary, description, ...comments].filter(Boolean).join('\n'), TICKET_TEXT_CAP);
  return {
    issueKey: String(raw.key ?? ''),
    summary,
    text,
    status: typeof status.name === 'string' ? status.name : '',
    statusCategory,
    // Only finished work has a resolved time; a reopened ticket keeps no stale date.
    resolvedAt: statusCategory === 'done' ? toIso(f.resolutiondate) : null,
  };
}

async function search(jql: string, maxResults: number, nextPageToken: string | null): Promise<{ res: HttpResponse; body: Raw }> {
  const res = await platform().jira('/rest/api/3/search/jql', {
    method: 'POST',
    body: { jql, fields: FIELDS, maxResults, ...(nextPageToken ? { nextPageToken } : {}) },
  });
  return { res, body: res.ok ? asRecord(await res.json()) : {} };
}

const nextToken = (body: Raw): string | null => (typeof body.nextPageToken === 'string' && body.nextPageToken && body.isLast !== true ? body.nextPageToken : null);

/**
 * One JQL page (`project = {key}`, all statuses so reopens are seen). `next` is the nextPageToken.
 * `skipped` is true when the project is unknown or hidden from the app (400, 403 or 404 from search): the caller counts it.
 */
export async function searchTickets(projectKey: string, nextPageToken: string | null): Promise<{ tickets: Ticket[]; next: string | null; skipped?: true }> {
  // The key goes into JQL text, so anything that is not a plain project key is refused instead of escaped.
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(projectKey)) return { tickets: [], next: null, skipped: true };
  const { res, body } = await search(`project = "${projectKey}" ORDER BY key ASC`, INDEX_TICKETS_PER_STEP,nextPageToken);
  if (res.status === 400 || res.status === 403 || res.status === 404) return { tickets: [], next: null, skipped: true };
  if (!res.ok) fail(`ticket search for ${projectKey}`, res);
  return { tickets: asArray(body.issues).map(toTicket), next: nextToken(body) };
}

/** Current statuses of the given tickets in one JQL call (the sweep). Tickets the app cannot see are left out. */
export async function getTicketStatuses(issueKeys: string[]): Promise<Ticket[]> {
  const keys = [...new Set(issueKeys)].filter((k) => /^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(k));
  const out: Ticket[] = [];
  const read = async (batch: string[]): Promise<void> => {
    const jql = `key in (${batch.map((k) => `"${k}"`).join(',')})`;
    let token: string | null = null;
    do {
      const { res, body } = await search(jql, STATUS_PAGE, token);
      // Jira answers 400 when any key in the list does not exist or is hidden. Ask again one key at a time,
      // so one deleted ticket does not hide the statuses of the others.
      if (res.status === 400 || res.status === 403 || res.status === 404) {
        if (batch.length > 1) for (const k of batch) await read([k]);
        return;
      }
      if (!res.ok) fail('ticket status read', res);
      out.push(...asArray(body.issues).map(toTicket));
      token = nextToken(body);
    } while (token);
  };
  for (let i = 0; i < keys.length; i += STATUS_PAGE) await read(keys.slice(i, i + STATUS_PAGE));
  return out;
}
