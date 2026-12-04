# StillTrue: demo video script

- **Runtime target:** 4:15. The hard limit is 4:30, under Devpost's 5:00.
- **Hero by 0:40:** a policy edit becomes "2 sent answers may no longer be true. Sent to Globex and Initech", plus the task for Globex.
- **Voice:** captions plus a system voice by default (owner item U16). Lines are short so captions fit.
- **Recording:** site 1 in light theme at 1920x1080, browser zoom 110%, cursor highlight on. Record one take per beat. Record the dark-theme B-roll separately, for 2 seconds in beat 6.
- **Sample data:** the "Sample data" lozenge stays visible in every Jira and Confluence shot.
- **Rules:**
  - Never name a rival on screen or in the voice.
  - Never say "first", "only", "secure" or "private".
  - Never say "seconds" about detection.
  - Never show a hash.
  - Never show a target number, only results.

## Prep before recording
1. Load sample data on a fresh site.
2. Run the proof once the day before, so a real receipt exists. Leave the second daily run for the take.
3. Turn MCP on in admin (U9) and connect Claude Code to the endpoint.
4. Have the edit text in the clipboard: `Backups are encrypted, except legacy archives created before 2024.` Have the 10-row "already sent" sample (`test/fixtures/wp23/globex-old.tsv`) open in a sheet for beat 0:52.
5. If page events are slow on the day (K3), use Check now in beat 1. Say "or at once with Check now" in the voice. Never fake a timing.

## Shot list

| Time | Shot (what is on screen) | Voice-over | Caption (on screen) |
| --- | --- | --- | --- |
| 0:00–0:06 | Jira issue DEAL-1 "Globex – Q4 renewal security review". The StillTrue panel shows "Sent to Globex on {date}: 38 answers." (the seeder sets {date} to 8 days before the day the sample is loaded). Slow zoom on the ledger | "This is a deal. Last week we sent Globex 38 answers to their security questionnaire." | "Some customer contracts give you 72 hours to tell them about a material security change. First you have to know who you told." (Source: University of California Appendix DS, Article 4, primary PDF read 2026-11-28; research.md P6) |
| 0:06–0:16 | Cut to Confluence, "Encryption Policy", Backups section. Edit "All backups are encrypted with AES-256" to the clipboard text. Publish | "Today the security team updates the encryption policy. Legacy archives are not encrypted." | "Policy edited: {real edit time}" |
| 0:16–0:30 | Back on DEAL-1. The amber alert appears (or press Check now on the Changes tab, then return): "Encryption Policy changed. 2 sent answers may no longer be true. Sent to Globex (review open) and Initech (review done)." | "StillTrue saw the change, found every answer that relied on it, and found who was sent them: Globex, and Initech, a review we closed months ago." | "Found 2 minutes after the edit" (real measured delay from the change event) |
| 0:30–0:40 | Click "Open the task for Globex". The Jira task: old answer as sent, old and new text side by side, the suggested corrected answer, assigned to the deal owner | "And it opened one task for each customer, with what we said, what changed, and a corrected answer to send." | "One task per customer told" |
| 0:40–0:52 | Title card on the rust accent: "StillTrue. Know when answers you already sent to customers go stale." | "StillTrue remembers which customer was told what, and tells you when the policy or the finished work behind an answer changes. It drafts new answers too." | "StillTrue for Jira & Confluence" |
| 0:52–1:01 | Globex panel → "Record answers you already sent". Paste 10 rows from last year's spreadsheet, date sent set to a past date. Suggested source chips appear on each row → "Confirm top suggestion for all rows" → Save. The sent list now shows 10 more rows tagged "Recorded" | "It also covers answers you sent before, from any tool. Paste them, confirm the sources, and they are watched from today." | "Answers sent before StillTrue are watched too" |
| 1:01–1:21 | Changes tab → At risk. Open "See the change": the diff with a new "Exceptions" section lower on the page highlighted | "It reads the whole page, not just the cited sentence. This exception was added three sections down, and it still counts." | "Edits anywhere on the page are checked" |
| 1:21–1:39 | Fix a typo on the same page. Changes tab → "Checked, wording only": the typo diff, the reason "Only spelling changed", and the Reopen button | "A typo fix is judged wording only. It is never hidden. It stays here with the diff, and anyone can reopen it." | "Nothing is cleared silently" |
| 1:39–1:57 | Jira ticket "Pen-test: fix critical finding in auth service" (SEC-412 in the seed file; Jira gives it the next free key, SEC-20 on cg26-build). Move Done to In Progress. Cut to Globex: "We fix critical findings within 30 days" now shows Needs review, reason "<key> was reopened" | "Answers rest on finished work too. Reopen the ticket that proved a fix, and the answer that relied on it is flagged." | "Finished Jira work counts as proof" |
| 1:57–2:28 | New issue "Contoso – vendor review". Paste 40 questions from a spreadsheet. JobProgress runs (sped up 4x, labeled). The grid: Supported chips (Policy plus Done work), a crossed-out claim with "Removed: the cited text does not say this", 2 "No evidence" rows naming the expert to ask | "Drafting the next questionnaire takes a paste. Every claim cites a policy or a finished ticket. Unsupported claims are removed. If nothing answers a question, it says so and names who to ask." | "Sped up 4x. Draft time before human review: 3 s per question" (real number) |
| 2:28–2:48 | Zoom on the MFA row: "Policy only. No finished work found that shows this is in place." The chips show Access Control policy only. Hover the In Progress ticket "Roll out MFA to production servers" | "The policy says MFA is on every server. The only finished MFA work covers the firewall. So this answer is marked policy only, before anyone sends it." | "In 2022 an insurer asked a court to void a cyber policy after an application said MFA covered servers when it covered only the firewall." |
| 2:48–3:05 | Approve all supported → Export TSV → paste into the sheet. The panel now reads "Sent to Contoso on {today}: 36 answers." | "Export, and StillTrue records what Contoso was sent, so the next change finds them too." | "Every export becomes a record of what was sent" |
| 3:05–3:30 | Claude Code terminal connected over MCP: "Is anything we told Globex no longer true?" → `promises_at_risk` returns 2 items with sources and the task key. Cut to Rovo Chat with the "Can we say…?" agent: "Can we say we encrypt all backups?" → "Careful: 2 matching answers may no longer be true…" | "Other agents can ask too. Over MCP, or in Rovo, the first thing you hear is what is at risk." | "MCP tool: promises_at_risk" |
| 3:30–4:00 | Proof run tab. Press Run (sped up, labeled). The receipt: four counts as sentences, "Compared with simpler checks" lines, delay, draft time and cost lines, then scroll the case rows, failures included | "Judges can test it on their own site. The proof run drafts 40 questions, 10 with no answer, and replays 24 policy and ticket changes. It shows every case, and how simpler checks would have done." | "Real results on this site. 2 runs a day." |
| 4:00–4:08 | The Marketplace listing page, or the "submitted, in review" screen plus the ticket screenshot. 2 seconds of the dark theme | "StillTrue is submitted to the Atlassian Marketplace." | "Marketplace app ID on the submission page" |
| 4:08–4:15 | Back on the Globex task. Approve the suggested answer, export, and the ledger row reads "Updated {today}, re-sent." Fade to the title card | "When your policy changes, you know who to tell, and what to tell them." | "StillTrue" |

**Total: 4:15.**

## What each beat proves (for the edit and the submission text)
| Beat | Proves | Rubric |
| --- | --- | --- |
| 0:00–0:40 | Joins a source change to the customers told, and closes the loop in Jira | Innovation, Impact |
| 0:52–1:01 | Works on answers already sent with any tool, so the record is full on day one | Impact, Innovation |
| 1:01–1:39 | Whole-page diff. A meaning check that never hides a result | Technical |
| 1:39–1:57 | Done work as evidence, with a reopen caught by a rule | Technical, Innovation |
| 1:57–2:48 | Drafting with claim checks and abstains. Policy only (the Travelers pattern) | Impact, Design |
| 2:48–3:05 | The record grows on every export | Design |
| 3:05–3:30 | MCP and Rovo on one action layer | Technical |
| 3:30–4:00 | Measured, honest results | Technical, Presentation |
| 4:00–4:08 | Marketplace bonus | Bonus |

## Fallbacks
- **Events are slow on the day:** use Check now in beat 1. Change the caption to "Found by Check now. Page events usually arrive within minutes." Never edit out a wait to fake a time. A sped-up wait gets a "sped up" label.
- **MCP is not available (S4 failed):** drop the Claude Code half of 3:05–3:30, keep Rovo, and give 10 more seconds to the proof run.
- **Rovo and MCP are both cut:** replace 3:05–3:30 with the Reviews tab ledger across 3 customers (Globex, Initech, Contoso).
- **Over time:** shorten 1:57–2:28 first (drafting is not our claim), then 2:48–3:05. Never cut 0:52–1:01.
