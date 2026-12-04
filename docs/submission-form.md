# StillTrue: Devpost submission (pre-filled)

Placeholders in `[BRACKETS]` are filled on Dec 20 and 21. Everything else is final copy, unless a number changes. Every number marked `[RESULT]` comes from the last proof run on the judge site. Paste the real value, never a target.

Checks before pasting:
- Never use "first", "only", "new", "secure", "private" or "never leaves", and never name a rival.
- Never use "audit evidence that must still be true".
- Keep the "Wording only" label as is.

---

## Project name
StillTrue

(Fallback if the owner vetoes the name by Dec 2: Aftersend.)

## Tagline (under 60 characters)
Know when answers you already sent to customers go stale.

(57 characters. Keep "answers you already sent to customers" on the first screen everywhere: a rival that drafts answers from Confluence ships daily, so we lead with what was already sent, not with drafting. research.md, "Where a rival beats us".)

## Category
Apps for Business Teams

## Bonus prize claims and evidence

### Marketplace bonus
**Text (paste as is, filling the IDs):**
> StillTrue is listed on the Atlassian Marketplace as app ID 6de59dff-17db-46b0-be43-3362d54de74e; Atlassian does not allow a listed app to be shared by install link, so judges install an identical unlisted copy, app ID 09773ccf-3457-40e0-9e3e-f666e2c939b7, built from the same commit ([COMMIT_SHA]). The listing's Marketplace review ticket is shown in the screenshot below, because judges usually cannot open ecosystem.atlassian.net tickets.

**Evidence to attach:**
1. Listing URL: [MARKETPLACE_LISTING_URL]. If the listing is still in review, write "Submitted Dec 5, in review" with the app ID.
2. Screenshot of the Marketplace review ticket: `listing/shots/marketplace-ticket.png`.
3. Both app IDs and the commit hash (in the text above).
4. Judge install link: [JUDGE_INSTALL_LINK].

**Where `[JUDGE_INSTALL_LINK]` comes from:** link 1 in the private planning repo, `codegeist-2026/docs/install-links/stilltrue.txt`. It is the judge copy's link (its URL contains `09773ccf-3457-40e0-9e3e-f666e2c939b7`). Never paste the listed app's link (`6de59dff-...`, link 2 in that file): it stops working once the listing is submitted. The link itself never goes into this public repo; it goes only into the Devpost form.

### Other bonuses
Only claim one if the rules page lists a matching bonus and we meet it in full. Main checks this on Dec 20 against the planning repo's rules notes.
- Rovo use: we use `rovo:agent` and two actions. Claim this only if such a bonus exists.

## Links
| Field | Value |
| --- | --- |
| Install link (judges) | [JUDGE_INSTALL_LINK] |
| Demo video (YouTube, public or unlisted, under 5:00) | [VIDEO_URL] |
| Code repository | https://github.com/[OWNER]/stilltrue (public from Dec 20) |
| Judge guide | https://github.com/[OWNER]/stilltrue/blob/main/docs/judge-guide.md |
| Marketplace listing | [MARKETPLACE_LISTING_URL] |
| Privacy policy | https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md |
| Terms of use | https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md |
| Support | https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md |

## What it does
Before a company buys software, its security team sends the seller a questionnaire. The seller answers from its security policies, sends the answers, and moves on. Nobody keeps track of which customer holds which answer. When a policy changes, or a security fix is undone, no one can say which customers were told something that is no longer true. Answer libraries are re-checked once a year, and some customer contracts expect notice of a material security change within days.

StillTrue lives on the deal's Jira review issue. It does four things:

1. **Drafts answers from your sources.** Paste the questions from a spreadsheet. StillTrue drafts each answer from your Confluence policy pages and your finished (Done) Jira security work. Every claim cites its source. Claims the sources do not support are removed. If nothing answers a question, it says "No evidence found" and names the expert to ask.
2. **Separates policy from proof.** An answer backed only by a policy page, with no finished work behind it, is marked "Policy only". That is the gap behind a 2022 case in which an insurer sought to void a cyber policy over an MFA answer.
3. **Remembers who was told what, including answers you already sent.** When you export, StillTrue records each answer sent: to which customer, on which date, and the exact state of every source it relied on. Answers sent before StillTrue, from a spreadsheet or another tool, can be pasted in with the customer and the date; StillTrue suggests the policy page or ticket behind each one, a person confirms it, and those answers are watched from that day on.
4. **Tells you who to call when a source changes.** When a cited policy page is edited, StillTrue checks the whole page, not just the cited sentence. It also notices when a ticket used as proof is reopened. It judges whether each sent answer may be affected: Wording only, Needs review, or No longer true. It leans to Needs review, and it never hides a result. Then it shows exactly which customers were sent the affected answers, and opens one Jira task per customer with the old answer, the new text and a suggested correction.

Rovo can ask too. The "Can we say…?" Rovo agent answers from the record of what was actually sent, and they lead with anything at risk.

Judges can test it on their own site. One button loads a sample company. The **Proof run** page drafts 40 questions (10 with no answer in the sources) and replays 24 scripted policy and ticket changes. It shows every case, pass or fail, and how two simpler checks would have done.

## How we built it
- **Forge, all on Atlassian's platform:**
  - a Jira issue panel and a global page, built with Custom UI, React and Atlaskit;
  - Forge SQL for the records;
  - Forge storage for counters;
  - async event queues for long jobs;
  - a Jira issue trigger;
  - an hourly scheduled sweep (it also finds Confluence page edits);
  - a Rovo agent and Rovo actions.
- **One index serves two jobs:** retrieval and the change watch. Policy pages are split into sections by heading. Each section is stored with a fingerprint. Security tickets are stored with their status. Drafting searches this index. The change watch compares against it.
- **Drafting runs in three AI steps:** pick sources, draft with a claim-to-citation map, then check each claim against its cited text. The status (Supported, Policy only, No evidence) is computed in code from the kept claims. Whether a source counts as Policy or Done work is decided by its type in code, never by the model.
- **The change watch has three entry points.** Page and issue events, the hourly sweep and a Check now button all call the same detect function, keyed so the same change is never counted twice. Events can arrive late, so the sweep is the safety net. Detect re-splits the whole page, matches old sections to new ones by heading, then by paragraph overlap, and sends every changed section to the meaning check. A rule in code overrides "wording only" whenever a number, a date or a limiting word like "except" or "not" changes. A reopened ticket is handled by code alone, with no AI call.
- **Exactly one follow-up task per customer review and change.** A database key is used as a lock, so retries never create duplicates.
- **AI:** Anthropic's Claude API. Claude Haiku 5.5 drafts and checks. Claude Sonnet 5.5 judges changes. Every call:
  - uses structured JSON output with a schema;
  - is checked again in code and retried once;
  - is counted against a daily token cap per site and a monthly global cap.
  
  The code can also run on Atlassian's built-in AI (Forge LLM) through a deploy-time setting; that path is tested offline only.
- **What is sent to Anthropic:** the question text and the text of up to 6 matching policy sections and tickets, to draft and check. When a page changes, the sent answer and the old and new text of the changed sections are sent. Customer names, user names, emails and attachments are not sent.
- **Untrusted text is treated as data.** Questionnaire cells and page text are wrapped and labeled as data in every prompt. No AI call has tools. Every output is validated before use.
- **Tests and evals:** [TEST_COUNT] unit and gold-file tests run on recorded AI responses. A local eval runs the real models after every prompt change. The proof run uses the same pipeline on the judge's own site.

## Challenges we ran into
- **Events are not real time.** Forge says trigger events "may take up to 3 minutes", and they can be later at peak. We made events a speed-up, not the source of truth. An hourly sweep and Check now share the same detect function, and every flag records its measured delay.
- **Edits are not always where you look.** Watching only the cited sentence misses an exception added further down the page. Our proof run shows this: [RESULT: cited-only baseline] of 18 real changes, against [RESULT] of 18 for StillTrue. So we diff the whole page, section by section, and match sections even after they move or are renamed.
- **Telling cosmetic edits from real ones without hiding anything.** A model can wrongly call a real change "wording only". So the model only chooses between "wording only" and "needs review", and it leans to review. A code rule overrides it when numbers or limiting words change. Every "wording only" result stays visible with the diff and a Reopen button.
- **Policy text is not proof.** We kept the Policy or Done work label out of the model's hands. It is set by source type, so "Policy only" cannot be argued away by a confident draft.
- **Two app IDs for one product.** The Marketplace does not allow sharing a listed app by link. We build both copies from one commit with a script that changes only the app ID.

## Accomplishments that we're proud of
- In the first 40 seconds of the demo, one policy edit turns into "2 sent answers may no longer be true. Sent to Globex and Initech", with a task for each.
- On the judge site's proof run:
  - [RESULT: x of 18] real changes were flagged, including [RESULT: x of 4] edits outside the cited section;
  - [RESULT: x of 6] cosmetic edits were cleared as wording only, and still shown;
  - [RESULT: x of 10] unanswerable questions correctly said "No evidence found";
  - the seeded MFA trap came out "Policy only".
- Held-out cases that we never tuned on: [RESULT: held-out line].
- The median time to flag a real change on our test site was [RESULT: median delay], against a yearly review cycle.
- A full proof run costs about [RESULT: cost] cents of AI use.

## What we learned
- The valuable part of a sent answer is not the text. It is the link from that text to the customer who holds it and to the exact sources behind it.
- When an AI judges a change, the design should make its mistakes visible and cheap to undo, not just rare.
- Finished work is a better signal than policy text, and it is already in Jira.
- Being honest about limits made the product simpler. We do not watch pages no answer cites, and the app says so.

## What's next for StillTrue
- XLSX import and export that keeps the customer's formatting.
- Reading the actual notice window from each customer contract, so the follow-up task shows the date the customer must be told.
- A "sent before" hint while drafting: what we told other customers about the same question.
- Watching Jira Service Management requests and other evidence sources.
- Moving all AI to Atlassian's built-in models once they cover the change check.
- A paid tier for teams with many reviews. The listing is free during the hackathon.

## Built with
forge, forge-sql, forge-custom-ui, react, atlaskit, typescript, rovo, rovo-mcp, jira, confluence, claude, anthropic-api, vitest, vite, node.js

## Team
Arvind Vivekanandan

## Submission checklist (Dec 20 to 21)
- [ ] Video 3:00 or less (about 2:35 planned), public or unlisted, link works while logged out
- [ ] Judge install link tested from a logged-out browser on a fresh site
- [ ] Judge guide link works and the repo is public
- [ ] Every `[RESULT]` replaced with the latest proof run on the judge site, with the date noted
- [ ] Marketplace text with both app IDs, the commit hash and the ticket screenshot
- [ ] No banned words (`grep -n -i -E "first|only|secure|private|never leaves|audit evidence"` on the pasted text, then read each hit; "Policy only" and "Wording only" are allowed)
- [ ] Disclosure of what is sent to Anthropic matches design 2.9 word for word
- [ ] Category: Apps for Business Teams
