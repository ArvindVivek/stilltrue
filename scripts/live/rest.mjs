// Calls site REST endpoints as the signed-in user, to check what an endpoint answers on the build site.
// Usage: node scripts/live/rest.mjs "GET /wiki/rest/api/space/KEY" ["POST /path {json body}" ...]
// Prints the status and the first 600 characters of each reply (REST_MAX=<n> for more). Read calls only unless a body is given.
import { openCopy, BUILD_SITE } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const ctx = await openCopy({ headless: true });
const page = await ctx.newPage();
const max = Number(process.env.REST_MAX ?? 600);
await page.goto(`${BUILD_SITE}/wiki/home`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
for (const arg of process.argv.slice(2)) {
  const m = /^(GET|POST|PUT|DELETE)\s+(\S+)\s*(.*)$/s.exec(arg);
  if (!m) { console.log('bad call:', arg); continue; }
  const [, method, path, body] = m;
  const out = await page.evaluate(async ({ method, path, body, max }) => {
    const r = await fetch(path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Atlassian-Token': 'no-check' },
      body: body || undefined,
    });
    return { status: r.status, text: (await r.text()).slice(0, max) };
  }, { method, path, body, max });
  console.log(`${method} ${path} -> ${out.status}\n${out.text}\n`);
}
await ctx.close();
