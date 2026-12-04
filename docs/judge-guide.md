You need one Atlassian Cloud site with both Jira and Confluence. A free developer site works (go.atlassian.com/cloud-dev); `forge site provision` gives one with sample data. StillTrue does nothing on a site that has Jira but no Confluence.

# StillTrue: judge guide

StillTrue: Know when answers you already sent to customers go stale.

You must be an admin of the site (a Jira site admin) to load the sample data in step 3. Steps 2 to 8 take about 15 minutes. Steps 4b, 9, 10, 11 and 14 are optional or can be done later.

| Step | What you do | Time |
| --- | --- | --- |
| 2 | Install | 3 min |
| 3 | Load sample data | 2 min |
| 4 | See what was sent | 1 min |
| 4b | Record answers you already sent (optional) | 1 min |
| 5 | Change a policy | 2 min |
| 6 | See who was told | 3 min |
| 7 | Try a harmless edit | 2 min |
| 8 | Reopen finished work | 2 min |
| 9 | Draft a questionnaire (optional) | 1 min of work, about 2 min of waiting |
| 10 | Proof run | 1 min of work, a few minutes of waiting |
| 11 | Ask Rovo (optional) | 2 min |
| 14 | Remove sample data and uninstall | 3 min |

Words used in this guide:
- **Site**: your Atlassian Cloud account space, for example `yourname.atlassian.net`. Jira and Confluence both live on it.
- **Issue panel**: the box on the right side of a Jira issue where an app can show its own screen.
- **Space**: a folder of pages in Confluence.
- **Sent answer**: an answer to a customer's security question that was sent to that customer.

## 1. What you will see in 10 minutes

A company answers a customer's security questionnaire, sends the answers, and moves on. Later a policy page changes, and nobody knows which customers were told something that may no longer be true. StillTrue keeps a record of who was sent which answer and which Confluence page or Jira ticket backs it, and when that source changes it shows the deal owner which customers to call. You will edit one policy sentence and watch a warning appear on the customer's Jira issue, with a task for each customer.

<hero screenshot> TODO(Main): add the hero screenshot (the amber alert on the Globex issue) once `listing/shots/` exists.

### What the film leaves out

The demo film is under 3 minutes, so it shows the hero, recording answers already sent, drafting, Policy only and the proof run. These parts are only in this guide:

- **The whole page is checked, not just the cited sentence** (section 5): StillTrue compares the whole page before and after an edit, so a change outside the cited sentence still reaches the answers that cite that page.
- **A harmless edit is never hidden** (section 7): a typo fix is judged "Wording only", stays on the Changes tab with its diff, and anyone can reopen it.
- **Finished Jira work counts as proof** (section 8): reopening the ticket that proved a fix flags the answer that relied on it.
- **Every export is a record** (section 9, step 8): exporting a drafted review records what that customer was sent, so the next policy change finds them too.
- **Other AI agents can ask** (section 11): the Rovo agent and the MCP tool say what is at risk before an agent answers.

## 2. Install

Time: about 3 minutes.

1. Open the install link: `<install link>`.
2. Choose your site from the list, then click the button to continue.
3. The next screen lists what StillTrue asks to do in Jira and in Confluence. Approve it for both Jira and Confluence. Both are needed.
4. Wait for "Installed". Then open your Jira site.
5. In the top bar, click **Apps**. You should see **StillTrue** in the list. If you do not, refresh the page.

You do not add any key or setting. The AI key is already set in the app.

## 3. Load sample data

Time: about 2 minutes.

1. In Jira, click **Apps**, then **StillTrue**. The StillTrue page opens with four tabs: **Reviews**, **Changes**, **Proof run** and **Setup**.
2. Click the **Setup** tab.
3. Under **Sample data**, click **Load sample data**. A progress bar shows the steps. Wait until it finishes.
4. Click **Setup** again if the page does not refresh. Under **Index** you should read a line such as "Indexed 13 pages (86 sections) and 30 tickets, 2 min ago." If it says "Nothing is indexed yet.", click **Re-index** and wait for the bar to finish.

What this creates. Everything is marked with a **Sample data** label:
- A Confluence space "Northwind Cloud Security" (key `NWSEC`) with 12 policy pages, such as "Encryption Policy" and "Access Control Policy".
- A Jira project "Northwind Security" (key `SEC`) with 30 tickets. Twenty are Done, six are In Progress and four are To Do.
- A Jira project "Northwind Deals" (key `DEAL`) with two review issues: "Globex – Q4 renewal security review" (open) and "Initech – annual security review" (done). Both already have sent answers.
- The Setup fields are filled in for you: the space `NWSEC`, the security project `SEC` and the deals project `DEAL`.

You can remove all of it in step 14.

## 4. See what was sent

Time: about 1 minute.

1. In Jira, open the project **Northwind Deals** (key `DEAL`). Open the issue "Globex – Q4 renewal security review". It is most likely `DEAL-1`; Jira picks the number.
2. On the right, find the **StillTrue** panel. If it is hidden, scroll down or open the issue's panel list.
3. The panel shows a heading such as "Sent to Globex on {date}: 11 answers." The date is 8 days before the day you loaded the sample data.
4. Below it is a list of the answers sent. Each row shows the date, the question, the answer, small source chips and a state label. A chip reads "Policy: Encryption Policy › Backups" (a Confluence page) or "Done work: SEC-118 ..." (a finished Jira ticket). Click a chip to open the source.
5. Click **Open full grid** to see the same answers on the StillTrue page.

## 4b. Record answers you already sent (optional)

Time: about 1 minute. This shows how StillTrue watches answers that were sent before it was installed.

1. Click **Apps**, then **StillTrue**, then the **Reviews** tab.
2. Click **Record answers you already sent**.
3. In the box "Which review issue were the answers sent for?", type `DEAL-1` and click **Continue**. (Use the number of the Globex issue if it is different.)
4. Leave **Customer, when a row has none** as "Globex". Set **Sent on, when a row has no date** to a date about 30 days ago.
5. Open the 10-row sample file `test/fixtures/wp23/globex-old.tsv` (`<repo link>/test/fixtures/wp23/globex-old.tsv`), copy all of it, and paste it into the large box. It has a heading row and 10 questions with the answers Globex was sent before StillTrue was installed.
6. Click **Find sources**. A progress bar runs, then each row shows up to 3 suggested source chips.
7. Click **Confirm top suggestion for all rows**, then **Save to the record**.
8. You should read "10 answers recorded for Globex. They are watched from now on." Click **Done**.

These answers are now watched in the same way as the sample answers. StillTrue watches them from today. Edits made between the send date and today are not compared.

## 5. Change a policy

Time: about 2 minutes.

1. Open Confluence and the space **Northwind Cloud Security**. Open the page **Encryption Policy**.
2. Click **Edit**. Scroll to the heading **Backups**. Its text starts with: "All backups are encrypted with AES-256 before they leave the production network."
3. Select the opening sentence, up to and including the full stop, and replace it with exactly this text:

```
Backups are encrypted, except legacy archives created before 2024.
```

4. Leave the rest of the section as it is. Click **Update** (Confluence may call this button **Publish**).

You have just told StillTrue that backups are no longer all encrypted. Two Globex answers and one Initech answer said they were.

## 6. See who was told

Time: about 2 minutes. StillTrue checks the pages your answers cite every hour; **Check now** runs the same check at once.

1. Run the check:
   - Click **Apps**, **StillTrue**, then the **Changes** tab.
   - At the bottom, under **Check now**, click **Check now**. A progress bar runs for about a minute. When it ends you read "Check finished. The lists below are up to date."
   - Go back to the Globex issue in Jira and reload the page.
2. At the top of the StillTrue panel an amber box reads like: "Encryption Policy changed. 3 sent answers may no longer be true." It then lists "Sent to Globex (2 answers, review open) and Initech (review done)." The count can differ by one, because an AI judges each answer; any count above 0 means it worked.
3. Under it you read how it was found, for example "Found by Check now, 2 minutes after the edit."
4. Click **Open the task for Globex**. A Jira task opens. Its title starts with "StillTrue:". It is assigned to the deal owner (you) and holds, for each answer: the question, the answer as it was sent and its date, the verdict and the reason, the old and new policy text, and a suggested corrected answer.
5. Go back and click **See the change**. You see the old and new text side by side, with the changed words marked.
6. Open the **Changes** tab. Under **At risk** there is one card, "Encryption Policy changed on {date, time}.", with one line per affected sent answer: customer, question, the answer sent, the reason and the verdict label (**Needs review** or **No longer true**), and the task link. Initech has its own task, because that review is closed but the customer still holds the answer.

The labels mean:
- **Wording only**: the meaning did not change.
- **Needs review**: the change might affect the answer, or the AI is not sure.
- **No longer true**: the new text contradicts the answer.

## 7. Try a harmless edit

Time: about 2 minutes.

1. In Confluence, open **Encryption Policy** again and click **Edit**.
2. Scroll to the heading **Data at rest**. Find "encrypted with AES-256 using keys held in the cloud key management service."
3. Add a comma after "AES-256", so it reads "encrypted with AES-256, using keys held in the cloud key management service." Click **Update**.
4. In Jira, click **Apps**, **StillTrue**, **Changes**, and click **Check now** (or wait a few minutes).
5. Scroll to the section **Checked: wording only**. You see a card "Encryption Policy changed on {date, time}." with the Globex answer about encryption at rest, the label **Wording only**, a reason in plain words (for example, that just punctuation changed), and a **Reopen** button.
6. Click **See the change** to read the diff. Click **Reopen** if you want to override the verdict: the answer moves to **At risk** and a task opens.

Nothing is cleared silently. Every result judged **Wording only** stays on this list with the diff and **Reopen**. If the AI is unsure, it shows the edit under **At risk** as **Needs review**, which is the safe direction.

## 8. Reopen finished work

Time: about 2 minutes. Some sent answers rest on finished Jira work as well as on a policy page.

1. In Jira, open the project **Northwind Security** and the ticket "Pen-test: fix critical finding in auth service" (search for "Pen-test"). Its status is **Done**. Its key depends on your site, for example SEC-20; the steps below call it SEC-20.
2. Change the status from **Done** to **In Progress**.
3. Go to **Apps**, **StillTrue**, **Changes**. The card usually appears within a minute; if not, click **Check now**.
4. Under **At risk** a new card appears for SEC-20. The answers about penetration testing, for Globex and for Initech, show **Needs review** with the reason "SEC-20 was reopened." The follow-up task has no suggested answer, because a reopened ticket gives no new text to rewrite the answer from.
5. On the Globex issue, the pen-test answer in the list now shows **Needs review**.

No AI is used for this check. A ticket that was Done and is not Done now always needs review.

## 9. Draft a questionnaire (optional)

Time: about 1 minute of work and about 2 minutes of waiting. This step uses AI.

1. In the project **Northwind Deals**, create a new issue (type Task). Set the summary to `Contoso – vendor review`. Use the long dash "–" with a space on each side; StillTrue reads the customer name from the text before the dash.
2. Open the new issue. In the **StillTrue** panel you see a paste box.
3. Open the sample questions file `seed/questions.tsv` in the project's code repository (`<repo link>/seed/questions.tsv`). It lists 40 questions. Copy the text of the file, or just the question column.
4. Paste into the box and click **Draft answers**.
5. Wait for "Drafting answers: N of 40". Then the panel shows counts in words, for example "31 supported · 5 policy only · 4 no evidence" (the app's own wording; the numbers will differ).
6. Click **Open full grid**. Each answer has a status:
   - **Supported**: backed by finished Jira work, or by policy text plus finished work.
   - **Policy only**: no finished work found that shows this is in place.
   - **No evidence**: nothing in your policies or tickets answers it. The row names who to ask.
7. Find the multi-factor authentication question ("Do you require multi-factor authentication on all servers and endpoints...?"). It shows **Policy only**: the policy says MFA is on all servers, but the one finished MFA ticket covers the firewall. Hover the source chips to see this.
8. Click **Approve all supported**, then **Export CSV**. StillTrue now records what Contoso was sent, so the next change to a cited page flags Contoso too.

TODO(Main): the outline names `seed/questionnaire.tsv`, but the file in the repo is `seed/questions.tsv` (columns: id, question, origin). Confirm that the paste box accepts it with the header row, or ship a one-column file.

## 10. Proof run

Time: about 1 minute of work and several minutes of waiting. This step uses AI.

TODO(Main): replace "several minutes" with the measured run time from the real proof run on site 1.

1. Click **Apps**, **StillTrue**, then the **Proof run** tab.
2. Click **Run the proof**. You get 2 runs per site per day. A run costs about 65 cents of AI use; the line next to the button shows the real cost of the last run. A third run on the same day shows "You've used today's 2 runs. Try again tomorrow." and makes no AI call.
3. A progress bar shows the run. Wait until it ends. The proof run drafts 40 questions (10 have no answer in the sources) and replays 24 scripted changes on copies of the page text. It never edits your real pages.

How to read the result, from top to bottom:
- Four sentences with counts, such as "Real changes flagged: 17 of 18". Each says how many cases StillTrue got right.
- **Compared with simpler checks**: how two simple rules did on the same 24 changes. "Flag any edit" flags every real change but also every cosmetic edit. "Watch just the cited sentence" misses edits elsewhere on the page.
- Lines for how long it took to flag a real change on this site, the draft time per question, and the cost of this run.
- The receipt: one row per case with **Case**, **Expected**, **Got** and **Result**. Failures are shown, not hidden.

## 11. Ask Rovo (optional)

Time: about 2 minutes. Rovo is Atlassian's AI assistant. A developer site may not have it; if you do not see Rovo, skip this step. StillTrue works without it.

**In Rovo chat**

1. Open Rovo chat (the Rovo button in the top bar of Jira or Confluence).
2. Choose the agent **Can we say…?** from the list of agents. TODO(Main): confirm on a site where the agent is listed and how it is named.
3. Type: `Can we say we encrypt backups?`
4. If you did step 5, the reply starts with "Careful:" and says how many matching sent answers may no longer be true, names the changed page, and lists the customers and what each was sent. It answers from StillTrue's record alone. If nothing matches, it says so and does not guess.
5. You can also ask: `Which sent answers may no longer be true?` or `Is anything we told Globex no longer true?`

**Over MCP (optional)**

MCP is a standard way for other AI tools, such as Claude Code, to call an app's tools.

1. As a site admin, open admin.atlassian.com, pick your site, then **Connected apps**. StillTrue has a row for Jira and one for Confluence. For each one, click **View app details**, find **Expose tools to MCP-compatible apps** under Tools, and click **Enable tools**.
2. The endpoint for the judge copy is `https://mcp.atlassian.com/forge/<app ID>`. The app ID is `<judge app ID>`.
3. Connect your MCP client to that endpoint and sign in when asked. The sign-in page names your site; click **Accept**. For Claude Code: `claude mcp add --transport http stilltrue https://mcp.atlassian.com/forge/<app ID>`.
4. The tools are `promises-at-risk` (optional input: a customer name) and `can-we-say` (input: the claim). Ask: "Is anything we told Globex no longer true?"

TODO(Main): steps 1 to 3 are proven (S5, docs/STATUS.md), but the endpoint reads the Confluence installation's data, which is empty, so step 4 answers "nothing found". Fix that or drop this section before judges see it.

## 12. What is sent to Anthropic

This is the text shown at the bottom of the **Setup** tab, under **AI**:

> When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API to write and check the draft. When a cited page changes, it sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected. It does not send customer names, user names, email addresses or attachments. Anthropic's commercial terms apply.

The line above it says which AI writes the drafts and how much AI the site has used today. The Rovo agent and the MCP tools make no AI call of their own in StillTrue.

## 13. Limits

- **Daily AI limit.** Each site has a daily limit on AI use. When it is used up, the panel says "Today's AI limit for this site is used up. It resets at midnight UTC." and no AI call is made. The sample data, the change watch for reopened tickets and everything you have already drafted still work.
- **Proof run.** 2 runs per site per day.
- **Pages no answer cites are not watched.** On the Changes tab: "StillTrue checks the pages and tickets your answers cite. A contradiction on a page no answer cites is not caught."
- **Page edits are found by the check.** StillTrue checks cited pages every hour, and **Check now** runs the same check at once. A reopened Jira ticket is usually found within minutes, because Jira tells the app (this can take up to 3 minutes, sometimes longer).
- **Answers recorded after the fact.** StillTrue watches them from the day you record them. Edits made between the send date and that day are not compared.
- **Sizes.** Up to 300 questions in one paste, and up to 100 rows at a time when you record answers you already sent.

## 14. Remove sample data and uninstall

Time: about 3 minutes.

1. Click **Apps**, **StillTrue**, **Setup**. Under **Sample data**, click **Remove sample data**. Wait for the bar to finish. This removes the sample space, the two sample projects and their sample records, and clears the Setup choices that pointed at them.
2. If you made the "Contoso – vendor review" issue, it was in the sample deals project and is removed with it.
3. To uninstall, click the Settings (gear) icon in the Jira top bar, then **Apps**, then **Manage apps**. Find **StillTrue**, open its menu and choose **Uninstall**. Confirm.
4. Uninstalling removes the data StillTrue stored on your site.

If a step does not work as written, note the step number and what you saw on screen. The label **Sample data** and the Setup tab's **Index** line are the quickest signs of where things stand.
