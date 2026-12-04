# StillTrue demo film: read-aloud script

16 short paragraphs, about 415 words (about 150 words a minute), in a film of about 4:15 (hard limit 4:30, under Devpost's 5:00).
Each paragraph is one scene, and the film stretches each scene to fit your recording, so there is no clock to chase.
The hero lands by 0:40: one policy edit becomes "2 sent answers may no longer be true. Sent to Globex and Initech", plus the task for Globex.

## How to record

- Record all 16 paragraphs in one file, in order, with about 2 seconds of silence between paragraphs (that is
  where the file is split into `p1.mp3` ... `p16.mp3`). Voice Memos on a phone or Mac is fine.
- If you stumble, stop and read the whole paragraph again, then tell Claude which paragraph you redid
  (the splitter counts paragraphs, so a retake has to be cut by hand).
- Quiet room, phone a hand's width from your mouth.
- Calm, professional pace, like a well-made product video. Pause for a full beat at every period: the
  animation is timed to those pauses.
- Pronunciations: StillTrue as "still true" (two words, even weight). Globex as "GLOW-bex". Initech as
  "IN-ih-tek". Contoso as "con-TOE-so". Rovo as "ROH-voh". MCP and MFA letter by letter. Numbers as normal numbers.
- Keep the sentences as written. If you change the wording, keep the same number of sentences in the paragraph.
- When done, put the file in Downloads (macOS blocks reading the Voice Memos folder) and tell Claude.

## Script

The build reads the numbered lines below. Lines starting with `>` are delivery notes and are not read aloud.

**1.** Last week, a sales team sent Globex thirty-eight answers to its security questionnaire. Each answer is a statement about how the company works today.
> Delivery (0:00–0:06): quiet and matter-of-fact. Weight on "thirty-eight answers".

**2.** This morning, the security team updates the encryption policy. Backups are still encrypted, except legacy archives created before 2024.
> Delivery (0:06–0:16): neutral, a routine edit. A small lift on "except".

**3.** StillTrue sees the change. It finds every sent answer that relied on that policy, and every customer who received one: Globex, and Initech, a review that closed months ago.
> Delivery (0:16–0:30): the turn of the film. Slow down on "Globex, and Initech".

**4.** It then opens one Jira task for each customer, with the answer as sent, the old and new policy text, and a corrected answer to send.
> Delivery (0:30–0:40): steady, listing the three parts evenly.

**5.** StillTrue keeps a record of which customer was told what, and flags any answer whose policy or finished work has changed. It drafts new answers as well.
> Delivery (0:40–0:52): the product in one breath, over the title card. Confident, not loud.

**6.** Answers sent before StillTrue count too, from any tool. A pasted spreadsheet becomes ten watched answers once their sources are confirmed.
> Delivery (0:52–1:01): brisk. Weight on "any tool".

**7.** The check reads the whole page, not just the cited sentence. This exception was added three sections further down, and it still counts.
> Delivery (1:01–1:21): explanatory. Pause after "sentence" while the diff scrolls.

**8.** A typo fix is judged as wording only. It is never hidden. The result stays on the Changes tab with its diff, and anyone can reopen it.
> Delivery (1:21–1:39): reassuring. Give "It is never hidden" its own beat.

**9.** Answers can also rest on finished Jira work. When the ticket that proved a fix is reopened, the answer that relied on it is flagged for review.
> Delivery (1:39–1:57): even. Weight on "reopened".

**10.** Drafting the next questionnaire starts with a paste. Every claim cites a policy page or a finished ticket, and claims the source does not support are removed. When nothing answers a question, the draft says so and names the person to ask.
> Delivery (1:57–2:28): the longest paragraph, over sped-up footage. Unhurried.

**11.** Here the policy says MFA covers every server, but the finished work covers the firewall alone. So this answer is marked Policy only, before anyone sends it. In 2022, an insurer asked a court to void a cyber policy over this exact gap.
> Delivery (2:28–2:48): serious. A full beat before "In 2022".

**12.** On export, StillTrue records what Contoso was sent, so the next policy change finds Contoso too.
> Delivery (2:48–3:05): light, closing a loop.

**13.** Other AI agents can ask the same question. Through MCP in Claude Code, or through Rovo, an agent hears what is at risk before it answers.
> Delivery (3:05–3:30): even. If MCP or Rovo is cut (see Fallbacks), the reworded paragraph is recorded instead.

**14.** Judges can test all of this on their own site. The proof run drafts forty questions, ten of them with no answer, and replays twenty-four policy and ticket changes. It shows every case, failures included, next to how simpler checks would have done.
> Delivery (3:30–4:00): plain and factual. Numbers at normal speed.

**15.** StillTrue is submitted to the Atlassian Marketplace.
> Delivery (4:00–4:08): one clean statement.

**16.** When a policy changes, StillTrue shows who to tell, and what to tell them.
> Delivery (4:08–4:15): slower, warm. Let the last word land before the fade.

## Rules for the film

- The "Sample data" lozenge stays visible in every Jira and Confluence shot.
- Never name a rival on screen or in the voice.
- Never say "first", "only" (except in "Policy only" and "Wording only"), "secure" or "private".
- Never say "seconds" about detection.
- Never show a hash.
- Never show a target number, only results.
- The macOS `say` voice is a placeholder while the film is built. The final film uses the owner's recording.

## Prep before recording the footage

1. Load sample data on a fresh site.
2. Run the proof once the day before, so a real receipt exists. Leave the second daily run for the take.
3. Turn MCP on in admin (U9) and connect Claude Code to the endpoint.
4. Have the edit text in the clipboard: `Backups are encrypted, except legacy archives created before 2024.` Have the 10-row "already sent" sample (`test/fixtures/wp23/globex-old.tsv`) open in a sheet for scene 6.
5. If page events are slow on the day (K3), use Check now in scene 3. Never fake a timing.
6. Site 1 in light theme at 1920x1080, browser zoom 110%, cursor highlight on. One take per scene. Record the dark-theme B-roll separately, for 2 seconds in scene 15.

## Shot list

| Scene | Time | Shot (what is on screen) | Caption (on screen) |
| --- | --- | --- | --- |
| 1 | 0:00–0:06 | Jira issue DEAL-1 "Globex – Q4 renewal security review". The StillTrue panel shows "Sent to Globex on {date}: 38 answers." (the seeder sets {date} to 8 days before the day the sample is loaded). Slow zoom on the ledger | "Some contracts allow 72 hours to report a material security change." |
| 2 | 0:06–0:16 | Cut to Confluence, "Encryption Policy", Backups section. Edit "All backups are encrypted with AES-256" to the clipboard text. Publish | "Policy edited: {real edit time}" |
| 3 | 0:16–0:30 | Back on DEAL-1. The amber alert appears (or press Check now on the Changes tab, then return): "Encryption Policy changed. 2 sent answers may no longer be true. Sent to Globex (review open) and Initech (review done)." | "Found 2 minutes after the edit" (real measured delay) |
| 4 | 0:30–0:40 | Click "Open the task for Globex". The Jira task: old answer as sent, old and new text side by side, the suggested corrected answer, assigned to the deal owner | "One task per customer told" |
| 5 | 0:40–0:52 | Title card on the rust accent: "StillTrue. Know when answers you already sent to customers go stale." | "StillTrue for Jira & Confluence" |
| 6 | 0:52–1:01 | Globex panel → "Record answers you already sent". Paste 10 rows from last year's spreadsheet, date sent set to a past date. Suggested source chips appear on each row → "Confirm top suggestion for all rows" → Save. The sent list shows 10 more rows tagged "Recorded" | "Answers sent before StillTrue are watched too" |
| 7 | 1:01–1:21 | Changes tab → At risk. Open "See the change": the diff with a new "Exceptions" section lower on the page highlighted | "Edits anywhere on the page are checked" |
| 8 | 1:21–1:39 | Fix a typo on the same page. Changes tab → "Checked, wording only": the typo diff, the reason "Only spelling changed", and the Reopen button | "Nothing is cleared silently" |
| 9 | 1:39–1:57 | Jira ticket "Pen-test: fix critical finding in auth service" (SEC-412 in the seed file; Jira gives it the next free key, SEC-20 on cg26-build). Move Done to In Progress. Cut to Globex: "We fix critical findings within 30 days" now shows Needs review, reason "<key> was reopened" | "Finished Jira work counts as proof" |
| 10 | 1:57–2:28 | New issue "Contoso – vendor review". Paste 40 questions from a spreadsheet. JobProgress runs (sped up 4x, labeled). The grid: Supported chips (Policy plus Done work), a crossed-out claim with "Removed: the cited text does not say this", 2 "No evidence" rows naming the expert to ask | "Sped up 4x. Draft time before review: {measured} per question" |
| 11 | 2:28–2:48 | Zoom on the MFA row: "Policy only. No finished work found that shows this is in place." The chips show the Access Control policy alone. Hover the In Progress ticket "Roll out MFA to production servers" | "2022: an insurer sued to void a cyber policy over this gap" |
| 12 | 2:48–3:05 | Approve all supported → Export TSV → paste into the sheet. The panel reads "Sent to Contoso on {today}: 36 answers." | "Every export becomes a record of what was sent" |
| 13 | 3:05–3:30 | Claude Code terminal connected over MCP: "Is anything we told Globex no longer true?" → `promises_at_risk` returns 2 items with sources and the task key. Cut to Rovo Chat with the "Can we say…?" agent: "Can we say we encrypt all backups?" → "Careful: 2 matching answers may no longer be true…" | "MCP tool: promises_at_risk" |
| 14 | 3:30–4:00 | Proof run tab. Press Run (sped up, labeled). The receipt: four counts as sentences, "Compared with simpler checks" lines, delay, draft time and cost lines, then scroll the case rows, failures included | "Real results on this site. 2 runs a day." |
| 15 | 4:00–4:08 | The Marketplace listing page, or the "submitted, in review" screen plus the ticket screenshot. 2 seconds of the dark theme | "Marketplace app ID on the submission page" |
| 16 | 4:08–4:15 | Back on the Globex task. Approve the suggested answer, export, and the ledger row reads "Updated {today}, re-sent." Fade to the title card | "StillTrue" |

## What each scene proves (for the edit and the submission text)

| Scenes | Proves | Rubric |
| --- | --- | --- |
| 1–5 | Joins a source change to the customers told, and closes the loop in Jira | Innovation, Impact |
| 6 | Works on answers already sent with any tool, so the record is full on day one | Impact, Innovation |
| 7–8 | Whole-page diff. A meaning check that never hides a result | Technical |
| 9 | Done work as evidence, with a reopen caught by a rule | Technical, Innovation |
| 10–11 | Drafting with claim checks and abstains. Policy only (the Travelers pattern) | Impact, Design |
| 12 | The record grows on every export | Design |
| 13 | MCP and Rovo on one action layer | Technical |
| 14 | Measured, honest results | Technical, Presentation |
| 15 | Marketplace bonus | Bonus |

## Fallbacks

- **Events are slow on the day:** use Check now in scene 3. Change the caption to "Found by Check now. Page events usually arrive within minutes." Never edit out a wait to fake a time. A sped-up wait gets a "sped up" label.
- **MCP is not available (S4 failed):** drop the Claude Code half of scene 13, keep Rovo, and record paragraph 13 as: "Other AI agents can ask the same question. In Rovo, an agent hears what is at risk before it answers." Give 10 more seconds to the proof run.
- **Rovo and MCP are both cut:** replace scene 13 with the Reviews tab ledger across 3 customers (Globex, Initech, Contoso), and record paragraph 13 as: "The Reviews tab shows the same record across every customer, with what is at risk for each one."
- **Over time:** shorten scene 10 first (drafting is not our claim), then scene 12. Never cut scene 6.

## What every line is based on

| Line | Source |
| --- | --- |
| 1 | Sample data: DEAL-1 holds 38 sent answers for Globex (`seed/`, WP-11) |
| 2 | The clipboard edit above, made live in the take |
| 3 | Sample data: the Backups section is cited by sent answers for Globex (review open) and Initech (review done); verified on cg26-build, 2026-12-04 (`docs/STATUS.md`, "Live bring-up") |
| 4 | Follow-up task per (change, review), `src/tasks/`; one task per customer enforced by the `st_review_task` key |
| 6 | Record flow, verified live on cg26-build ("10 answers recorded"), `docs/STATUS.md` |
| 7 | Whole-page diff, `src/watch/detect.ts`; proof run: 4 of 4 changes elsewhere on the page flagged |
| 8 | `src/watch/rules.ts`; every wording-only result keeps its Reopen button (design section 1) |
| 9 | Reopen rule, verified live on cg26-build, 2026-12-04 (`docs/STATUS.md`) |
| 10 | Draft pipeline with claim checks and abstains, `src/draft/`; live draft on cg26-build: 40 drafted, 10 no evidence |
| 11 | *Travelers v. International Control Services* (2022), research.md P8 ([Insurance Journal, 2022-07-12](https://www.insurancejournal.com/news/national/2022/07/12/675516.htm)) |
| 12 | Export records the sent answers, `src/export/` |
| 13 | Rovo and MCP actions, `src/rovo/`; live check pending (spikes S4 and S5) |
| 14 | Proof run sets `st-draft-40` (40 questions, 10 with no answer) and `st-change-24` (24 changes), `src/proof/` |
| 15 | Marketplace submission (owner item); say it only once the app is submitted |
| Scene 1 caption | University of California Appendix DS, Article 4, 72 calendar hours (primary PDF read 2026-11-28; research.md P6) |
