# StillTrue build status

Updated 2026-11-28. This is the offline build on the real vendored kit, `forge-agent-kit` tag `v0.1.0-rc1`
(`8fc8a7f`), in `src/kit/`. There is no Atlassian site. AI runs through the kit (`getLlm`, caps, the Claude adapter);
tests use the kit's own fakes for KVS, SQL and Forge fetch, and never need a key.

## Gate now
`npm run gate` runs `sync-kit --check`, tests, typecheck, lint with 0 warnings, and the build.
- At `71af570`: kit check clean, 835/835 tests in 53 files (plus the live check, 3 tests skipped without
  `ST_LIVE_CHECK=1`), typecheck 0 errors, lint 0 problems, build OK, exit 0 on Node 23.6.1 (`/opt/homebrew/bin/node`).
- Earlier, at `ba96bc6` (before the kit): 816/816 on both Node 23.6.1 and Node 24.15.0 (nvm).
- Live check (`ST_LIVE_CHECK=1 npx vitest run test/live`, run once at `71af570`): draftAnswer on `claude-haiku-5-5`
  (935 in, 243 out, $0.00021) and judgeChange on `claude-sonnet-5-5` in a job step (984 in, 91 out, $0.00288, verdict
  No longer true) both returned valid data through the real kit. `limits()` then showed 2,253 tokens used. Key kept
  out of every log line.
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

## Kit rc1 sync (done 2026-11-28)
| Commit | What |
| --- | --- |
| `7994194` | Vendor `v0.1.0-rc1` into `src/kit/`; `sync-kit --check` is the gate's first step |
| `9de5ac4` | `src/kitAdapter.ts` runs on the real kit exports; `kit().limits()` added |
| `beef0bc` | Every screen uses the `@kit/ui` states (AppShell, LoadingState, ErrorState, JobProgress, LimitsLine, SampleLimitReached) |
| `9676594` | The five AI calls send `kitSchema` copies; `test/ai/kitPath.test.ts` runs them through the real kit |
| `1d7833f` | WP-10b: who to ask (screen A), at-risk reason and resolved date with old answer, issue status and last export (screen C) |
| `71af570` | The live check, `test/live/kitLive.test.ts` |

## Kit rc1 findings (for the kit to fix before v0.1.0)
The app adapts to each one; nothing in `src/kit/` was edited.
1. `sync-kit` does not vendor the kit's `test/fakes`. The app copied them to `test/fakes/kit/`.
2. The barrel exports no backend `limits()` (or `readLimits`). The app deep-imports `src/kit/caps` and
   `src/kit/internal/install`.
3. `JobProgress` `onDone` passes only the status, so a caller loses `job.message`. The app now logs the job id.
4. The kit UI calls `@forge/bridge` directly (`kit.getJob`, `kit.limits`, `view.theme.enable`), not through the app's
   transport. UI tests need a bridge fake (`test/fakes/forgeBridge.ts`), and the app's `getUsage` resolver is unused
   by the UI now.
5. Kit copy differs from design.md: `LimitsLine` says "sample tokens" and renders nothing when AI is off;
   `SampleLimitReached` says "This sample has used today's AI limit…", not design.md:60 "Today's sample limit is
   reached. Drafting is paused until tomorrow." or the app's `PROOF_CAP_REFUSED`.
6. `getJob` does not expose a job's saved state, so WP-23 still keeps proposals in KVS (`st:record:job:{jobId}:{n}`).
7. The kit needs extra deps, `@anthropic-ai/sdk` 1.14.0 and `@forge/llm` 1.1.0, and its `engines` is `>=22`.
8. The barrel imports `@forge/llm`, which throws outside Forge, so every app test needs a `@forge/llm` alias
   (`vitest.config.ts`).
9. Contract C15 and the kit CLAUDE.md call rc1 "types and stubs", but rc1 is the full kit.
10. `strictSchemaProblems` refuses any schema with `maxItems` (`invalid_output` before a call), and
    `schemaMismatches` enforces `maxLength` and `maxItems` on the answer. Every app schema had `maxItems`, so every
    AI call would have failed. The kit could strip these limits in `toClaudeSchema` instead, or document it. The app
    now sends `kitSchema(...)` copies and checks the limits itself (`src/ai/schemas.ts`).
11. `AppShell` requires `accent` and forces `minHeight: 100vh` and 24px padding, which is heavy for an issue panel.
12. `ErrorState` replaces a title over 120 characters or with a newline, which can swap app copy without a warning.
13. The kit daily default is 150,000 tokens; StillTrue needs `LLM_DAILY_TOKENS_PER_INSTALL=1300000` set (provisional).
14. `main.tsx` and `AppShell` both call `view.theme.enable()`. Harmless; left as is.

## Waiting on the kit (tag `v0.1.0`)
- Re-sync at `v0.1.0` and drop whichever adaptations above the kit makes unneeded (`kitSchema`, the deep imports, the
  copied fakes, the aliases).
- The proof run's real token total (logged by `st.proof`) sets `LLM_DAILY_TOKENS_PER_INSTALL` (U6). This needs a
  site.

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
Re-sync at kit `v0.1.0` once the findings above are answered, then the site checks (build-plan 6.3).
