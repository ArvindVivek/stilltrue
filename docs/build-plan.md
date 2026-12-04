# StillTrue: build plan

**This file is the source of truth for the build.** Dates, ownership, contracts and acceptance checks here override `docs/design.md` and the planning repo. Product and architecture detail lives in `docs/design.md`; evidence lives in `docs/research.md`.

- Written 2026-11-28 by Main (planning). Owner: Arvind Vivekanandan.
- Deadline: **Dec 22, 2026, 12:00 pm PT**. We submit Dec 20 to 21. Judging Jan 5 to Feb 3, 2027.
- Category: Apps for Business Teams. Bonus: Marketplace (two app IDs).
- Sessions (planning repo `10-final-ideas.md` section 4): K = kit, **A = this repo**, B = day-zero, C = closeout, D = same-cause, Main = planning and integration.

---

## 0. Rules every agent follows (paste into every brief)

**Shell rules (owner is often AFK, these never prompt):**
- Never `rm` a variable or glob path. Use a literal absolute path, or `"${D:?}"/...`.
- No `$VAR`, `$(...)` or unquoted globs in the target path of `rm`, `mv`, `cp` or a `>` redirect. Spell out the absolute path.
- No `cd "<dir>" && ...` chains. Use absolute paths, `git -C`, `npm --prefix`. One simple command per Bash call.
- Create and edit files only with the Write and Edit tools. Never with heredocs, `sed -i`, `cat >` or inline python.
- Never run `git commit` or `git push` unless the brief says so. Never run `forge login`, `forge deploy`, `forge install`, `forge register` or `forge variables`. Those are owner-unlock steps (section 9).
- Never print secrets. The API key lives only in `/Users/arvind/Documents/Hackathons/Codegeist 2026/.secrets.env` and in Forge encrypted variables.

**Code rules:**
- TypeScript strict. Match the surrounding style. US English in code, comments and copy. No emojis anywhere.
- Edit only files you own (listed in your WP). If you need a change elsewhere, stop and report it in your reply: file, line, what and why.
- `src/kit/` is read-only. Kit needs go to Main.
- New behavior gets a test. Tuning constants get a comment that says why that value.
- Your reply is at most 200 words. It covers: what you built, the acceptance command output with real numbers ("41/41 tests"), and anything you could not do.

**The repo root:** `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue`

---

## 1. Milestones

| Date | Milestone | What exists at the end of it |
| --- | --- | --- |
| Nov 28 | Plan | These docs (done) |
| Nov 29 | Scaffold and local spikes | WP-00 done. `npm run gate` is green on stubs. Spikes S1 and S2 done |
| Nov 29 to 30 | Cloud spikes (**needs owner unlock**) | S3, S5 and S7 answered, both app IDs registered |
| Dec 1 | Wave 1, site 1 provisioned | `forge site provision` (U3), kit `v0.1.0` synced, a hello deploy on site 1, S4 and S6 part 1 answered. DB layer, splitter and matcher, CSV parser, indexer, seed content |
| Dec 2 | Wave 2 | Retrieval, AI calls, draft pipeline. Kill gate K2 |
| Dec 3 | Wave 3 | Export, resolvers, M1 UI, legal pages, listing copy. **Name and provider freeze** |
| Dec 4 | **M1** | Integrated, gate green, production deploy of both IDs, M1 screenshots in light and dark, tag `m1` |
| Dec 5 | **Listing submitted** | Marketplace submission for the listed ID, ticket screenshot saved |
| Dec 6 to 7 | Wave 4 | Triggers, detect, rules, delay logging. Kill gate K3 |
| Dec 8 to 9 | Wave 5 | judgeChange, the wording-only list, follow-up tasks, sweep and Check now. Hero screens (fable) |
| Dec 10 | Wave 6 | Proof run and baselines |
| Dec 11 | Wave 7 and **checkpoint** | Rovo agent and MCP. Main's pair check. Kill gate K4 |
| Dec 12 | Fresh-site install 1 | Judge copy deployed, install link made, clean-site run from the judge guide |
| Dec 13 | Fixes and polish | Polish pass (fable), fresh-site install 2, listing update with M2 screens |
| Dec 14 | **M2** | Buffer. Rival re-scan. Tag `m2`. Code freeze except fixes |
| Dec 15 to 19 | Video | Record, edit, captions, upload (owner touchpoint Dec 16 to 19) |
| Dec 20 to 21 | Submit | Devpost form from `docs/submission-form.md`, final checks |
| Dec 22 noon PT | Deadline | Nothing new after Dec 21 |

### Marketplace release rules (hard rules; Main checks each one on its date)
1. **Every scope the change watch needs is declared in the first listed version (Dec 5).** The full list is design 2.2, including `read:page:confluence` for the v2 page and version reads, the seeder's `write:confluence-space`, `delete:page:confluence` and `manage:jira-configuration`, and the `api.anthropic.com` egress. `forge lint` in WP-00 is the final check; anything it adds goes in before Dec 5. Why: a new scope, permission or egress makes a major version, and a major version needs admin consent on every site; code-only minor versions install automatically (Forge versions docs, checked 2026-11-28).
2. **S6 part 2 is tested by Dec 8:** a code-only update reaches the site 2 install with no consent prompt. If it does not, rule 1 was broken; fix the scope list the same day.
3. **The listed copy has the change watch on by Dec 18.** `M2_ENABLED=true` on the listed app's production environment, and the Dec 13 listing edit (M2 highlights and screenshots) is live. If Marketplace review is still open, the version in review must already contain the M2 code behind the flag, so turning it on is a variable change, not a new version. Minor versions can take up to 120 hours to reach every site, so the code is deployed by Dec 13.

---

## 2. Spikes and kill gates (first)

### Spikes
| ID | Question | How | Local or cloud | Owner | Answer by | If the answer is bad |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | Does the full day-one manifest pass `forge lint`? (`llm`, `rovo:agent`, `action`, `rovo:mcp`, `app.rovo`, `consumer`, two `scheduledTrigger`s, egress) | Write `manifest.yml` from design 2.2 and run `forge lint` | Local (needs Forge CLI installed: owner item U1) | WP-00 | Nov 29 | Fix the keys against the Forge manifest reference. Drop `rovo:mcp` from the listed copy if lint rejects it (see S5) |
| S2 (Q11) | Can a hand-written CSV parser handle a real 300-row export? (quotes, line breaks inside cells, BOM, CRLF, Excel tabs) | Unit tests on `test/fixtures/csv/*.csv`, including one 300-row file | Local | WP-03 | Dec 1 | Limit to TSV and plain paste, and say "CSV coming" |
| S3 | Token spike: what do the 5 calls really cost on the sample set? | `messages.count_tokens` on 5 sample prompts from `seed/`, plus 3 real calls per job | Needs the API key (U5) | WP-06 | Dec 2 | Lower the sources per question from 6 to 4. Lower the section cap from 4,000 to 2,500 characters |
| S4 (Q3) | Can a judge turn on MCP alone, and does Claude Code connect over OAuth 2.1? | Deploy one GET action through `rovo:mcp`, toggle it in admin.atlassian.com → Connected apps, connect from Claude Code to `https://mcp.atlassian.com/forge/<appId>`. Time the steps | Cloud (U2, U3, U4) | Main | Dec 1 | MCP becomes a recorded demo in the video. The judge guide marks it "optional" |
| S5 (Q13) | Can a listed app declare `rovo:mcp` while it is in Preview? | Read the Marketplace and Forge docs. Ask in the submission checklist. Try `forge lint` and the listing form | Docs first, then cloud | Main | Dec 3 | Only the judge copy declares `rovo:mcp`. `scripts/set-app-id.mjs listed` strips it |
| S6 | Forge SQL migrations on deploy. The real shape of the page event and the issue event payloads. Whether an M2 version with no new scopes updates without new consent (the Forge versions page says a code-only minor version installs automatically with no admin consent; we still prove it) | Part 1: hello deploy with one migration and two triggers that log their payload keys (not values). Part 2 (by **Dec 8**): install the M1 build on site 2, deploy a code-only change to production, and confirm `forge install list` shows the new version on site 2 with no consent prompt | Cloud | Main | Part 1 Dec 1 (site 1 exists that day), part 2 **Dec 8** | Part 1: adjust the `src/watch/triggers.ts` parsing (WP-12). Part 2: find the scope that made it major, add it to the listed version at once, and say in the judge guide that an admin may need to accept the update |
| S7 | Does `@anthropic-ai/sdk` bundle and run in Forge `nodejs22.x`? | The kit owns this (K session). We read the kit's result | Kit | K | Nov 30 | The kit uses its fetch client. No change here |

### Kill gates
| ID | Date | Test | Pass | If it fails |
| --- | --- | --- | --- | --- |
| K1 | Dec 1, end of day | The owner has lifted the no-cloud rule, site 1 is provisioned and S6 part 1 is done | A hello deploy works on site 1 | Keep building locally against unit tests. Main tells the owner the Dec 5 listing is at risk. The listing slips to the Dec 12 latest |
| K2 | Dec 2, end of day | Draft gold run (`npm run eval:draft`) after at most 2 prompt changes | At least 7 of 10 abstains, MFA is Policy only, claims supported 85% or more | Replace `pickSources` with lexical top 6 (one fewer call). Tighten the draft prompt. If it still fails, ship and show the real numbers. The proof run never hides failures |
| K3 | Dec 7, end of day | Page events arrive within 10 minutes in 4 of 5 tries on site 1 | 4 of 5 | Present the hourly sweep plus Check now as the main path. The video uses Check now. The claim becomes "within the hour, or at once with Check now" |
| K4 | Dec 11, checkpoint | The hero works end to end on site 1: edit, alert on both reviews, exactly one task each | Yes | Stop Rovo and MCP work (cut items 1 to 3). Spend Dec 11 to 12 on the hero only |
| K5 | Dec 13 | Fresh-site install 2 from the judge guide, with no help | Done in 15 minutes or less | Simplify the judge guide. Move the MCP steps to "optional". Make Setup choose the sample space by itself |

---

## 3. Frozen contracts (WP-00 writes these on Nov 29. Nobody changes them without Main)

### 3.1 File layout
```
manifest.yml                       WP-00 (Main)
package.json, tsconfig.json, tsconfig.ui.json, eslint.config.js, vitest.config.ts   WP-00
scripts/sync-kit.mjs               WP-00   copies the kit at tag into src/kit/
scripts/set-app-id.mjs             WP-00   rewrites app.id (listed|judge) and strips rovo:mcp for listed if S5 says so
src/kit/**                         synced, read-only
src/contracts.ts                   WP-00   shared types below
src/index.ts                       WP-00   handler exports (wires everything)
src/config.ts                      WP-00   env flags (M2_ENABLED), constants with "why" comments
src/db/migrations.ts               WP-01
src/db/repo.ts                     WP-01
src/index/split.ts, src/index/hash.ts                        WP-02
src/watch/match.ts                                           WP-02
src/import/csv.ts, src/import/paste.ts                       WP-03
src/import/sent.ts, src/resolvers/record.ts, static/ui/src/record/**   WP-23
src/index/confluence.ts, src/index/jira.ts, src/index/indexJob.ts   WP-04
src/draft/lexical.ts                                         WP-05
src/ai/prompts/*.ts, src/ai/calls.ts, src/ai/schemas.ts      WP-06
src/draft/pipeline.ts, src/draft/status.ts, src/draft/expert.ts     WP-07
src/export/export.ts, src/export/format.ts                   WP-08
src/resolvers/*.ts (except record.ts)                        WP-09
static/ui/** (except the hero and record files)              WP-10
src/seed/seeder.ts, seed/**                                  WP-11
src/watch/detect.ts, src/watch/rules.ts, src/watch/triggers.ts, src/watch/sweep.ts   WP-12
src/tasks/followup.ts, src/tasks/adf.ts                      WP-13
src/proof/proofRun.ts, src/proof/baselines.ts                WP-14
src/rovo/actions.ts, prompts/can-we-say.md                   WP-15
static/ui/src/hero/AtRiskAlert.tsx, static/ui/src/hero/ChangesTab.tsx,
static/ui/src/hero/DiffView.tsx, static/ui/src/hero/ProofRunTab.tsx   WP-16 (fable)
docs/privacy.md, docs/terms.md, docs/support.md, docs/distribution.md, listing/**   WP-17
docs/judge-guide.md                                          WP-18
test/** : each WP owns test/<same path as its src>.test.ts and its own test/fixtures/<wp-id>/**
```
WP-00 creates **stub files with the final signatures** for every file in the table, so all WPs compile against each other from day one. A WP replaces the bodies of its own stubs only.

### 3.2 `src/contracts.ts` (paste into every brief that touches data)
```ts
export type AnswerStatus = 'supported' | 'policy_only' | 'no_evidence';
export type CitationKind = 'policy' | 'done_work';
export type Verdict = 'wording_only' | 'needs_review' | 'no_longer_true';
export type SentState = 'ok' | 'at_risk' | 'resolved';
export type DetectedBy = 'event' | 'sweep' | 'check_now' | 'proof';
export type SectionChangeKind = 'edited' | 'added' | 'removed' | 'moved';

export interface Section { id: string; pageId: string; pageTitle: string; spaceKey: string; pageVersion: number;
  anchor: string; heading: string; text: string; hash: string; }
export interface Ticket { issueKey: string; summary: string; text: string; status: string;
  statusCategory: 'new' | 'indeterminate' | 'done'; resolvedAt: string | null; }
export interface SourceRef { id: string; kind: CitationKind; title: string; text: string; } // id: "P:<sectionId>" or "T:<issueKey>"
export interface DraftClaim { text: string; citeIds: string[]; }
export interface DraftOut { abstain: boolean; answer: string; claims: DraftClaim[]; }
export interface CheckOut { results: { claimId: string; kept: boolean; reason: string }[]; }
export interface PickOut { sourceIds: string[]; terms: string[]; }
export interface JudgeOut { verdict: Verdict; reason: string; }
export interface FixOut { answer: string; }

export interface SectionChange { anchor: string; heading: string; kind: SectionChangeKind; oldText: string | null; newText: string | null; }
export interface MatchResult { changes: SectionChange[]; reFound: Record<string, string | null>; } // old anchor -> new anchor or null

export interface ParsedQuestions { questions: { ordinal: number; text: string; raw: string[] }[]; warnings: string[]; }

// UI <-> resolver payloads
export interface PanelData { setupDone: boolean; review: { id: string; customer: string; issueKey: string } | null;
  counts: Record<AnswerStatus, number> | null; jobId: string | null;
  sent: { exportedAt: string; count: number; rows: SentRow[] } | null; alerts: AlertCard[]; sample: boolean; }
export interface SentRow { sentAnswerId: string; question: string; answer: string; chips: Chip[]; state: SentState; verdict: Verdict | null;
  origin: 'export' | 'recorded'; sentOn: string; } // sentOn is an ISO date; 'recorded' rows come from screen G
export interface RecordRowInput { ordinal: number; question: string; answer: string; customer: string | null; sentOn: string | null; }
export interface RecordProposal { ordinal: number; question: string; answer: string; customer: string; sentOn: string;
  suggestions: Chip[]; suggestedBy: 'model' | 'text_match'; error: string | null; } // error e.g. "Row 4 has no answer"
export interface Chip { kind: CitationKind; label: string; href: string; }
export interface AlertCard { changeEventId: string; sourceTitle: string; detectedAt: string; detectedBy: DetectedBy; delayMs: number;
  affected: { customer: string; reviewIssueKey: string; reviewDone: boolean; count: number; taskKey: string | null }[]; }
export interface GridRow { answerId: string; ordinal: number; question: string; draft: string; final: string; status: AnswerStatus;
  dropped: { text: string; reason: string }[]; chips: Chip[]; approved: boolean; askExpert: string | null; } // display name from the Setup mapping
export interface ImpactRow { impactId: string; customer: string; question: string; answerSent: string; verdict: Verdict; reason: string;
  ruleUpgraded: boolean; suggested: string | null; taskKey: string | null; }
export interface ChangeCard { changeEventId: string; sourceTitle: string; sourceKind: 'page' | 'ticket'; detectedAt: string;
  detectedBy: DetectedBy; delayMs: number; impacts: ImpactRow[]; }
export interface DiffData { sourceTitle: string; href: string; changes: SectionChange[]; }
export interface ProofView { ranAt: string; counts: { claimsSupported: [number, number]; abstains: [number, number];
  cosmeticCleared: [number, number]; realFlagged: [number, number]; outOfSection: [number, number]; reopens: [number, number] };
  baselines: { flagAny: { real: [number, number]; cosmetic: [number, number] }; citedOnly: { real: [number, number]; outOfSection: [number, number] } };
  delay: { by: DetectedBy; medianMs: number; worstMs: number; n: number }[]; draftMsPerQuestion: number; costCents: number;
  rows: { caseId: string; label: string; expected: string; got: string; pass: boolean }[]; }
export interface SetupData { spaces: string[]; projectKey: string | null; dealProjectKey: string | null;
  expertMap: { keyword: string; accountId: string; displayName?: string | null }[]; index: { pages: number; sections: number; tickets: number; at: string | null };
  provider: 'claude' | 'forge-llm' | 'off'; sampleLoaded: boolean; }
export interface UserOption { accountId: string; displayName: string; }
```
`displayName` and `UserOption` were added on 2026-11-29 for the Setup people picker. `displayName` is read from Jira on each `getSetup` and is never stored; it is null when Jira no longer knows the account. `SetupInput.expertMap` still carries `keyword` and `accountId` only.

### 3.3 Resolver keys (WP-09 implements; WP-10 and WP-16 call them through `static/ui/src/shared/api.ts`)
The typed map is `ResolverMap` in `src/contracts.ts` (moved there from `api.ts` on 2026-11-28 so resolvers and UI share it). The same day added optional fields for screens A and C: `PanelData.askExperts`, `SentRow.reason`, `resolvedOn` and `oldAnswer`, and `ReviewSummary.issueStatus` and `lastExportedAt`.
| Key | Payload | Returns |
| --- | --- | --- |
| `getPanel` | `{ issueKey }` | `PanelData` |
| `importQuestions` | `{ issueKey, text, format: 'auto' \| 'csv' }` | `{ reviewId, count, warnings }` |
| `startDraft` | `{ reviewId }` | `{ jobId }` or `{ limit: true }` |
| `getJob` | `{ jobId }` | kit `getJob` result |
| `getGrid` | `{ reviewId }` | `{ review, rows: GridRow[] }` |
| `saveAnswer` | `{ answerId, finalText }` | `{ ok: true }` |
| `approve` | `{ answerIds }` | `{ approved: number }` |
| `exportReview` | `{ reviewId, format: 'csv' \| 'tsv' }` | `{ fileName, content, sentCount }` |
| `parseRecorded` | `{ issueKey, text, defaultCustomer, defaultSentOn }` | `{ rows: RecordRowInput[], warnings }` (no AI) |
| `startRecord` | `{ issueKey, rows: RecordRowInput[] }` | `{ jobId }` (job `st.record`; falls back to text match at the cap) |
| `getRecordProposals` | `{ jobId }` | `RecordProposal[]` |
| `saveRecorded` | `{ issueKey, rows: { ordinal, confirmed: Chip[] }[] }` | `{ saved: number, unwatched: number }` |
| `listReviews` | `{}` | review rows |
| `listChanges` | `{ list: 'at_risk' \| 'wording_only' }` | `ChangeCard[]` |
| `getDiff` | `{ changeEventId }` | `DiffData` |
| `reopenImpact` | `{ impactId }` | `{ taskKey }` |
| `markResolved` | `{ changeEventId }` | `{ ok: true }` |
| `checkNow` | `{}` | `{ jobId }` |
| `getSweepStatus` | `{}` | `{ lastAt, pagesChecked, ticketsChecked }` |
| `startProofRun` | `{}` | `{ jobId }` or `{ refused: 'daily_limit' }` or `{ limit: true }` |
| `getProofRun` | `{}` | `ProofView \| null` |
| `getSetup` / `saveSetup` | `{}` / `SetupInput` | `SetupData` |
| `searchUsers` | `{ query }` | `UserOption[]` (Jira user search as the viewer; people only, at most 8; uses the `read:jira-user` scope the manifest already had) |
| `reindex`, `loadSample`, `removeSample` | `{}` | `{ jobId }` |
| `getUsage` | `{}` | kit usage for `LimitsLine` |

### 3.4 Job types (kit `defineJob`)
`st.index`, `st.draft`, `st.record`, `st.detect`, `st.sweep` (Check now), `st.proof`, `st.seed`, `st.unseed`. Idempotency keys: `index:{date-hour}`, `draft:{reviewId}:{importId}`, `record:{reviewId}:{sha256 of the pasted text}`, `detect:{sourceRef}:{sourceVersion}`, `proof:{date}:{n}`, `seed:{installId}`.

### 3.5 Hero component props (stubbed by WP-00, built by WP-16, imported by WP-10)
```ts
export function AtRiskAlert(props: { alerts: AlertCard[]; onOpenDiff: (changeEventId: string) => void }): JSX.Element | null;
export function ChangesTab(): JSX.Element;
export function DiffView(props: { changeEventId: string; onClose: () => void }): JSX.Element;
export function ProofRunTab(): JSX.Element;
```

### 3.6 Kit contract (from planning `10-final-ideas.md` section 5, pinned tag `v0.1.0`, synced Dec 1)
The kit exports `getLlm`, `checkAndReserve`, `record`, `defineJob`, `enqueue`, `getJob`, `reap`, `runEval`, `lastEval`, `canRerun`, `ensureProject`, `ensureIssue`, `ensurePage`, `ensureRequest`, `removeAll`, and in `kit/ui`: `AppShell`, `LoadingState`, `EmptyState`, `ErrorState`, `SampleLimitReached`, `LimitsLine`, `JobProgress`. Exact signatures are in `CLAUDE.md`. StillTrue-specific uses:
- Apps never call `checkAndReserve` or `record`; `generateJSON` calls them.
- `LLM_DAILY_TOKENS_PER_INSTALL` is set by env var, not by a kit change, from measured use: 1.2 × (2 proof runs + one draft + one record + 10 judgeChange), measured in S3 (Dec 2) and on the first real proof run (Dec 10). Provisional 1300000 until then (design 2.8).
- The proof run limit (2 a day) is the kit's `canRerun`, which allows 2 runs per set per day. The proof run starts only when `canRerun('st-draft-40') && canRerun('st-change-24')`. No app counter.
- The 20-call `judgeChange` limit per event is app code (`st:judge:{changeEventId}`).
- The kit counts tokens only. There is no call-count cap.

---

## 4. Work packages

Model tiers: **fable** only for showpiece taste work. **opus** (high effort) for hard logic. **sonnet** for routine UI, content and tests. **haiku** for mechanical work. Main (planning session on Fable) owns contracts, integration, gates and reviews. Every WP's acceptance includes `npm run gate` staying green (section 5).

| WP | Goal | Files owned (exact) | Inputs / contracts | Tier | Acceptance command and pass bar | Depends on | Date |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WP-00 | Scaffold: configs, manifest, contracts, stubs, scripts, kit sync | `manifest.yml`, `package.json`, `tsconfig.json`, `tsconfig.ui.json`, `eslint.config.js`, `vitest.config.ts`, `vite.config.ts`, `scripts/*.mjs`, `src/contracts.ts`, `src/index.ts`, `src/config.ts`, all stubs | Design 2.2, this file section 3 | Main (opus, high) | `npm run gate` green on stubs (0 tests is OK). `forge lint` passes (S1) with the full scope list in design 2.2 (Marketplace release rule 1). The rust accent is checked against the real `color.text.warning` and `color.text.danger` token values in light and dark | Kit tag `v0.1.0` (stubs from CLAUDE.md until the Dec 1 sync) | Nov 29 |
| WP-01 | SQL migrations and a typed repo with a fake executor for tests | `src/db/migrations.ts`, `src/db/repo.ts`, `test/db/*.test.ts`, `test/fixtures/wp01/**` | Design 2.3 DDL (paste), `@forge/sql` API (`sql.executeRaw`, prepared statements, `migrationRunner`) | sonnet | `npx vitest run test/db`: every repo function is covered. The unique keys `uq_change`, `uq_impact` and the `st_review_task` PK are tested for duplicate rejection | WP-00 | Dec 1 |
| WP-02 | Section splitter, normalizer and hash, plus the old-to-new section matcher | `src/index/split.ts`, `src/index/hash.ts`, `src/watch/match.ts`, matching tests, `test/fixtures/wp02/**` (storage-format HTML) | Design 2.4 step 2, 2.5 step 2. Contract `SectionChange`, `MatchResult` | opus | `npx vitest run test/index test/watch/match`. Pass bar: 12 fixture pairs (rename heading, move section, add "Exceptions", delete, duplicate headings, tables, macros, whitespace only) give the expected changes. A whitespace-only edit gives 0 changes | WP-00 | Dec 1 |
| WP-03 | CSV, TSV and line-paste parser with auto-detect, formula-safe export helper (S2) | `src/import/csv.ts`, `src/import/paste.ts`, tests, `test/fixtures/csv/**` | Contract `ParsedQuestions`. Caps: 300 rows, 2 MB. Pick the question column by header words (question, requirement, control, item), else the longest-text column | sonnet | `npx vitest run test/import`. A 300-row fixture with quoted line breaks, BOM and CRLF parses to 300 questions. A 301-row file gives a warning and 300 rows | WP-00 | Dec 1 |
| WP-04 | Indexer: Confluence v2 pages to sections, Jira JQL to tickets, as `st.index` job steps | `src/index/confluence.ts`, `src/index/jira.ts`, `src/index/indexJob.ts`, tests with recorded API JSON | WP-02 `splitSections`, WP-01 repo, kit `defineJob`. Endpoints: `GET /wiki/api/v2/spaces?keys=`, `GET /wiki/api/v2/spaces/{id}/pages?body-format=storage&limit=25`, Jira `POST /rest/api/3/search/jql` with `fields=summary,status,resolution,resolutiondate,comment` | sonnet | `npx vitest run test/index`. Pass bar: the recorded 12-page fixture gives 85 sections (73 headings plus one intro per page) and 30 tickets. Re-running is idempotent | WP-01, WP-02 | Dec 1 |
| WP-05 | Lexical prefilter: BM25 over sections and tickets with a small security synonym list | `src/draft/lexical.ts`, tests | `Section`, `Ticket`, `SourceRef`. Returns the top 40 `SourceRef` with heading and the first 200 characters. Synonym list of about 40 pairs (MFA/2FA/multi-factor, encryption at rest/AES, pen test/penetration) | sonnet | `npx vitest run test/draft/lexical`. Pass bar: on the seeded index, at least 27 of the 30 answerable questions have an acceptable source in the top 40 (answer key) | WP-11 seed content | Dec 2 |
| WP-06 | Prompts, schemas and call wrappers for the 5 AI calls, recorded fixtures, token spike S3 | `src/ai/prompts/*.ts`, `src/ai/schemas.ts`, `src/ai/calls.ts`, `test/ai/**`, `test/fixtures/llm/**`, `eval/run-local.ts` | Design 2.7 (paste prompts and schemas). Kit `getLlm().generateJSON`, `LlmRequest`, `LlmResult`. Jobs `st.pickSources`, `st.draft`, `st.check`, `st.judgeChange`, `st.suggestFix` | opus | `npx vitest run test/ai` with recorded responses: invalid output leads to one retry and then `invalid_output`. `refused` and `cap_reached` are mapped. The judgeChange prompt contains no customer name (test). With the key (owner unlock): `npm run eval:spike` prints tokens per call | WP-00 | Dec 2 |
| WP-07 | Draft pipeline as `st.draft` steps (batches of 5), status in code, the expert name to ask (no Jira task: cut 2026-11-28 to pay for WP-23) | `src/draft/pipeline.ts`, `src/draft/status.ts`, `src/draft/expert.ts` (name lookup only), tests | WP-05, WP-06, WP-01. Design 2.4 draft steps 1 to 5. Status rules (paste). Expert map lookup; `status.ts` also exports `statusFromSourceKinds` for WP-23 | opus | `npx vitest run test/draft` with recorded LLM fixtures. Pass bar: gold file of 40 gives the MFA question `policy_only`, at least 8 of 10 abstains, at least 1 dropped claim. The job resumes after a simulated crash mid-batch with no duplicate rows | WP-05, WP-06 | Dec 2 |
| WP-08 | Export CSV and TSV and write the sent-answer record in idempotent chunks (Forge SQL has no transactions) | `src/export/export.ts`, `src/export/format.ts`, tests | Design 2.4 export. Formula-safe cells (`=+-@` prefixed with `'`) | sonnet | `npx vitest run test/export`. Pass bar: the round trip (export, then parse with WP-03) keeps all 40 answers. 38 approved answers give 38 `st_sent_answer` rows. Re-export gives a new `export_id` | WP-01, WP-03 | Dec 3 |
| WP-09 | All resolvers in section 3.3 except the four record ones (WP-23), with permission checks | `src/resolvers/*.ts` except `src/resolvers/record.ts`, tests | Section 3.3 table, contracts 3.2. `asUser()` issue view check, Jira admin check for Setup writes | sonnet | `npx vitest run test/resolvers`. Every key in 3.3 is registered (test lists them). A user who cannot view the issue gets the themed "not available" result | WP-07, WP-08 | Dec 3 |
| WP-10 | M1 UI: panel (not set up, paste, drafting, drafted, sent), full grid, Reviews and Setup tabs, shared api, lozenges, chips, skeletons, light and dark | `static/ui/**` except `static/ui/src/hero/**` and `static/ui/src/record/**` | Design 1 (screens A, B, C, F, copy rules, accent tokens; the two "Record answers you already sent" links open WP-23's `RecordSent` component), contracts 3.2, 3.3, 3.5. Kit UI states | sonnet | `npm run build` and `npx vitest run static/ui`. Pass bar: Testing Library covers every panel state in design screen A. Every async view shows a skeleton in its final layout. No raw error text renders | WP-09 (mocked bridge OK) | Dec 3 |
| WP-11 | Seeder job and seed content: 12 pages, 30 SEC tickets, DEAL project with 2 reviews and pre-seeded sent answers, 40-question TSV, answer key, 24 changes, NOTICE | `src/seed/seeder.ts`, `seed/**`, tests | Design 4 seeder (paste). Kit `ensure*`, `removeAll('stilltrue-sample')`. MVSP is CC0, VSAQ is Apache-2.0 (copy NOTICE). No CAIQ. **Send dates are computed at seed time:** `seed/reviews.json` holds `sentDaysAgo` (Globex 8, Initech 120), never a date | sonnet | `npx vitest run test/seed`: content checks (12 pages, 4 to 8 sections each, 30 tickets split 20/6/4, 10 unanswerable, 24 changes split 10/4/6/4, the MFA trap present, SEC-412 Done). Seeding with a fake today of Dec 1 and of Jan 20 gives `sent_on` of Nov 23 and Jan 12 for Globex; `grep -rE '20[0-9]{2}-[01][0-9]-[0-3][0-9]' seed/` finds no send date. On site (Dec 4): Load in under 3 minutes, Remove leaves 0 seeded objects | WP-00 | Dec 1 |
| WP-12 | Change watch: trigger parsing, `detect`, the number and limiting-word rule, sweep and Check now, delay logging, `M2_ENABLED` | `src/watch/detect.ts`, `src/watch/rules.ts`, `src/watch/triggers.ts`, `src/watch/sweep.ts`, tests | Design 2.5 (paste all 10 steps), WP-02 matcher, WP-06 `judgeChange`, WP-13 `createFollowups` (stub signature), S6 payload shapes | opus | `npx vitest run test/watch`. Pass bar: 24 scripted changes on fixtures give the expected verdicts with recorded judge responses. The same change found by event and by sweep gives 1 change event. A reopen gives `needs_review` with no model call. `rules.ts` upgrades "AES-256" to "AES-128" and "all" to "all except". A failed judge call gives `needs_review` | WP-02, WP-06, WP-01 | Dec 6 to 7 |
| WP-13 | One follow-up task per (change event, customer review) with ADF body and suggestFix | `src/tasks/followup.ts`, `src/tasks/adf.ts`, tests | Design 2.6 (paste). Insert-first locking with `st_review_task`. Jira `POST /rest/api/3/issue`, `POST /rest/api/3/issueLink` | sonnet | `npx vitest run test/tasks`. Pass bar: running twice gives 1 task per review. A failed create deletes the lock row and the step retries. ADF snapshot test | WP-12 stub, WP-06 | Dec 8 |
| WP-14 | Proof run: draft set and change set through the real pipeline on in-memory copies, rule-only baselines, delay stats, cost, receipt rows, 2 a day | `src/proof/proofRun.ts`, `src/proof/baselines.ts`, tests | Design 1 screen E, design 4 eval harness. Kit `runEval`, `lastEval`, `canRerun` (2 runs per set per day; start only when both sets can rerun; no app counter). Contract `ProofView`. Record the run's real token total for the cap (U6) | opus | `npx vitest run test/proof`. Pass bar: with recorded responses, `ProofView` counts match the hand-computed expected file. The third run in a day is refused with no AI call (kit `canRerun` faked false for one set). Baselines give flag-any = 18/18 real and 6/6 cosmetic flagged, and cited-only = 14/18 real | WP-07, WP-12 | Dec 10 |
| WP-15 | Rovo actions `can_we_say` and `promises_at_risk` (code only), agent prompt, MCP exposure | `src/rovo/actions.ts`, `prompts/can-we-say.md`, tests | Design 2.7 Rovo section. Manifest keys from WP-00 | sonnet | `npx vitest run test/rovo`. On site (owner unlock): `promises_at_risk("Globex")` over MCP returns 2 items, and the Rovo agent leads with "Careful:" | WP-12 | Dec 11 |
| WP-16 | Hero screens: the at-risk alert on the panel, the Changes tab (At risk, Checked wording only with Reopen, Check now), the diff view, the Proof run receipt | `static/ui/src/hero/AtRiskAlert.tsx`, `static/ui/src/hero/ChangesTab.tsx`, `static/ui/src/hero/DiffView.tsx`, `static/ui/src/hero/ProofRunTab.tsx`, `test/ui/hero/**` | Design 1 hero copy, screens D and E, accent and ledger and receipt layout, contracts 3.2 and 3.5. Atlaskit tokens only | **fable** | `npm run build` and `npx vitest run test/ui/hero`. Screenshots in light and dark on site 1 judged by Main: text readable on the actual background, no layout jump while loading | WP-10, WP-09 | Dec 8 to 9 |
| WP-17 | Legal and support pages, listing copy, captions, Privacy and Security answers | `docs/privacy.md`, `docs/terms.md`, `docs/support.md`, `docs/distribution.md`, `listing/listing.md`, `listing/captions.md` | Design 3 (paste), disclosure 2.9 | sonnet | Main reviews. Every listing field is filled. Every scope has a reason. No "secure", "private", "never leaves", "first" or "only" (`grep` returns 0) | WP-00 | Dec 3 |
| WP-18 | Judge guide (section 8 outline) | `docs/judge-guide.md` | Section 8 below | sonnet | Main follows it on a fresh site (Dec 12) without help | WP-15 | Dec 11 to 12 |
| WP-19 | Rival re-scan: Marketplace API and GitHub search for new questionnaire, sent-answer and change-watch apps | `docs/research.md` (section (c) only) | research.md search terms | haiku | A dated row added for each new hit, plus a dated ReAttest check (repo description, README tagline, last commit) each time. Main updates the honest claim and the tagline risk row if needed | none | Dec 4, Dec 11 and Dec 18 |
| WP-20 | Screenshot capture, light and dark, for the listing and Devpost | `listing/shots/**` | List of 8 screens: panel sent, panel at risk, task, Changes, wording only, diff, grid, proof run | haiku | 16 PNGs at devicePixelRatio 2, named `NN-screen-theme.png` | WP-16 | Dec 4 (M1 set), Dec 13 (M2 set) |
| WP-21 | Final polish pass on every screen and every piece of copy | any UI file, by Main's handoff list only (Main assigns each file) | Design copy rules, the product quality bar in `CLAUDE.md` | **fable** | Main's screenshot review: no stale-then-swap, no unreadable text, no jargon, every number is a sentence | WP-16, fresh-site 1 | Dec 13 |
| WP-23 | Record answers you already sent (design screen G): parse pasted or uploaded question and answer pairs with customer and date, propose sources (lexical, then `pickSources`), a person confirms, write the record | `src/import/sent.ts`, `src/resolvers/record.ts`, `static/ui/src/record/RecordSent.tsx`, `static/ui/src/record/ProposalRow.tsx`, `test/import/sent.test.ts`, `test/resolvers/record.test.ts`, `test/ui/record/**`, `test/fixtures/wp23/**` | Design 1 screen G, design 2.4 "Record answers you already sent" (paste). Contracts `RecordRowInput`, `RecordProposal`, `SentRow`; resolvers `parseRecorded`, `startRecord`, `getRecordProposals`, `saveRecorded`; job `st.record`. Reuses WP-03 parser, WP-05 `lexical`, WP-06 `pickSources`, WP-07 `statusFromSourceKinds`, WP-08 sent-record writer | sonnet (medium) | `npx vitest run test/import/sent test/resolvers/record test/ui/record`. Pass bar: a 40-row pasted Sheets block with customer and date gives 40 proposals; a row with no answer gives "Row N has no answer"; at `cap_reached` the proposals are text-match only and say so; saving 38 confirmed and 2 "do not watch" rows gives 38 watched `st_sent_answer` rows with `origin = 'recorded'` and the user's `sent_on`; the model never confirms a source (no save without a person's click). On site: a recorded answer citing the Encryption Policy is flagged by the hero edit like an exported one | WP-03, WP-05, WP-06, WP-07, WP-08 | Dec 3 to 4 |
| WP-22 | Video assembly: captions, voice, cuts to `docs/video-script.md` | `video/**` | `docs/video-script.md` | sonnet (edit) and Main (direction) | Runtime 3:00 or less (about 2:35 planned). The hero lands by 0:30. What the film leaves out is in the judge guide. Every caption is readable | M2 | Dec 15 to 19 |

**Integration seams owned by Main (never delegated):** `src/index.ts` wiring, `manifest.yml`, `src/config.ts`, the panel's import of `AtRiskAlert`, the job registry, and the M2 flag flip.

**Waves and gates:** Wave 1 (WP-01, 02, 03, 11) → gate → Wave 1b (WP-04) → Wave 2 (WP-05, 06, 07) → gate → Wave 3 (WP-08, 09, 10, 17) → gate → Wave 3b (WP-23) → gate → **M1** → Wave 4 (WP-12, 13 starts on a stub) → gate → Wave 5 (WP-13, 16) → gate → Wave 6 (WP-14) → gate → Wave 7 (WP-15, 18) → gate → **checkpoint**. Main reviews each WP result against its acceptance command before building on it.

---

## 5. The gate (run after every wave, real numbers in every report)
```
npm run gate
```
which runs, in order:
1. `npm test` = `vitest run` (unit, gold files, UI)
2. `npm run typecheck` = `tsc --noEmit -p tsconfig.json` and `tsc --noEmit -p tsconfig.ui.json`
3. `npm run lint` = `eslint .`
4. `npm run build` = `vite build` (Custom UI to `static/ui/dist`)
5. `forge lint` (needs Forge CLI, owner item U1)

Report it as, for example: "gate: 214/214 tests, typecheck 0 errors, lint 0, build OK, forge lint 0 issues." M1 and M2 also need: a site check of the acceptance list (section 6.3), light and dark screenshots, and the fresh-site test (section 7).

---

## 6. Test plan

### 6.1 Unit and gold-file tests (no network)
| Area | Tests |
| --- | --- |
| Parser | 300-row CSV, BOM, CRLF, quoted line breaks, TSV from Excel, plain lines, header pick, formula-safe export |
| Splitter and matcher | 12 fixture pairs (see WP-02), anchor ordinals, tables flattened, macros skipped, whitespace normalization |
| Retrieval | answer-key recall in the top 40 |
| AI wrappers | schema re-validation, one retry, mapping of refusal, cap and timeout. No customer name in judge input |
| Draft | status rules (all branches), MFA gold, abstain gold, dropped-claim rendering, unknown cite ids, resume after a crash |
| Export | round trip, sent rows, citation refresh |
| Watch | 24 scripted changes, the number and limiting-word rule table (20 cases), event and sweep dedupe, reopen without a model call, failed call gives needs_review, the cap of 20 per event |
| Tasks | one per review, retry safety, ADF snapshot |
| Proof | counts, baselines, 2 a day, refusal with no call |
| Rovo | action output shapes, empty results |
| UI | every state in design screens A to F renders. Skeletons, themed errors, sample-data lozenge |

### 6.2 Recorded fixtures
`eval/run-local.ts` (owner unlock: needs the key) records real responses into `test/fixtures/llm/` once per prompt change. Tests replay them. A prompt hash mismatch fails the test with "re-record fixtures", so stale fixtures cannot hide a prompt change.

### 6.3 Site acceptance (from the design of record. Run on site 1, then on the fresh site)
M1 (Dec 4):
1. Load sample data in under 3 minutes. Remove leaves 0 seeded objects.
2. Setup index counts match (13 pages, 86 sections, 30 tickets: the 12 policy pages plus the space homepage note).
3. 40-row TSV import on the Globex issue. The 300-row CSV unit test passes.
4. The draft job shows progress and never times out.
5. At least 8 of 10 abstain. MFA is Policy only. At least 1 claim is dropped.
6. Export round trip writes sent_answer rows.
7. "No evidence" rows name the expert from the Setup mapping. Record answers you already sent: paste the 10-row `test/fixtures/wp23/globex-old.tsv` on DEAL-1 with a date 30 days ago, confirm the suggestions, and see 10 rows tagged "Recorded" with that date in the sent list.
8. At the cap, "sample limit reached" shows and no call is made (set the cap to 1 in a dev env).
9. The forge-llm switch drafts one question.
10. Full gate.

M2 (Dec 14):

11. Editing the backup sentence flags both Globex and Initech, and any recorded answer (item 7) that cites the Encryption Policy. Check now finds it with the trigger disabled.
12. The added "Exceptions" section is flagged. A typo fix lands in "Checked, wording only" with Reopen.
13. Reopening SEC-412 sets Needs review.
14. Exactly one task per review. Repeating the change gives no duplicates.
15. `promises_at_risk("Globex")` works over MCP. The Rovo agent leads with the warning.
16. The proof run works and refuses a third run that day.
17. A clean-site run from the judge guide works, including the MCP toggle.

---

## 7. Eval plan
| Set | n | Metric | Target (never printed in the UI) | Baseline to beat |
| --- | --- | --- | --- | --- |
| `st-draft-40` | 40 | kept claims with an acceptable source / kept claims | 90% or more | none (we publish it) |
| | 10 unanswerable | correct "No evidence" | 8 or more of 10 | n/a |
| | MFA case | status | Policy only | n/a |
| `st-change-24` | 18 real | flagged (Needs review or No longer true) | 17 or more of 18 | "Flag any edit": 18/18 real, but 6/6 cosmetic flagged |
| | 4 out-of-section | flagged | 4 of 4 | "Cited sentence only": 0 of 4 |
| | 6 cosmetic | cleared to wording only | 5 or more of 6 | "Flag any edit": 0 of 6 |
| | 4 reopens | flagged | 4 of 4 (rule) | n/a |
| Delay | real events | median page-event delay | under 3 minutes | "up to 12 months" (yearly review, research P5) |
| Cost | per proof run | cents | 100 or less | n/a |

Process: `npm run eval` locally after each prompt change (owner unlock: the key), writing `eval/results/YYYY-MM-DD.json` with `promptHash` and `labelsHash`. The answer key and changes are frozen on Dec 2 (labels hash recorded). Any change after that is logged in `eval/CHANGES.md` with a reason. Two held-out questions and two held-out changes (`seed/heldout.json`) are never used while tuning. Their result is reported separately in the submission text.

---

## 8. Fresh-site install test and judge guide outline

### Fresh-site test (Dec 12 on site 2, repeated Dec 13)
1. A new developer site (Jira, JSM, Confluence) with no prior StillTrue install.
2. Follow `docs/judge-guide.md` word for word with a timer. Pass: 15 minutes or less from link to hero, with no help.
3. Record every place where a judge could stall. Fix it, or add a line to the guide.

### Judge guide outline (`docs/judge-guide.md`, WP-18)
0. **First line of the guide, before anything else:** "You need one Atlassian Cloud site with both Jira and Confluence. A free developer site works (go.atlassian.com/cloud-dev); `forge site provision` gives one with sample data. StillTrue does nothing on a Jira-only site."
1. **What you will see in 10 minutes**: three sentences and the hero screenshot.
2. **Install**: the install link (judge copy), choose the site, approve for Jira and for Confluence (both are needed).
3. **Load sample data**: Jira → Apps → StillTrue → Setup → Load sample data (about 2 minutes). What it creates, and how to remove it.
4. **See what was sent**: open DEAL-1 "Globex – Q4 renewal security review". The panel lists the answers sent 8 days ago (the sample sets the date relative to the day you load it).
4b. **Record answers you already sent** (optional, 1 minute): on DEAL-1, Record answers you already sent → paste the linked 10-row sample → confirm the suggested sources → Save. These answers are now watched too.
5. **Change a policy**: open "Encryption Policy" in the Northwind Cloud Security space. Edit the Backups sentence (exact text to paste). Publish.
6. **See who was told**: back on DEAL-1. Wait up to a few minutes, or press Check now on the Changes tab. Open the Globex task.
7. **Try a harmless edit**: fix a typo on the same page. See it in "Checked, wording only" with Reopen.
8. **Reopen finished work**: move SEC-412 back to In Progress. The answer that relied on it turns Needs review.
9. **Draft a questionnaire** (optional, 1 minute): paste `seed/questionnaire.tsv` (linked) on DEAL-1 or a new issue. See Supported, Policy only, No evidence.
10. **Proof run**: Changes → Proof run → Run the proof (2 a day). How to read the receipt.
11. **Ask Rovo**: "Can we say we encrypt backups?". The **MCP** steps (optional): the admin toggle path, the endpoint, the tool name.
12. **What is sent to Anthropic**: the disclosure, word for word.
13. **Limits**: daily sample limit, uncited pages are not watched, events may take a few minutes.
14. **Remove sample data** and uninstall.

---

## 9. Owner unlock needed (Claude never runs these)
| # | Item | Exact command or click | Needed by |
| --- | --- | --- | --- |
| U0 | Lift the no-cloud rule for this repo | Owner message in the session | Nov 29 |
| U1 | Node 22 and the Forge CLI (this Mac has Node 23) | `nvm install 22`, then `nvm use 22`, then `npm install -g @forge/cli` | Nov 29 |
| U2 | Atlassian login | `forge login` (API token from id.atlassian.com) | Nov 29 |
| U3 | Two sites with Jira and Confluence. **Site 1** (build, hero, video): `forge site provision` on Dec 1, the shared unlock date for all our entries (one active demo site per developer, shared by all our apps; enterprise Jira, Confluence, JSM and Rovo with seeded data; active 90 days with no extension, so until about Mar 1; rerun provision if it lapses; install with `forge install --demo-site`). If the pool is full, retry later that day, else use a dev site. **Site 2** (fresh-install test): a plain developer site from go.atlassian.com/cloud-dev with no Rovo (our install must work without it; Rovo steps are marked optional) | `forge site provision` · go.atlassian.com/cloud-dev | Dec 1 |
| U4 | Register both app IDs | `forge register "StillTrue"`, then a second copy `forge register "StillTrue (judges)"` (from a copy of the manifest made by `node scripts/set-app-id.mjs judge`) | Nov 30 |
| U5 | Claude Console workspace `codegeist-2026`, spend limit $100 a month in December and $50 after, key saved to `/Users/arvind/Documents/Hackathons/Codegeist 2026/.secrets.env`, funded through Feb 3, 2027 | console.anthropic.com | Nov 30 |
| U6 | Set Forge variables (each app ID, each environment) | `forge variables set --encrypt ANTHROPIC_API_KEY <key> -e production` · `forge variables set LLM_DAILY_TOKENS_PER_INSTALL <measured value> -e production` (1300000 provisionally on Dec 4; reset on Dec 10 to 1.2 × (2 measured proof runs + one measured draft + one record + 10 judgeChange), arithmetic in `src/config.ts`) · `forge variables set M2_ENABLED false -e production` (true after Dec 13) · `forge variables set LLM_PROVIDER claude -e production` | Dec 4 |
| U7 | Deploy and install | `forge deploy -e production` · site 1: `forge install --demo-site -e production` (cannot be combined with `--site`) · site 2: `forge install --site <site>.atlassian.net --product jira -e production` · `forge install --site <site>.atlassian.net --product confluence -e production` | Dec 4, Dec 12 |
| U8 | Judge install link | developer.atlassian.com/console → StillTrue (judges) → Distribution → Sharing → copy the install link | Dec 12 |
| U9 | MCP toggle on each site | admin.atlassian.com → Apps → Connected apps (Rovo MCP) → allow StillTrue | Dec 1 (S4), Dec 12 |
| U10 | Marketplace partner profile on a private-domain email | marketplace.atlassian.com/manage/vendors/create | Dec 1 |
| U11 | Support mailbox | owner's choice of address | Dec 3 |
| U12 | Submit the listing (listed ID) and screenshot the review ticket | marketplace.atlassian.com/manage → Create new app → select the Forge app | Dec 5 (Dec 12 latest) |
| U13 | Name veto: keep StillTrue or use Aftersend | Owner message | Dec 2 |
| U14 | Make the repo public (after the history secret audit) so the privacy, terms and support pages in `docs/` answer; no GitHub Pages needed | Repo settings → visibility | Before the Distribution form |
| U15 | Join Devpost and the hackathon | Devpost | Dec 15 |
| U16 | Video voice: the owner records one voice file of the 9 paragraphs in `docs/video-script.md` (about 2 s of silence between paragraphs, file left in Downloads); Claude splits, aligns, captions and renders. The macOS voice is a build placeholder, never the final film | Voice file in Downloads | Dec 15 |
| U17 | Make the repo public at submission | Repo settings | Dec 20 |

---

## 10. Cut list (in order. Cut from the top when behind)
**Already cut on 2026-11-28 to pay for WP-23 (Record answers you already sent):** automatic expert Jira tasks for "No evidence" rows. The row now says "Ask {name}" from the Setup mapping (WP-07 loses `src/draft/expert.ts` task creation and its Jira write path). If WP-23 still runs late on Dec 4, cut item 8 (CSV upload) for both imports and keep paste.

0. WP-23's stretch line "This page was edited N times since you sent this".
1. `answer_with_evidence` Rovo action.
2. "Sent before" consistency hint (a stretch goal, never started before Dec 11).
3. MCP exposure (it stays in the video as recorded only if S4 passed).
4. Rovo agent "Can we say…?". (Planning cut order: StillTrue's Rovo and MCP go second, after Same Cause.)
5. `suggestFix` (the task says "please write the new answer").
6. The Reviews tab list (the panel is enough).
7. The forge-llm switch UI on Setup (keep the env var).
8. CSV upload (keep paste).

**Never cut:** the seeder, the hero (edit, then the customers told, then one task each), Record answers you already sent (paste), the wording-only list with Reopen (in the app and the judge guide; the 3:00 film leaves it out), Policy only, the proof run, the judge guide, the video, the two-ID Marketplace evidence.

**Already out of scope:** XLSX, trust center, cross-policy contradictions, control tagging, confidence scores, the Confluence banner, general Q&A, CAIQ, dollar values, "seconds" claims, a ticket clock.

---

## 11. Risks
| Risk | Likelihood | Impact | Mitigation | Owner |
| --- | --- | --- | --- | --- |
| No-cloud rule not lifted by Dec 1 | Medium | Listing slips. No site tests | K1. Build locally against fixtures. Escalate to the owner on Nov 29 | Main |
| Events late or dropped (ECO-1848, payloads over 200 kB) | High | The hero looks slow | Hourly sweep plus Check now share `detect`. The video uses Check now. The claim is "within minutes" | WP-12 |
| The meaning check wrongly clears a real change | Medium | Trust | Leans to needs_review. The number and limiting-word rule. Never cleared silently. Reopen. The proof run shows the count | WP-12 |
| Week one overruns | Medium | Listing slips | M1 is small. M2 ships as stubs. The cut list | Main |
| Bonus not counted (two IDs confuse judges) | Medium | Lose the bonus | Two-sentence text, ticket screenshot, same commit hash | Main |
| Seen as "another hash or drift app" (ReAttest, Page Attestation, FreshPage) | Medium | Innovation score | Lead with the deal and the customers told. Never say fingerprint or hash on screen. Never use ReAttest's tagline. ReAttest also answers questionnaires from Confluence and ships daily (research.md, checked 2026-11-28), so "answers you already sent to customers" is on the first screen of the listing, Devpost, README line 1 and the video title card, and screen G shows we cover answers sent from any tool. WP-19 re-checks its repo Dec 4, Dec 11 and Dec 18 | Main |
| Weak retrieval on real policies | Medium | Drafts abstain too often | Synonyms, model pick, the proof run shows the truth. Drafting is not our main claim | WP-05 |
| Outside AI call worries judges or Marketplace review | Medium | Listing questions | Full disclosure, scope reasons, the forge-llm switch built and tested | WP-17 |
| Sonnet 5.5 thinking eats output tokens, so judge output is truncated | Medium | `invalid_output` | Max output tokens 2,500, effort medium. A failure gives needs_review | WP-06 |
| `rovo:mcp` Preview not allowed on the listed app (Q13) | Medium | Listed and judge copies differ | `set-app-id.mjs` strips it for listed. The submission says so | Main |
| Seed question licensing | Low | Takedown | MVSP CC0, VSAQ Apache-2.0 with NOTICE, no CAIQ | WP-11 |
| Vouch or Questionnaire Drafter draft better | High | Drafting looks average | Drafting under 40 seconds in the video. Never compare. Our join is the claim | Main |
| Overlap with our other entries | Low | Portfolio "substantially different" rule | Pair table (design 6), Main's pair check Dec 11 | Main |
| Judge spend higher than planned | Low | Cost | Daily token cap set from measured use (2 proof runs plus normal use, times 1.2; provisional 1.3 million until Dec 10), $40 a month global, Console spend limit | Owner |
| Marketplace review rejects the listing | Medium | Bonus at risk | Fill every field. Caption every image. Resubmit by Dec 12. Show the ticket either way | Main |
| A new rival ships the same join before Dec 22 | Low | Uniqueness | WP-19 re-scans Dec 4, Dec 11 and Dec 18. The honest claim is kept current | WP-19 |

---

## 12. Owner unlock needed (short list for the StructuredOutput summary)
U0 to U17 above. The blocking ones for Dec 5 are U0, U1, U2, U3, U4, U5, U6, U7, U10, U12 and U13.

---

## 13. Advisor review applied (2026-11-28)
Verdict: ready with changes. All 11 required changes applied; none declined.
1. **Record answers you already sent:** design screen G, 2.3 (`origin`, `sent_on`), 2.4 pipeline; contracts 3.2, resolvers 3.3, job 3.4; WP-23 (sonnet medium, Wave 3b, Dec 3 to 4), paid for by cutting automatic expert tasks (section 10; CSV upload is next if late); acceptance 6.3 items 7 and 11; judge guide 4b; video beat 0:52–1:01 ("It also covers answers you sent before, from any tool"), drafting beat trimmed to keep 4:15.
2. **ReAttest and tagline:** research.md rival row and "Where a rival beats us" (Nov 28 facts, tagline risk); tagline "Know when answers you already sent to customers go stale." in submission-form, video title card, README line 1, design listing; risk row; WP-19 checks Dec 4, 11, 18.
3. **72-hour clause:** primary PDF read (UC Appendix DS, Article 4); research P6 and P7 VERIFIED; video 0:00 caption cites it.
4. **What we do not have:** research.md section (a).
5. **Relative seed dates:** design section 4 seeder, WP-11 (`sentDaysAgo`, test), and every "Nov 20" or "Dec 9" in UI copy, prompts, video and judge guide.
6. **Marketplace rules:** "Marketplace release rules" under section 1; scopes added in design 2.2; S6 part 2 by Dec 8; change watch on in the listed copy by Dec 18.
7. **U3:** `forge site provision` on Dec 1; milestones, S4, S6 and K1 moved to match; U7 uses `--demo-site`.
8. **Kit tag and counters:** `v0.1.0` in CLAUDE.md, 3.6 and WP-00; `canRerun` allows 2 per set per day; `st:proofrun` removed from design, CLAUDE.md, 3.6 and WP-14.
9. **Accent:** rust `#7C2D12` / `#E8946A`, measured contrast, in design and CLAUDE.md; WP-00 checks it against the warning and danger tokens (`test/brand.test.ts`). The first light value `#9A3412` failed that check against `text-danger` and was darkened on 2026-11-28.
10. **Daily cap:** measured rule in design 2.8, CLAUDE.md, 3.6, U6 and risks; 1.3 million is provisional until Dec 10.
11. **Judge guide:** line 0 says the site needs both Jira and Confluence; README says it too.

**Kit contract change requests:** none. `canRerun` (2 a day) fits the proof run. Note for Main and the kit session: the CLAUDE.md kit block is a copy and is replaced by the kit's `v0.1.0` paste block on Dec 1.
