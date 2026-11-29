# StillTrue build status

Updated 2026-11-28. This is the offline build. There is no Atlassian site and the kit is not synced. The kit
adapter runs the rc1 stub: AI is off, `getJob` answers "not found", `lastEval` is null and `canRerun` is true.

## Gate now
`npm run gate` runs tests, typecheck, lint with 0 warnings, and the build.
- At `ba96bc6` (UI tests on happy-dom): 816/816 tests in 51 files, typecheck 0 errors, lint 0 problems, build OK, exit 0 on both Node 23.6.1 (`/opt/homebrew/bin/node`) and Node 24.15.0 (nvm).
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
| WP-16 | Hero screens, working version against mocks (Fable polish comes later) | `41b1a3d` | in 67 (test/ui) |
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

## Waiting on the kit (tag `v0.1.0`, Dec 1)
- `src/kitAdapter.ts` runs the rc1 stub. At the sync, Main swaps `rc1Stub` for the real `src/kit/` exports.
- Kit UI states: `static/ui/src/shared/kitUi.tsx` holds stand-ins with the same props until `@kit/ui` lands.
- `scripts/sync-kit.mjs` and its `--check` gate step (kit-owned, C15).
- `KitRuntime` has no `limits()`, so the usage line shows 0 tokens used. Add `limits(): Promise<LimitsInfo>` at the sync.
- The kit cannot read a job's saved state, so WP-23 keeps proposals in KVS (`st:record:job:{jobId}:{n}`).
- Every live AI path (drafting, judging, Rovo answers, the proof run) and the live eval. The proof run's real token
  total (logged by `st.proof`) sets `LLM_DAILY_TOKENS_PER_INSTALL` (U6).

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

## Next
A WP-10b pass so the UI shows the new optional contract fields (screen A experts, screen C issue status and last
export, sent-row reason and old answer). Then the kit sync on Dec 1 (swap `rc1Stub`, add `limits()`), then the site
checks.
