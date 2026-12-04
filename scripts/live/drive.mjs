// Drives the StillTrue Custom UI on the build site in the signed-in Chrome profile.
// Usage: node scripts/live/drive.mjs <steps.json> [--dark]
// steps.json: { "url": "/path or https://...", "steps": [ ... ] } where each step is one of
//   { "click": "Button text" }              clicks the first button, link, tab or list option with that text, in the app frame
//   { "clickPage": "Text" }                  same, in the host page (Jira or Confluence) rather than the app
//   { "clickLabel": "Apps" }                 clicks the first host-page control with that accessible label
//   { "labels": true }                       prints the host page's button labels (to find a clickLabel)
//   { "fill": "label or placeholder", "value": "text" }   fills a field in the app frame
//   { "fillFile": "label or placeholder", "path": "/abs/file" }  fills a field with a file's text
//   { "waitText": "text", "timeout": 120000 } waits until the app frame shows that text
//   { "wait": 5000 }
//   { "shot": "/abs/out.png", "full": true }
//   { "dump": true }                          prints the app frame's visible text
//   { "goto": "/path" }
// The app frame is the first frame whose URL is a Forge CDN URL. Exit 1 on the first failed step.
import { readFileSync } from 'node:fs';
import { openCopy, BUILD_SITE } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const abs = (u) => (u.startsWith('http') ? u : `${BUILD_SITE}${u}`);
const ctx = await openCopy({ headless: true, colorScheme: process.argv.includes('--dark') ? 'dark' : 'light' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, Number(process.env.CONSOLE_MAX ?? 300))); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 1500)));
// INVOKE_LOG=key1,key2 prints the raw backend answer to those resolver calls (Forge reshapes some values, e.g. null to {}).
const invokeKeys = (process.env.INVOKE_LOG ?? '').split(',').filter(Boolean);
if (invokeKeys.length) {
  page.on('response', async (r) => {
    const post = r.request().postData() ?? '';
    if (!invokeKeys.some((k) => post.includes(k))) return;
    console.log('[invoke]', r.status(), post.slice(0, 300), '=>', (await r.text().catch(() => '')).slice(0, 1500));
  });
}

async function appFrame(timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const f of page.frames()) {
      if (/cdn\.prod\.atlassian-dev\.net|forge/.test(f.url()) && (await f.locator('body').innerText().catch(() => '')).trim()) return f;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error('No app frame');
}

async function dump(f) {
  console.log((await f.locator('body').innerText().catch(() => '')).slice(0, Number(process.env.DUMP_MAX ?? 4000)));
}

let code = 0;
try {
  await page.goto(abs(spec.url), { waitUntil: 'domcontentloaded', timeout: 90_000 });
  for (const [i, s] of spec.steps.entries()) {
    console.log(`step ${i + 1}: ${JSON.stringify(s).slice(0, 120)}`);
    if (s.goto) await page.goto(abs(s.goto), { waitUntil: 'domcontentloaded', timeout: 90_000 });
    else if (s.wait) await page.waitForTimeout(s.wait);
    else if (s.click) {
      const f = await appFrame();
      const loc = f.getByRole('button', { name: s.click, exact: false }).or(f.getByRole('link', { name: s.click, exact: false })).or(f.getByRole('tab', { name: s.click, exact: false })).or(f.getByRole('option', { name: s.click, exact: false }));
      await loc.first().click({ timeout: s.timeout ?? 30_000 });
    } else if (s.labels) {
      const names = await page.locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.textContent?.trim() || e.querySelector('[aria-label]')?.getAttribute('aria-label') || `?${e.getAttribute('data-testid')}`));
      console.log('labels:', [...new Set(names)].join(' | ').slice(0, 3000));
    } else if (s.clickLabel) {
      await page.getByRole('button', { name: s.clickLabel, exact: !!s.exact }).or(page.getByLabel(s.clickLabel, { exact: !!s.exact })).first().click({ timeout: s.timeout ?? 30_000 });
    } else if (s.clickPage) {
      await page.getByText(s.clickPage, { exact: false }).first().click({ timeout: s.timeout ?? 30_000 });
    } else if (s.fill || s.fillFile) {
      const f = await appFrame();
      const label = s.fill ?? s.fillFile;
      const value = s.fillFile ? readFileSync(s.path, 'utf8') : s.value;
      const loc = f.getByLabel(label, { exact: false }).or(f.getByPlaceholder(label, { exact: false }));
      await loc.first().fill(value, { timeout: s.timeout ?? 30_000 });
    } else if (s.waitText) {
      const f = await appFrame();
      await f.getByText(s.waitText, { exact: false }).first().waitFor({ timeout: s.timeout ?? 120_000 });
    } else if (s.shot) {
      await page.screenshot({ path: s.shot, fullPage: !!s.full });
      console.log('saved', s.shot);
    } else if (s.dump) {
      await dump(await appFrame());
    } else if (s.contrast) {
      // Measures each match's computed text color against the first opaque background up its ancestors
      // (WCAG relative luminance), plus its font size, so readability is checked on the real page.
      const f = await appFrame();
      const rows = await f.locator(s.contrast).evaluateAll((els) => {
        const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number);
        const lum = ([r, g, b]) => [r, g, b].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        // Runs in the app frame, so the page's own window gives the computed styles.
        const view = els[0]?.ownerDocument.defaultView;
        return els.map((el) => {
          const cs = view.getComputedStyle(el);
          let bg = null;
          for (let n = el; n && !bg; n = n.parentElement) {
            const c = rgb(view.getComputedStyle(n).backgroundColor);
            if (c.length >= 3 && (c[3] ?? 1) === 1) bg = c;
          }
          bg ??= [255, 255, 255];
          const [a, b] = [lum(rgb(cs.color)), lum(bg)].sort((x, y) => y - x);
          return { text: el.textContent.trim().slice(0, 30), color: cs.color, bg: `rgb(${bg.slice(0, 3).join(', ')})`, size: cs.fontSize, ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
        });
      });
      console.log('contrast:', JSON.stringify(rows));
    }
  }
} catch (e) {
  console.log('FAILED:', String(e).slice(0, 600));
  const f = await appFrame(5_000).catch(() => null);
  if (f) await dump(f);
  code = 1;
} finally {
  await ctx.close();
}
process.exit(code);
