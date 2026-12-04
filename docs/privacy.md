# StillTrue privacy policy

Last updated: December 4, 2026

This policy explains what data StillTrue reads, what it stores and where, what leaves Atlassian, and how data is deleted. StillTrue is an app for Jira and Confluence Cloud. It runs on Atlassian Forge, Atlassian's platform for apps that run inside Atlassian's own cloud.

## Who is responsible

StillTrue is made by Arvind Vivekanandan (the "we" below). Contact: [arvind.vivekk@gmail.com](mailto:arvind.vivekk@gmail.com).

## What StillTrue reads

With the permissions a site admin approves at install, StillTrue reads:
- Confluence page text and page versions in the policy spaces you choose, to find the policy sections an answer can cite and to see what changed.
- Jira tickets in the security project you choose (title, status, description), to find finished work that backs an answer.
- Jira user names and account ids, to show who to ask about a topic and who owns a deal.
- The questionnaires and sent answers you paste or upload.

It writes to your site only to create follow-up Jira tasks and, when you press Load sample data, to create the sample space, projects, pages and tickets. Remove sample data deletes the sample content.

## What StillTrue stores, and where

StillTrue stores its records in Forge SQL and Forge storage. Both are hosted by Atlassian, inside Atlassian's cloud, as part of the Forge platform. StillTrue has no server or database of its own, and we cannot browse your records.

The records are:
- Reviews and sent answers: the customer name you enter, the send date, the questions, the answer text, its claims, and the pages and tickets each answer cites.
- Copies of the policy sections and tickets StillTrue indexed, so it can compare old and new text.
- Who approved each answer and who reopened a Wording only result, by Atlassian account id.
- Detected changes, their verdicts, and links to the follow-up tasks.
- Setup choices: the policy spaces, the security and deals projects, and the people to ask (their account id only; StillTrue asks Jira for their names each time Setup opens).
- Draft jobs (who started each one, by account id), proof run results, and daily AI usage counts.

## What leaves Atlassian

The one outside service StillTrue uses is Anthropic's Claude API (`api.anthropic.com`). Nothing else leaves Atlassian's cloud.

- When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets, to write and check the draft.
- When you record answers you already sent, StillTrue sends each question and answer with candidate sections, to suggest which sources back it.
- When a cited page or ticket changes, StillTrue sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected and to suggest a corrected answer for the follow-up task.
- The proof run sends the sample questions and sample policy text in the same way.

StillTrue does not send customer names, user names, email addresses or attachments. Anthropic's commercial terms apply to this data: see [anthropic.com/legal](https://www.anthropic.com/legal). If the AI is unavailable or the daily limit is reached, StillTrue marks each change Needs review for a person to check, rather than judging it.

## What we do not do

- We do not sell your data or use it for advertising.
- We do not share your data with anyone except Anthropic, as described above.
- StillTrue's logs stay in Atlassian's developer console. They record errors, record ids and AI usage counts, not the text of your questions, answers or pages.

## How long data is kept, and how it is deleted

- Records stay while StillTrue is installed. You can remove the sample data at any time with Remove sample data.
- When a site admin uninstalls StillTrue, all of its stored data (every record listed above) is deleted by Atlassian under Forge's data rules. Atlassian keeps uninstalled app data for a short recovery window (28 days in the [Forge storage documentation](https://developer.atlassian.com/platform/forge/runtime-reference/storage-api/)) and then deletes it.
- Once a week StillTrue tells Atlassian which account ids it holds, as Atlassian requires. When Atlassian says an account was closed, StillTrue removes that id: it is blanked on approvals, reopens and jobs, and the person is taken off the people to ask. The answers themselves stay.
- Jira tasks StillTrue created are ordinary Jira issues and stay on your site until you delete them.
- Data that Anthropic receives is kept according to Anthropic's commercial terms.

## Your choices

- Choose which Confluence spaces and Jira project StillTrue reads, on the Setup page.
- Do not press Draft if you do not want questions sent for drafting. Change checks run only for answers that were exported or recorded as sent.
- Uninstall StillTrue to delete its stored data.
- Write to us with any question or data request at [arvind.vivekk@gmail.com](mailto:arvind.vivekk@gmail.com).

## Changes to this policy

If we change this policy, we update the date at the top. A change that sends new kinds of data outside Atlassian will be shown on the Setup page and in the Marketplace listing before it takes effect.
