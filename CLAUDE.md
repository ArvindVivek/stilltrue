# StillTrue: operating manual for build sessions

StillTrue is our Codegeist 2026 entry (Apps for Business Teams, plus the Marketplace bonus). Tagline: "Know when answers you already sent to customers go stale." It records which customer was sent each security questionnaire answer (drafted here, or recorded from answers already sent with another tool), and when a cited Confluence page or Jira ticket changes, tells the deal owner which customers were told something that may no longer be true. It also drafts answers from Confluence policies and finished Jira work.

**`docs/build-plan.md` is the source of truth.** It holds the dates, the work packages and who owns which file, the frozen contracts, the gate and the acceptance checks. `docs/design.md` covers product, UX, architecture and prompts. `docs/research.md` holds the evidence and the rivals. When these disagree, the build plan wins, then the design. Update them in the same change that makes them stale.

## Status (keep this true)
- 2026-11-28: the offline core (WP-00 to WP-18, WP-10b and WP-23) runs on the real vendored kit `v0.1.1`; one live check of both model tiers passed through it. See `docs/STATUS.md` for the WP table, gate numbers, the "Kit v0.1.0" section (workarounds kept, kit issues left) and what is waiting on a site. The gate runs on Node 23.6.1 and 24.15 (UI tests use happy-dom). Next are the site checks.
- 2026-11-29: second UI polish pass (`20bbb92`..`c628180`). Setup's "Who to ask" is a people picker that shows names and stores account ids; it added the resolver key `searchUsers` and the optional `SetupData.expertMap[].displayName` to the contract (build-plan 3.2 and 3.3). It uses `read:jira-user`, which the manifest already had, so there is no scope change. Its two Jira user calls are tested against fakes and not yet on a site. The Changes tab shows one error when nothing loads, the phone grid header is 136 px shorter, and the counts line leaves out a status with no answers. Gate: 907 tests passed, 3 skipped, 58 test files. `npm run screens`: 75 states, 150 images, exit 0. What still looks weak is listed in `docs/STATUS.md`.
- 2026-12-04: live bring-up on `cg26-build.atlassian.net`. App ids: listed `6de59dff-17db-46b0-be43-3362d54de74e` (in `manifest.yml`), judge `09773ccf-3457-40e0-9e3e-f666e2c939b7` (`app-ids.json`, swap with `scripts/set-app-id.mjs`). Development is deployed and installed in Jira and Confluence on cg26-build; the Claude key is an encrypted development variable. Results, bugs fixed and what is still pending are in `docs/STATUS.md` "Live bring-up".
- Cloud rules, now that the owner unlocked deploys:
  - run Forge only through `"/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/scripts/forge.sh" "<repo>" <args>`; never `forge login`;
  - set the key with `forge.sh <repo> variables set --environment development --encrypt ANTHROPIC_API_KEY __ANTHROPIC_API_KEY__` (the wrapper fills it in);
  - never touch the `cg26-clean` site before the fresh-install test; never sign up for anything or post anything public.
- Live checks run from `scripts/live/` (`drive.mjs` steps a JSON list through the UI, `rest.mjs` calls site REST as the signed-in user) with `/opt/homebrew/opt/node@26/bin/node`.
- The kit (`src/kit/`) is vendored from session K at tag `v0.3.3` (2026-12-04; later syncs run `node "<repo>/scripts/sync-kit.mjs" --from "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit" --tag <tag>`). v0.3.3 makes `JobProgress` say "Waiting to start…" while a job is queued. v0.3.2 deletes a closed account's finished jobs; `kit.getJob` then answers `failed` with `JOB_NOT_FOUND_MESSAGE`, which the panel's `jobStatus` reads as no job (pinned in `test/resolvers/resolvers.test.ts`). `kit.config.json` excludes `seed/jira-project` and `seed/jsm` (StillTrue never calls them, so their scopes stay out). Listed app: development 4.7.0 and production 2.8.0 run v0.3.3 (2026-12-05, the viewer-checked source privacy fix; Marketplace version 2.7.0 was submitted for approval the same day) (production has the encrypted key, `LLM_PROVIDER=claude` and `M2_ENABLED=true`). Judge copy `09773ccf`: production 2.4.0 (same three variables), same code as the listed app (7b14d82, kit v0.3.3, deployed 2026-12-05); its development 2.1.0 is older and unused, Distribution "Sharing with anyone", installed on `cg26-clean` by the fresh-install test (2026-12-04); its install link lives only in the private `codegeist-2026/docs/install-links/stilltrue.txt`. v0.3.x adds the weekly personal data report (`src/privacy/adapter.ts`, scope `report:personal-data`) and `findActiveJob` (resolver `resumeJob`, reload resume). Never edit `src/kit/` by hand: `kit:check` hashes it against the tag. The gate's first step is `npm run kit:check` (`sync-kit --check`).

## Stack
- Forge on `nodejs22.x`, TypeScript strict.
- Custom UI: React 18 + Atlaskit + `@forge/bridge`. One Vite build with two entries: the issue panel and the global page.
- Forge SQL for records (tables prefixed `st_`); Forge KVS for counters (keys prefixed `st:`).
- Shared kit in `src/kit/` handles the AI provider, caps, jobs, eval runner, seeder helpers and UI states.
- AI: Anthropic Claude API directly through the kit (`LLM_PROVIDER=claude`). Haiku 5.5 handles drafting and checking; Sonnet 5.5 judges changes. There is a switch to Forge LLM (`forge-llm`) and to `off`.
- Tests use Vitest and Testing Library. AI tests replay recorded responses from `test/fixtures/llm/`.
- Requires Node 22 or later and the Forge CLI. The gate passes on this Mac's default Node (`/opt/homebrew/bin/node`, 23.6.1) and on nvm's Node 24.15 (`PATH="/Users/arvind/.nvm/versions/node/v24.15.0/bin:/usr/bin:/bin:/usr/sbin:/sbin" npm --prefix "<repo>" run gate`).

## Commands
| Command | What it does |
| --- | --- |
| `npm run gate` | The full gate. Run it after every wave and before saying anything works |
| `npm test` | `vitest run` |
| `npm run typecheck` | `tsc --noEmit` for the backend and the UI configs |
| `npm run lint` | `eslint .` |
| `npm run build` | `vite build` to `static/ui/dist` |
| `forge lint` | Validates the manifest and permissions (part of the gate) |
| `npm run eval` | Local eval with the real models. Needs the key in `/Users/arvind/Documents/Hackathons/Codegeist 2026/.secrets.env`, an owner unlock |
| `npm run eval:draft` | The draft gold set only (kill gate K2) |
| `node scripts/set-app-id.mjs listed\|judge` | Rewrites `app.id` in `manifest.yml` |
| `node <kit repo>/scripts/sync-kit.mjs --to <this repo> --tag <tag>` | Copies the kit at its tag into `src/kit/`; `npm run kit:check` fails the gate if `src/kit/` differs from the tag |
| `ST_LIVE_CHECK=1 npx vitest run test/live` | One live call per model tier through the real kit (about $0.003). Reads the key from `hackathon-kit/.env`; skipped in the gate |

Report gate results with real numbers, for example "gate: 214/214 tests, typecheck 0, lint 0, build OK, forge lint 0." Never say "tests pass" alone.

## Layout
```
manifest.yml               full day-one manifest (every scope and module declared up front; see design 2.2)
src/index.ts               handler exports (Main owns)
src/contracts.ts           frozen shared types (Main owns; build-plan 3.2)
src/config.ts              flags (M2_ENABLED) and tuning constants with why-comments
src/kit/                   synced kit, READ-ONLY
src/db/                    migrations and the typed repo
src/index/                 section splitter, hash, Confluence and Jira indexers
src/import/                CSV / TSV / paste parser; sent.ts records answers already sent (screen G)
src/draft/                 lexical prefilter, draft pipeline, status rules
src/ai/                    prompts, schemas, call wrappers
src/export/                export and the sent-answer record
src/watch/                 matcher, detect, rules, triggers, sweep
src/tasks/                 follow-up Jira tasks (ADF)
src/proof/                 proof run and baselines
src/rovo/                  Rovo and MCP actions (code only, no model)
src/resolvers/             UI resolvers (keys in build-plan 3.3)
src/seed/, seed/           seeder and sample content (TSV, answer key, 24 changes, NOTICE)
static/ui/src/             Custom UI; static/ui/src/hero/ is the showpiece (fable)
test/                      mirrors src/; fixtures per work package
docs/                      research, design, build plan, video, submission, judge guide, site
listing/                   Marketplace copy and screenshots
```

## Kit contract (frozen; never edit `src/kit/`, report needs to Main)
```ts
export type ModelTier = 'fast' | 'smart';
export interface LlmUsage { provider: 'claude' | 'forge-llm'; model: string; tokensIn: number; tokensOut: number; costUsd: number; cached: boolean; ms: number; }
export interface LlmRequest { job: string; tier: ModelTier; system: string; user: string; schema: JsonSchema; maxOutputTokens: number; cacheKey?: string; }
export type LlmResult<T> = { ok: true; data: T; usage: LlmUsage } | { ok: false; reason: 'cap_reached' | 'refused' | 'invalid_output' | 'timeout' | 'provider_error' | 'ai_off' };
export interface LlmProvider { generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>>; }
export function getLlm(): LlmProvider;
export function checkAndReserve(installId: string, estTokens: number): Promise<{ allowed: boolean }>;
export function record(installId: string, usage: LlmUsage): Promise<void>;
export function defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void;
export function enqueue<P>(type: string, payload: P, idemKey: string): Promise<{ jobId: string }>;
export function getJob(jobId: string): Promise<{ status: 'queued'|'running'|'done'|'failed'; step: number; total: number; message: string }>;
export function reap(): Promise<number>;
export function runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Scorer<L>): Promise<EvalResult>;
export function lastEval(setId: string): Promise<EvalResult | null>;
export function canRerun(setId: string): Promise<boolean>;
export function ensureProject(key: string, name: string, type: 'software' | 'service_desk'): Promise<{ id: string; key: string }>;
export function ensureIssue(externalKey: string, fields: IssueFields): Promise<{ id: string; key: string }>;
export function ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string>;
export function removeAll(seedTag: string): Promise<{ removed: number }>;
// kit/ui: AppShell, LoadingState, EmptyState, ErrorState, SampleLimitReached, LimitsLine, JobProgress(jobId)
```
- Apps never call `checkAndReserve` or `record`; `generateJSON` calls them. `canRerun` is false once `runEval` has counted `evalRerunsPerDay` (2, set in `src/kitAdapter.ts` `init()`) runs of that set today.
- `src/kitAdapter.ts` calls `init({dailyTokens, evalRerunsPerDay, appName})`; `enqueue` takes `ownedBy(accountId)` so `kit.getJob` only answers the job's owner.
- This block is a short copy; the kit's own `src/kit/` types win wherever they differ.
Environment variables:
- `LLM_PROVIDER`: `claude` by default.
- `ANTHROPIC_API_KEY`: an encrypted Forge variable only.
- `LLM_MODEL_FAST`: `claude-haiku-5-5`.
- `LLM_MODEL_SMART`: `claude-sonnet-5-5`.
- `LLM_DAILY_TOKENS_PER_INSTALL`: optional override. The daily limit is `PROVISIONAL_DAILY_TOKENS` (1300000) passed to `init()`, set from measured use (design 2.8: 1.2 × (2 proof runs + one draft + one record + 10 judgeChange)) after the first real proof run on Dec 10.
- `LLM_MONTHLY_USD_GLOBAL`: 40.
- `M2_ENABLED`: `true` in listed development and production and in judge production (set 2026-12-04). It gates the change watch: without it Check now finishes without scanning and the hourly sweep and ticket trigger do nothing. Every new environment needs it set, then a deploy.

## Conventions
- US English, plain words, no emojis (icons come from `@atlaskit/icon`). Copy rules are in design section 1; follow them exactly.
  - Fixed status words: Supported, Policy only, No evidence.
  - Fixed verdict words: Wording only, Needs review, No longer true.
  - Say "sent answer", never "promise".
  - Say "within minutes", never "seconds".
  - Banned words: "secure", "private", "never leaves", "first", "only" (except in "Policy only" and "Wording only"), and the phrase "audit evidence that must still be true".
- Whether a source is Policy or Done work is set in code by its source type, never by the model. Answer status is computed in code from the kept claims.
- The model never clears a change by itself.
  - A failed AI call means `needs_review`.
  - `src/watch/rules.ts` turns "wording only" into "needs review" when a number, a date or a limiting word changes.
  - Every wording-only result stays visible with a Reopen button.
- No scheduled or looping AI calls. The sweep and the reaper never call the model.
- Every async view shows a skeleton in its final layout (no stale-then-swap). Errors are themed one-liners; details go to the console.
- Colors come from `@atlaskit/tokens` only.
  - Accent is rust: `#7C2D12` light (9.37:1 on white, 8.82:1 on `#F8F8F8`, white button text 9.37:1), `#E8946A` dark (6.95:1 on the dark surface `#1F1F21`, dark button text 6.95:1). Used only for the primary button, the selected tab and links. The first light value `#9A3412` was too close to `text-danger` (see design section 1).
  - Rust must never read as a warning: every state shows its icon and lozenge, never color alone, and no state uses the accent. WP-00 checks it against the real Atlaskit warning and danger token values.
  - Layouts are a ledger (sent answers) and a receipt (proof run). Sibling entries must not reuse them.
- Constants that encode tuning carry a comment saying why that value (design 2.8 has the reasons).
- An agent edits only the files its work package owns. Integration seams (`src/index.ts`, `manifest.yml`, `src/config.ts`) belong to Main.

## Shell rules (owner is often AFK; these never prompt)
- Never `rm` a variable or glob path; use a literal absolute path.
- No `$VAR`, `$(...)` or unquoted globs in `rm`, `mv`, `cp` or `>` targets.
- No `cd dir && ...` chains; use absolute paths, `git -C` or `npm --prefix`.
- Create and edit files only with the Write and Edit tools.
- Never print secrets.
- Commit only when asked. Commits are granular and use the author email from the global settings.

## Known gotchas (with causes)
**Local tooling**
- **UI tests use happy-dom, not jsdom.** With jsdom 31, 11 UI test files never started on Node 23.6.1 ("Failed to start forks worker", `Cannot read properties of undefined (reading 'bind')` at `jsdom/node_modules/undici/lib/interceptor/decompress.js:78`). The cause: jsdom's undici calls `zlib.createZstdDecompress`, which arrived in Node 22.15 and 23.8. Never add jsdom back. New UI tests start with `// @vitest-environment happy-dom` and import `static/ui/src/shared/domShim.ts` before any Atlaskit module.
- **The Write tool turns `\uXXXX` text into the real character.** To keep an invisible character visible in a test, write the escape with a script or use `String.fromCodePoint`.
- **Put a schema length limit only where breaking it should cost a retry.** Kit v0.1.0 strips limits from what it sends Claude (the API returns HTTP 400 on them), checks the answer against them, and retries once before `invalid_output`. Only the DRAFT and FIX answers keep `maxLength`; reasons, id lists and claims are trimmed in `src/ai/calls.ts`, so their limits live in the `is*Out` validators. (`eval/run-local.ts` `toProviderSchema` still strips them for its own client.)

**The vendored kit in tests**
- **The kit UI calls `@forge/bridge` directly** (`kit.getJob`, `kit.limits`, `view.theme.enable`), not the app transport. `test/setup.ts` mocks `@forge/bridge` with the kit's `bridgeModule()`; `mockBridge` feeds the kit's `fakeBridge`, so UI mocks use the keys `kit.getJob` and `kit.limits`.
- **The fakes come from the kit**, `src/kit/testing` (`fakeApi`, `fakeKvs`, `fakeBridge`, `installFakeClock`). Backend tests mock `@forge/kvs`, `@forge/sql` and `@forge/api` with `src/kit/testing/{kvs,sql,api}`, as in `test/ai/kitPath.test.ts`.
- **Tests that call the smart tier use `runInJob` from `src/kit/testing`** (the smart tier refuses outside a job step). Never deep-import `src/kit/internal/context`.
- **The shell header is the kit's `AppShell compact`** (`static/ui/src/shared/kitUi.tsx`); `styles.ts` holds no shell CSS. Icons unwrap through the kit's `unwrapDefault` (`static/ui/src/shared/icons.ts`); the production build still needs the unwrap, because the app's `vite.config.ts` does not use `kitUiVitePreset`.
- **`@kit/ui` is an alias** for `src/kit/ui/index.ts` in `vite.config.ts`, `vitest.config.ts` and `tsconfig.ui.json`.
- **Forge SQL has no transactions.** Every multi-row write is chunked and keyed so a retried job step adds only the missing rows.

**Claude API**
- **Sonnet 5.5 rejects a forced `tool_choice` and `thinking: {type: "disabled"}` (HTTP 400).** The kit uses `output_config.format` with a JSON schema plus `output_config.effort`. Thinking still runs on Sonnet 5.5, so `judgeChange` gets 2,500 max output tokens.
- **No assistant prefill on these models (HTTP 400).** Never end a request with an assistant turn.
- **Anthropic citations do not work together with structured output (HTTP 400).** We use our own citation ids in the schema.

**Forge events and the change watch**
- **Forge events "may take up to 3 minutes" and can be later at peak (ECO-1848), and large payloads can be dropped.** Events are only a speed-up. The hourly sweep and Check now call the same `detect`.
- **`st_change_event` has a unique key on (`source_ref`, `source_version`).** It dedupes event and sweep finds of the same change. Never remove it.
- **The Confluence page event has no body**, only `content.id` and `content.version.number`, so `detect` fetches the body itself.
- **Exactly one follow-up task per (change, review) is enforced by the `st_review_task` primary key, inserted before the Jira create.** On a failed create, delete the row so the step can retry.

**Forge platform and Marketplace**
- **User-invoked resolvers time out at 25 s.** Anything longer is a kit job (queue consumer, 900 s).
- **Declare every scope and module on day one.** A scope change after install makes a major version, which needs admin consent on every site; code-only minor versions install automatically. The full list (including the change watch and seeder scopes) is in design 2.2; the release rules are in the build plan's "Marketplace release rules".
- **A listed Marketplace app cannot be shared by install link.** The judge copy is a second app ID from the same commit, made with `scripts/set-app-id.mjs`.
- **The Setup people picker shows initials, not avatar pictures.** Custom UI blocks images from other hosts unless the manifest lists them under `permissions.external.images`, and a manifest permission change makes a major version. The picker itself (`static/ui/src/app/PersonPicker.tsx`) is our own combobox on `@atlaskit/textfield`, so it adds no dependency.

**Live site (found on cg26-build, 2026-12-04)**
- **Source chips must be checked as the viewer** (found 2026-12-05: the panel showed restricted page titles to a user who gets 404 for the page, because `chipsForAnswers` built labels from the index the app wrote). Build chips only through `chipsForAnswers(ids, callingUser)`: one asUser `GET /wiki/api/v2/pages?id=…` (it answers 200 and silently leaves out pages the user can't see, so "missing from results" means hidden) and one asUser search/jql `key in (…)`. A hidden source is a neutral chip with `href: ''`; a failed check hides every chip. Change titles (alert card, Changes tab) go through `openableSources` in `changes.ts` with the same checks: "A page you can't open" / "A ticket you can't open", all hidden on a failed check. A resolver's second argument is the account id, so never add a viewer parameter to a registered handler.
- **`forge register` rewrites `manifest.yml`** (it reformats the file and drops comments next to `app.id`). Use `scripts/set-app-id.mjs` to swap ids, and diff the manifest after any register.
- **forge lint (CLI 16) rejects what design 2.2 assumed:** module keys share one namespace across module types (hence `kit-install-trigger` and `can-we-say-agent`), `rovo:mcp` takes `name` and `tools`, `app.rovo` is not a field, and egress allows no category but `analytics`.
- **`tsconfig.json` must not set `noEmit`:** forge deploy builds the functions with it. `npm run typecheck` passes `--noEmit` itself.
- **The Confluence v2 API takes only granular scopes.** Without `read:space:confluence` and `write:page:confluence`, `GET /wiki/api/v2/spaces` and `POST /wiki/api/v2/pages` answer 401 to the app. The v1 space GET (`/wiki/rest/api/space/KEY`) answers 410 to apps, so the seeder looks spaces up through v2.
- **asUser does not work in a queue consumer** (`401 AUTH_TYPE_UNAVAILABLE`): a kit job has no user. The seeder reads the clicker in the `loadSample` resolver (`readClicker`) and passes `{accountId, timeZone}` in the job payload; sample projects are created asApp with that lead (`ensureSampleProject`), because the kit's `ensureProject` called `/myself` asUser until v0.2.0 (it now takes the lead; the app's own create stays, proven live).
- **Kit v0.1.1 missed the live duplicate-key shape too.** Its `isDuplicateKeyError` read `error.debug`, not `error.context.debug`, so a repeated idem key (the same record paste twice) threw "Unknown SQL execution error" instead of returning the job. Fixed in kit v0.2.0; since v0.2.2 the kit also starts a new job when the old one with that key is done.
- **A queue push fails for about 2 minutes after a deploy.** Wait 120 s after a deploy before clicking anything that starts a job.
- **A new Confluence space comes with a template homepage** (27 headings, "Need some inspiration?") that the indexer would index. The seeder replaces it with one sample note (`HOMEPAGE_BODY`), so the sample index is 13 pages (86 sections) and 30 tickets.
- **Nothing pruned deleted pages from the index:** Remove, Load and Re-index showed 26 pages. A full index now deletes uncited sections of pages it no longer saw (`repo.deleteSectionsOfPagesNotIn`), and Remove sample data deletes the sample index rows (`repo.deleteSampleIndex`).
- **Each product install gets its own Forge SQL database.** The data lives in the Jira install. The Confluence page trigger ran in the Confluence install, saw an empty database and never matched an answer, so it was removed; page edits are found by the hourly sweep and Check now (`test/watch/triggers.test.ts` pins that the manifest has no `avi:confluence:` event). `app.compatibility` is not adopted (free listings are not supported and it cannot be removed). The Confluence install is still required: without it, asApp Confluence REST from the Jira install answers 403 (`GET /wiki/api/v2/spaces?keys=NWSEC`, proven on cg26-build).
- **The seeder writes only into objects it created.** It records the NWSEC space id in KVS (`st:sample:space`); a NWSEC space or SEC/DEAL project it did not create stops Load with "A space with key X already exists. StillTrue won't change it." and nothing is written. Ours means the id came back from our own create (v1 `POST /wiki/rest/api/space`, 400 when the key is taken), never from a lookup: kit `ensureSpace` adopts any space it finds by key, so the seeder does not use it, and a space made between our lookup and our create is refused. A record that does not match the site's NWSEC space (old id, or the "creating" marker older builds wrote) is cleared, not adopted. Remove deletes the space only when the site's NWSEC id equals the record.
- **Suggested answers must come only from the sections that answer cites.** Design 2.5 step 6 judges every answer citing any section of a changed page, so one Backups edit flagged the TLS answer too, and `citedChanges` fell back to every change: four answers got the Backups text. The prompt also said "matches the new source text exactly", so the model echoed the source and dropped the untouched sentences. `citedChanges` now returns none for an untouched section (found by old text when renamed), and the prompt keeps every other part of the answer.
- **A Forge SQL duplicate key says so only in `context.debug`.** The thrown message is "Unknown SQL execution error"; `ER_DUP_ENTRY` and "Duplicate entry" sit in `e.context.debug`. `src/platform.ts` matched the message, so `lockReviewTask` threw and Reopen failed on the site. `isDuplicateEntry` reads the debug detail; `test/platform.test.ts` pins the real error shape.
- **Forge delivers a resolver's `null` to `invoke` as `{}`.** The Proof run tab read `{}` as a receipt and crashed to a blank page. Every resolver is registered with the kit's `defineResolver` (it wraps the result in an envelope) and `call` in `static/ui/src/shared/api.ts` reads it with `invokeResolver`; never register a resolver with plain `resolver.define`.
- **Outside MCP reads the Confluence installation, not Jira, so `rovo:mcp` was cut (2026-12-04).** On one-atlas-jjei (S5) the Jira switch alone gave `-32014 not allowed`; with the Confluence switch on too, `promises-at-risk_development` read that installation's empty Forge SQL (count 0) while Rovo found 3 matches from Jira. The cause is one Forge SQL database per product install; the only fix is `app.compatibility` (one installation), which StillTrue rejected. Never add `rovo:mcp` back or claim MCP in any copy; `test/scripts/setAppId.test.ts` pins that the manifest has none.
- **Production shipped without `M2_ENABLED` (found by the cg26-clean fresh install, 2026-12-04).** Only development had it, so on the judge copy Check now said "Check finished" while the tab still read "Not checked yet" (`sweepSteps` in `src/watch/sweep.ts` returns the stored status when the flag is off). Set in both production environments and redeployed; the hero then showed 5 sent answers at risk. Check now finishes when the scan has queued the change; the At risk card appears a few minutes later, after the AI judged each answer.
- **The issue panel is opened, not shown.** A judge clicks **View app actions** under the issue title, then **StillTrue**; Apps is in Jira's left sidebar. After Load sample data, Re-index is a separate click and took about 12 minutes on a clean site.
- **A reopened ticket gets no suggested answer.** Its change carries only the new status as text, so the fix prompt rewrote pen-test answers to "In Progress". Ticket keys on a site differ from the seed file (SEC-412 became SEC-20); the seeder maps them, and the judge guide names the ticket by its title.

**Screens and sample data**
- **The mock's change dates are fixed (Dec 6 and Dec 8, 2026) and must stay later than the sent dates (Dec 2 and Dec 4).** They were offsets from now, so a capture taken in November showed a change dated before its answers were sent, and every Changes capture changed on each run. `test/ui/mockBackend.test.ts` pins the order. Only Setup's "Indexed ... 3 hours ago" is still an offset, and it prints the same words on every run.
- **A changed PNG is not proof that the layout changed; open it.** Two runs on the same code gave the same bytes for 34 of 36 Changes and Reviews captures; `app-changes-reopen-error-dark` and `app-changes-resolve-error-light` differed (a button caught mid hover is the likely cause, not proven). A capture with a focused text box can differ too (seen on `panel-paste-filled` and `panel-record-pasted`; the likely cause is the blinking caret, not proven).
- **The mock sample numbers must agree across screens** (Reviews at-risk counts, the lines on Changes, the panel alert and its sent list). `test/ui/mockBackend.test.ts` fails when they drift, because a reviewer reads the screens side by side.
- **In `test/resolvers/resolvers.test.ts`, `TestPlatform` answers the Jira routes itself**, so `FakePlatform.calls` never records them. Assert on its own logs (`userCalls` for the user search and bulk routes).

**Kit limits**
- **The kit's `canRerun` allows `evalRerunsPerDay` runs per set per day; `init()` sets it to 2 (`PROOF_RUNS_PER_DAY`, a first run plus one re-run), which is exactly the proof run's limit.** The proof run is allowed only when `canRerun` is true for both `st-draft-40` and `st-change-24`. There is no app counter.
- **Sample send dates are offsets, not dates.** The seeder computes `sent_on = today − sentDaysAgo`, so the hero reads "8 days ago" on any install day.
- **The kit counts tokens, not calls.** The cap of 20 `judgeChange` calls per event is app code (`st:judge:{changeEventId}`).

## Definition of done (per milestone)
1. `npm run gate` is green, reported with real counts.
2. The site acceptance list passes (build-plan 6.3).
3. Light and dark screenshots are judged honestly, including what still looks bad.
4. A fresh-site install works from the judge guide.
5. For the final milestone: a video of 3:00 or less (the read-aloud script is `docs/video-script.md`).

Say what you verified and what you inferred.
