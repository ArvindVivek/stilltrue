// WP-02: splits a Confluence storage-format body into sections by h1 to h3 (design 2.4 index step 2).
// anchor = slug(heading) + "-" + ordinal among same-slug headings (1-based), e.g. "backups-1".
// Text before the first heading becomes a section with heading = page title and slug "intro".
import type { Section } from '../contracts';
import { notImplemented } from '../stub';

export interface PageInput {
  pageId: string;
  pageTitle: string;
  spaceKey: string;
  pageVersion: number;
  bodyStorage: string;
}

export function splitSections(page: PageInput): Section[] { notImplemented('WP-02', page); }

/** Plain text of a storage-format fragment: tags removed, entities decoded, block breaks kept as newlines. */
export function storageToText(html: string): string { notImplemented('WP-02', html); }
