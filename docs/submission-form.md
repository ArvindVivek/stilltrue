# StillTrue: Devpost submission (ready to paste)

Every field below is final copy. Fill the four placeholders on the day of submission (Dec 20 or 21):

| Placeholder | Where it comes from |
| --- | --- |
| `[JUDGE_INSTALL_LINK]` | Link 1 in the private planning repo, `codegeist-2026/docs/install-links/stilltrue.txt`. It is the judge copy's link (its URL contains `09773ccf-3457-40e0-9e3e-f666e2c939b7`). Never paste the listed app's link (`6de59dff-...`, link 2 in that file): it stops working once the listing is submitted. The link never goes into this public repo, only into the Devpost form. |
| `[VIDEO_URL]` | The YouTube link of the demo film, after the owner uploads it. |
| `[MARKETPLACE_STATUS]` | "submitted for listing on {date}, in review", or the listing URL once it is approved. |
| `[COMMIT_SHA]` | The commit both production copies were last deployed from (`docs/STATUS.md`, "Latest batched deploy"). |

The proof run numbers below are from the run on our test site (cg26-build, Dec 4, 2026). If a later run on the judge copy gives different numbers, paste those and note the date.

Checks before pasting:
- Never use "first", "secure", "private" or "never leaves", or "new" as a claim (the plain "old and new text" is fine), and never name a rival. "Only" appears only in "Policy only" and "Wording only".
- Never use "audit evidence that must still be true".
- Never mention MCP: the `rovo:mcp` module was removed (see `CLAUDE.md`, "Outside MCP reads the Confluence installation").

---

## Project name
StillTrue

## Tagline (under 60 characters)
Know when answers you already sent to customers go stale.

## Category
Apps for Business Teams

## Bonus prizes to select
- Best Marketplace-published app
- Best Rovo agent

Do not select "Best app with Atlassian MCP" or "Best Teamwork Graph integration": StillTrue uses neither.

## Bonus write-up (paste as is, filling the placeholders)

> **Best Marketplace-published app.** StillTrue is [MARKETPLACE_STATUS] on the Atlassian Marketplace as a free app, app ID 6de59dff-17db-46b0-be43-3362d54de74e, with a privacy policy, terms of use, a support page, and a personal data report that runs each week. Atlassian does not allow an app that is listed or in review to be shared by install link, so judges install an identical copy, app ID 09773ccf-3457-40e0-9e3e-f666e2c939b7, built from the same commit ([COMMIT_SHA]) with a script that changes nothing but the app ID.
>
> **Best Rovo agent.** StillTrue adds a Rovo agent, "Can we say…?", and two Rovo actions (`can_we_say` and `promises_at_risk`). Before anyone tells a customer something, they can ask Rovo "Can we say we encrypt backups?". The agent answers from StillTrue's record of what was actually sent to which customer, not from a guess: it lists the matching sent answers, their sources, and leads with "Careful:" when a source changed and an answer may no longer be true. The actions run plain code with no AI call of their own, and they read with the asking user's permissions. We tested it on a Rovo-enabled site, where the agent listed the three sent answers about backup encryption (Globex twice, Initech) and their sources.

## Links
| Field | Value |
| --- | --- |
| Install link (judges) | [JUDGE_INSTALL_LINK] |
| Demo video (YouTube, public, under 5:00) | [VIDEO_URL] |
| Code repository | https://github.com/ArvindVivek/stilltrue |
| Judge guide | https://github.com/ArvindVivek/stilltrue/blob/main/docs/judge-guide.md |
| Privacy policy | https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md |
| Terms of use | https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md |
| Support | https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md |

## Judge setup (paste into "Instructions for judges" or "Testing instructions")

> StillTrue needs one Atlassian Cloud site with both Jira and Confluence. A free developer site works (go.atlassian.com/cloud-dev). You need to be a site admin. No key, setting or account is needed: the AI key is already set in the app.
>
> 1. Open the install link: [JUDGE_INSTALL_LINK]. Click **Get app**, choose your site, and leave both **Jira** and **Confluence** ticked (both are needed: the records live in Jira, and the app reads your policy pages from Confluence). Click **Install** and approve the permissions. If one product says "Installation failed", click **Install** again.
> 2. In Jira, click **Apps** in the left sidebar, then **StillTrue**, then the **Setup** tab.
> 3. Under **Sample data**, click **Load sample data** and wait for the bar (it may wait up to 2 minutes to start). It creates a Confluence space NWSEC with 12 policy pages, a Jira project SEC with 30 security tickets, and a Jira project DEAL with two customer reviews that already have sent answers. Everything carries a **Sample data** label.
> 4. Under **Index**, click **Re-index** and wait until it says "Indexed 13 pages (86 sections) and 30 tickets" (about 12 minutes).
> 5. Open DEAL-1, "Globex – Q4 renewal security review". Under the title, click **View app actions**, then **StillTrue**, to open the panel. It lists the 11 answers sent to Globex.
> 6. In Confluence, open **Encryption Policy**, click **Edit**, and replace the sentence under **Backups** that begins "All backups are encrypted" with "Backups are encrypted, except legacy archives created before 2024." Click **Update**.
> 7. Back in Jira: **Apps**, **StillTrue**, **Changes**, then **Check now**. Wait about 4 minutes and click **Check now** again. Reload DEAL-1: an amber box says how many sent answers may no longer be true, names Globex and Initech, and links one Jira task per customer.
>
> The full guide, with the optional steps (drafting a questionnaire, the proof run, a reopened ticket, a harmless edit, answers you already sent, and Rovo), is at https://github.com/ArvindVivek/stilltrue/blob/main/docs/judge-guide.md. To clean up, Setup → **Remove sample data**, then uninstall from Jira's Settings → Apps → Manage apps.
>
> **Admin toggles.** None are needed for the main flow. The optional Rovo step needs Rovo turned on for the site (Atlassian Administration → Rovo); if your site has no Rovo, skip it.

## Technology requirement (paste into "How does it meet the technology requirement?")

> StillTrue is a Forge app built for Codegeist 2026, integrating Jira, Confluence and Rovo. Its manifest declares these Forge modules: a Jira issue panel and a Jira global page (Custom UI with React and Atlaskit), a Jira issue-updated trigger, an hourly scheduled trigger, async event queues for long jobs, a Rovo agent with two Rovo actions, and the install lifecycle trigger. It stores its records in Forge SQL and its counters in Forge storage, and it reads Confluence pages and Jira issues through the Forge REST APIs. AI calls go to Anthropic's Claude API through a declared egress, with a daily per-site cap.

## What it does
Before a company buys software, its security team sends the seller a questionnaire. The seller answers from its security policies, sends the answers, and moves on. Nobody keeps track of which customer holds which answer. When a policy changes, or a security fix is undone, no one can say which customers were told something that is no longer true. Answer libraries are re-checked once a year, and some customer contracts expect notice of a material security change within days.

StillTrue lives on the deal's Jira review issue. It does four things:

1. **Remembers who was told what, including answers you already sent.** When you export, StillTrue records each answer sent: to which customer, on which date, and the exact state of every source it relied on. Answers sent before StillTrue, from a spreadsheet or another tool, can be pasted in with the customer and the date; StillTrue suggests the policy page or ticket behind each one, a person confirms it, and those answers are watched from that day on.
2. **Tells you who to call when a source changes.** When a cited policy page is edited, StillTrue checks the whole page, beyond the cited sentence. It also notices when a ticket used as proof is reopened. It judges whether each sent answer may be affected: Wording only, Needs review, or No longer true. It leans to Needs review, and it never hides a result. Then it shows which customers were sent the affected answers, and opens one Jira task per customer with the old answer, the new text and a suggested correction.
3. **Drafts answers from your sources.** Paste the questions from a spreadsheet. StillTrue drafts each answer from your Confluence policy pages and your finished (Done) Jira security work. Every claim cites its source. Claims the sources do not support are removed. If nothing answers a question, it says "No evidence found" and names the person to ask.
4. **Separates policy from proof.** An answer backed by a policy page alone, with no finished work behind it, is marked "Policy only". That is the gap behind a 2022 case in which an insurer sought to void a cyber policy over an MFA answer.

Rovo can ask too. The "Can we say…?" Rovo agent answers from the record of what was actually sent, and it leads with anything at risk.

Judges can test it on their own site. One button loads a sample company. The **Proof run** page drafts 40 questions (10 with no answer in the sources) and replays 24 scripted policy and ticket changes. It shows every case, pass or fail, and how two simpler checks would have done.

## How we built it
- **Forge, all on Atlassian's platform:**
  - a Jira issue panel and a global page, built with Custom UI, React and Atlaskit;
  - Forge SQL for the records;
  - Forge storage for counters;
  - async event queues for long jobs;
  - a Jira issue trigger;
  - an hourly scheduled sweep (it is also how Confluence page edits are found);
  - a Rovo agent and Rovo actions.
- **One index serves two jobs:** retrieval and the change watch. Policy pages are split into sections by heading. Each section is stored with a fingerprint. Security tickets are stored with their status. Drafting searches this index. The change watch compares against it.
- **Drafting runs in three AI steps:** pick sources, draft with a claim-to-citation map, then check each claim against its cited text. The status (Supported, Policy only, No evidence) is computed in code from the kept claims. Whether a source counts as Policy or Done work is decided by its type in code, never by the model.
- **The change watch has three entry points.** The Jira issue event, the hourly sweep and a Check now button all call the same detect function, keyed so the same change is never counted twice. Events can arrive late, so the sweep is the safety net. Detect re-splits the whole page, matches old sections to new ones by heading, then by paragraph overlap, and sends every changed section to the meaning check. A rule in code overrides "wording only" whenever a number, a date or a limiting word like "except" or "not" changes. A reopened ticket is handled by code alone, with no AI call.
- **Exactly one follow-up task per customer review and change.** A database key is used as a lock, so retries never create duplicates.
- **AI:** Anthropic's Claude API. Claude Haiku 5.5 drafts and checks. Claude Sonnet 5.5 judges changes. Every call:
  - uses structured JSON output with a schema;
  - is checked again in code and retried once;
  - is counted against a daily token cap per site and a monthly global cap.

  The code can also run on Atlassian's built-in AI (Forge LLM) through a deploy-time setting; that path is tested offline, not live.
- **What is sent to Anthropic:** the question text and the text of up to 6 matching policy sections and tickets, to draft and check. When a page changes, the sent answer, its claims, and the old and new text of the changed sections are sent. Customer names, user names, email addresses and attachments are not sent.
- **Untrusted text is treated as data.** Questionnaire cells and page text are wrapped and labeled as data in every prompt. No AI call has tools. Every output is validated before use.
- **Tests and evals:** 950 unit and gold-file tests run on recorded AI responses. A local eval runs the real models after every prompt change. The proof run uses the same pipeline on the judge's own site.

## Challenges we ran into
- **Events are not real time.** Forge says trigger events "may take up to 3 minutes", and they can be later at peak. We made events a speed-up, not the source of truth. An hourly sweep and Check now share the same detect function, and every flag records its measured delay.
- **Edits are not always where you look.** Watching just the cited sentence misses an exception added further down the page. Our proof run flagged all 4 of the 4 real changes made elsewhere on a cited page. So we diff the whole page, section by section, and match sections even after they move or are renamed.
- **Telling cosmetic edits from real ones without hiding anything.** A model can wrongly call a real change "wording only". So the model chooses between "wording only" and "needs review", and it leans to review. A code rule overrides it when numbers or limiting words change. Every "wording only" result stays visible with the diff and a Reopen button.
- **Policy text is not proof.** We kept the Policy or Done work label out of the model's hands. It is set by source type, so "Policy only" cannot be argued away by a confident draft.
- **One database per product install.** Forge gives the Jira install and the Confluence install separate Forge SQL databases. We keep every record in the Jira install and find page edits with the sweep and Check now, which run there.
- **Two app IDs for one product.** The Marketplace does not allow sharing a listed app by link. We build both copies from one commit with a script that changes nothing but the app ID.

## Accomplishments that we're proud of
- One policy edit turns into "5 sent answers may no longer be true. Sent to Globex (4 answers, review open) and Initech (review done)", with a Jira task for each customer. We checked this on a freshly installed site by following our own judge guide.
- On our proof run:
  - 18 of 18 real changes were flagged, including 4 of 4 edits outside the cited section;
  - 6 of 6 cosmetic edits were cleared as wording only, and still shown;
  - 4 of 4 reopened tickets were flagged;
  - 10 of 10 unanswerable questions correctly said "No evidence found";
  - 59 of 64 cases passed in all, and the 5 misses are shown on the receipt.
- A full proof run cost 17 cents of AI use.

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

## Built with
forge, forge-sql, forge-custom-ui, react, atlaskit, typescript, rovo, jira, confluence, claude, anthropic-api, vitest, vite, node.js

## Team
Arvind Vivekanandan

## Submission checklist (Dec 20 to 21)
- [ ] Video 3:00 or less, public on YouTube, link works while logged out
- [ ] Judge install link tested from a logged-out browser
- [ ] Judge guide link works and the repo is public
- [ ] Proof run numbers match the latest run, with the date noted
- [ ] Bonus write-up with both app IDs, the commit hash and the Marketplace status
- [ ] No banned words (`grep -n -i -E "first|only|secure|private|never leaves|audit evidence|mcp"` on the pasted text, then read each hit; "Policy only" and "Wording only" are allowed)
- [ ] Disclosure of what is sent to Anthropic matches the Setup tab's AI text word for word
- [ ] Category: Apps for Business Teams; bonuses: Marketplace and Rovo agent
