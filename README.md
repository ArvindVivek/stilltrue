# StillTrue

**Know when answers you already sent to customers go stale.**

Before a company buys software, the buyer's security team sends a questionnaire, and the seller answers it from its policies. Once those answers are sent, nobody tracks which customer holds which answer. StillTrue fixes that in Jira and Confluence:
- It records which customer was sent each answer, on which date, and which policy page or Jira ticket backs it.
- It covers answers you already sent from a spreadsheet or another tool: paste them with the customer and the date, confirm the suggested sources, and they are watched from then on.
- When a cited policy changes or a finished ticket is reopened, it tells the deal owner which customers were told something that may no longer be true. It opens one Jira task per customer, with a suggested correction.
- It drafts new answers from your Confluence policies and your finished Jira security work. Every claim cites a source.
- It marks answers backed only by a policy, with no finished work behind them, as "Policy only".

You need one Atlassian Cloud site with both Jira and Confluence.

Built for Atlassian Codegeist 2026, in the Apps for Business Teams category.

## For judges

| What | Where |
| --- | --- |
| Install link (judge copy) | [JUDGE_INSTALL_LINK] (filled Dec 12) |
| Demo video | [VIDEO_URL] (filled Dec 19) |
| Judge guide (about 10 minutes) | [docs/judge-guide.md](docs/judge-guide.md) (written Dec 11 to 12) |
| Sample data | Jira → Apps → StillTrue → **Setup** → **Load sample data**. This creates the "Northwind Cloud Security" space, the SEC and DEAL projects, and two customer reviews (Globex, Initech) with answers already sent (8 and 120 days before the day you load it). **Remove sample data** deletes all of it. |
| Proof run | Jira → Apps → StillTrue → **Proof run** → **Run the proof**. It drafts 40 questions and replays 24 scripted changes on your site, then shows every case. 2 runs per site per day. |
| Marketplace | The listed copy is app ID [LISTED_APP_ID] ([MARKETPLACE_LISTING_URL]). The judge copy is app ID [JUDGE_APP_ID]. Both are built from the same commit. |
| What is sent to Anthropic | When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API, to write and check the draft. When a cited page changes, it sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected. It does not send customer names, user names, email addresses or attachments. |
| Limits | A daily sample limit per site. Pages that no answer cites are not watched. Page edits are found by the hourly check; **Check now** runs it at once. |

## Status

- [x] Research, design and build plan (`docs/`), Nov 28
- [ ] Scaffold, manifest and contracts (WP-00), Nov 29
- [ ] Cloud spikes (needs the owner to unlock cloud work), Nov 29 to Dec 1 (demo site provisioned Dec 1)
- [ ] M1: import, draft, check, statuses, review grid, export with the sent-answer record, record answers you already sent, seeder, caps, provider switch, Dec 4
- [ ] Marketplace listing submitted, Dec 5
- [ ] M2: change watch (ticket events, hourly sweep, Check now), meaning check, wording-only list, one task per customer, Dec 9
- [ ] Proof run, Dec 10
- [ ] Rovo agent, Dec 11
- [ ] Fresh-site install from the judge guide, Dec 12 to 13
- [ ] Video, Dec 15 to 19
- [ ] Devpost submission, Dec 20 to 21

## Docs

- [docs/research.md](docs/research.md): the problem, sources, market and rivals
- [docs/design.md](docs/design.md): product, UX and architecture
- [docs/build-plan.md](docs/build-plan.md): the source of truth for the build (dates, work packages, gate)
- [docs/video-script.md](docs/video-script.md): the demo video
- [submission/SUBMISSION.md](submission/SUBMISSION.md): the YouTube and Devpost text
- [docs/privacy.md](docs/privacy.md), [docs/terms.md](docs/terms.md), [docs/support.md](docs/support.md): privacy policy, terms of use and support
- [docs/distribution.md](docs/distribution.md): answers for the Forge Distribution form
- [CLAUDE.md](CLAUDE.md): the operating manual for build sessions

## License

MIT. See [LICENSE](LICENSE). The sample questions include material from MVSP (CC0) and Google VSAQ (Apache-2.0). See `seed/NOTICE`.
