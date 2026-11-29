// WP-04: Confluence REST v2 reads through `platform().confluence` (as the app).
// GET /wiki/api/v2/spaces?keys=..., GET /wiki/api/v2/spaces/{id}/pages?body-format=storage&limit=25,
// GET /wiki/api/v2/pages/{id}?body-format=storage.
import { notImplemented } from '../stub';

export interface ConfluencePage {
  id: string;
  title: string;
  spaceKey: string;
  version: number;
  /** ISO time the version was created: change-event delay is measured from it. */
  versionCreatedAt: string;
  bodyStorage: string;
}

export async function findSpaceIds(keys: string[]): Promise<{ key: string; id: string }[]> { notImplemented('WP-04', keys); }

/** One page of a space's pages with bodies. `cursor` is the v2 `cursor` from the previous call's next link. */
export async function listPages(spaceId: string, spaceKey: string, cursor: string | null): Promise<{ pages: ConfluencePage[]; next: string | null }> { notImplemented('WP-04', spaceId, spaceKey, cursor); }

/** null when the page is gone or the app cannot read it. */
export async function getPage(pageId: string): Promise<ConfluencePage | null> { notImplemented('WP-04', pageId); }

/** Current version number and time of each page, without bodies (the sweep). Missing pages are left out. */
export async function getPageVersions(pageIds: string[]): Promise<Record<string, { version: number; createdAt: string }>> { notImplemented('WP-04', pageIds); }
