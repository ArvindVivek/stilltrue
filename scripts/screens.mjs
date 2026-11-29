// Captures every state of every StillTrue screen against the fake backend (static/ui/src/mock), in light and dark, at
// devicePixelRatio 2, into docs/screens/<scene>-<theme>.png, and measures the text contrast of each capture (WCAG
// ratio, bar 4.5:1 for all text). Modeled on why-red/static/app/scripts/screens.mjs.
// Run: npm run screens [-- --only=panel,grid]   (a name filter; comma separated substrings)
// It builds the UI with STILLTRUE_MOCK=1 (a vite alias for '@forge/bridge', see vite.config.ts) into a temp folder,
// serves it with Vite preview and exits 1 if a page threw, scrolls sideways, has text under the bar or a step
// found nothing to click. No Forge, no network. Playwright is not a dependency of this repo; the npm script resolves
// it from the Kitchen Labs install through NODE_PATH (an ES import ignores NODE_PATH, a CommonJS require honors it).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(repoRoot, 'docs', 'screens');
const BAR = 4.5;
const WIDE = 1280; // a Jira global page on a laptop
const NARROW = 390; // a phone
const PANEL = 560; // the issue panel column
const THEMES = ['light', 'dark'];

const click = (name) => async (page) => {
  const target = page.getByRole('button', { name }).or(page.getByRole('tab', { name })).first();
  await target.click({ timeout: 4000 });
  await page.waitForTimeout(700);
};
const tab = (name) => click(name);
const fill = (label, text) => async (page) => {
  await page.getByLabel(label).first().fill(text);
};
const wait = (ms) => async (page) => page.waitForTimeout(ms);
const QUESTIONS = 'Do you encrypt customer data at rest?\nHow often are backups taken?';
const draft = [fill(/Paste a column/, QUESTIONS), click(/^Draft answers$/), wait(1200)];
const recordFill = [click(/Record answers you already sent/), fill(/Question and answer sent/, 'Do you encrypt backups?\tYes, all backups use AES-256.')];

/**
 * name: file name part. q: the mock URL params (module, state, path, issue). steps: what to do before the capture.
 * loading: the page is captured while it still loads. width: viewport width.
 */
const panel = (name, state, steps = [], extra = {}) => ({ name: `panel-${name}`, q: { module: 'panel', state }, width: PANEL, steps, ...extra });
const app = (name, state, steps = [], extra = {}) => ({ name: `app-${name}`, q: { module: 'app', state, ...(extra.path ? { path: extra.path } : {}) }, steps, ...extra });
const gridPath = { path: '/review/r-globex' };
/** Setup, with the second who-to-ask row switched from the chosen person to its search box. */
const people = [tab('Setup'), click(/^Person 2: /)];

const SCENES = [
  // Issue panel (design screen A)
  panel('loading', 'loading', [], { loading: true }),
  panel('error', 'error'),
  panel('not-available', 'notavailable'),
  panel('not-set-up', 'notsetup'),
  panel('paste', 'paste'),
  panel('paste-filled', 'paste', [fill(/Paste a column/, QUESTIONS)]),
  panel('drafting-start-error', 'save-error', draft),
  panel('ai-limit', 'cap', draft),
  panel('drafting', 'drafting'),
  panel('drafting-failed', 'job-failed', draft),
  panel('drafted', 'drafted'),
  panel('sent-at-risk', 'sent'),
  panel('sent-quiet', 'sent-quiet'),
  panel('change-diff', 'sent', [click(/see the change/i)]),
  // Record answers already sent (design screen G)
  panel('record-paste', 'paste', [click(/Record answers you already sent/)]),
  panel('record-pasted', 'paste', recordFill),
  panel('record-proposing', 'running', [...recordFill, click(/Find sources/), wait(500)]),
  panel('record-parse-error', 'save-error', [...recordFill, click(/Find sources/), wait(500)]),
  panel('record-confirm', 'paste', [...recordFill, click(/Find sources/), wait(2600)]),
  panel('record-decided', 'paste', [...recordFill, click(/Find sources/), wait(2600), click(/Confirm top suggestion for all rows/)]),
  panel('record-saved', 'paste', [...recordFill, click(/Find sources/), wait(2600), click(/Confirm top suggestion for all rows/), click(/Save to the record/), wait(400)]),
  // Reviews tab (screen C) and the grid (screen B)
  app('reviews', ''),
  app('reviews-narrow', '', [], { width: NARROW }),
  app('reviews-loading', 'loading', [], { loading: true }),
  app('reviews-error', 'error'),
  app('reviews-empty', 'empty'),
  app('reviews-record-ask', '', [click(/Record answers you already sent/)]),
  app('grid', '', [], gridPath),
  app('grid-narrow', '', [], { ...gridPath, width: NARROW }),
  app('grid-loading', 'loading', [], { ...gridPath, loading: true }),
  app('grid-error', 'error', [], gridPath),
  app('grid-empty', 'grid-empty', [], gridPath),
  app('grid-approve-error', 'save-error', [click(/Approve answer 3/)], gridPath),
  app('grid-exported', '', [click(/Export CSV/)], gridPath),
  // Changes (screen D, hero)
  app('changes', '', [tab('Changes')]),
  app('changes-narrow', '', [tab('Changes')], { width: NARROW }),
  app('changes-loading', 'loading', [tab('Changes')], { loading: true }),
  app('changes-error', 'error', [tab('Changes')]),
  app('changes-list-error', 'list-error', [tab('Changes')]),
  app('changes-empty', 'empty', [tab('Changes')]),
  app('changes-diff', '', [tab('Changes'), click(/See the change/)]),
  app('changes-diff-narrow', '', [tab('Changes'), click(/See the change/)], { width: NARROW }),
  app('changes-reopened', '', [tab('Changes'), click(/Reopen/), wait(300)]),
  app('changes-reopen-error', 'save-error', [tab('Changes'), click(/Reopen/), wait(300)]),
  app('changes-resolve-error', 'save-error', [tab('Changes'), click(/Mark resolved/), wait(300)]),
  app('changes-check-running', 'running', [tab('Changes'), click(/^Check now$/), wait(500)]),
  app('changes-check-done', '', [tab('Changes'), click(/^Check now$/), wait(2600)]),
  app('changes-check-failed', 'job-failed', [tab('Changes'), click(/^Check now$/), wait(1500)]),
  app('changes-check-start-error', 'save-error', [tab('Changes'), click(/^Check now$/), wait(300)]),
  // Proof run (screen E, hero)
  app('proof', '', [tab('Proof run')]),
  app('proof-narrow', '', [tab('Proof run')], { width: NARROW }),
  app('proof-loading', 'loading', [tab('Proof run')], { loading: true }),
  app('proof-error', 'error', [tab('Proof run')]),
  app('proof-empty', 'empty', [tab('Proof run')]),
  app('proof-running', 'running', [tab('Proof run'), click(/Run the proof/), wait(500)]),
  app('proof-daily-limit', 'daily', [tab('Proof run'), click(/Run the proof/), wait(400)]),
  app('proof-ai-limit', 'cap', [tab('Proof run'), click(/Run the proof/), wait(400)]),
  app('proof-failed', 'job-failed', [tab('Proof run'), click(/Run the proof/), wait(1500)]),
  app('proof-start-error', 'save-error', [tab('Proof run'), click(/Run the proof/), wait(400)]),
  // Setup (screen F)
  app('setup', '', [tab('Setup')]),
  app('setup-narrow', '', [tab('Setup')], { width: NARROW }),
  app('setup-loading', 'loading', [tab('Setup')], { loading: true }),
  app('setup-error', 'error', [tab('Setup')]),
  app('setup-empty', 'empty', [tab('Setup')]),
  app('setup-ai-off', 'ai-off', [tab('Setup')]),
  app('setup-ai-limit', 'cap', [tab('Setup')]),
  app('setup-saved', '', [tab('Setup'), click(/Save setup/), wait(400)]),
  app('setup-save-error', 'save-error', [tab('Setup'), click(/Save setup/), wait(400)]),
  app('setup-job-running', 'running', [tab('Setup'), click(/Re-index/), wait(500)]),
  app('setup-job-failed', 'job-failed', [tab('Setup'), click(/Re-index/), wait(1500)]),
  // Who to ask: the people picker, open on the second row (the wait covers the pause before a search and the answer)
  app('setup-people', '', [...people, fill(/^Person 2$/, 'dan'), wait(900)]),
  app('setup-people-narrow', '', [...people, fill(/^Person 2$/, 'dan'), wait(900)], { width: NARROW }),
  app('setup-people-none', '', [...people, fill(/^Person 2$/, 'zed'), wait(900)]),
  app('setup-people-loading', 'people-loading', [...people, fill(/^Person 2$/, 'dan'), wait(600)]),
  app('setup-people-error', 'people-error', [...people, fill(/^Person 2$/, 'dan'), wait(900)]),
];

/** Runs in the page: text runs under the bar (WCAG ratio against the real rendered background) and cut-off text. */
function measure(bar) {
  const doc = globalThis.document;
  const css = (el) => globalThis.getComputedStyle(el);
  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const parse = (value) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
  const lum = (c) => {
    const f = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  // The page sits on the host's surface (Jira), which the iframe does not paint; the capture paints --ds-surface.
  const surface = parse(css(doc.documentElement).getPropertyValue('--ds-surface') || '#fff').slice(0, 3);
  const backgroundOf = (el) => {
    const layers = [];
    let solid = null;
    for (let n = el; n; n = n.parentElement) {
      const c = parse(css(n).backgroundColor);
      if (c[3] >= 0.999) { solid = c; break; }
      if (c[3] > 0) layers.push(c);
    }
    let color = solid ? solid.slice(0, 3) : surface;
    for (const l of layers.reverse()) color = over(l, color);
    return color;
  };
  const where = (el) => {
    const t = el.closest('[data-testid],[aria-label]');
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${cls}${t ? ` in ${t.getAttribute('data-testid') ?? t.getAttribute('aria-label')}` : ''}`;
  };
  const low = [];
  const cut = [];
  const walker = doc.createTreeWalker(doc.body, globalThis.NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue.replace(/\s+/g, ' ').trim();
    const el = node.parentElement;
    if (!text || !el || ['SCRIPT', 'STYLE'].includes(el.tagName)) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    range.selectNodeContents(node);
    if (![...range.getClientRects()].some((r) => r.width > 1 && r.height > 1)) continue;
    const cs = css(el);
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) opacity *= parseFloat(css(n).opacity);
    const fg = parse(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color);
    const bg = backgroundOf(el);
    const painted = over([fg[0], fg[1], fg[2], fg[3] * opacity], bg);
    const r = ratio(painted, bg);
    const disabled = Boolean(el.closest('button:disabled, input:disabled, textarea:disabled, [aria-disabled="true"]'));
    if (r < bar) low.push({ text: text.slice(0, 40), ratio: Math.round(r * 100) / 100, fg: hex(painted), bg: hex(bg), where: where(el), disabled });
    if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX)) cut.push(`${text.slice(0, 40)} (${where(el)})`);
  }
  const sideways = doc.documentElement.scrollWidth > globalThis.innerWidth + 1;
  return { low, cut: [...new Set(cut)], sideways, width: doc.documentElement.scrollWidth, height: doc.documentElement.scrollHeight };
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const scenes = only ? SCENES.filter((s) => only.some((o) => s.name.includes(o))) : SCENES;
mkdirSync(outDir, { recursive: true });
process.env.STILLTRUE_MOCK = '1';
const configFile = path.join(repoRoot, 'vite.config.ts');
const buildDir = mkdtempSync(path.join(tmpdir(), 'stilltrue-screens-'));
let server;
let browser;
let failed = 0;
let captured = 0;
try {
  await build({ configFile, logLevel: 'error', build: { outDir: buildDir, emptyOutDir: true, chunkSizeWarningLimit: 4000 } });
  server = await preview({ configFile, logLevel: 'error', build: { outDir: buildDir }, preview: { port: 0, host: '127.0.0.1' } });
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
  for (const scene of scenes) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: scene.width ?? WIDE, height: 800 }, deviceScaleFactor: 2, colorScheme: theme,
        locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e)));
      const query = new URLSearchParams(Object.entries(scene.q).filter(([, v]) => v !== '')).toString();
      await page.goto(`${base}?${query}`, { waitUntil: 'load' });
      await page.addStyleTag({ content: 'html { background: var(--ds-surface, #fff); }' });
      await page.waitForTimeout(scene.loading ? 900 : 1300);
      try {
        for (const step of scene.steps ?? []) await step(page);
      } catch (e) {
        problems.push(`step failed: ${String(e.message).split('\n')[0]}`);
      }
      const file = path.join(outDir, `${scene.name}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: true });
      captured += 1;
      const m = await page.evaluate(measure, BAR);
      const enabledLow = m.low.filter((l) => !l.disabled);
      console.log(`${path.relative(repoRoot, file)}  ${m.width}x${m.height}  low ${enabledLow.length}${m.low.length > enabledLow.length ? ` (+${m.low.length - enabledLow.length} disabled)` : ''}`);
      for (const l of m.low) console.log(`  ${l.disabled ? 'disabled ' : ''}${l.ratio}:1 ${l.fg} on ${l.bg}  "${l.text}"  ${l.where}`);
      for (const c of m.cut) console.log(`  cut off: ${c}`);
      if (m.sideways) console.log('  the page scrolls sideways');
      if (problems.length > 0) console.log(`  problems: ${problems.join(' | ').slice(0, 400)}`);
      if (enabledLow.length > 0 || m.sideways || problems.length > 0) failed += 1;
      await context.close();
    }
  }
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  rmSync(buildDir, { recursive: true, force: true });
}
console.log(`${captured} captures (${captured / THEMES.length} states x ${THEMES.length} themes).`);
if (failed > 0) { console.error(`${failed} capture(s) need a look.`); process.exit(1); }
