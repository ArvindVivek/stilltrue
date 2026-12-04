// Opens a page on the build site in the signed-in Chrome profile and saves a screenshot.
// Usage: node scripts/live/shot.mjs <url or /path> <out.png> [waitMs] [--dark] [--full]
// Prints the page title and the visible text of every Forge app iframe (first 1500 chars each),
// so a run can be judged from the terminal before opening the image.
import { openCopy, BUILD_SITE } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const [, , target, out, waitArg] = process.argv;
if (!target || !out) {
  console.error('Usage: shot.mjs <url or /path> <out.png> [waitMs] [--dark] [--full]');
  process.exit(2);
}
const url = target.startsWith('http') ? target : `${BUILD_SITE}${target}`;
const dark = process.argv.includes('--dark');
const ctx = await openCopy({ headless: true, colorScheme: dark ? 'dark' : 'light' });
try {
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForTimeout(Number(waitArg) || 15_000);
  console.log('title:', await page.title());
  for (const f of page.frames()) {
    if (!/forge|atlassian-dev|cdn\.prod/.test(f.url())) continue;
    const text = await f.locator('body').innerText({ timeout: 5_000 }).catch(() => '');
    if (text.trim()) console.log(`--- frame ${f.url().slice(0, 80)}\n${text.slice(0, 1500)}`);
  }
  await page.screenshot({ path: out, fullPage: process.argv.includes('--full') });
  console.log('saved', out);
} finally {
  await ctx.close();
}
