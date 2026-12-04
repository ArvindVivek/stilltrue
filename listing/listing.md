# StillTrue: Marketplace listing copy

Every field of the Atlassian Marketplace listing, ready to paste. Two versions of the highlights exist: the Dec 5 build (M1, change watch switched off) and the Dec 13 update (M2, change watch on). Values the owner must supply are marked `TODO(owner)`.

## Basics

- **App name (registered):** StillTrue
- **Listing title:** StillTrue: Security Questionnaire Answers for Jira & Confluence
- **Tagline (130 characters or fewer):** Know when answers you already sent to customers go stale.  (57 characters)

The paste-ready version of every field, checked against the shots and the current manifest's 16 scopes, is `paste.md`.
- **Pricing:** Free
- **Works with:** Jira and Confluence (Cloud)
- **Categories:** Security and compliance, Project management (pick the closest two offered)
- **Support email:** arvind.vivekk@gmail.com
- **Privacy policy URL:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md
- **Support page URL:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md
- **Terms of use URL:** https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md
- **Documentation and source:** https://github.com/ArvindVivek/stilltrue (`docs/privacy.md`, `docs/terms.md` and `docs/support.md` are the policy, terms and support pages; the URLs answer only once the repo is public)

## Summary

### Dec 5 submission (M1 build)

StillTrue remembers which customer was sent each security questionnaire answer, including answers you sent before with any other tool. For every answer it shows whether finished Jira work backs it or a policy page alone does, and it says "No evidence" when it cannot find a source. It also drafts new answers from your Confluence policies and finished Jira work, for a person to review.

### Dec 13 update (M2 build)

StillTrue remembers which customer was sent each security questionnaire answer, including answers you sent before from any tool, and warns the deal owner when a Confluence policy or Jira ticket behind it changes. It also drafts new answers from your policies and finished Jira work.

## Highlights

Each highlight has a captioned screenshot. Screenshot files come from WP-20 (`listing/shots/`); captions for all 8 screens are in `captions.md`.

### Dec 5 highlights (M1)

1. **Know what you told each customer.**
   Caption: "Each customer's sent answers are recorded on their review issue, including answers you already sent from another tool."
   Screenshot: panel with sent answers (`01-panel-sent`).
2. **Policy is not proof.**
   Caption: "Each answer shows whether finished Jira work backs it, or whether it rests on a policy page alone."
   Screenshot: sent answers grid (`07-grid`).
3. **It does not guess.**
   Caption: "When StillTrue finds no source, the row says No evidence and names the person to ask."
   Screenshot: grid with a No evidence row (`07-grid`, second crop).

### Dec 13 highlights (M2)

1. **Know who you told.**
   Caption: "When a cited policy changes, StillTrue lists the customers who were sent the old answer and opens a task for each."
   Screenshot: panel with the at-risk alert (`02-panel-at-risk`).
2. **Policy is not proof.**
   Caption: "Each answer shows whether finished Jira work backs it, or a policy page alone."
   Screenshot: sent answers grid (`07-grid`).
3. **Nothing cleared silently.**
   Caption: "Edits judged as wording only stay listed with the diff and a Reopen button."
   Screenshot: Changes tab, wording only (`05-checked-wording`).

## More details

### The honest claim

StillTrue keeps a record of the answers you sent to each customer. When a Confluence page or Jira ticket behind one of those answers changes, it tells you which customers were told something that may no longer be true. It does not decide that an answer is true. It shows the sources, marks each answer Supported, Policy only or No evidence, and leaves the decision to a person.

Terms used in the app:
- **Sent answer:** an answer you gave a customer in a security questionnaire, saved with the customer name, the send date and the pages and tickets it came from.
- **Supported:** finished (Done) Jira work backs the answer.
- **Policy only:** the answer rests on a Confluence policy page with no finished work behind it.
- **No evidence:** StillTrue found no source, so it does not write a claim.
- **Wording only:** a change that looks like a typo or rephrasing. It stays listed with a Reopen button.
- **Needs review:** a change a person must read.
- **No longer true:** the new text contradicts the answer you sent.

### How drafting works

1. Load a questionnaire (paste from a spreadsheet or upload a CSV).
2. For each question, StillTrue finds up to 6 matching policy sections and Jira tickets.
3. Claude, Anthropic's AI model, writes a draft from those sources and checks every claim against them. Claims without a source are dropped.
4. A person reviews the draft, confirms or edits it, and exports it. Exporting saves the sent answer record for that customer.

You can also record answers you already sent with another tool. StillTrue proposes sources, and a person confirms each one before anything is saved.

### How the change watch works (Dec 13 update)

StillTrue checks the Confluence pages and Jira tickets that sent answers cite every hour, and at once when you press Check now. A reopened Jira ticket is usually noticed within minutes. It compares the old and new text, judges whether the answer may be affected, and lists the customers who were sent it. It opens one Jira task per affected customer. Changes judged as wording only are never cleared silently: they stay in the list with the diff and a Reopen button. If the AI check fails, the change is marked Needs review.

### Stated limits

- StillTrue watches the pages and tickets an answer cites, and no others. A page that supports an answer but is not cited is not watched.
- It watches from the day you record an answer. Edits made between the send date and that day are not compared.
- A draft is a starting point for a person to review, not a final answer.

### What is sent to Anthropic

When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API to write and check the draft. When a cited page changes (Dec 13 update), it sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected. It does not send customer names, user names, email addresses or attachments. Anthropic's commercial terms apply. If the AI is unavailable or the daily limit is reached, StillTrue marks each change Needs review instead of judging it.

### Sample data

A "Load sample data" button creates a sample Confluence space and Jira projects, labeled "Sample data", so you can try StillTrue without your own policies. "Remove sample data" deletes them.

## Privacy & Security tab

### Permissions (scopes) and why each is needed

This table predates three scopes (`read:space:confluence`, `write:page:confluence`, `report:personal-data`). Paste from the full 16-scope table in `paste.md`.

| Scope | Reason |
| --- | --- |
| `read:confluence-content.all` | Reads policy page text so answers can cite it. |
| `read:confluence-content.summary` | Lists page titles and links for the source picker. |
| `read:confluence-space.summary` | Lists spaces so an admin can choose which policy spaces to use. |
| `search:confluence` | Finds policy pages that match a question. |
| `read:page:confluence` | Reads page text and version history to see what changed in a cited page. |
| `write:confluence-content` | Used by Load sample data to create the sample policy pages. |
| `write:confluence-space` | Used by Load sample data to create the sample policy space. |
| `delete:page:confluence` | Used by Remove sample data to delete the sample policy pages. |
| `read:jira-work` | Reads Jira tickets so finished work can back an answer. |
| `write:jira-work` | Creates the follow-up task for each affected customer and the sample tickets. |
| `manage:jira-configuration` | Used by Load sample data to create the two sample Jira projects. |
| `read:jira-user` | Shows who owns a ticket so a No evidence row can name the person to ask. |
| `storage:app` | Saves StillTrue's records and counters in Atlassian's app storage. |

### Remote host

- **Host:** `api.anthropic.com` (Anthropic's Claude API).
- **Purpose:** to write and check drafts, and (Dec 13 update) to judge whether a changed page affects a sent answer.
- **Exactly what is sent:** each question, and the text of up to 6 matching policy sections and Jira tickets. After a cited page changes: the answer you sent, its claims, and the old and new text of the changed sections.
- **Not sent:** customer names, user names, email addresses, attachments.
- **Terms:** Anthropic's commercial terms apply.
- **When AI is unavailable:** each change is marked Needs review for a person to check; nothing is cleared without the AI or a person.

### Data storage and residency

StillTrue stores its records (sent answers, sources, changes, tasks) in Forge SQL and Forge storage, which Atlassian hosts in your Atlassian site's region. StillTrue does not run its own database or server. Logs record that an AI call happened and its size, not the text of the call.

### Data sharing

No data is sold. The one outside call is the one to Anthropic described above.

### Retention

Records stay until the app is uninstalled. Atlassian then deletes everything the app stored, after a short recovery window. "Remove sample data" deletes sample content at any time. For data held by Anthropic, Anthropic's commercial terms apply.

### Contact

- Privacy policy: https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md
- Support: https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md, arvind.vivekk@gmail.com

## Links

- Privacy policy: https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md
- Terms of use: https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md
- Support page: https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md
- Support email: arvind.vivekk@gmail.com
- Source repository: https://github.com/ArvindVivek/stilltrue
