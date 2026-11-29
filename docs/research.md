# StillTrue: research

Planning research for StillTrue (Codegeist 2026, Apps for Business Teams, Marketplace bonus). Written 2026-11-28.

**Labels used on every claim**
- **VERIFIED**: we read the primary source (or the rival's own README or listing) and the quote or number is from it.
- **SNIPPET**: we saw the quote in a search snippet but did not read the full source.
- **VENDOR**: verified, but the source is a vendor selling a product in this space. Treat its numbers as marketing.
- **INFERRED**: our own reasoning or estimate. Not a fact.

Most of the problem sources were first collected in the planning repo (`codegeist-2026/docs/entries/attest.md`, `research/enhance-attest.md`, `research/review-attest.md`, `research/competitor-deep-dive.md`, `research/market-size.md`). This pass, on 2026-11-28, re-checked the rivals and searched the Marketplace again.

---

## (a) The problem

### The short version
1. Before a company buys software, its security team sends the seller a questionnaire, often with 50 to 200+ questions. The deal cannot close until it comes back.
2. Answers are drafted from security policies. They are often copied from an answer library, and that library is re-checked on a calendar, usually once a year.
3. Once an answer is sent, nobody keeps track of which customer holds it. When a policy changes or a fix is undone, no one can say which customers were told the old thing.
4. Some contracts require the seller to tell the customer about a material security change within a set time, so not knowing who was told is a real gap.
5. Policy text is also not proof. An answer can match the policy and still be false, because the work never happened.

### Real cases and sources

| # | Claim | Source | Date read | Label |
| --- | --- | --- | --- | --- |
| P1 | Of 303 SaaS sales reps surveyed, "45%" had a deal pushed because they could not answer a security review in time, and "34%" lost a deal for that reason or for not meeting the buyer's security expectations | Whistic, *State of Vendor Security Report 2022*, p. 6 ([PDF](https://lp.whistic.com/hubfs/Marketing%20Collateral/The%20State%20of%20Vendor%20Security%20Report%202022.pdf)) | 2026-11-27 | VENDOR (survey) |
| P2 | Questionnaires "can add up to a week" to the sales cycle; each clarification request "adds 4.1 days" | Same report, p. 3 (buyer-side survey of 315 InfoSec staff) | 2026-11-27 | VENDOR |
| P3 | "The average questionnaire consisted of 50 questions and each questionnaire would take on average 2-4 hours to complete", about 40 a month | [Conveyor: Lucid case study](https://www.conveyor.com/customers/lucid) | 2026-11-27 | VENDOR |
| P4 | "Every review triggered the same manual cycle: a Jira ticket, an NDA negotiation, and long email threads" (security reviews already live in Jira) | [Conveyor: Carta case study](https://www.conveyor.com/customers/carta-2) | 2026-11-27 | VENDOR |
| P5 | "Answers will be reviewed for accuracy on at least an annual basis" (the answer library is checked on a calendar, not when the source changes) | [GitLab AnswerBase Quality Guide](https://handbook.gitlab.com/handbook/security/security-assurance/field-security/answerbase_quality_guide/) | 2026-11-27 | VERIFIED |
| P6 | "If Supplier makes any material modifications to its information security plan that will affect the security of Institutional Information and IT Resources, Supplier must notify UC within seventy-two (72) calendar hours and identify the changes" (University of California Appendix DS, Article 4) | [UCLA Health copy of UC Appendix DS (Aug 2021)](https://www.uclahealth.org/sites/default/files/documents/0c/appendix-data-security-082021-1.pdf), read in full 2026-11-28; the [UC Berkeley Library copy](https://www.lib.berkeley.edu/sites/default/files/staff/las/appendix-data-security.pdf) returned HTTP 503 | 2026-11-28 | VERIFIED (primary PDF) |
| P7 | "Vendor shall notify Company in advance, where practicable, of material changes to architecture, hosting, major subprocessor dependencies, identity architecture, or service delivery models that may materially affect security, privacy, resilience, or compliance" (clause 6.5; clause 3.4 also asks for a review after any material change) | [VEIC Appendix B](https://www.veic.org/uploads/documents/RFPs/Appendix-B-VEIC-Vendor-Information-Security-Requirements.pdf), read in full 2026-11-28 | 2026-11-28 | VERIFIED (primary PDF) |
| P8 | *Travelers v. International Control Services* (2022): an insurer asked a court to void a cyber policy from the start after the application said MFA protected servers and endpoints when it protected only the firewall | [Insurance Journal, 2022-07-12](https://www.insurancejournal.com/news/national/2022/07/12/675516.htm); [Lockton](https://global.lockton.com/us/en/news-insights/travelers-v-ics-underscores-need-to-respond-carefully-to-cyber-insurance) | 2026-11-27 | VERIFIED (secondary; 4 secondary sources agree; court order not read) |
| P9 | Forge trigger events "may take up to 3 minutes" and are "delivered asynchronously rather than in real time" | [Forge trigger module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/) | 2026-11-27 | VERIFIED |
| P10 | Delayed Jira events at peak hours: ECO-1848 was "In Progress" with 319 votes | [ECO-1848](https://jira.atlassian.com/browse/ECO-1848) | 2026-11-26 | VERIFIED |
| P11 | Source freshness for Rovo answers is an open Atlassian request: ROVO-730 is "Gathering Interest" with 2 votes | [ROVO-730](https://jira.atlassian.com/browse/ROVO-730) | 2026-11-27 | VERIFIED |
| P12 | Prompt injection through Atlassian content is a real attack path | [CSA Labs research note on Rovo prompt injection](https://labs.cloudsecurityalliance.org/research/csa-research-note-atlassian-rovo-prompt-injection-data-exfil/) | 2026-11-27 | VERIFIED |
| P13 | 54% of vendors get 11 or more questionnaires a month; more than half spend 20+ hours a week on them | Whistic 2023, as cited by a rival README | n/a | NOT VERIFIED; do not use |
| P14 | "close to 1,000 questionnaires a year" at one company | UpGuard blog | n/a | NOT VERIFIED; do not use |

### What the evidence does and does not show
- **Shown:** security reviews slow deals (P1, P2, P3), they already run through Jira (P4), answer libraries are re-checked on a calendar (P5), some contracts set a notice clock for material changes (P6, P7), and an answer that matches the policy can still be false (P8).
- **What we do not have:** no public case of harm from a stale sent answer, and no speed number that is not a vendor's own. Never imply either on screen, in the listing or on Devpost.
- **Not shown:** we found no public case where an answer that was true when sent later went stale and caused harm. Every speed number is from a vendor. Say this plainly if a judge asks. (INFERRED: such cases would rarely be public, because they surface as private contract disputes.)
- **Our word, not theirs:** the industry does not say "promise". The product says "sent answer".
- **Dropped figures:** "16 h vs 2.4 h", "Ponemon 72%", Conveyor's "52% of deals delayed" and Vanta's "6.5 hours a week" had no readable primary source. Also dropped: the $120k figure and DOJ False Claims Act cases (from the review: they distract from the sales story).

### Why the gap is real (INFERRED from P5 + P6 + P9)
A policy that changes in February can sit behind a wrong answer until the next yearly review. If the customer's contract has a 72-hour notice clause, the seller is late from the first day and does not know it. Forge events plus an hourly sweep cut that from "up to 12 months" to "within minutes". We never claim seconds (P9, P10).

---

## (b) Market

| Point | Number | Source | Label |
| --- | --- | --- | --- |
| US SaaS companies | 9,100 to 30,800 | market-size.md, several estimates | ESTIMATE (sourced ranges) |
| SaaS companies worldwide | 17,000 to 80,000 | market-size.md | ESTIMATE |
| Vanta customers (a proxy for companies that answer security reviews) | 16,000+ | Vanta site, via market-size.md | VENDOR |
| RFP software market | $215M to $3.55B (very wide; estimates disagree) | analyst reports, via market-size.md | ESTIMATE |
| AI RFP software | $0.9B to $1.1B | analyst reports, via market-size.md | ESTIMATE |
| Loopio median buyer spend | about $22.8k to $24.3k a year | Vendr data, via market-size.md | VERIFIED (third party) |
| Conveyor entry price | from $9,600 a year | Conveyor pricing, via market-size.md | VENDOR |
| Questionnaire Drafter (the Marketplace rival) price | $200 a year for 10 users, $500 for 25, $2,000 for 100 | competitor-deep-dive.md | VERIFIED |
| Atlassian customers | 300,000+ | Atlassian | VERIFIED |
| SaaS companies that run Jira | about 30% to 45% | market-size.md | INFERRED |

- **No security-questionnaire market report exists.** Do not state a market size anywhere. Talk about buyers instead.
- **Buyers:** sales engineers and deal owners (they feel the delay), security and GRC leads (they own policies and Jira security work), and legal (they decide whether a customer must be told). The buyer who signs is usually the security lead or the head of sales operations. (INFERRED from P3, P4 and rival pricing pages.)
- **Atlassian overlap:** the work already lives in Confluence (policies) and Jira (security tickets and review tickets; P4). Teams that buy Loopio or Conveyor pay $10k to $25k a year for a separate system. (INFERRED from the price rows.)
- **Price we would charge if this became a paid app:** $500 to $2,000 a year for 25 to 100 users, in line with Questionnaire Drafter and well under the standalone tools. (INFERRED.) The hackathon listing is free.

---

## (c) Rival teardown

### How we searched (2026-11-27 and 2026-11-28)
- **Marketplace REST API** (`marketplace.atlassian.com/rest/2/addons?text=…&hosting=cloud`): "security questionnaire", "questionnaire", "RFP", "trust center", "vendor assessment", "answer library", "SOC 2", "customer commitments", "sent answers", "stale answers", "due diligence questionnaire", "questionnaire answers", "security review", "reattest", "vouch", "stilltrue", "still true", "aftersend". All read on 2026-11-28.
- **GitHub contest repos:** keyword searches over repos created since 2026-09-01 that mention Codegeist (done 2026-11-27 in the planning repo). The search API was rate-limited on 2026-11-28, so this pass read rival READMEs directly from raw.githubusercontent.com. **Gap:** no fresh GitHub search on 2026-11-28; re-run before Dec 5 and before Dec 20 (see build plan, WP-19).
- **Open web:** vendor product pages for Conveyor, Loopio, Wolfia, SafeBase, Secureframe, Procurize, Sprinto (from enhance-attest.md and review-attest.md).

### Name check (2026-11-28, Marketplace API)
- "stilltrue": 0 apps. "still true": 0 exact; nearest are TrueStory QA, TrueNorth, True Time in Status (no clash). VERIFIED.
- "aftersend": 0 apps. VERIFIED.
- Web and trademark use: not checked.

### The rivals that matter

| Rival | Where | What it does (from its own text) | Label |
| --- | --- | --- | --- |
| **Vouch** | [github.com/arshdwani/vouch](https://github.com/arshdwani/vouch) (contest repo, created 2026-11-22) | Answers vendor security questionnaires from Confluence policies with citations. XLSX/CSV in, detects merged headers, XLSX round-trip export that keeps styles. Security thesaurus plus BM25 over heading-aware chunks. Forge LLM writer with a veto: an answer that cites nothing or invents a number is thrown away. Confidence levels (high, check this, none) and an answer library. Expert routing through the Teamwork Graph (page contributors, team membership) into a Jira sub-task; the expert's first comment becomes the answer. Writes approved answers to the graph as documents. Rovo agent with 3 actions, a Rovo skill, an issue badge, an 80-question quality check, sample data with Remove. Runs on Atlassian with no outside egress. Reports 200 questions in 57 s, 40/40 on both sets, 8/12 held-out with 0 wrong, 58 tests | VERIFIED (README) |
| **Questionnaire Drafter** (Quordo) | Marketplace `app.quordo.questionnaire-drafter` | "Answer security questionnaires, DDQs, and RFPs from your own Confluence content." XLSX and CSV input, confidence, abstains, exact-text library, Atlassian-hosted AI. Docs: "The human review step is there to catch anything out of date." 0 installs; version 3.5.0 released 2026-06-18 | VERIFIED (API + listing) |
| **ReAttest** | Marketplace `com.revlyrotty.reattest` (1 install, version 3.2.0, 2026-11-23); [github.com/Revaaa28/reattest](https://github.com/Revaaa28/reattest) | "Audit evidence that must still be true." Freezes a SOC 2 / ISO 27001 evidence population per control, fingerprints each item, and re-verifies it against the live source; verdicts VERIFIED, CHANGED, STALE, INCOMPLETE, MISSING, UNREADABLE come "from a rules engine, never from an LLM". Hash-chained ledger with an offline verifier. Published: 20/20 material edits caught, 7/7 cosmetic traps stayed VERIFIED, 5/5 omission traps. Jira dashboard, Rovo agent, MCP tools, weekly "Drift Watch". "Data never leaves Atlassian". **Still shipping daily (checked 2026-11-28 via the GitHub API):** Nov 22 license moved to Apache 2.0; Nov 23 unauthenticated web triggers removed for Marketplace review, plus a SECURITY-PRACTICES.md; Nov 28 Teamwork Graph provenance and `app.rovo` metadata, MCP external-path fixes, a Confluence global page, and consent-fallback hardening. Repo description: "audit evidence that must still be true. Continuously re-verified SOC 2 / ISO 27001 evidence for Jira + Confluence". It competes for the same Marketplace bonus | VERIFIED (README and commits, 2026-11-28) |
| **ControlProof** | [github.com/SarahDoma/controlproof](https://github.com/SarahDoma/controlproof) (contest, 2026-11-11) | Audit readiness for ISO 27001, SOC 2 and Nigeria's data law. Statuses Covered, Partial, Stale, Missing; Stale is age-based. Has "Policy vs activity" (a Confluence page vs completed Jira issues). Rovo agent with 3 actions, UI Kit global page. Specialized Industries category | VERIFIED (README) |
| **SourceCheck** | [github.com/kustantograndius/sourcecheck](https://github.com/kustantograndius/sourcecheck) (contest, 2026-11-28) | Confluence page staleness score from age and linked Jira status, unsourced-claim detection, status conflicts. Rovo agent and `rovo:mcp` with 3 tools; 29 tests; deployed | VERIFIED (README) |
| **EvidenceDesk** | [github.com/karthikreddy06/evidencedesk](https://github.com/karthikreddy06/evidencedesk) (contest, 2026-11-25) | Five rule-based SOC 2 / ISO checks (C1 to C5; C2 flags policies older than 365 days), an evidence-pack page, `rovo:mcp` with 3 tools | VERIFIED (README) |
| **Multiplier TPRM for Jira** | Marketplace `com.multiplierhq.vra` (14 installs) | "AI powered Vendor Risk Assessment built natively into Jira." The buyer side: it sends questionnaires, it does not answer them. Ranks first for "questionnaire" searches | VERIFIED (API) |
| **Page Attestation & AI Readiness Check** | Marketplace `com.evidencepair.confluence.rovo.guard` (1 install) | "Cryptographic SHA-256 page attestation, version-drift guard & Rovo AI hygiene radar" | VERIFIED (API tagline only) |
| **Policy acknowledgment apps** (Policy Acknowledgement tracker, Attestation Flow, SOP Training & Attestation) | Marketplace (1 to 4 installs each) | Record who read a policy version and re-confirm after changes. Internal readers, not customers | VERIFIED (API taglines) |
| **Page freshness apps** (FreshPage, Review Due, Stale Page Finder, Stale Content Auditor) | Marketplace (0 to 5 installs) | Review dates, owners and age-based staleness for Confluence pages | VERIFIED (API taglines) |
| **GRC apps** (NexusGRC, TrustCloud, SOC 2 Evidence Automator, Dike) | Marketplace (1 to 15 installs) | Control frameworks, evidence collection, gaps to tickets | VERIFIED (API taglines) |
| **Loopio** | loopio.com (off-Marketplace) | Answer library with review cycles on a calendar; shows which projects used a library entry | SNIPPET (help article) / VENDOR |
| **Conveyor** | conveyor.com | Syncs Confluence, "flags expired or conflicting answers"; no Jira work as evidence found | VENDOR |
| **Wolfia** | wolfia.com | Shows the source, section and last-reviewed date per answer | VENDOR |
| **SafeBase / Drata, Secureframe** | vendor sites | Knowledge-base cleanup, an owner and review period per answer | VENDOR |
| **Procurize** | [Procurize blog](https://blog.procurize.ai/ai-powered-change-detection-for-auto-updating-security-quest) | Published a design that maps policy diffs to questionnaire answers (reads as a how-to; no product evidence of a per-customer record) | VENDOR |
| Other contest repos (not read in full) | GitHub | Decision drift (Accord, Tether, decision-drift-guard, decision-receipt, the-page-is-lying), Sourced, GateReady, counterparty-for-jira (buyer-side due diligence), stale-work radars | Descriptions only |

### Feature-by-feature table
`Yes` = the rival's own text says it does this. `No` = its text does not mention it after a keyword search. `?` = unknown. `Part` = a narrower version (see notes).

| Capability | **StillTrue** | Vouch | Questionnaire Drafter | ReAttest | ControlProof | SourceCheck | Loopio | Conveyor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Drafts questionnaire answers with citations | Yes | Yes | Yes | No | No | No | Yes | Yes |
| Says "No evidence found" instead of guessing | Yes | Yes | Yes | n/a | n/a | n/a | ? | ? |
| A second check of each claim against its source | Yes (claim-level check pass) | Part (veto on no citation or invented number) | ? | n/a | n/a | Part (unsourced-claim detection) | ? | ? |
| XLSX import and round-trip | No (TSV paste and CSV) | Yes | Yes (XLSX in) | n/a | n/a | n/a | Yes | Yes |
| Uses finished Jira work as evidence, separate from policy text | Yes ("Policy only" status per answer) | No | No (Confluence only) | Part (Jira evidence for auditors) | Part ("Policy vs activity" per control, for audits) | Part (linked Jira status feeds a page score) | No | No |
| Record of which customer was sent which answer, with a snapshot of its sources | **Yes** | No | No | No | No | No | Part (which project used an entry) | ? |
| Records answers already sent from another tool or an old spreadsheet, so they are watched too | Yes ("Record answers you already sent": paste or upload, a person confirms the source) | No | No | n/a | n/a | n/a | No | ? |
| Re-checks when a cited source changes (not on a calendar) | Yes (event + hourly sweep + Check now) | No | No ("human review step") | Yes (re-verify; weekly Drift Watch) | No (age-based) | No (age-based) | No (calendar) | Part ("flags expired or conflicting") |
| Catches an edit elsewhere on the same page (not only the cited sentence) | Yes (whole-page section diff) | No | No | Part (field diff per evidence item) | No | No | No | ? |
| Separates wording-only edits from changes in meaning | Yes (Wording only / Needs review / No longer true) | No | No | Yes (rules: cosmetic changes do not flip) | No | No | No | ? |
| Never clears a change silently (visible list with Reopen) | Yes | n/a | n/a | Part (verdict history ledger) | n/a | n/a | n/a | ? |
| Joins a source change to the customers who were told | **Yes** | No | No | No | No | No | No | No (not found) |
| Opens one follow-up task per affected customer with a suggested fix | **Yes** | No | No | No | No | No | No | No |
| MCP tool for outside agents | Yes (`promises_at_risk`) | No | No | Yes (pack status, gaps) | No | Yes (page health) | No | ? |
| Rovo agent | Yes ("Can we say…?") | Yes | No | Yes | Yes | Yes | n/a | n/a |
| Published test results on a shipped test set | Yes ("Proof run" page) | Yes (README numbers, quality check) | No | Yes (README numbers) | ? | ? | No | No |
| AI runs inside Atlassian, no outside call | No (Anthropic API, disclosed; Forge LLM switch built) | Yes | Yes | Yes (no LLM verdicts) | ? | ? | n/a | n/a |
| Live on the Marketplace | Submitted Dec 5 (planned) | No | Yes (since before Jun 2026) | Yes (1 install) | No | No | n/a | n/a |

### Why ours wins (each one is shown on screen, not just claimed)
1. **The sent-answer record.** Export writes one row per approved answer: customer, review issue, date, the exact text sent, and a snapshot of every cited source (section hash and page version, or ticket status). No rival in the table keeps this per customer (the Loopio "used in project" view is the closest, and it does not link to source changes). Answers sent before StillTrue was installed, from any tool, are recorded the same way through "Record answers you already sent", so the record does not start empty. On screen: the Globex issue lists answers sent 8 days ago (the seeder sets the date relative to the day it runs) before anything else happens.
2. **A source change becomes a list of customers to call.** One edit to a cited policy page produces "2 sent answers may no longer be true. Sent to Globex (review open) and Initech (review done)." ReAttest and SourceCheck detect changes for auditors or page health; Vouch and Questionnaire Drafter do not watch at all. On screen: the hero moment in the first 40 seconds.
3. **It reads the whole page and judges meaning, and shows its work.** An "Exceptions" section added lower on the page is caught though the cited sentence did not change; a typo fix lands in "Checked, wording only" with the diff and a Reopen button. A rule in code upgrades any "wording only" verdict to "Needs review" if the diff touches a number or a word like "not" or "except". On screen: beat 2, plus the Proof run lines for out-of-section edits and cosmetic edits.
4. **Policy text is not proof.** Each citation is marked Policy or Done work by its source type, set in code. An answer backed only by policy says "Policy only. No finished work found that shows this is in place." The seeded MFA question reproduces the Travelers pattern and comes out Policy only. ControlProof makes a similar split for audit controls; we apply it to each answer before it is sent. On screen: beat 3.
5. **It closes the loop in Jira.** Each alert opens exactly one task per affected customer review, assigned to the deal owner, with the old answer, the new source text and a suggested corrected answer. Approving and re-exporting updates the record. On screen: the close.
6. **Outside agents can ask what is at risk.** `promises_at_risk(customer?)` over MCP answers "Is anything we told Globex no longer true?" with data no other tool has, because no other tool keeps the record. On screen: beat 5.

### Where a rival beats us, and what we do about it

| Rival strength | What we do |
| --- | --- |
| Vouch and Questionnaire Drafter take XLSX and keep formatting on export | We accept a column pasted from Excel (tab-separated), plain lines, or CSV, and export TSV that pastes back into the same sheet. We say so plainly in the listing. Drafting is shown in under 40 seconds in the video, because it is not our claim |
| Vouch and Questionnaire Drafter run their AI inside Atlassian ("no new vendor to review") | We disclose the Anthropic call in full (what text, to whom, why), make no trust claims, and ship a built and tested Forge LLM switch (`LLM_PROVIDER=forge-llm`). The owner can flip it before Dec 5 |
| Vouch routes expert questions through the Teamwork Graph and has stronger drafting numbers (40/40) | We name the expert to ask on "No evidence" rows from a simple owner mapping on Setup (automatic expert tasks were cut on 2026-11-28 to pay for recording answers already sent). We publish our own numbers on the Proof run page and never compare drafting quality with a rival |
| ReAttest is rule-based ("never from an LLM"), has an offline verifier and publishes 20/20 and 7/7 | Our verdicts that matter most are rule-based too: hash compare, ticket status, the number-or-negation rule. The model only decides between "Wording only" and "Needs review", it leans to "Needs review", and every "Wording only" result stays visible with Reopen. We never lead with hashing or fingerprints, and never use the phrase "audit evidence that must still be true" |
| ReAttest's tagline ("must still be true") sits close to our name, it is listed, and it ships daily (Confluence global page and Teamwork Graph provenance on Nov 28). A judge may pair the two and see a copy | The first screen of everything we publish (listing tagline, Devpost tagline, README line 1, the video title card) says what ReAttest does not do: "answers you already sent to customers". Auditors and evidence are their audience; customers who were told something are ours. We re-check their repo on Dec 4, Dec 11 and Dec 18 and update this row |
| Vouch could add a "source changed" flag to its answer library before Dec 22 | A flag on a library entry is not a record of who was told. Our claim is the per-customer record and the list of customers to call, which a late flag does not give. We re-check the repo with ReAttest |
| Questionnaire Drafter has been listed for months | We submit on Dec 5 and show the review ticket. We do not claim to be live |
| Conveyor and Loopio are mature products with many integrations | We are inside the tools the work already lives in, at a tenth of the price (INFERRED). We never name them on screen |

### The honest claim (use word for word)
"No Marketplace app joins a source change to the customers who were sent the answer. Outside the Marketplace, Loopio tracks where an answer was used and others watch for policy changes, but we found none that joins the two or reads finished Jira work."

Never say "new", "first", "only" or "no tool does this".

---

## (d) Proof of benefit

Every claim below is measured by the app itself on the judge's site, or by our test suite. Targets live in the build plan, never on the page.

| Claim | How it is measured | Where it shows |
| --- | --- | --- |
| A change behind a sent answer is flagged within minutes | `change_event.delay_ms` = time from page publish (version `createdAt`) or ticket transition (changelog `created`) to flag; median and worst, split by event, sweep and Check now; from real changes on that site | Proof run, info line |
| Real changes are not missed, including edits outside the cited section | 24 scripted changes on in-memory copies: of 18 real (10 in-section, 4 out-of-section, 4 reopens), how many end in Needs review or No longer true; out-of-section on its own line | Proof run, count 4 |
| Cosmetic edits do not create noise, and are still shown | Of 6 cosmetic changes, how many end in "Checked, wording only" | Proof run, count 3 |
| Simpler checks would do worse | Two rule-only baselines on the same 24 cases, no AI cost: "flag any change" (flags all 6 cosmetic edits) and "watch the cited sentence only" (misses the 4 out-of-section edits) | Proof run, "Compared with simpler checks" lines |
| It does not invent answers | Of 10 deliberately unanswerable questions, how many say "No evidence found" | Proof run, count 2 |
| Answers point at real support | Kept claims whose citations include a source that the answer key lists for that question, out of all kept claims | Proof run, count 1 |
| It separates policy from proof | The seeded MFA question is Policy only (gold-file unit test and a Proof run row) | Proof run row; unit test |
| Drafting is fast enough to use | Draft time per question, labeled "draft time, before human review" | Proof run, info line |
| It is cheap | Cost of the run in cents, from token usage (estimate: about 5 cents to draft 40 questions, about 65 cents per proof run; INFERRED from list prices) | Proof run, info line |
| No duplicate follow-up work | Repeat of the same change event creates 0 new Jira tasks | Unit test and acceptance check 14 |
