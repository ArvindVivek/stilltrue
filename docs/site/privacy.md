# StillTrue privacy policy

Last updated: December 2026

This policy explains what data StillTrue handles, where it goes, and how long it is kept. StillTrue is an app for Jira and Confluence Cloud. It runs on Atlassian Forge, Atlassian's app platform.

## Who is responsible

StillTrue is built by its developer (the "we" below). Contact: TODO(owner): support email address.

## What StillTrue reads

With the permissions you approve at install, StillTrue reads:
- Confluence page text and page version history, to find the policy sections an answer can cite and to see what changed.
- Jira tickets (title, status, description), to find finished work that backs an answer.
- Jira user display names, to show who owns a ticket.
- The questionnaire you paste or upload.

It writes to your site to create follow-up Jira tasks and (when you press Load sample data) to create sample pages and projects. Remove sample data deletes them.

The full list of permissions and the reason for each is in the Marketplace listing, on the Privacy & Security tab.

## What StillTrue stores

StillTrue stores its records in Forge SQL and Forge storage. Atlassian hosts these in your Atlassian site's region. The records are:
- Sent answers: the customer name you enter, the send date, the answer text and the pages and tickets it cites.
- Copies of the text sections StillTrue indexed, so it can compare old and new wording.
- Detected changes, follow-up task links, and counters used for daily limits.
- Settings an admin chooses on the Setup page.

StillTrue does not run its own server or database. We cannot browse your records.

## What is sent to Anthropic

StillTrue calls Anthropic's Claude API (`api.anthropic.com`) to write and check drafts and to judge changes. This is the one outside service StillTrue uses.

When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API to write and check the draft.

When a cited page changes, StillTrue sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected.

StillTrue does not send customer names, user names, email addresses or attachments.

Anthropic's commercial terms apply to this data. Read them at anthropic.com.

A Jira admin can switch drafting to Atlassian's built-in AI, or turn AI off, on the Setup page. With AI off, StillTrue marks every change Needs review instead of judging it.

## What we do not do

- We do not sell your data.
- We do not use your data for advertising.
- We do not share your data with anyone except Anthropic, as described above.
- We do not write the text of your questions, answers or pages to our logs. Logs record that an AI call happened and how large it was.

## How long data is kept

Records stay until you uninstall StillTrue. When you uninstall, Forge deletes the app's storage. Remove sample data deletes sample content at any time. Data that Anthropic receives is kept according to Anthropic's commercial terms.

## Your choices

- Switch AI off or change the AI provider on the Setup page (Jira admins).
- Uninstall the app to delete its stored data.
- Ask us a question or request help with your data at the email below.

## Changes to this policy

If we change this policy, we update the date at the top. A change that sends new kinds of data to Anthropic will be shown on the Setup page and in the Marketplace listing before it takes effect.

## Contact

TODO(owner): support email address
