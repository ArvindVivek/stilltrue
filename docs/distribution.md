# StillTrue: Distribution form answers

Answers for the Forge developer console, **Distribution** page, field by field. This page is for the owner, who fills in the form; nothing here changes a setting.

## Which app, and which choice

- **App:** the judge copy, app id `09773ccf-3457-40e0-9e3e-f666e2c939b7` (`app-ids.json`). An app submitted for a Marketplace listing "can't be shared via installation link" ([Forge: distribute your apps](https://developer.atlassian.com/platform/forge/distribute-your-apps/); also "Once you've listed an app on the Marketplace, you won't be able to distribute the app via the developer console", [Listing Forge apps](https://developer.atlassian.com/platform/marketplace/listing-forge-apps/)). The cut-off is submission, not approval, so a share link for the listed app stops at submission, and the listed app (`6de59dff-17db-46b0-be43-3362d54de74e`) goes through the Marketplace listing instead (`listing/listing.md`), with the same privacy, terms and support URLs.
- **Distribution controls:** choose **Sharing** (recommended). It makes an install link that any site admin can use, which is what judges need. The other choice, Not sharing, keeps the app on our own sites.
- **Done for the judge copy (2026-12-04):** production deployed (version 2.0.0, with the encrypted `ANTHROPIC_API_KEY` and `LLM_PROVIDER=claude`), Distribution saved as **Sharing with anyone** with the fields below and personal data **Yes**, and a Jira + Confluence install link made. Judges get that judge-copy link (URL contains `09773ccf-...`), never the listed app's link. Both links are kept only in the private planning repo, `codegeist-2026/docs/install-links/stilltrue.txt`, each labeled with its app id; neither goes into this public repo.
- **Before saving:**
  1. The app must be deployed to production (`forge.sh <repo> deploy --environment production`, after `node scripts/set-app-id.mjs judge`).
  2. The repository must be public. The console checks that the privacy and terms URLs answer 200 OK, and a private GitHub repo answers 404 to anyone signed out.

## Field by field

| Field | Answer |
| --- | --- |
| App name | `StillTrue` |
| App description | `Know when answers you already sent to customers go stale. StillTrue records which customer was sent each security questionnaire answer, and when a cited Confluence policy or Jira ticket changes, it tells the deal owner which customers to update.` |
| Vendor name | `Arvind Vivekanandan` |
| Privacy policy URL | `https://github.com/ArvindVivek/stilltrue/blob/main/docs/privacy.md` |
| Terms of service URL | `https://github.com/ArvindVivek/stilltrue/blob/main/docs/terms.md` |
| Customer support contact | `arvind.vivekk@gmail.com` (support page: `https://github.com/ArvindVivek/stilltrue/blob/main/docs/support.md`) |
| Does your app store personal data? | **Yes** (see below) |

## The personal data question

The form's note says to answer Yes when an app stores personal data tied to user references such as an Atlassian account id. StillTrue stores:
- the account id of each person named under Setup, "Who to ask" (names are fetched from Jira on each load, never stored);
- the account id of who approved each answer and who reopened a Wording only result;
- the account id of the person who started each job (the kit stores it so only that person can read the job).

All of it stays in Forge storage, inside Atlassian's cloud, and is deleted with the rest of the app's data on uninstall. It sends no user names, account ids or email addresses to Anthropic.

Yes is the honest answer. StillTrue uses the personal data reporting API: the weekly scheduled trigger `privacy-report` (scope `report:personal-data`, kit C20) reports these ids and erases closed accounts (`src/privacy/adapter.ts`).

## What leaves Atlassian (for any data or egress question)

Only the AI calls: `api.anthropic.com` (Anthropic's Claude API), declared in `manifest.yml` under `permissions.external.fetch.backend`, with `inScopeEUD: true` because questions, answers and policy text are end-user data. What is sent and when is in [privacy.md](privacy.md), "What leaves Atlassian".

## Pages in this repository

- Privacy policy: [docs/privacy.md](privacy.md)
- Terms of use: [docs/terms.md](terms.md)
- Support: [docs/support.md](support.md)
- License: [LICENSE](../LICENSE) (MIT)
