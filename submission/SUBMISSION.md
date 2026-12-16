# Submission: StillTrue (YouTube and Devpost)

Atlassian Codegeist 2026, category Apps for Business Teams. Deadline: Tuesday, December 22, 2026, 12:00 pm Pacific Time.

Copy each field as is. The proof run numbers come from the run on the test site cg26-build on December 4, 2026 (`docs/STATUS.md`). If a later run on the judge copy gives different numbers, use those and note the date. The test count is the latest gate in `docs/STATUS.md`, 960 passed.

Everything to upload is in this folder, `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission`.

| File | Where it goes |
| --- | --- |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/stilltrue-demo.mp4` | YouTube video, no burned-in captions. **Waiting on the voice recording.** It lives only on the MacBook Pro and is gitignored |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/stilltrue-demo.srt` | YouTube captions. **Waiting on the voice recording** |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/youtube-thumbnail.png` | YouTube thumbnail, 1280x720 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/devpost-thumbnail.png` | Devpost thumbnail, 3:2 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-01.png` | Devpost gallery 1, the hero, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-02.png` | Devpost gallery 2, features, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-03.png` | Devpost gallery 3, architecture, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-04.png` | Devpost gallery 4, how it was tested, 2400x1600 |

## Before you submit

- [ ] Record the voice, render the film (3:00 or less), and put the mp4 and srt in this folder.
- [ ] Fill in the chapter times in the YouTube description.
- [ ] Upload to YouTube as Public, check the link signed out, then paste the URL into Part 2.
- [ ] Retake the hero screenshot (gallery 1, both thumbnails) from the film footage, so it shows the sample's 5 affected answers like the text does. The current one shows 3, from test data.
- [ ] Check the Marketplace review. The approval was pending as last known (version 2.7.0 was submitted on December 5, 2026). If it is approved, put the listing URL in the bonus write-up in place of the "in review" wording.
- [ ] Check that both production copies still run commit 7b14d82, and update the hash in the bonus write-up if they were deployed again.
- [ ] Paste the judge copy's install link into the Devpost form only, never into this repo, after testing it signed out.
- [ ] Check that the text about what is sent to Anthropic still matches the Setup tab.
- [ ] Paste the live Devpost form's questions to Claude, so the fields marked "waiting for the owner's paste of the form" can be finished.
- [ ] Tick the eligibility and terms boxes and submit (only you can do this).

Copy rules for any later edit: never claim "first", "secure", "private", "never leaves" or "new", never use "only" outside "Policy only" and "Wording only", never name a rival, and never claim MCP, since StillTrue has no MCP server.

# Part 1: YouTube

**Title** (100 characters max)

```
StillTrue: know when answers you already sent to customers go stale (Codegeist 2026)
```

**Description**

```
StillTrue is an app for Jira and Confluence that remembers which customer was sent each security answer. When the policy page or ticket behind an answer changes, it tells you which customers were told something that may no longer be true and opens a Jira task for each one.

Companies that sell software answer long security questionnaires from their customers, and once the answers are sent nobody keeps track of them. This film edits one sentence in a backup policy and follows what happens to the answers that were already sent to two customers. The company and the customers in it are made up.

Chapters (times waiting on the voice recording):
0:00 Eleven answers sent to one customer
--:-- The policy changes
--:-- Who was told
--:-- One Jira task per customer
--:-- Answers you sent before StillTrue
--:-- Drafting with sources
--:-- Policy only
--:-- The proof run
--:-- How it is built
--:-- Try it

Try it: the install link is on the Devpost page.
Source: https://github.com/ArvindVivek/stilltrue

Built for Atlassian Codegeist 2026.

StillTrue flags answers that may be out of date, and a person decides what to tell the customer.
```

**Tags** (one comma-separated line)

```
atlassian, codegeist, codegeist 2026, forge, jira, confluence, rovo, rovo agent, security questionnaire, vendor security review, customer trust, compliance, claude, typescript
```

**Settings**

- Thumbnail: `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/youtube-thumbnail.png`
- Made for kids: No
- Altered or synthetic content: No (real recordings and a real voice)
- Category: Science & Technology
- Captions: Subtitles > Add language > English > Upload file > "With timing" > `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/stilltrue-demo.srt`
- Visibility: Public (the rules need a public video under 5 minutes; never Private)

# Part 2: Devpost

## 1. Project overview

**Project name** (60 characters max)

```
StillTrue
```

**Elevator pitch** (200 characters max)

```
A Jira app that remembers which customer was sent each security answer, and tells you who to contact when the policy or ticket behind that answer changes.
```

**Thumbnail** (3:2, 5 MB max): `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/devpost-thumbnail.png`

## 2. Project details

**About the project**

```markdown
## Inspiration
Before a company buys software, its security team sends the seller a long questionnaire with questions like "Are your backups encrypted?". The seller answers from its security policies and sends the file back. After that, nobody keeps track of which customer is holding which answer.

Then a policy changes, or a security fix gets undone, and no one can say which customers were told something that stopped being true. Some customer contracts expect to hear about a material security change within days, while answer libraries tend to get re-checked once a year. The policies and the security work already live in Confluence and Jira, so that seemed like the right place to keep track of the answers too.

## What it does
StillTrue sits on the Jira issue for a customer's security review. When you export your answers, it records which customer got each one, on what date, and the exact state of every page and ticket the answer relied on. Answers you sent earlier from a spreadsheet can be pasted in, and it suggests a source for each one that you confirm.

When one of those sources changes, it works out which sent answers may be affected. In the sample data, one edit to a backup policy turns into "5 sent answers may no longer be true", with the two customers who got them and a Jira task for each that holds the old answer, the new text and a suggested correction.

It can also draft answers from your policies and finished Jira work, with a source on every claim. If nothing supports an answer, it says "No evidence found". If a policy says you do something but no finished work backs it up, the answer is marked "Policy only". There's a Rovo agent too, so you can ask "Can we say we encrypt backups?" and get an answer based on what was actually sent.

## How I built it
It is a Forge app in TypeScript, with a Jira issue panel and a full page built in React and Atlaskit, and the records are kept in Forge SQL. Policy pages are split into sections by heading, and each section is stored with a fingerprint that the change check compares against.

Claude Haiku drafts and checks answers, and Claude Sonnet judges whether a change affects what was sent. Code decides the things I didn't want a model deciding, like whether a source is a policy or finished work. Code also overrides a "Wording only" verdict when a number, a date or a word like "except" changed.

## Challenges I ran into
Changes aren't always where you look. An exception added at the bottom of a page can undo a sentence at the top, so StillTrue compares the whole page section by section, even if a section was renamed.

The other surprise was that Forge gives the Jira install and the Confluence install separate databases. My Confluence page trigger was running against an empty one and never matched anything. I took it out and kept every record on the Jira side, where an hourly check and a Check now button find the page edits.

## Accomplishments that I'm proud of
The app has a Proof run page that tests it on your own site with 40 questions and 24 scripted changes. On my test site it flagged all 18 real changes, including the 4 made outside the cited section, and it cleared all 6 harmless edits. It also said "No evidence found" on all 10 questions that had no answer. Overall 59 of 64 cases passed, and the page shows the 5 misses as well.

## What I learned
The useful part of a sent answer turned out to be its links, meaning who holds it and what it was based on. Once those are recorded, finding the affected customers is mostly a lookup.

I also learned to design for the AI being wrong. It leans toward "Needs review", and anything it calls harmless stays on the page with a Reopen button, because a wrong call that you can see is easy to fix.

## What's next for StillTrue
I want to read the notice period from each customer's contract so the follow-up task can show the date that customer has to be told. Right now you find out who to contact, but you still have to go and look up how long you have.

After that I'd like to import and export Excel files with the customer's formatting kept, because pasting spreadsheets in and out is extra work. A hint that shows what you told other customers on the same question would also help, since two customers holding different answers is its own kind of problem.
```

**Built with** (25 tags max)

```
forge, jira, confluence, rovo, forge-sql, forge-custom-ui, atlaskit, typescript, react, vite, vitest, node.js, claude, anthropic-api
```

**"Try it out" links**

- Source code: `https://github.com/ArvindVivek/stilltrue`
- Judge guide: `https://github.com/ArvindVivek/stilltrue/blob/main/docs/judge-guide.md`
- The install link is private. Put it in the form's own app link field (section 3), not here, unless the form has no such field.

**Image gallery** (upload in this order)

1. `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-01.png`: One policy edit, and the customers who were sent an answer that may no longer be true.
2. `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-02.png`: The main features: the record of sent answers, the change check, drafts with a source on every claim, and the Rovo agent.
3. `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-03.png`: How it is built: one index of policy sections and tickets is used for both drafting and the change check.
4. `/Users/arvind/Documents/Hackathons/Codegeist 2026/stilltrue/submission/gallery-04.png`: How it was tested: 40 questions and 24 scripted changes, with the misses shown next to the passes.

**Demo video URL**: waiting for the YouTube upload.

## 3. Additional info (this hackathon's own questions)

The owner has not pasted the live form yet, so the exact wording of these questions is not known. The answers below come from the rules and the repo.

| Question | Answer |
| --- | --- |
| Submitter type | Individual |
| Country of residence | Owner fills this in |
| Project start date | 11-28-26 |
| New or existing project | New, started during the hackathon |
| Category | Apps for Business Teams |
| Bonus prizes | Best Marketplace-published app, and Best Rovo agent. Do not select the MCP or Teamwork Graph prizes: StillTrue uses neither |
| Platforms | Web: Jira, Confluence and Rovo, in the browser |
| App (install) link | Private. Paste Link 1, the judge copy, from `/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/docs/install-links/stilltrue.txt`. Never paste the listed app's link, because a listed app can't be shared that way |
| App ID, judge copy | `09773ccf-3457-40e0-9e3e-f666e2c939b7` |
| App ID, Marketplace copy | `6de59dff-17db-46b0-be43-3362d54de74e` |
| Marketplace status | Submitted on December 5, 2026 (version 2.7.0). Approval pending as last known |
| Source code | `https://github.com/ArvindVivek/stilltrue` |
| License | MIT, `https://github.com/ArvindVivek/stilltrue/blob/main/LICENSE` |
| Privacy policy | `https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md` |
| Terms of use | `https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md` |
| Support | `https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md` |
| Any other question | Waiting for the owner's paste of the form |

**How it meets the technology requirement**

```
StillTrue is a Forge app that works with Jira, Confluence and Rovo.

In Jira it has an issue panel (manifest.yml:13), a global page (manifest.yml:20) and a trigger for updated issues (manifest.yml:27). An hourly scheduled trigger looks for edited pages (manifest.yml:42), and long jobs run on Forge queues (manifest.yml:52). In Rovo it has an agent (manifest.yml:63) with two actions (manifest.yml:71). Records are stored in Forge SQL (manifest.yml:60), and it reads Confluence pages and Jira issues through the Forge REST APIs. AI calls go to Anthropic's Claude API through a declared outside host (manifest.yml:142), with a daily limit for each site.
```

**Bonus prize write-up: Best Marketplace-published app**

```
StillTrue was submitted to the Atlassian Marketplace on December 5, 2026 as a free app, and it is in review. Its app ID is 6de59dff-17db-46b0-be43-3362d54de74e. It has a privacy policy, terms of use, a support page and a personal data report that runs each week.

Atlassian doesn't allow an app that is listed or in review to be shared by install link, so judges install an identical copy with the app ID 09773ccf-3457-40e0-9e3e-f666e2c939b7. Both copies are built from the same commit (7b14d82) with a script that changes nothing but the app ID.
```

**Bonus prize write-up: Best Rovo agent**

```
StillTrue adds a Rovo agent called "Can we say…?" and two Rovo actions, can_we_say and promises_at_risk. Before you tell a customer something, you can ask it "Can we say we encrypt backups?". It answers from the record of what was actually sent to which customer, so you get the matching answers and their sources, and the reply leads with "Careful:" when a source changed and an answer may no longer be true.

The actions run plain code with no AI call of their own, and they read with the permissions of the person asking. I tested it on a site with Rovo, where the agent listed the three sent answers about backup encryption (two for Globex and one for Initech) along with their sources.
```

**Testing instructions**

```
You need one Atlassian Cloud site with both Jira and Confluence, and you need to be a site admin. A free developer site works (go.atlassian.com/cloud-dev). The AI key is already set in the app, so there is nothing to configure.

1. Open the install link, click Get app and choose your site. Leave both Jira and Confluence ticked, because the records live in Jira and the policy pages are read from Confluence. Click Install and approve the permissions. If one product says "Installation failed", click Install again.
2. In Jira, click Apps in the left sidebar, then StillTrue, then the Setup tab.
3. Under Sample data, click Load sample data and wait for the bar, which may take up to 2 minutes to start. It creates a Confluence space NWSEC with 12 policy pages, a Jira project SEC with 30 security tickets, and a Jira project DEAL with two customer reviews that already have sent answers.
4. Under Index, click Re-index and wait until it says "Indexed 13 pages (86 sections) and 30 tickets". This takes about 12 minutes.
5. Open DEAL-1, the Globex security review. Under the title, click View app actions, then StillTrue. The panel lists the 11 answers sent to Globex.
6. In Confluence, open Encryption Policy and click Edit. Under Backups, replace the sentence that begins "All backups are encrypted" with "Backups are encrypted, except legacy archives created before 2024." and click Update.
7. Back in Jira, go to Apps, StillTrue, Changes and click Check now. Wait about 4 minutes and click Check now again. Reload DEAL-1, and an amber box should say how many sent answers may no longer be true, name Globex and Initech, and link one Jira task per customer.

The main flow needs no admin switches. The optional Rovo step needs Rovo turned on for the site (Atlassian Administration, then Rovo), so skip it if your site has no Rovo.

The full guide has the optional steps (drafting a questionnaire, the proof run, a reopened ticket, a harmless edit, answers you already sent, and Rovo): https://github.com/ArvindVivek/stilltrue/blob/main/docs/judge-guide.md

To clean up, click Remove sample data on the Setup tab, then uninstall from Jira's Settings, Apps, Manage apps.
```

**What data is sent outside Atlassian** (must match the Setup tab)

```
To draft and check an answer, the question text and the text of up to 6 matching policy sections and tickets are sent to Anthropic. When a page changes, the sent answer, its claims, and the old and new text of the changed sections are sent. Customer names, user names, email addresses and attachments are not sent.
```

**Judge notes** (put these in the judges-only field if the form has one, otherwise at the end of About)

```
AI tools: I used AI coding tools to build StillTrue. The app itself calls Claude Haiku 5.5 to draft and check answers and Claude Sonnet 5.5 to judge changes. The code can also run on Atlassian's built-in AI, but I have tested that path offline and not on a live site.

My other entries: I entered four separate apps, and each one solves a different problem for different people. StillTrue is for sales and security teams and tells them when an answer they already sent a customer goes stale. On Notice is for support teams at health brands and finds side-effect reports in tickets. Pass Muster is for defense suppliers and works out their NIST 800-171 score from Jira work. Why Red is for software teams and shows whether a failed build was caused by your change. They share a small library I wrote for AI calls, job queues and sample data, and the features, data and screens are separate.

Limits: page edits are found by an hourly check or the Check now button, so expect minutes and not an instant alert. StillTrue doesn't watch pages that no answer cites, and the app says so. The sample company, its customers and the scripted changes are made up. In the proof run 5 of 64 cases missed, and 84 of 98 claims were backed by a correct source, so a person should read every draft before it goes out. A reopened ticket is flagged without a suggested correction. Two app IDs exist because a listed app can't be shared by link.
```
