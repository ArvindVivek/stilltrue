// WP-02: splits a Confluence storage-format body into sections by h1 to h3 (design 2.4 index step 2).
// anchor = slug(heading), with "-2", "-3", ... added for repeats of the same slug in page order,
// e.g. "access-control", then "access-control-2". "intro" is always held for the intro section.
// Text before the first heading becomes a section with heading = page title and anchor "intro".
//
// Sections are flat: a section ends at the next h1 to h3 of any level, so an h2 edit is reported once,
// not once for the h2 and again for the h1 that contains it. A heading with no text under it (an h1 that
// only groups h2s) gives no section, but it still takes its anchor so later anchors never shift.
// h4 to h6 stay inside their parent section: in real policy pages they label sub-points ("Exceptions",
// "Owner") that only make sense next to the parent text, and each one alone is too small to cite.
//
// No DOM library: a small tolerant tokenizer plus a renderer that knows the storage-format elements.
// Nothing here throws on malformed input; unknown tags are inline, stray close tags are ignored.
import type { Section } from '../contracts';
import { SECTION_TEXT_CAP } from '../config';
import { sectionHash, sectionId, slugify } from './hash';

export interface PageInput {
  pageId: string;
  pageTitle: string;
  spaceKey: string;
  pageVersion: number;
  bodyStorage: string;
}

export function splitSections(page: PageInput): Section[] {
  const tokens = tokenize(page.bodyStorage ?? '');
  const boundaries = findHeadings(tokens);
  const used = new Set<string>();
  const sections: Section[] = [];
  const add = (anchor: string, heading: string, body: Token[]) => {
    const full = render(body);
    if (!full.trim()) return;
    sections.push({
      id: sectionId(page.pageId, anchor), pageId: page.pageId, pageTitle: page.pageTitle, spaceKey: page.spaceKey,
      pageVersion: page.pageVersion, anchor, heading, text: capText(full), hash: sectionHash(full),
    });
  };
  // The hash covers the full text, so an edit past the cap is still seen; only the stored text is capped.
  add(takeAnchor(used, 'intro'), page.pageTitle.replace(/\s+/g, ' ').trim(),
    tokens.slice(0, boundaries.length ? boundaries[0].start : tokens.length));
  boundaries.forEach((b, k) => {
    const end = k + 1 < boundaries.length ? boundaries[k + 1].start : tokens.length;
    add(takeAnchor(used, slugify(b.heading) || 'section'), b.heading, tokens.slice(b.contentStart, end));
  });
  return sections;
}

/** Plain text of a storage-format fragment: tags removed, entities decoded, block breaks kept as newlines. */
export function storageToText(html: string): string {
  return render(tokenize(html ?? ''));
}

function takeAnchor(used: Set<string>, base: string): string {
  let anchor = base;
  for (let k = 2; used.has(anchor); k++) anchor = `${base}-${k}`;
  used.add(anchor);
  return anchor;
}

/** Cuts at SECTION_TEXT_CAP, at the last space when one is near, never inside a surrogate pair. */
function capText(text: string): string {
  if (text.length <= SECTION_TEXT_CAP) return text;
  let cut = text.slice(0, SECTION_TEXT_CAP);
  const space = cut.search(/\s\S*$/);
  if (space > SECTION_TEXT_CAP - 200) cut = cut.slice(0, space);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

// ---------------------------------------------------------------------------------------------
// Tokenizer

type Token =
  | { t: 'open'; name: string; attrs: Record<string, string>; selfClosing: boolean }
  | { t: 'close'; name: string }
  | { t: 'text'; text: string } // entities still encoded
  | { t: 'cdata'; text: string }; // literal

const TAG_NAME = /[A-Za-z][A-Za-z0-9:_.-]*/y;
const ATTR = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function tokenize(html: string): Token[] {
  const out: Token[] = [];
  const n = html.length;
  let i = 0;
  let textStart = 0;
  const flush = (end: number) => {
    if (end > textStart) out.push({ t: 'text', text: html.slice(textStart, end) });
  };
  const skipTo = (from: number, marker: string) => {
    const end = html.indexOf(marker, from);
    return end < 0 ? n : end + marker.length;
  };
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      flush(lt);
      i = textStart = skipTo(lt + 4, '-->');
      continue;
    }
    if (html.startsWith('<![CDATA[', lt)) {
      flush(lt);
      const end = html.indexOf(']]>', lt + 9);
      out.push({ t: 'cdata', text: html.slice(lt + 9, end < 0 ? n : end) });
      i = textStart = end < 0 ? n : end + 3;
      continue;
    }
    const next = html.charAt(lt + 1);
    if (next === '!' || next === '?') {
      flush(lt);
      i = textStart = skipTo(lt + 2, '>');
      continue;
    }
    const isClose = next === '/';
    TAG_NAME.lastIndex = lt + (isClose ? 2 : 1);
    const m = TAG_NAME.exec(html);
    if (!m) {
      i = lt + 1; // a literal "<", kept as text
      continue;
    }
    const afterName = TAG_NAME.lastIndex;
    let j = afterName;
    let quote = '';
    for (; j < n; j++) {
      const c = html[j];
      if (quote) { if (c === quote) quote = ''; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (j >= n) j = html.indexOf('>', afterName); // an unclosed quote: end at the first ">"
    if (j < 0) {
      i = lt + 1;
      continue;
    }
    flush(lt);
    const name = m[0].toLowerCase();
    const inner = html.slice(afterName, j);
    if (isClose) out.push({ t: 'close', name });
    else out.push({ t: 'open', name, attrs: parseAttrs(inner), selfClosing: /\/\s*$/.test(inner) });
    i = textStart = j + 1;
  }
  flush(n);
  return out;
}

function parseAttrs(inner: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of inner.matchAll(ATTR)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

// ---------------------------------------------------------------------------------------------
// Entities

// Latin-1 names for U+00A0 to U+00FF, in code point order.
const LATIN1 = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 '
  + 'acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring '
  + 'AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times '
  + 'Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute '
  + 'ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc '
  + 'uuml yacute thorn yuml').split(' ');

const NAMED: Record<string, number> = {
  amp: 0x26, lt: 0x3c, gt: 0x3e, quot: 0x22, apos: 0x27,
  OElig: 0x152, oelig: 0x153, Scaron: 0x160, scaron: 0x161, Yuml: 0x178, fnof: 0x192, circ: 0x2c6, tilde: 0x2dc,
  ensp: 0x2002, emsp: 0x2003, thinsp: 0x2009, zwnj: 0x200c, zwj: 0x200d, lrm: 0x200e, rlm: 0x200f,
  ndash: 0x2013, mdash: 0x2014, lsquo: 0x2018, rsquo: 0x2019, sbquo: 0x201a, ldquo: 0x201c, rdquo: 0x201d,
  bdquo: 0x201e, dagger: 0x2020, Dagger: 0x2021, bull: 0x2022, hellip: 0x2026, permil: 0x2030, prime: 0x2032,
  Prime: 0x2033, lsaquo: 0x2039, rsaquo: 0x203a, euro: 0x20ac, trade: 0x2122, larr: 0x2190, uarr: 0x2191,
  rarr: 0x2192, darr: 0x2193, harr: 0x2194, minus: 0x2212, ne: 0x2260, le: 0x2264, ge: 0x2265, check: 0x2713,
};
LATIN1.forEach((name, k) => { NAMED[name] = 0xa0 + k; });

// Numeric references 128 to 159 come from Word pastes and mean Windows-1252, as browsers read them.
const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x84: 0x201e, 0x85: 0x2026, 0x8b: 0x2039, 0x91: 0x2018, 0x92: 0x2019,
  0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x99: 0x2122, 0x9b: 0x203a,
};

/** Decodes named, decimal and hex character references. Unknown names stay as written. */
export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#[0-9]{1,8}|#[xX][0-9a-fA-F]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g, (whole, body: string) => {
    if (body[0] === '#') {
      let cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      cp = CP1252[cp] ?? cp;
      if (!cp || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return String.fromCharCode(0xfffd);
      return String.fromCodePoint(cp);
    }
    const cp = Object.hasOwn(NAMED, body) ? NAMED[body] : undefined;
    return cp === undefined ? whole : String.fromCodePoint(cp);
  });
}

// ---------------------------------------------------------------------------------------------
// Renderer

const VOID = new Set(['br', 'hr', 'img', 'col', 'input', 'meta', 'link', 'wbr', 'area', 'base', 'source', 'embed',
  'param', 'track', 'time']);

// Elements whose content is not page text. Macro parameters (colors, titles, ids) and ADF attributes are
// settings; placeholders are editor hints; ADF fallbacks repeat the ADF content. Struck-through text
// (del, s, strike) is dropped because a strike is how editors mark a statement as no longer true:
// striking "AES-128" must change the text, not leave it the same.
const SKIP = new Set(['ac:parameter', 'ac:default-parameter', 'ac:placeholder', 'ac:task-id', 'ac:task-uuid',
  'ac:adf-attribute', 'ac:adf-fallback', 'ac:image', 'ac:emoticon', 'script', 'style', 'head', 'title',
  'del', 's', 'strike']);
// Macros whose body is markup or settings, not prose.
const SKIP_MACROS = new Set(['html', 'html-include', 'widget', 'iframe']);

const BLOCK = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'table', 'thead', 'tbody',
  'tfoot', 'caption', 'blockquote', 'dl', 'dt', 'dd', 'section', 'article', 'header', 'footer', 'figure',
  'figcaption', 'ac:structured-macro', 'ac:macro', 'ac:rich-text-body', 'ac:layout', 'ac:layout-section',
  'ac:layout-cell', 'ac:task-list', 'ac:adf-extension', 'ac:adf-node', 'ac:adf-content']);

type FrameKind = 'skip' | 'block' | 'inline' | 'cell' | 'row' | 'pre' | 'link' | 'task' | 'task-status' | 'task-body';

interface Frame { name: string; kind: FrameKind; start: number; data: string; cells: number; }

function isSkip(name: string, attrs: Record<string, string>): boolean {
  if (SKIP.has(name)) return true;
  return (name === 'ac:structured-macro' || name === 'ac:macro') && SKIP_MACROS.has((attrs['ac:name'] ?? '').toLowerCase());
}

function frameKind(name: string, attrs: Record<string, string>): FrameKind {
  if (isSkip(name, attrs)) return 'skip';
  switch (name) {
    case 'td': case 'th': return 'cell';
    case 'tr': return 'row';
    case 'pre': case 'ac:plain-text-body': return 'pre';
    case 'ac:link': return 'link';
    case 'ac:task': return 'task';
    case 'ac:task-status': return 'task-status';
    case 'ac:task-body': return 'task-body';
    default: return BLOCK.has(name) ? 'block' : 'inline';
  }
}

function render(tokens: Token[]): string {
  let out = '';
  const stack: Frame[] = [];
  let skip = 0;
  let cell = 0;
  let pre = 0;
  let capture: Frame | null = null;

  const emit = (s: string) => {
    if (skip > 0 || !s) return;
    if (capture) { capture.data += s; return; }
    out += cell > 0 ? s.replace(/\n/g, ' ') : s;
  };
  const newline = () => emit('\n');
  const nearest = (kind: FrameKind) => {
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k].kind === kind) return stack[k];
    return null;
  };

  const openFrame = (f: Frame) => {
    switch (f.kind) {
      case 'skip': skip++; break;
      case 'block': newline(); break;
      case 'row': newline(); break;
      case 'cell': {
        const row = nearest('row');
        if (row) { if (row.cells > 0) emit(' | '); row.cells++; } else emit(' ');
        cell++;
        break;
      }
      case 'pre': newline(); pre++; break;
      case 'link': f.start = out.length; break;
      case 'task': newline(); break;
      case 'task-status': if (skip === 0 && !capture) capture = f; break;
      case 'task-body': {
        const status = (nearest('task')?.data ?? '').trim().toLowerCase();
        if (status === 'complete') emit('[x] ');
        else if (status === 'incomplete') emit('[ ] ');
        break;
      }
      default: break;
    }
  };

  const closeFrame = (f: Frame) => {
    switch (f.kind) {
      case 'skip': skip--; break;
      case 'block': case 'row': case 'task': newline(); break;
      case 'cell': cell--; break;
      case 'pre': pre--; newline(); break;
      case 'link':
        // A link with no body shows its target: the linked page title, file name or URL.
        if (f.data && !/\S/.test(out.slice(f.start))) emit(f.data);
        break;
      case 'task-status':
        if (capture === f) {
          capture = null;
          const task = nearest('task');
          if (task) task.data = f.data;
        }
        break;
      default: break;
    }
  };

  for (const tok of tokens) {
    if (tok.t === 'text') {
      const text = decodeEntities(tok.text);
      emit(pre > 0 ? text : text.replace(/\s+/g, ' '));
      continue;
    }
    if (tok.t === 'cdata') {
      emit(tok.text);
      continue;
    }
    if (tok.t === 'close') {
      let k = stack.length - 1;
      while (k >= 0 && stack[k].name !== tok.name) k--;
      if (k < 0) continue; // stray close tag
      while (stack.length > k) closeFrame(stack.pop() as Frame);
      continue;
    }
    const { name, attrs } = tok;
    if (name === 'br' || name === 'hr') { newline(); continue; }
    if (name === 'time') {
      // Confluence dates are <time datetime="2026-12-01" /> with no text inside.
      if (attrs.datetime) emit(attrs.datetime);
      continue;
    }
    if (name.startsWith('ri:')) {
      // Resource identifiers have no text; inside a link they name its target.
      const link = nearest('link');
      if (link && !link.data) {
        link.data = attrs['ri:content-title'] ?? attrs['ri:filename'] ?? attrs['ri:value'] ?? attrs['ri:space-key'] ?? '';
      }
      continue;
    }
    if (VOID.has(name)) continue;
    const frame: Frame = { name, kind: frameKind(name, attrs), start: 0, data: '', cells: 0 };
    stack.push(frame);
    openFrame(frame);
    if (tok.selfClosing) closeFrame(stack.pop() as Frame);
  }
  while (stack.length) closeFrame(stack.pop() as Frame);

  return out
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !/^[|\s]*$/.test(line))
    .join('\n');
}

// ---------------------------------------------------------------------------------------------
// Heading boundaries

const SPLIT_HEADINGS = new Set(['h1', 'h2', 'h3']);
// An unclosed heading ends at the next block start, so "<h2>Title<p>Body" still reads as a heading.
const HEADING_STOP = new Set(['p', 'div', 'table', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'pre', 'ac:structured-macro', 'ac:layout', 'ac:layout-section', 'ac:layout-cell', 'ac:task-list']);

interface Boundary { start: number; contentStart: number; heading: string; }

/**
 * h1 to h3 headings that start a section, with the token where their content starts. Headings inside a
 * table do not split (a heading in a cell is part of that row), nor do headings in skipped content.
 */
function findHeadings(tokens: Token[]): Boundary[] {
  const found: Boundary[] = [];
  const stack: { name: string; skip: boolean }[] = [];
  let tables = 0;
  let skips = 0;
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.t === 'open' && SPLIT_HEADINGS.has(tok.name) && !tok.selfClosing && tables === 0 && skips === 0) {
      let j = i + 1;
      let depth = 0;
      for (; j < tokens.length; j++) {
        const t = tokens[j];
        if (t.t === 'open' && t.name === tok.name && !t.selfClosing) depth++;
        else if (t.t === 'close' && t.name === tok.name) { if (depth === 0) break; depth--; }
        else if (t.t === 'open' && depth === 0 && HEADING_STOP.has(t.name)) break;
      }
      const heading = render(tokens.slice(i + 1, j)).replace(/\s+/g, ' ').trim();
      if (heading) {
        const closes = j < tokens.length && tokens[j].t === 'close' && (tokens[j] as { name: string }).name === tok.name;
        const contentStart = closes ? j + 1 : j;
        found.push({ start: i, contentStart, heading });
        i = contentStart;
        continue;
      }
      // An empty heading (often "<h2><br/></h2>") is not a boundary; it stays in the current section.
    }
    if (tok.t === 'open' && !tok.selfClosing && !VOID.has(tok.name) && !tok.name.startsWith('ri:')) {
      const skip = isSkip(tok.name, tok.attrs);
      stack.push({ name: tok.name, skip });
      if (skip) skips++;
      if (tok.name === 'table') tables++;
    } else if (tok.t === 'close') {
      let k = stack.length - 1;
      while (k >= 0 && stack[k].name !== tok.name) k--;
      while (k >= 0 && stack.length > k) {
        const f = stack.pop() as { name: string; skip: boolean };
        if (f.skip) skips--;
        if (f.name === 'table') tables--;
      }
    }
    i++;
  }
  return found;
}
