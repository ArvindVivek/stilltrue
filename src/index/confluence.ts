// WP-04: Confluence REST v2 reads through `platform().confluence` (as the app).
// GET /wiki/api/v2/spaces?keys=..., GET /wiki/api/v2/spaces/{id}/pages?body-format=storage&limit=25,
// GET /wiki/api/v2/pages/{id}?body-format=storage.
//
// Error rule for every call here: 403 and 404 mean "this space or page is not readable by the app", which is
// normal (permissions change, pages get deleted) and is reported as an empty or null result, never as a failure.
// Anything else that is not ok (429, 5xx, a surprise 4xx) throws, so the kit job retries the step.
import { platform, type HttpResponse } from '../platform';

export interface ConfluencePage {
  id: string;
  title: string;
  spaceKey: string;
  version: number;
  /** ISO time the version was created: change-event delay is measured from it. */
  versionCreatedAt: string;
  bodyStorage: string;
}

/** The v2 list default is 25 pages; the index job asks for fewer so one step stays short. */
export const PAGE_LIST_LIMIT = 25;
/** v2 `GET /pages?id=` accepts up to 250 ids; 100 keeps the URL short enough for any proxy. */
const VERSION_BATCH = 100;

const isGone = (res: HttpResponse): boolean => res.status === 403 || res.status === 404;

function fail(what: string, res: HttpResponse): never {
  throw new Error(`Confluence ${what} failed (status ${res.status})`);
}

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const asArray = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(asRecord) : []);

/** The cursor inside a v2 `_links.next` URL ("/wiki/api/v2/...?cursor=abc&limit=25"), or null when there is no next page. */
function nextCursor(body: Raw): string | null {
  const next = asRecord(body._links).next;
  if (typeof next !== 'string' || !next) return null;
  try {
    return new URL(next, 'https://example.invalid').searchParams.get('cursor');
  } catch {
    return null;
  }
}

function toPage(raw: Raw, spaceKey: string): ConfluencePage {
  const version = asRecord(raw.version);
  const body = asRecord(asRecord(raw.body).storage);
  return {
    id: String(raw.id),
    title: typeof raw.title === 'string' ? raw.title : '',
    spaceKey,
    version: Number(version.number) || 1,
    versionCreatedAt: typeof version.createdAt === 'string' ? version.createdAt : typeof raw.createdAt === 'string' ? raw.createdAt : '',
    bodyStorage: typeof body.value === 'string' ? body.value : '',
  };
}

/** Space ids for the given keys. A key the app cannot see is left out. */
export async function findSpaceIds(keys: string[]): Promise<{ key: string; id: string }[]> {
  const wanted = keys.map((k) => k.trim()).filter(Boolean);
  if (wanted.length === 0) return [];
  const res = await platform().confluence(`/wiki/api/v2/spaces?keys=${encodeURIComponent(wanted.join(','))}&limit=250`);
  if (isGone(res)) return [];
  if (!res.ok) fail('space lookup', res);
  const found = asArray(asRecord(await res.json()).results)
    .map((s) => ({ key: String(s.key ?? ''), id: String(s.id ?? '') }))
    .filter((s) => s.key && s.id);
  // Keep the order the owner chose in Setup; the API order is not promised.
  return wanted.flatMap((k) => found.filter((s) => s.key.toLowerCase() === k.toLowerCase()).slice(0, 1));
}

/**
 * One page of a space's pages with bodies. `cursor` is the v2 `cursor` from the previous call's next link.
 * `skipped` is true when the app cannot read the space (403 or 404): the caller counts it and moves on.
 */
export async function listPages(
  spaceId: string,
  spaceKey: string,
  cursor: string | null,
  limit: number = PAGE_LIST_LIMIT,
): Promise<{ pages: ConfluencePage[]; next: string | null; skipped?: true }> {
  // status=current: the default also returns archived pages, which nobody cites.
  let path = `/wiki/api/v2/spaces/${encodeURIComponent(spaceId)}/pages?body-format=storage&status=current&limit=${limit}`;
  if (cursor) path += `&cursor=${encodeURIComponent(cursor)}`;
  const res = await platform().confluence(path);
  if (isGone(res)) return { pages: [], next: null, skipped: true };
  if (!res.ok) fail(`page list for space ${spaceId}`, res);
  const body = asRecord(await res.json());
  return { pages: asArray(body.results).map((r) => toPage(r, spaceKey)), next: nextCursor(body) };
}

/** null when the page is gone or the app cannot read it. */
export async function getPage(pageId: string): Promise<ConfluencePage | null> {
  const res = await platform().confluence(`/wiki/api/v2/pages/${encodeURIComponent(pageId)}?body-format=storage`);
  if (isGone(res)) return null;
  if (!res.ok) fail(`page ${pageId} read`, res);
  const raw = asRecord(await res.json());
  // The page response carries the space id only; the sections store the key, so one more call turns it into the key.
  const spaceRes = await platform().confluence(`/wiki/api/v2/spaces/${encodeURIComponent(String(raw.spaceId ?? ''))}`);
  if (isGone(spaceRes)) return null;
  if (!spaceRes.ok) fail(`space ${String(raw.spaceId)} read`, spaceRes);
  const key = asRecord(await spaceRes.json()).key;
  return toPage(raw, typeof key === 'string' ? key : '');
}

/** Current version number and time of each page, without bodies (the sweep). Missing pages are left out. */
export async function getPageVersions(pageIds: string[]): Promise<Record<string, { version: number; createdAt: string }>> {
  const out: Record<string, { version: number; createdAt: string }> = {};
  const take = (raw: Raw): void => {
    const v = asRecord(raw.version);
    if (raw.id === undefined || v.number === undefined) return;
    out[String(raw.id)] = { version: Number(v.number), createdAt: typeof v.createdAt === 'string' ? v.createdAt : '' };
  };
  for (let i = 0; i < pageIds.length; i += VERSION_BATCH) {
    const batch = pageIds.slice(i, i + VERSION_BATCH);
    const res = await platform().confluence(`/wiki/api/v2/pages?id=${batch.map(encodeURIComponent).join(',')}&status=current&limit=${VERSION_BATCH}`);
    if (res.ok) {
      asArray(asRecord(await res.json()).results).forEach(take);
    } else if (isGone(res)) {
      // The id list was refused as a whole; ask one page at a time so one hidden page does not hide the rest.
      for (const id of batch) {
        const one = await platform().confluence(`/wiki/api/v2/pages/${encodeURIComponent(id)}`);
        if (isGone(one)) continue;
        if (!one.ok) fail(`page ${id} version read`, one);
        take(asRecord(await one.json()));
      }
    } else {
      fail('page version read', res);
    }
  }
  return out;
}
