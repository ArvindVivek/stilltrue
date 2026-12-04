# StillTrue demo film: read-aloud script

9 short paragraphs, about 280 words (about 150 words a minute), in a film of about 2:35 (hard limit 3:00).
Each paragraph is one scene, and the film stretches each scene to fit your recording, so there is no clock to chase.
The hero lands by 0:30: one policy edit becomes "2 sent answers may no longer be true. Sent to Globex and Initech", plus the task for Globex.
Everything the film leaves out (the whole-page check, wording-only results with Reopen, a reopened ticket, the export
record, Rovo and MCP) is in `docs/judge-guide.md`, "What the film leaves out".

## How to record

- Record all 9 paragraphs in one file, in order, with about 2 seconds of silence between paragraphs (that is
  where the file is split into `p1.mp3` ... `p9.mp3`). Voice Memos on a phone or Mac is fine.
- If you stumble, stop and read the whole paragraph again, then tell Claude which paragraph you redid
  (the splitter counts paragraphs, so a retake has to be cut by hand).
- Quiet room, phone a hand's width from your mouth.
- Calm, professional pace, like a well-made product video. Pause for a full beat at every period: the
  animation is timed to those pauses.
- Pronunciations: StillTrue as "still true" (two words, even weight). Globex as "GLOW-bex". Initech as
  "IN-ih-tek". MFA letter by letter. Numbers as normal numbers.
- Keep the sentences as written. If you change the wording, keep the same number of sentences in the paragraph.
- When done, put the file in Downloads (macOS blocks reading the Voice Memos folder) and tell Claude.

## Script

The build reads the numbered lines below. Lines starting with `>` are delivery notes and are not read aloud.

**1.** Last week, a sales team sent Globex thirty-eight answers to its security questionnaire. Each answer is a statement about how the company works today.
> Delivery (0:00–0:07): quiet and matter-of-fact. Weight on "thirty-eight answers".

**2.** This morning, the security team updates the encryption policy. Backups are still encrypted, except legacy archives created before 2024.
> Delivery (0:07–0:14): neutral, a routine edit. A small lift on "except".

**3.** StillTrue finds every sent answer that relied on that policy, and every customer who received one: Globex, and Initech, a review that closed months ago.
> Delivery (0:14–0:23): the turn of the film. Slow down on "Globex, and Initech".

**4.** It opens one Jira task for each customer, with the answer as sent, the old and new policy text, and a corrected answer to send.
> Delivery (0:23–0:30): steady, listing the three parts evenly.

**5.** StillTrue keeps a record of which customer was told what, and flags any answer whose policy or finished Jira work has changed. Answers sent before StillTrue count too: paste them from any tool, confirm their sources, and they are watched.
> Delivery (0:30–0:50): the product in one breath, over the title card, then brisk over the paste. Weight on "any tool".

**6.** It drafts the next questionnaire as well. Every claim cites a policy page or a finished ticket, and claims the source does not support are removed. When nothing answers a question, the draft says so and names the person to ask.
> Delivery (0:50–1:20): over sped-up footage. Unhurried.

**7.** Here the policy says MFA covers every server, but the finished work covers the firewall alone. So this answer is marked Policy only, before anyone sends it. In 2022, an insurer asked a court to void a cyber policy over this exact gap.
> Delivery (1:20–1:45): serious. A full beat before "In 2022".

**8.** Judges can test all of this on their own site. The proof run drafts forty questions, ten of them with no answer, and replays twenty-four policy and ticket changes. It shows every case, failures included, next to how simpler checks would have done.
> Delivery (1:45–2:22): plain and factual. Numbers at normal speed.

**9.** When a policy changes, StillTrue shows who to tell, and what to tell them.
> Delivery (2:22–2:35): slower, warm. Let the last word land before the fade.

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
3. Have the edit text in the clipboard: `Backups are encrypted, except legacy archives created before 2024.` Have the 10-row "already sent" sample (`test/fixtures/wp23/globex-old.tsv`) open in a sheet for scene 5.
4. Scene 3 uses Check now: a page edit is found by the hourly check or Check now (there is no page event). Never fake a timing.
5. Site 1 in light theme at 1920x1080, browser zoom 110%, cursor highlight on. One take per scene. Record 2 seconds of dark-theme B-roll for scene 9.

## Shot list

| Scene | Time | Shot (what is on screen) | Caption (on screen) |
| --- | --- | --- | --- |
| 1 | 0:00–0:07 | Jira issue DEAL-1 "Globex – Q4 renewal security review". The StillTrue panel shows "Sent to Globex on {date}: 38 answers." (the seeder sets {date} to 8 days before the day the sample is loaded). Slow zoom on the ledger | "Some contracts allow 72 hours to report a material security change." |
| 2 | 0:07–0:14 | Cut to Confluence, "Encryption Policy", Backups section. Edit "All backups are encrypted with AES-256" to the clipboard text. Publish | "Policy edited: {real edit time}" |
| 3 | 0:14–0:23 | Press Check now on the Changes tab (the wait sped up and labeled), then back on DEAL-1 the amber alert appears: "Encryption Policy changed. 2 sent answers may no longer be true. Sent to Globex (review open) and Initech (review done)." | "Found by Check now, {measured} after the edit" (real measured delay) |
| 4 | 0:23–0:30 | Click "Open the task for Globex". The Jira task: old answer as sent, old and new text side by side, the suggested corrected answer, assigned to the deal owner | "One task per customer told" |
| 5 | 0:30–0:50 | Title card on the rust accent: "StillTrue. Know when answers you already sent to customers go stale." Then Globex panel → "Record answers you already sent": paste 10 rows, "Confirm top suggestion for all rows" → Save; the sent list shows 10 more rows tagged "Recorded" (sped up, labeled) | "StillTrue for Jira & Confluence", then "Answers sent before StillTrue are watched too" |
| 6 | 0:50–1:20 | New issue "Contoso – vendor review". Paste 40 questions from a spreadsheet. JobProgress runs (sped up 4x, labeled), the bar filling by questions. The grid: Supported chips (Policy plus Done work), a crossed-out claim with "Removed: the cited text does not say this", "No evidence" rows naming the expert to ask | "Sped up 4x. Draft time before review: {measured} per question" |
| 7 | 1:20–1:45 | Zoom on the MFA row: "Policy only. No finished work found that shows this is in place." The chips show the Access Control policy alone. Hover the In Progress ticket "Roll out MFA to production servers" | "2022: an insurer sued to void a cyber policy over this gap" |
| 8 | 1:45–2:22 | Proof run tab. Press Run (sped up, labeled). The receipt: four counts as sentences, "Compared with simpler checks" lines, delay, draft time and cost lines, then scroll the case rows, failures included | "Real results on this site. 2 runs a day." |
| 9 | 2:22–2:35 | Back on the Globex task. Approve the suggested answer, export, and the ledger row reads "Updated {today}, re-sent." 2 seconds of the dark theme, then fade to the title card | "StillTrue", then "Submitted to the Atlassian Marketplace" (only once it is submitted) |

## What each scene proves (for the edit and the submission text)

| Scenes | Proves | Rubric |
| --- | --- | --- |
| 1–4 | Joins a source change to the customers told, and closes the loop in Jira | Innovation, Impact |
| 5 | Works on answers already sent with any tool, so the record is full on day one | Impact, Innovation |
| 6–7 | Drafting with claim checks and abstains. Policy only (the Travelers pattern) | Impact, Design |
| 8 | Measured, honest results | Technical, Presentation |
| 9 | The loop closes; Marketplace bonus caption | Design, Bonus |

## Fallbacks

- **Check now is slow on the day:** keep the real wait, sped up and labeled. Never edit out a wait to fake a time.
- **Over time:** shorten scene 6 first (drafting is not our claim), then the footage in scene 8. Never cut the hero (scenes 1–4) or scene 5.

## What every line is based on

| Line | Source |
| --- | --- |
| 1 | Sample data: DEAL-1 holds 38 sent answers for Globex (`seed/`, WP-11) |
| 2 | The clipboard edit above, made live in the take |
| 3 | Sample data: the Backups section is cited by sent answers for Globex (review open) and Initech (review done); verified on cg26-build, 2026-12-04 (`docs/STATUS.md`, "Live bring-up") |
| 4 | Follow-up task per (change, review), `src/tasks/`; one task per customer enforced by the `st_review_task` key |
| 5 | Record flow, verified live on cg26-build ("10 answers recorded"), `docs/STATUS.md` |
| 6 | Draft pipeline with claim checks and abstains, `src/draft/`; live draft on cg26-build: 40 drafted, 10 no evidence |
| 7 | *Travelers v. International Control Services* (2022), research.md P8 ([Insurance Journal, 2022-07-12](https://www.insurancejournal.com/news/national/2022/07/12/675516.htm)) |
| 8 | Proof run sets `st-draft-40` (40 questions, 10 with no answer) and `st-change-24` (24 changes), `src/proof/` |
| 9 | Export records the sent answers, `src/export/`; the Marketplace caption is an owner item, shown only once the app is submitted |
| Scene 1 caption | University of California Appendix DS, Article 4, 72 calendar hours (primary PDF read 2026-11-28; research.md P6) |
