// WP-09: who may see what. Every check runs as the calling user (`asUser`), never as the app, so a person
// only ever gets back what Jira and Confluence would show them anyway.
import { platform } from '../platform';

/** A request refused on purpose. The message is plain English; the UI shows its own themed copy. */
export class RefusedError extends Error {
  readonly refused = true;
  constructor(message: string) {
    super(message);
    this.name = 'RefusedError';
  }
}

export interface IssueView {
  key: string;
  summary: string;
  status: string | null;
  /** Jira's status category key: new, indeterminate or done. */
  statusCategory: string | null;
}

/** Jira issue keys look like DEAL-12. Anything else is never sent to Jira. */
export const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

function toView(issue: unknown): IssueView {
  const raw = rec(issue);
  const f = rec(raw.fields);
  const status = rec(f.status);
  return {
    key: String(raw.key ?? ''),
    summary: typeof f.summary === 'string' ? f.summary : '',
    status: typeof status.name === 'string' ? status.name : null,
    statusCategory: typeof rec(status.statusCategory).key === 'string' ? (rec(status.statusCategory).key as string) : null,
  };
}

/**
 * The issue as the calling user sees it, or null when they cannot view it (Jira answers 404 for a hidden issue
 * and 403 or 401 for a denied one). Any other failure is an error, not a "no": the caller must not guess.
 */
export async function viewIssue(issueKey: string): Promise<IssueView | null> {
  if (!ISSUE_KEY.test(issueKey)) return null;
  const res = await platform().jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary,status`, { asUser: true });
  if (res.status === 404 || res.status === 403 || res.status === 401) return null;
  if (!res.ok) throw new Error(`Jira issue view failed (status ${res.status})`);
  const view = toView(await res.json());
  return { ...view, key: view.key || issueKey };
}

/** One search page holds up to 100 issues; 50 keeps the JQL short. */
const KEYS_PER_SEARCH = 50;

/**
 * Of these issue keys, the ones the calling user can see, with their status. One search as the user does the
 * permission filter and the status read together, so a list of reviews costs one call per 50 reviews.
 */
export async function visibleIssues(keys: string[]): Promise<Map<string, IssueView>> {
  const out = new Map<string, IssueView>();
  const valid = [...new Set(keys.filter((k) => ISSUE_KEY.test(k)))];
  for (let i = 0; i < valid.length; i += KEYS_PER_SEARCH) {
    const part = valid.slice(i, i + KEYS_PER_SEARCH);
    const res = await platform().jira('/rest/api/3/search/jql', {
      method: 'POST',
      asUser: true,
      body: { jql: `key in (${part.map((k) => `"${k}"`).join(', ')})`, fields: ['summary', 'status'], maxResults: KEYS_PER_SEARCH },
    });
    if (!res.ok) throw new Error(`Jira issue search failed (status ${res.status})`);
    const issues = rec(await res.json()).issues;
    for (const issue of Array.isArray(issues) ? issues : []) {
      const view = toView(issue);
      if (view.key) out.set(view.key.toUpperCase(), view);
    }
  }
  return out;
}

/** One v2 page list read holds up to 250 pages; 100 matches the indexer's version read. */
const PAGES_PER_READ = 100;

/**
 * Of these Confluence page ids, the ones the calling user can open. A v2 page list read as the user leaves out the
 * pages they can't see (200 with fewer results, proven on one-atlas-jjei), so a ledger costs one call per 100 pages.
 * Any failure throws: the caller must not guess.
 */
export async function visiblePages(ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const valid = [...new Set(ids.filter((id) => id !== ''))];
  for (let i = 0; i < valid.length; i += PAGES_PER_READ) {
    const part = valid.slice(i, i + PAGES_PER_READ);
    const res = await platform().confluence(`/wiki/api/v2/pages?id=${part.map(encodeURIComponent).join(',')}&status=current&limit=${PAGES_PER_READ}`, { asUser: true });
    if (!res.ok) throw new Error(`Confluence page list failed (status ${res.status})`);
    const results = rec(await res.json()).results;
    for (const page of Array.isArray(results) ? results : []) {
      const id = rec(page).id;
      if (typeof id === 'string' || typeof id === 'number') out.add(String(id));
    }
  }
  return out;
}

/** True when the calling user is a Jira administrator (Setup writes need this). */
export async function isJiraAdmin(): Promise<boolean> {
  const res = await platform().jira('/rest/api/3/mypermissions?permissions=ADMINISTER', { asUser: true });
  if (!res.ok) throw new Error(`Jira permission check failed (status ${res.status})`);
  const perms = rec(rec(await res.json()).permissions);
  return rec(perms.ADMINISTER).havePermission === true;
}

export const ADMIN_ONLY = 'Setup is changed by a Jira administrator. Ask one to make this change.';

export async function requireJiraAdmin(): Promise<void> {
  if (!(await isJiraAdmin())) throw new RefusedError(ADMIN_ONLY);
}

/** The text before " – " in a review issue's summary: "Globex – Security questionnaire" gives "Globex". */
export function customerFromSummary(summary: string, fallback: string): string {
  const first = summary.split(/\s[–—-]\s/)[0]?.trim() ?? '';
  const name = (first || summary.trim()).slice(0, 120);
  return name || fallback;
}
