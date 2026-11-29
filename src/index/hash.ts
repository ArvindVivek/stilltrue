// WP-02: text normalization and hashes (design 2.4 index step 2).
import { createHash } from 'node:crypto';

// Invisible characters that editors insert and readers never see: zero-width space, non-joiner and
// joiner, word joiner, byte-order mark and soft hyphen. Removing them keeps a paste from another tool
// from looking like an edit.
const INVISIBLE = new RegExp('[\\u200B-\\u200D\\u2060\\uFEFF\\u00AD]', 'g');
// Curly, low and prime single quotes, and the backtick-like modifier letter, all read as "'".
const SINGLE_QUOTES = new RegExp('[\\u2018\\u2019\\u201A\\u201B\\u2032\\u02BC]', 'g');
// Curly, low and double-prime double quotes, and guillemets used as quotes, all read as '"'.
const DOUBLE_QUOTES = new RegExp('[\\u201C\\u201D\\u201E\\u201F\\u2033\\u00AB\\u00BB]', 'g');
// Hyphen, non-breaking hyphen, figure dash, en dash, em dash, horizontal bar and minus sign all read as "-".
// "AES–256" and "AES-256" are the same claim; editors swap these silently.
const DASHES = new RegExp('[\\u2010-\\u2015\\u2212\\uFE58\\uFE63\\uFF0D]', 'g');
const ELLIPSIS = new RegExp('\\u2026', 'g');
const COMBINING_MARKS = new RegExp('[\\u0300-\\u036F]', 'g');

/**
 * Collapses every run of whitespace to one space and trims. Also applies NFC, drops invisible
 * characters and unifies smart quotes and dashes, so a whitespace-only or quote-style edit hashes the same.
 * Case is kept on purpose: case-only edits are rare in policy text, and when they happen they can carry
 * meaning (names, region and product codes). A spare change costs one judge call; a missed one leaves a
 * wrong sent answer unflagged.
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(SINGLE_QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, '-')
    .replace(ELLIPSIS, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** sha256 of normalizeText(text): two texts that differ only in whitespace hash the same. */
export function sectionHash(text: string): string {
  return sha256Hex(normalizeText(text));
}

/**
 * sha1(pageId + "#" + anchor), the st_section primary key. The "#" keeps ("1", "23-keys") and
 * ("12", "3-keys") apart; anchors can start with a digit ("2fa").
 */
export function sectionId(pageId: string, anchor: string): string {
  return createHash('sha1').update(`${pageId}#${anchor}`, 'utf8').digest('hex');
}

/**
 * Lowercase, ASCII letters and digits joined by "-", e.g. "Backups & Restore" -> "backups-restore".
 * Accents are folded first ("Données" -> "donnees"). A heading with no ASCII letters or digits gives "".
 */
export function slugify(heading: string): string {
  return heading
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
