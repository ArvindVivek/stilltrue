# StillTrue build status

Updated 2026-11-28. This is the offline build on the real vendored kit, `forge-agent-kit` tag `v0.1.1`, in
`src/kit/`. There is no Atlassian site. AI runs through the kit (`getLlm`, caps, the Claude adapter); tests use the
kit's own fakes from `src/kit/testing` for KVS, SQL, Forge fetch and the bridge, and never need a key.

## Gate now
`npm run gate` runs `sync-kit --check`, tests, typecheck, lint with 0 warnings, and the build.
- At `35f1478` (the UI polish pass; the docs commit after it changes no code): kit check clean, 875 tests passed and
  3 skipped (the live check, without `ST_LIVE_CHECK=1`), in 56 test files passed and 1 skipped. That is all 57 test
  files on disk. Typecheck 0 errors, lint 0 problems, build OK, exit 0 on Node 23.6.1 (`/opt/homebrew/bin/node`).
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

## Waiting on the measured proof run
- The proof run's real token total (logged by `st.proof`) sets the `init()` daily tokens (U6). This needs a site.

## Waiting on a site or account
- `forge lint` (spike S1): the CLI stops on a one-time analytics consent prompt that needs a TTY. The owner runs it once.
- `forge register` for both app IDs (U4), then `node scripts/set-app-id.mjs listed|judge` with `app-ids.json`.
- Rovo and MCP user context: per-user checks use `asUser` and fail closed. Confirm on a site.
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

## Screens (captured offline, 2026-11-28)
`npm run screens [-- --only=panel,grid]` writes `docs/screens/<scene>-<light|dark>.png` at 2x: 69 states, 138 images.
It needs no Forge. It builds the UI with `STILLTRUE_MOCK=1`, which makes `vite.config.ts` alias `@forge/bridge` to
`static/ui/src/mock/bridge.ts`; the fake data is `static/ui/src/mock/backend.ts`, typed against the frozen `ResolverMap`.
The page reads `?module=panel|app&issue=&path=&state=`. States: loading, error, empty, cap (AI limit), ai-off, daily
(proof run refused), running, job-failed, save-error, grid-empty, notsetup, notavailable, paste, drafting, drafted, sent,
sent-quiet. The script also measures text contrast (bar 4.5:1) against the real rendered background and flags cut-off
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

What still looks weak:
- Setup shows raw Jira account IDs under "Jira user ID". It needs a user picker, or names from the back end.
- The Changes load error shows two centered error blocks, each with its own Try again, so the page has two primary
  buttons and a lot of empty space.
- The phone grid spends about 480 px on the header, the export box and the legend before the first answer.
- "9 supported · 1 policy only · 0 no evidence" prints a zero (the pinned `countsLine`).
- The words "grid" and "Index" stay (tests and docs pin them). The AI disclosure on Setup ends "on Setup".
- Row-level errors in Changes are small red text with an icon, not banners.

Kit needs (reported, not edited; today these are CSS overrides in `shared/styles.ts` or direct bridge calls):
- `AppShell`: an option for a compact title and a tagline slot.
- `ErrorState`: the retry button should follow `--app-accent`, and a compact inline variant would fix the Changes error.
- `JobProgress`: a borderless variant, so it can sit inside a card.
- A public way to read the limits and the reset time (`AiLimitNote` calls `kit.limits` on the bridge itself).

## Next
The site checks (build-plan 6.3), once the owner lifts the no-cloud rule. WP-20 screenshots from a live site; the
offline set above is the polished review set, and the listing shots should match it.
