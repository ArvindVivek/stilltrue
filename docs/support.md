# StillTrue support

StillTrue is a free app for Jira and Confluence Cloud. This page tells you how to get help.

## Contact

- Email: [arvind.vivekk@gmail.com](mailto:arvind.vivekk@gmail.com)
- Bugs and requests: [github.com/ArvindVivek/stilltrue/issues](https://github.com/ArvindVivek/stilltrue/issues)

Please include your site name (for example `yourcompany.atlassian.net`), what you did, what you expected and what happened. Do not include customer names or questionnaire answers in a message. A screenshot of the problem is enough.

We aim to reply within a few business days.

## Getting started

1. Install StillTrue from the Atlassian Marketplace.
2. Open StillTrue from the Jira apps menu and go to Setup. A Jira admin chooses which Confluence spaces hold your policies.
3. To try it with example content, press Load sample data. Everything it creates is labeled "Sample data". Press Remove sample data to delete it.
4. Load a questionnaire by pasting from a spreadsheet or uploading a CSV, review the draft, and export it. Exporting saves the sent answer record for that customer.
5. To record answers you already sent with another tool, use Record answers you already sent. You confirm each source before anything is saved.

## Common questions

**What do Supported, Policy only and No evidence mean?**
Supported: finished (Done) Jira work backs the answer. Policy only: the answer rests on a Confluence policy page with no finished work behind it. No evidence: StillTrue found no source, so it does not write a claim. The row names a person to ask.

**What do Wording only, Needs review and No longer true mean?**
They are the verdicts on a change. Wording only: the change looks like a typo or rephrasing. It stays listed with a Reopen button. Needs review: a person must read it. No longer true: the new text contradicts the answer you sent.

**How soon does StillTrue notice a change?**
A reopened or edited Jira ticket is usually noticed within minutes. A Confluence page edit is found by the hourly check, or right away when you press Check now on the Changes tab.

**Does it watch edits made before I recorded an answer?**
No. StillTrue watches from the day you record an answer. Edits made between the send date and that day are not compared.

**Does it watch every page that supports an answer?**
It watches the pages and tickets the answer cites. A supporting page that is not cited is not watched.

**What is sent outside Atlassian?**
Questions and matching policy and ticket text go to Anthropic's Claude API to write and check drafts and to judge changes. Customer names, user names, email addresses and attachments are not sent. See the [privacy policy](privacy.md). If the AI is unavailable, each change is marked Needs review for a person to check.

**Can StillTrue tell me an answer is true?**
No. It shows the sources and flags changes. A person decides whether an answer still holds.

**An AI step failed. What happens?**
The change is marked Needs review. StillTrue never clears a change when the AI check fails.

**How do I remove my data?**
Uninstall StillTrue. Atlassian then deletes everything StillTrue stored (after a short recovery window). Remove sample data deletes the sample content at any time. See the [privacy policy](privacy.md).

## More

- [Privacy policy](privacy.md)
- [Terms of use](terms.md)
- [StillTrue on GitHub](../README.md)
