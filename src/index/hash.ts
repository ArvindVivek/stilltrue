// WP-02: text normalization and hashes (design 2.4 index step 2).
import { notImplemented } from '../stub';

/** Collapses every run of whitespace to one space and trims. Case is kept. */
export function normalizeText(text: string): string { notImplemented('WP-02', text); }
export function sha256Hex(text: string): string { notImplemented('WP-02', text); }
/** sha256 of normalizeText(text): two texts that differ only in whitespace hash the same. */
export function sectionHash(text: string): string { notImplemented('WP-02', text); }
/** sha1(pageId + anchor), the st_section primary key. */
export function sectionId(pageId: string, anchor: string): string { notImplemented('WP-02', pageId, anchor); }
/** Lowercase, ASCII letters and digits joined by "-", e.g. "Backups & Restore" -> "backups-restore". */
export function slugify(heading: string): string { notImplemented('WP-02', heading); }
