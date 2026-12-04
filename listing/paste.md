# StillTrue: paste-ready Marketplace listing

One block per Marketplace field, in form order. Each block is the exact text to paste; the character count and limit follow it. Background and the longer drafts are in `listing.md`. Stop before Submit: submitting publishes the listing, and the owner gives that go.

## App details

**Name:** StillTrue

**Listing title:**

```
StillTrue: Security Questionnaire Answers for Jira & Confluence
```

**Tagline** (57 of 130):

```
Know when answers you already sent to customers go stale.
```

**Summary** (shown on the app card; 200 characters, kept under 220):

```
StillTrue remembers which customer was sent each security questionnaire answer and the policy and Jira work behind it. When a source changes, it tells you who was told something that may now be wrong.
```

**Category:** Security (closest offered). Second, if allowed: Project management.

**Pricing:** Free. **Hosting:** Cloud, built on Forge. **Products:** Jira, Confluence.

**Release summary** (80 or fewer):

```
First release: sent answer records, evidence status, AI drafts and change watch.
```

## Highlights

Each highlight is backed by a shot that shows exactly what its text says. Full shots are 1840x900; cropped shots are 580x330. All shots use sample data. Limits: title 50, summary 220, caption 220; every block below is within them (longest: summary 2, 173 characters).

### Highlight 1

- **Title:**
  ```
  Know what you told each customer
  ```
- **Summary:**
  ```
  Every answer you send is saved on the customer's review issue with the send date and the Confluence policy and finished Jira work behind it.
  ```
- **Screenshot:** `shots/01-panel-sent-light.png`; cropped: `shots/01-panel-sent-light-580.png`
- **Caption:**
  ```
  Globex's review issue: each answer sent on Nov 26, its policy and finished work, and that StillTrue is watching it.
  ```
- **Proof in the shot:** "Sent to Globex on Nov 26, 2026: 11 answers", a "Policy:" and a "Done work:" source under each answer, and a "Watched" label on each row. The crop shows the same heading and the first three rows whole.

### Highlight 2

- **Title:**
  ```
  Policy is not proof
  ```
- **Summary:**
  ```
  Each answer is marked Supported when finished Jira work backs it, or Policy only when it rests on a policy page alone. You approve and export only what you can stand behind.
  ```
- **Screenshot:** `shots/07-grid-light.png`; cropped: `shots/07-grid-light-580.png`
- **Caption:**
  ```
  Umbrella Corp, a sample customer, has 10 answers: 6 supported, 2 policy only, 2 with no evidence. Each row lists its sources.
  ```
- **Proof in the shot:** the count line "10 answers: 6 supported · 2 policy only · 2 no evidence", the three status labels with their meanings, Export CSV, Approve, and the row 1 sources. The crop shows three whole rows side by side: No evidence, Supported and Policy only.

### Highlight 3

- **Title:**
  ```
  It does not guess
  ```
- **Summary:**
  ```
  When StillTrue finds no source for an answer, it writes no claim. The row says No evidence and names the person to ask, chosen by your admin in Setup.
  ```
- **Screenshot:** `shots/07-grid-no-evidence-light.png`; cropped: `shots/07-grid-no-evidence-light-580.png`
- **Caption:**
  ```
  In the sample data, the SOC 2 question has no source, so the answer is "No evidence found. Ask Arvind Vivekanandan."
  ```
- **Proof in the shot:** row 3 (SOC 2) with the answer "No evidence found. Ask Arvind Vivekanandan." and the No evidence status; row 2 above it is Supported for contrast.

### Extra screenshot (optional)

- `shots/08-proof-run-light.png`; cropped: `shots/08-proof-run-light-580.png`
- **Caption:**
  ```
  A proof run on sample data: how many claims were backed, how the simpler checks did, the time taken and the cost.
  ```

## More details (1000 or fewer)

```
StillTrue keeps a record of the security questionnaire answers you sent to each customer, with the send date and the Confluence pages and Jira tickets each answer came from. When one of those pages or tickets changes, it lists the customers who were sent the old answer and opens a Jira task for each.

It never decides that an answer is true. Each answer is marked Supported (finished Jira work backs it), Policy only (a policy page alone) or No evidence (no source, so no claim is written). A person reviews every draft and every change. Edits that look like wording only stay listed with a Reopen button.

Drafting: paste or upload a questionnaire. For each question, Claude, Anthropic's AI model, writes a draft from up to 6 matching policy sections and tickets, and drops any claim without a source.

StillTrue watches only the pages and tickets an answer cites, from the day you record it.

Load sample data to try it without your own policies; Remove sample data deletes it.
```

## Privacy and security

**Does the app store data outside Atlassian?** No. Records (sent answers, sources, changes, tasks) are kept in Forge SQL and Forge storage, hosted by Atlassian in your site's region. StillTrue runs no server or database of its own.

**Does the app send data outside Atlassian?** Yes, to one host: `api.anthropic.com` (Anthropic's Claude API).
- **What is sent:** each question and the text of up to 6 matching policy sections and Jira tickets, to write and check a draft. When a cited page changes: the answer you sent, its claims, and the old and new text of the changed sections.
- **Not sent:** customer names, user names, email addresses, attachments.
- **Terms:** Anthropic's commercial terms apply.
- **If the AI is unavailable:** each change is marked Needs review for a person; nothing is cleared without the AI or a person.

**Does the app process personal data?** No (the form says to choose No when an app stores only account ids). StillTrue stores Atlassian account ids only: who approved an answer, who reopened a change, who started a draft, and the people to ask chosen in Setup. Names are not stored; they are read from Jira when shown. Once a week StillTrue reports the account ids it holds to Atlassian (the `report:personal-data` scope) and removes any that Atlassian says were closed.

**Is data shared or sold?** No data is sold. The one outside call is the Anthropic call above.

**Logging:** logs record that an AI call happened and its size, never the text sent.

**Retention:** records stay until the app is uninstalled; Atlassian then deletes all app data after a short recovery window. Remove sample data deletes sample content at any time.

**Contact:** arvind.vivekk@gmail.com. Privacy policy: https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md

### Scopes and why each is needed

| Scope | Why |
| --- | --- |
| `read:confluence-content.all` | Reads policy page text so answers can cite it. |
| `read:confluence-content.summary` | Lists page titles and links for the source picker. |
| `read:confluence-space.summary` | Lists spaces so an admin can choose the policy spaces. |
| `search:confluence` | Finds policy pages that match a question. |
| `read:page:confluence` | Reads page text and version history to see what changed in a cited page. |
| `read:space:confluence` | Looks up the chosen policy spaces. |
| `write:page:confluence` | Load sample data only: creates the sample policy pages. |
| `write:confluence-content` | Load sample data only: creates the sample policy pages. |
| `write:confluence-space` | Load sample data only: creates the sample policy space. |
| `delete:page:confluence` | Remove sample data only: deletes the sample policy pages. |
| `read:jira-work` | Reads Jira tickets so finished work can back an answer. |
| `write:jira-work` | Opens a follow-up task for each affected customer, and creates the sample tickets. |
| `manage:jira-configuration` | Load sample data only: creates the two sample Jira projects. |
| `read:jira-user` | Finds people for Setup's "Who to ask" and shows their names on No evidence rows. |
| `storage:app` | Saves StillTrue's records in Atlassian's app storage. |
| `report:personal-data` | Lets Atlassian report closed accounts so StillTrue can drop their account ids. |

## Links

- **Privacy policy:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md
- **Terms of use:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md
- **Support page:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md
- **Support email:** arvind.vivekk@gmail.com
- **Source:** https://github.com/ArvindVivek/stilltrue

## Images

- **Logo (144x144):** `logo-144.png`
- **Banner (1120x548):** `banner-1120x548.png`
