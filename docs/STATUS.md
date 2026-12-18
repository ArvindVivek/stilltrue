# StillTrue build status

## Live bring-up on cg26-build (2026-12-04)
Latest batched deploy (Dec 4, commit 2d8c374, AI reasons clipped at a word boundary): listed development 4.5.0 and
production 2.6.0, judge production 2.2.0. Gate first: kit check clean, 949 passed and 3 skipped in 61 test files (60 passed,
1 skipped), typecheck 0, lint 0, build OK. The version numbers below are from before this deploy.

Fresh install on `cg26-clean` (Dec 4, judge copy, following `docs/judge-guide.md`): install (Confluence failed once,
worked on the second Install), Load sample data (about 2 min waiting to start), Re-index (about 12 min: 13 pages,
86 sections, 30 tickets), DEAL-1 panel "Sent to Globex on Nov 26, 2026: 11 answers", the Backups edit, Check now. The
first Check now found nothing: production had no `M2_ENABLED`. After setting it in both production environments and
redeploying (listed production 2.7.0, judge production 2.3.0, no code change), Check now found the edit and about
4 minutes later the alert read "Encryption Policy changed. 5 sent answers may no longer be true." with tasks DEAL-3
(Globex) and DEAL-4 (Initech). The guide now matches what the clean site showed (`docs/judge-hero-alert.png`).

Kit `v0.3.3` (`kit.config.json` excludes `seed/jira-project` and `seed/jsm`). Listed app id `6de59dff-17db-46b0-be43-3362d54de74e`, judge app id
`09773ccf-3457-40e0-9e3e-f666e2c939b7`. Development 4.4.0 (kit v0.3.3, `rovo:mcp` removed in 4.1.0) is deployed on `cg26-build` and
`one-atlas-jjei` (Jira and Confluence); production 2.4.0 is deployed with no installs, and its variables are the encrypted
`ANTHROPIC_API_KEY` and `LLM_PROVIDER` (set before these deploys, so they are live); `cg26-clean` is untouched. The judge copy has
production 2.1.0 and development 2.1.0 (same two variables, set before its first deploy; same code as the listed app), Distribution "Sharing with anyone"
with personal data Yes, and no installs; its link is in the private planning repo only. Gate (Dec 4, after the single-title and
"None" cell fixes): kit check clean, 945 passed and 3 skipped in 61 test files (60 passed, 1 skipped), typecheck 0 errors, lint 0 problems, build OK;
`forge lint`: no issues. Live on cg26-build: the global page shows "StillTrue" once (Jira's header) and the empty "None" cells are
14 px like the row text, `rgb(80, 82, 88)` on white, 7.81:1 (measured with the `contrast` step in `scripts/live/drive.mjs`). Dark mode
was not measured live: the site follows the account's theme, not the browser's color scheme. The production AI path is not proven on a site (no production install).

Development 4.4.0 and production 2.4.0 (Dec 4) carry kit v0.3.3 (`JobProgress` says "Waiting to start…" while a job is
queued) and the tagline move: the global page's tagline sits left under the tabs, and the empty header row is gone
(`AppRoot.tsx`, `Tagline` in `shared/kitUi.tsx`). Live on cg26-build: the tagline is the first line under the tabs,
`rgb(80, 82, 88)` on white, 7.81:1 at 12 px. The waiting state was not clicked live (it is the kit's, tested there). The judge
copy then got the same code: production 2.1.0 and development 2.1.0 (manifest switched back to the listed id after). Gate at that commit: 945 passed and 3 skipped in 61 files (60 passed, 1 skipped),
typecheck 0, lint 0, build OK; `adf.test.ts` "shrinks a huge description" now has a 30 s timeout (it hit 5 s twice at load 42 to 54).

4.0.0 / prod 2.0.0 (kit v0.3.1, Dec 4):
- Weekly personal data report (kit C20): trigger `privacy-report`, function `privacy-report-fn`, handler `index.personalData`,
  scope `report:personal-data` (the major version). `src/privacy/adapter.ts` reports `approved_by`, `reopened_by` and Setup's
  "Who to ask" ids; erase blanks the columns and drops the Who to ask entries. `detected_by` is the detection method, not an
  account, so it is not reported. Kit gap, not ours: a SEED job's payload in `kit_job` keeps the clicker's accountId; the kit
  blanks only `owner_account_id`.
- Reload resume (kit C21 `findActiveJob`): resolver `resumeJob({page})` reconnects Check now, Setup's jobs and the proof run to
  the caller's own running job after a reload (drafting already resumed).
- The Confluence installs upgraded to 4 without errors. Not yet clicked through on the site after the upgrade.
- Distribution (listed id): "Sharing with anyone", vendor Arvind Vivekanandan, blob/main privacy and terms URLs, personal data
  Yes, link for Jira and Confluence. Production has no `ANTHROPIC_API_KEY` variable yet, so an install from the link has no AI.
  `docs/distribution.md` still says the judge copy should be the shared one (a listed app cannot share by link).
- Marketplace (checked 2026-12-17 in the partner portal, vendor "Codegeist 2026"): app 3674481608, status SUBMITTED, version 2.7.0
  public, "pending approval by Atlassian". Review ticket https://ecosystem.atlassian.net/browse/ECOHELP-193769 (this is the link
  the Devpost Marketplace bonus asks for). The listing will be https://marketplace.atlassian.com/apps/3674481608 once approved.

3.12.0 (kit v0.2.9): Check now, clicked 19 s after the deploy, finished; the logs show the kit applying its two
first-call migrations (`kit_v4_job_progress_done`, `kit_v4_job_progress_total`) before the sweep ran. A 10-question draft
on DEAL-3 showed "Drafting answers: 3 of 10" with the bar filled by questions (2 of 10 done) and no step line, then
opened the grid. Resolvers use the kit's `defineResolver`, and the UI calls `invokeResolver`.

3.11.0 (seeder race fix): Remove then Load on cg26-build created NWSEC with the v1 create (space 1376721), rewrote
its home page from the create's home page id, and loaded 13 pages. Load took over 400 seconds: the first queue event
was resent once before the job started.

Checked live, with the browser driver (`scripts/live/drive.mjs`) and REST as the user (`scripts/live/rest.mjs`):
- Load and Remove sample data; index 13 pages (86 sections) and 30 tickets; the deal panel ledger.
- Policy edits (backups, a typo, TLS) are flagged with the right verdicts; a typo is Wording only; the TLS suggestion
  keeps the sentences that did not change.
- Reopening a Done ticket (seed SEC-412, SEC-20 on this site) is caught by the Jira event in under a minute: Needs
  review "SEC-20 was reopened." with a follow-up task and no suggested answer. See the change, Mark resolved and
  Reopen work.
- Proof run: 84 of 98 claims backed by a correct source; 10 of 10 no-evidence questions; 6 of 6 cosmetic edits
  cleared; 18 of 18 real changes flagged (4 of 4 elsewhere on the page); 4 of 4 reopens; 59 of 64 cases passed.
  156 AI calls, 271,871 tokens (250,073 in, 21,798 out), $0.17. Draft 5.8 s per question.
- Draft a 40-question questionnaire on DEAL-11: 20 supported, 10 policy only, 10 no evidence.
- Record 10 sent answers on DEAL-12 (twice with the same paste): sources found, 10 saved and watched.
- Setup people picker: search finds people, a saved topic shows the name after a reload (restored afterward).
- A 40-question draft plus two 10-row record runs: 123 calls, 274k tokens, $0.035. The 1.3M daily cap holds
  (src/config.ts).

Bugs found live and fixed (each with a test here, except the kit one, which the kit's own tests pin):
- Follow-up tasks suggested a rewrite from uncited sections: `src/tasks/followup.ts` (citedChanges).
- A reopen's follow-up suggested "In Progress" as the new answer: `src/tasks/followup.ts` loadAnswers, `src/tasks/adf.ts`.
- Reopen failed with "Something went wrong": a Forge SQL duplicate key is only in `context.debug`, and
  `src/platform.ts` matched the message ("Unknown SQL execution error"); now `isDuplicateEntry`.
- The Proof run tab was blank: Forge delivers a resolver's `null` as `{}`; now every resolver is a kit `defineResolver` and the UI unwraps with `invokeResolver`.
- A second Find sources with the same paste failed: kit v0.1.1 `isDuplicateKeyError` (`src/kit/internal/sql.ts:7-9`)
  read `error.debug`, not `error.context.debug`. Fixed upstream in kit v0.2.0; synced v0.2.9.

Still open:
- Rovo agent (S4) passed on one-atlas-jjei.atlassian.net (Rovo on; dev 3.10.0 installed in Jira and Confluence,
  sample data loaded, 13 pages and 30 tickets indexed), 2026-12-04: asked "Can we say all backups are encrypted with
  AES-256?", the "Can we say…?" agent listed the three matching sent answers (Initech, Globex twice) and their sources
  (Encryption Policy: Backups and Data at rest, SEC-3). cg26-build has no Rovo.
- MCP (S5) ran on one-atlas-jjei, 2026-12-04, dev 3.13.0 (owner approved the switch on, then off). The connection
  works, but the answers come from the wrong store: they are empty. Shot: `docs/screens/live/s5-mcp-one-atlas.png`.
  - Path: admin.atlassian.com → the site → Connected apps → StillTrue (two rows, one per product) → View app
    details → Tools → "Expose tools to MCP-compatible apps" → Enable tools.
  - Client: `https://mcp.atlassian.com/forge/<app ID>` with OAuth 2.1 only (DCR + PKCE). The consent screen names the
    site. Tools: `can-we-say_development` and `promises-at-risk_development` (hyphens plus an environment suffix, not
    the manifest keys).
  - With only the Jira installation's switch on: `-32014 ... not allowed to expose its tools`. With the Confluence
    installation's switch on too, the calls work but read that installation's Forge SQL, which is empty:
    `promises-at-risk` gave `{"count":0}` and `can-we-say "All backups are encrypted with AES-256"` gave no matches.
    The Rovo agent (S4) found 3 for the same claim from the Jira store. Pass Muster saw the same thing.
  - Both switches are back off; the 5 test grants ("S5 MCP check") were removed from the account, and the tokens
    were revoked (401 `invalid_token` after).
  - Decided 2026-12-04: MCP is cut. The only known fix is `app.compatibility` (one installation across both
    products, as Pass Muster did), which StillTrue rejected (no free listings, and it can't be removed). The
    `rovo:mcp` module and every MCP claim are gone from the manifest, README, judge guide, submission form and video
    script; the Rovo agent and its two actions stay.
- Second-user checks ran on one-atlas-jjei, 2026-12-05, development 4 (already installed in Jira and Confluence, sample
  data already loaded; nothing installed, deployed or seeded). Test user "Arvind Dev" (non-admin; Jira User, JSM agent,
  Confluence User). As the owner, the Encryption Policy page (3080559, cited by DEAL-1's sent answers) got a read
  restriction to the owner only. Afterward the restriction was removed and the page read restrictions are empty again.
  - Rovo, one prompt to the "Can we say…?" agent ("Can we say all backups are encrypted with AES-256?"): **pass**. It
    listed 4 sent answers (Initech, Globex x3) and 1 source, SEC-3, a ticket the test user can open (REST 200). No
    Encryption Policy title or section appeared. Shot: `docs/screens/live/second-user-rovo.png`.
  - Panel on DEAL-1 as the test user: **fail (fails open on source titles)**. The ledger showed the chips "Policy:
    Encryption Policy › Data at rest", "› Data in transit" and "› Backups" (plus Access Control Policy and others) to
    a user who gets 404 for those pages. Page body text was not shown. Cause, read in code: `chipsForAnswers`
    (`src/resolvers/view.ts:63`) builds labels from the stored index with no asUser page check; `getPanel`
    (`src/resolvers/panel.ts:111`) checks only the deal issue. Inferred, not seen live: the grid (same chips) and the
    alert card's `sourceTitle` (`src/resolvers/changes.ts:35`) show restricted titles the same way. Shot:
    `docs/screens/live/second-user-panel.png`.
  - **Fixed (Dec 5, listed development 4.6.0, commits 3b59fa6 and 260c4a7).** Root cause: `chipsForAnswers`
    (`src/resolvers/view.ts:63`) built every chip through `sectionChip` and `ticketChip` from the index the app wrote,
    with no check of what the viewer can open. Now `chipsForAnswers(ids, viewer)` takes a `SourceViewer`; the panel and
    the grid pass `callingUser`, which makes one bulk check per kind as the user: `visiblePages` (`src/resolvers/access.ts`,
    `GET /wiki/api/v2/pages?id=…&status=current` asUser, 100 ids a read; it answers 200 and leaves out hidden pages) and
    `visibleIssues` (search/jql `key in (…)`). A hidden source becomes a neutral chip, "Policy: a page you can't open"
    or "Done work: a ticket you can't open", with no title and no link, rendered as plain text (`ChipLink` in
    `static/ui/src/shared/ui.tsx`). If either check errors, every chip in that call is neutral and the error goes to the
    console. Manifest unchanged. Gate: 956 passed and 3 skipped in 62 test files, typecheck, lint and build clean.
    Live, test user: **pass**, 11 "Policy: a page you can't open" chips, 0 "Encryption Policy" or "Access Control
    Policy" in the panel text, SEC ticket chips still shown (the user can open them). Shot:
    `docs/screens/live/second-user-panel-fixed.png`. Live, owner: **pass**, real titles as links ("Policy: Encryption
    Policy › Data at rest", "Done work: SEC-3 …"). Shot: `docs/screens/live/owner-panel-after-fix.png`.
  - **Alert card and Changes tab titles fixed too (Dec 5, listed development 4.7.0).** `sourceTitle`
    (`src/resolvers/changes.ts:36`, through `titleOf`) read page titles and ticket summaries from the index as the app.
    `loadWorld` now runs `openableSources` with `callingUser` (the same bulk asUser page list and search/jql as the
    chips); a hidden source reads "A page you can't open" or "A ticket you can't open", and a failed check hides every
    title and logs to the console. The Diff view was already refused for a hidden source (`canViewSource`). Proof is by
    tests only (no live capture, by request): four `changes` tests in `test/resolvers/resolvers.test.ts` pin the
    visible, hidden page, hidden ticket and failed cases on both the Changes list and the panel alerts; the three hidden
    and failed tests fail on the old code. Gate: 960 passed and 3 skipped in 62 test files, typecheck, lint and build
    clean. Still open: a follow-up task's summary (`reopenImpact`, `createFollowups`) names the source as the app, by
    design, since the task lives in the security project.
  - Confluence as the test user: the restricted page shows "You don't have access to this space"
    (`docs/screens/live/second-user-page-denied.png`). The test user cannot read the NWSEC space at all, even though
    `ALL_LICENSED_USERS` has space read and a temporary explicit read grant was added (Confluence's permission check
    still said "User does not have permission to the space"; the grant was removed). So the hidden Encryption Policy
    in Rovo has two causes at once (no space access and the restriction), and "a page they can open shows" was proven
    with a Jira ticket (SEC-3), not a Confluence page.
- Page edits are found only by Check now and the hourly check. Forge SQL is per product install, so the Confluence
  page trigger saw an empty database; it was removed (2026-12-04). `app.compatibility` is not adopted (no free listings,
  cannot be removed). The Confluence install must stay: with it uninstalled, the Jira install's asApp
  `GET /wiki/api/v2/spaces?keys=NWSEC` answered 403 (Load sample data failed at step "space", 3 attempts).
- The draft progress line shows the kit's fixed step count ("Step 5 of 60") under "27 of 40"; `JobProgress` has no
  way to hide it (kit request).

Below is the offline build record from 2026-11-29, on kit `v0.1.1`. There was no Atlassian site then. AI runs through the kit (`getLlm`, caps, the Claude adapter); tests use the
kit's own fakes from `src/kit/testing` for KVS, SQL, Forge fetch and the bridge, and never need a key.

## Gate now
`npm run gate` runs `sync-kit --check`, tests, typecheck, lint with 0 warnings, and the build.
- At `c628180` (the second polish pass; the screenshot and docs commits after it change no code): kit check clean,
  907 tests passed and 3 skipped (the live check, without `ST_LIVE_CHECK=1`), in 57 test files passed and 1 skipped.
  That is all 58 test files on disk. Typecheck 0 errors, lint 0 problems, build OK, exit 0 on Node 23.6.1
  (`/opt/homebrew/bin/node`). One gate run on that tree and one at `d567b29` (906 passed), both exit 0; the gate did
  not run on each commit in between.
- Earlier, at `35f1478` (the first UI polish pass): 875 tests passed and 3 skipped, in 56 test files passed and 1
  skipped, all 57 test files then on disk. Typecheck 0 errors, lint 0 problems, build OK, exit 0 on Node 23.6.1.
- One of four gate runs on that tree failed with exit 1: `test/tasks/adf.test.ts` "shrinks a huge description under
  the Jira limit and stays valid" hit the 5 s test timeout. It takes 1.1 s alone, and a sibling repo's tests were
  running then (load average 13.7), so the likely cause is a busy CPU; not proven. The runs before and after passed.
  The test is untouched; it needs a longer timeout or a faster shrink loop (WP-13 files).
- Earlier, at `cbbf71e`: 839/839 in 53 files. At `71af570` (kit rc1): 835/835 in 53 files. At `ba96bc6` (before the
  kit): 816/816 on Node 23.6.1 and 24.15.0.
- Live check (`ST_LIVE_CHECK=1 npx vitest run test/live`, run once at `cbbf71e`): draftAnswer on `claude-haiku-5-5`
  (935 in, 245 out, $0.00022) and judgeChange on `claude-sonnet-5-5` in a job step (984 in, 96 out, $0.00293, verdict
  No longer true) both returned valid data through the real kit. `limits()` then showed 2,260 of 1,300,000 tokens
  used, so `init()` sets the daily limit with no env var. Key kept out of every log line.
- `forge lint` is not in this count (it needs a TTY once; see below).

## Work packages done
Each commit passed the full gate. The test counts are the tests in that package's folder (WP-14 at `ab5f709`, the
rest at `1fc5c49`).

| WP | What | Commit | Tests |
| --- | --- | --- | --- |
| WP-00 | Scaffold, manifest, frozen contracts, adapters, fakes, stubs, brand check | `1d9d5d9` | 6 brand, 5 fakes, 3 scripts |
| WP-01 | Forge SQL migrations, typed repo, in-memory repo fake | `fcf3476` | 80 (test/db) |
| WP-02 | Section splitter, text hash, change matcher | `19a9e96` | in 81 (test/index) |
| WP-03 | CSV, TSV and paste parsers | `971a91b` | in 81 (test/import) |
| WP-04 | Confluence and Jira indexer (`st.index`) | `f1b8ede` | in 81 (test/index) |
| WP-05 | BM25 prefilter with security synonyms | `f1a4ffd` | in 59 (test/draft) |
| WP-06 | Prompts, output schemas, call wrappers, offline guards | `cdb1078` | 68 (test/ai) |
| WP-07 | Draft pipeline (`st.draft`), status in code, expert lookup | `ace8f5e`, `8b162a9` | in 59 (test/draft) |
| WP-08 | Formula-safe CSV and TSV export, sent-answer record | `f6be7ee` | 28 (test/export) |
| WP-09 | UI resolvers for the panel, grid, reviews, changes, Setup | `81eb26f` | 56 (test/resolvers) |
| WP-10 | M1 UI against mocked resolvers | `4eeced7` | in 67 (test/ui) and 50 (static/ui) |
| WP-11 | Sample content, answer key, 24 changes, seeder | `a0ef521` | 33 (test/seed) |
| WP-12 | Change watch: detect, rules, triggers, sweep | `82773a4`, `1fc5c49` | 126 (test/watch) |
| WP-13 | One follow-up Jira task per review at risk | `b9108dc` | 27 (test/tasks) |
| WP-14 | Proof run: both sets on in-memory copies, baselines, delay stats, cost, receipt | `ab5f709` | 16 (test/proof) |
| WP-15 | Rovo actions `can_we_say` and `promises_at_risk` | `ccf468d` | 29 (test/rovo) |
| WP-16 | Hero screens, working version against mocks (polished offline in `dca12c9`..`35f1478`, see Screens) | `41b1a3d` | in 67 (test/ui) |
| WP-17 | Site pages, privacy, support, listing copy | `6d7f940` | none (docs) |
| WP-18 | Judge guide draft (acceptance is Main following it on a fresh site) | `0d540be` | none (docs) |
| WP-23 | Record answers already sent with another tool (screen G) | `a600588` | in 81 (test/import) and test/ui |

Fixes between packages: `226d2e9` keeps recorded answers (screen G) out of the grid, the counts, export and
redrafting. `82773a4` stops a re-index from overwriting a changed page or ticket that a sent answer cites; it goes
to `st.detect` instead. `a417782` adds the 10-row "already sent" demo file `test/fixtures/wp23/globex-old.tsv` that
the video script, build-plan 6.3 step 7 and the judge guide name. None of its rows touch the Encryption Policy, so the
hero numbers do not change.

## In progress
- Nothing. Every package that needs neither the kit runtime nor a site is done.

## Kit rc1 sync (done 2026-11-28)
| Commit | What |
| --- | --- |
| `7994194` | Vendor `v0.1.0-rc1` into `src/kit/`; `sync-kit --check` is the gate's first step |
| `9de5ac4` | `src/kitAdapter.ts` runs on the real kit exports; `kit().limits()` added |
| `beef0bc` | Every screen uses the `@kit/ui` states (AppShell, LoadingState, ErrorState, JobProgress, LimitsLine, SampleLimitReached) |
| `9676594` | The five AI calls send `kitSchema` copies; `test/ai/kitPath.test.ts` runs them through the real kit |
| `1d7833f` | WP-10b: who to ask (screen A), at-risk reason and resolved date with old answer, issue status and last export (screen C) |
| `71af570` | The live check, `test/live/kitLive.test.ts` |

## Kit v0.1.0 (synced 2026-11-28)
| Commit | What |
| --- | --- |
| `192b1de` | Vendor `v0.1.0`. `init({dailyTokens: 1300000, evalRerunsPerDay: 2})`; jobs owned via `ownedBy(accountId)`; `ensureIssue`/`ensureProject` return `{id, key}`; `getJob` returns progress only |
| `1169f81` | The AI calls send the raw schemas; `kitSchema`/`KIT_SCHEMAS` deleted |
| `be24682` | Tests use `src/kit/testing`; `test/fakes/kit/`, `test/fakes/forgeBridge.ts` and the `@forge/llm` and `@forge/bridge` aliases deleted |
| `cbbf71e` | `JobProgress` `onDone` gets the finished job (failures log `job.message`); the proof run shows the kit's `SampleLimitReached` at the AI cap (`PROOF_CAP_REFUSED` deleted) |

Every rc1 workaround is gone except these, each still needed:
- Schemas: only the two customer-facing answers (DRAFT and FIX) keep `maxLength`, so the kit retries an over-long
  answer once. Reasons, id lists and claims are trimmed in `src/ai/calls.ts`, so their design 2.7 limits live in the
  validators (`isPickOut`, `isDraftOut`, `isCheckOut`, `isJudgeOut`); a schema limit there would cost a wasted retry.
- The app's `getJob` resolver strips the job `state`, because `kit.getJob` returns it with no owner check.
- `eval/run-local.ts` keeps its own Claude client with `toProviderSchema`; `judgeChange` needs a job context, so
  moving it to the kit's `useNodeRuntime` is now possible with `runInJob` but not done.
- `vi.stubEnv('LLM_DAILY_TOKENS_PER_INSTALL', ...)` stays only where a test needs a tiny cap.

## Kit v0.1.1 (synced 2026-11-28)
Vendored alone (`1e674a2`), then adopted: `runInJob` from `src/kit/testing` (replaces the deep import), `JobStatus` and
`unwrapDefault` from the UI barrel (replace the derived `FinishedJob` and the icon unwrap copy), and `AppShell compact`
(replaces the header CSS override in `styles.ts`). Screenshots retaken. Not adopted: `stateFor` (the app's own `getJob`
resolver already strips state), `ErrorState align="left"`, `LimitsLine atLimit="line"` (no screen doubles the limit
message), `getInstallId` (unused), `kitUiVitePreset({cjsInterop})` (the app does not use the preset; the unwrap stays),
and the bridge fake additions (`setInvoke`, `router`, `requestJira`; the app's `setNavigator` test seam stays).

Remaining kit issues (reported, not edited):
1. `getJob` still does not expose a job's saved state to its owner, so WP-23 keeps proposals in KVS.

## Waiting on a site or account
Done on 2026-12-04 (see the live section at the top): `forge lint`, `forge register` for both app ids, the measured
proof run (U6), and the Setup people picker.
- Rovo user context: checked with a second user on one-atlas-jjei (2026-12-05, see "Second-user checks" above). The
  Rovo action's `asUser` checks work and fail closed. The panel's and grid's source chips now do too (fixed Dec 5,
  development 4.6.0), and so do the alert card and Changes tab titles (development 4.7.0).
- Rovo links are relative because `platform.ts` has no site URL.
- WP-18 acceptance (a fresh-site run of the guide) and its `<install link>` and `<repo link>` placeholders.
- Every site acceptance check in build-plan 6.3, WP-20 screenshots, WP-21 polish against the live app, WP-22 video.
- WP-19 rival re-scan is scheduled for Dec 4, 11 and 18 and needs the network.

## Plan and contract problems found
- Accent: the planned `#9A3412` sat 11.4 Lab units from the real `text-danger` token. Darkened to `#7C2D12`.
- The dark surface token is `#1F1F21`, not `#1D2125`.
- React: CLAUDE.md says 18; the kit pins 19.3.1, which this repo uses.
- Manifest: the kit block (`kit-job` 300 s, `kit-reap` every five minutes, `kit-install`) replaces design 2.2's job
  consumer and reaper. One `ui` resource serves both modules.
- Forge SQL has no multi-call transactions, so writes are chunked and idempotent.
- Kit job step lists are fixed per type, so variable batch counts use no-op tail steps.
- Key location: the brief says `hackathon-kit/.env`; CLAUDE.md says `.secrets.env`.
- WP-02 never emits a `moved` change.
- WP-09: issue-scoped resolver keys other than `getPanel` (and the record keys) throw instead of returning
  `NotAvailable`. Job idempotency keys are per minute. The seeder does not enqueue `st.index`.
- WP-12: the ticket delay is always 0 (`src/watch/detect.ts:252`). The changelog event has no status category, so the
  trigger uses the stored status (`src/watch/triggers.ts:41`). `st:judge:*` counters are never cleaned up. The rule
  upgrade checks the cited sections and nothing else (`src/watch/detect.ts:214`).
- WP-13: `ReviewImpacts` has no review URL or assignee, so each review costs one more Jira GET. Tasks go to the
  review issue's project.
- WP-16: `AlertCard` has no `sourceKind`, tasks arrive as a key with no title, `ImpactRow` has no sent date, and the
  UI cannot tell ahead of time that the proof runs are used up.

## Screens (captured offline, 2026-11-29)
`npm run screens [-- --only=panel,grid]` writes `docs/screens/<scene>-<light|dark>.png` at 2x: 75 states, 150 images.
It needs no Forge. It builds the UI with `STILLTRUE_MOCK=1`, which makes `vite.config.ts` alias `@forge/bridge` to
`static/ui/src/mock/bridge.ts`; the fake data is `static/ui/src/mock/backend.ts`, typed against the frozen `ResolverMap`.
The page reads `?module=panel|app&issue=&path=&state=`. States: loading, error, empty, cap (AI limit), ai-off, daily
(proof run refused), running, job-failed, save-error, grid-empty, notsetup, notavailable, paste, drafting, drafted, sent,
sent-quiet, list-error (the At risk list alone fails), people-loading and people-error (the Setup people search hangs
or fails). The sample numbers agree across screens, and `test/ui/mockBackend.test.ts` pins that: Reviews says 4 answers
at risk (Globex 2, Initech 2), Changes says 2 changes affect 4 sent answers, and the Globex panel lists 5 sent answers
with 2 at risk. The script also measures text contrast (bar 4.5:1) against the real rendered background and flags cut-off
text, sideways scroll and page errors; it exits 1 on any. Disabled buttons are listed but do not fail it. Playwright
comes from the Kitchen Labs install through `NODE_PATH` (it is not a repo dependency). The app has no modal dialogs;
the "confirm" screen is step 3 of Record answers already sent (`panel-record-confirm`). These shots are mock data, not
a live site, so the WP-20 listing screenshots still need a site.

### Polish pass (2026-11-28, `dca12c9`..`35f1478`)
Every one of the 138 images was looked at before and after. The last capture exits 0: no enabled text under 4.5:1, no
sideways scroll, no page errors. The gate ran on the final tree, not on each commit in between.

What changed:
- **One stylesheet.** `static/ui/src/shared/styles.ts` (installed once by `main.tsx`) holds what inline styles cannot
  do: the phone layouts, hover and focus rings, and the overrides of kit pieces. Classes start with `st-`. Widths:
  Reviews stacks under 900 px, the grid under 760 px, change lines and proof cases under 600 px.
- **Shell.** Jira already titles the page, so the app title is one compact line with the tagline beside it.
- **Disabled buttons** are a flat gray fill with gray text, no outline and a not-allowed cursor. They measure about
  1.9:1 to 2.0:1, which the script lists and exempts; they no longer read as a faded live button.
- **Panel.** At the AI limit the layout stays: the paste box is still there, and a note says what still works and when
  the limit resets (`shared/AiLimitNote.tsx`, which reads `kit.limits`). The drafted summary is a three-part bar.
- **Grid.** A one-sentence summary and the approved count; a loading state that is the final frame with skeleton rows;
  an empty state with one action; a banner with Try again when a save fails. On a narrow page each answer is one card,
  so the 390 px grid went from 3,816 to 2,520 px tall.
- **Reviews.** Opens with what is watched, then a warning strip when answers are at risk. One labeled card per review on
  a narrow page.
- **Changes.** The check strip first, with the progress card under it (not a box in a box). At risk has a count
  sentence. Wording-only changes say why they stay.
- **Proof run.** Header and rows share one column template. On a phone each case is its name with the result, then a
  labeled line each for Expected and Got. That page grew from 1,297 to 1,633 px tall; no verdict wraps now.
- **Setup.** Five plain sections, labeled who-to-ask columns, and job progress inside the section that started it.
- **Record flow.** Notices are banners; a row with a problem shows an icon with its red text.

What looked weak after that pass: raw Jira account IDs on Setup, two error blocks on the Changes load error, about
480 px of header before the first answer on the phone grid, and a printed zero in "9 supported · 1 policy only · 0 no
evidence". The second pass below fixed those four. The rest of that list is carried into the list below.

Kit needs (reported, not edited; today these are CSS overrides in `shared/styles.ts` or direct bridge calls):
- `ErrorState`: the retry button should follow `--app-accent`.
- `JobProgress`: a borderless variant, so it can sit inside a card.
- A public way to read the limits and the reset time (`AiLimitNote` calls `kit.limits` on the bridge itself).

### Second polish pass (2026-11-29, `20bbb92`..`c628180`)
The changed screens were opened and judged in light and dark, at 1280 and 390 px. `npm run screens` exits 0 on the
final code: 75 states, 150 images, no enabled text under 4.5:1, no sideways scroll, no page errors.

What changed:
- **Setup, Who to ask.** The second column was a text box holding a raw Jira account id. It is now a people picker
  (`static/ui/src/app/PersonPicker.tsx`): a chosen person is an initials badge and a name in a field; pressing it opens
  a search box that lists people from Jira by name. The list shows skeleton rows while it searches, one line with Try
  again when the search fails, and "No one found with that name." when nothing matches. The screen never shows an
  account id; a person Jira no longer knows reads "Person not found" and is kept on save. Account ids are what is
  stored. New resolver key `searchUsers` (Jira user search as the viewer) and the optional contract field
  `SetupData.expertMap[].displayName` (read from Jira on each `getSetup`, never stored). `read:jira-user` was already
  in the manifest, so `manifest.yml` is unchanged and there is no scope change.
- **Changes load error.** One themed error for the page with one Try again, in place of two centered blocks. When one
  list loads and the other fails, the failed list shows a one-line strip inside its own section
  (`app-changes-list-error`).
- **Phone grid.** The export line has no box and sits as small text under its buttons, and each legend line is the
  lozenge with its help text beside it. Nothing is hidden. The 390 px page is 2,372 px tall, was 2,508. Measured on
  the capture, the first answer card starts 387 px under the tab bar, was about 523.
- **Counts line.** A status with no answers is left out: "9 supported · 1 policy only".
- **Sample story.** The mock numbers now agree across Reviews, Changes and the Globex panel. The sample changes carry
  fixed dates (Dec 6 and Dec 8) that come after the exports (Dec 2 and Dec 4); they were offsets from now, so a
  capture taken in November showed a change dated before its answers were sent.

What still looks weak:
- The people picker has no avatar pictures, only initials (pictures need an image permission in the manifest). Its
  open list covers "Add a topic" and "Save setup" while it is open, and on a phone it grows to the left over the Topic
  word column, because the Person field there is about 166 px wide.
- The picker's Jira calls have never run on a site (see "Waiting on a site or account").
- The phone grid still spends 387 px under the tab bar before the first answer. The three legend lines are the
  largest part (about 120 px), and they stay because they explain the status words.
- The Changes page error is one centered block on an empty page (the kit's `ErrorState`).
- The words "grid" and "Index" stay (tests and docs pin them).
- Row-level errors in Changes are a small red line with an icon beside the row, not banners.
- Sample data gaps that are left: the grid shows 8 drafted answers with 1 approved while Reviews says 5 were sent, and
  Setup says the sample has two reviews while the mock Reviews tab lists three.
- These are mock captures. The listing screenshots (WP-20) still need a live site.

## Next
The site checks (build-plan 6.3), once the owner lifts the no-cloud rule. WP-20 screenshots from a live site; the
offline set above is the polished review set, and the listing shots should match it.
