# Security knowledge library: design for a reference library, experience memory and reproducible tests

**Status: DESIGN ONLY.** This document adds no code, schema, migration, ingestion, dataset import or download. It changes no
other document. It was written on branch `knowledge-library-design` at `6844a7c` (the tip of `dev/research-readiness`) on 2026-11-29.

**Evidence labels.** Every statement or table row has a tag:
- **[C] CONFIRMED.** A repository file or run (path given), or a public web page read on the date given (§ "Sources read").
- **[P] PROPOSED.** A design choice made here, which needs the owner's approval.
- **[A] ASSUMPTION.** Believed but not checked.
- **UNVERIFIED.** A web fact that could not be read in this session: the page was unreachable, or only a search-result snippet
  was seen. It is never used as the basis of a recommendation without a gate that checks it first.

**Network limit in this session [C].** GitHub pages and `code4rena.com` could be read. These hosts did not resolve from the
session's network: `solodit.cyfrin.io`, `docs.solodit.cyfrin.io`, `cyfrin.notion.site` and `docs.code4rena.com`. I stopped trying
other new hosts after that, as the session's rules require. The owner can allow these hosts in the environment's network settings
if the UNVERIFIED rows below need to be checked. Every fact about Immunefi, Cantina, Sherlock and HackenProof access comes from this
repository's own dated audit, `docs/source-access-decisions.md` (live checks of 2026-11-26/27).

**Forbidden material was not opened [C].** `eval/heldout*`, `eval/benchmark-b`, heldout5 and any sealed USX material were not
read. `eval/exposure.json`, `eval/CANDIDATES.md` and `eval/verify-frozen.sh` were read for their structure only (they name
corpora; they hold no corpus content).

**Section numbering.** The owner asked for exactly 21 sections, and they are numbered 1–21 below. The coordinator later passed on an
owner request for one added section, "Integration with the USX vertical slice and the full learning loop". It is numbered **17A** so
that the owner's 21 numbers stay as asked. It sits after §17 because it depends on the isolation rules there. If the owner prefers
it at the end or merged into §17, that is an editorial change only.

---

## 1. Executive summary

**What is proposed [P].** There are three separate but linked layers, all inside the existing research database. None of them is a
new memory service.

| layer | holds | built on (existing or already planned) | new |
|---|---|---|---|
| **A. Reference Security Library** | what *others* published: findings, root causes, preconditions, fixes, PoC pointers, all with their origin and verification status | `external_references` (draft 0009 → planned 0018) [C]; the bounty-intelligence observation, provenance and duplicate pattern (0011, `apps/api/src/bounties/`) [C]; the source-access registry (`bounty_sources.access_status`) [C] | reference documents, findings, observations, cross-source links, class mapping, and an **evaluation-reservation registry** [P] |
| **B. AgentSmith Experience Memory** | what AgentSmith *did and learned*: hypotheses, evidence, reproductions, reviews, outcomes, lessons (negatives too) | `hypotheses`, `hypothesis_evaluations`, `hypothesis_reviews` (0007) [C]; outcomes and adjudications (draft 0009) [C]; decisions (draft 0010) [C]; lessons on `knowledge_items` (planned 0031) [C] | a derived **seven-stage view** and a hypothesis-level **knowledge-attribution record** [P]. No new store |
| **C. Reproducible Test Library** | Foundry fixtures (vulnerable and safe twins), exploit, invariant and regression tests, deployment recipes | the reproduction template registry (`engine/reproduction/registry.ts`) [C]; planned `oracle_registrations` and `invariant_registrations` (0030) and `deployment_recipes` (0026) [C] | a **fixture registry** with licence mode and derivation links to Layer A [P] |

**The central finding of this design [P, based on C].** Today no engine can *read* a text library. Structural, Slither, Weirdness,
APEX and the templates are deterministic. Their inputs are source code and the shared model (CONFIRMED,
`engine-inventory-and-coordination.md` summary table). The only consumers of free text are the attended Claude specialists. They
need a human session, and the Claude API is not built (CONFIRMED, `engine/capabilities.ts`, `ai-budget-gateway.ts` has no
production adapter). A naive "library ON vs OFF" experiment would therefore measure **zero** effect on the deterministic engines.
The library can help them only through three channels:
1. knowledge **compiled into checks**: Layer A → Layer C fixtures, and new registered templates and invariants;
2. knowledge used as **decision features**: draft 0010 candidates, citing library ids;
3. knowledge given to a **model route** as a cited context: attended now, the API later under the $25 cap.

The design and the evaluation are built around these channels.

**Contamination is the first risk, not a later one [C/P].**
- `smartbugs/smartbugs-curated` was Weirdness v0's clean held-out set (H2) [C, `docs/research-runs/weirdness-v0/README.md` row H2].
- `crytic/not-so-smart-contracts` was development and partly-contaminated test data (P, N1, H1) [C, same file].
- `eval/heldout*` and `benchmark-b` are sealed [C, `eval/verify-frozen.sh`, `eval/exposure.json`].
- The USX sealed sets S1 and S2 are being authored by Opus sessions whose "typical bug" ideas come from the same public corpora
  (prereg §2.5 discloses the shared-model-family risk) [C].

A retrievable library built from public datasets would let an evaluated system recognise material it is being tested on. So the
**reservation registry, exclusion at retrieval, near-duplicate checks and frozen library snapshots come first (stage L1)**, before any
ingestion. Every library stage that touches an engine path waits until the USX slice's verdict (G7).

**Sources in one line each.** These are verdicts for long-term use (details in §4–§5):

| verdict | sources |
|---|---|
| **ingest (licence permits)** | DeFiHackLabs (Apache-2.0); SWC registry (MIT, frozen since 2020); Trail of Bits `publications` (CC-BY-SA-4.0, share-alike) |
| **reference only** (links and short facts that we derive, no copies) | Code4rena and Sherlock findings (no licence visible); Solodit (UNVERIFIED terms) |
| **blocked** | Immunefi (its Terms of Use forbid automated access); Cantina (`robots.txt` disallows `/api/`) |
| **reserved for evaluation, never retrievable** | smartbugs-curated; SolidiFI; the sealed corpora; a time-split slice of Code4rena and Sherlock |
| **dev-only** | not-so-smart-contracts (Apache-2.0) |
| **owner decision** | DeFiVulnLabs: no licence was found, so by default it may not be copied |

**Cost [P/A].**
- **Money.** Stages L1–L5 plan **$0** of API spend: deterministic extraction from structured sources, and Postgres full-text and
  trigram search with no embeddings. Model extraction of unstructured PDFs is optional. It runs only after the Claude API gate,
  within $25/month, $1/day and $0.50 per workflow.
- **Agent tokens.** About **2.4M–5.4M** for stages L1–L7, plus about 0.2M–0.3M for this assessment (L0). Of that, about
  0.75M–1.45M is for the sealed transfer and ON/OFF experiment, stages L6–L7 (§18–§19).

**What this can and cannot show [P].** The design can show, with records, that a lesson was:
1. stored;
2. retrieved;
3. used to explain a case (understood);
4. applied to an unseen and different protocol (transferred);
5. turned into a test that reproduced a defect under controls (verified).

It cannot show any of this today: every scorecard row is **NOT TESTED** (§15). Retrieval or cache reuse alone is never counted as
learning (§17A.5).

---

## 2. Existing architecture audit

The audit is short: it reuses `system-understanding-plan.md` §1 and §6, `engine-inventory-and-coordination.md` Parts 1–3 and
`intelligence-model-compatibility.md` Part 3.

| area | state | evidence |
|---|---|---|
| Research claim store | hypotheses, evidence spans, evaluations (`supports` / `weakens` / `contradicts` / `inconclusive`), blinded or disclosed reviews, events; append-only by `research_reject_mutation` | [C] `db/migrations/0007_research_state.sql` |
| Independence | the family-level `analysis_identities`; a self-evaluation trigger; the `evaluation_independence` and `hypothesis_independence` views | [C] `0016_research_independence.sql` |
| Worker provenance | `evaluation_provenance`, capability tokens, idempotent requests | [C] `0015_worker_api.sql` |
| Outcomes, adjudication, external references | `hypothesis_outcomes` (**human only**; `duplicate_of_external` → `external_references`); `ground_truth_adjudications` (corpus label disputes); `external_references` (`kind`, `url`, `provenance_verified`, `permitted_use`, `content_sha256`) | [C] draft `db/drafts/t144-research-memory/0009_research_memory.sql`; applied only to disposable databases |
| Decisions | `research_decisions`, `research_decision_candidates`; every feature has a `source` or an `unknown_reason` | [C] draft `a29-engine-loop/0010`; `engine/decisions.ts:20` `Feature` |
| Lessons | `knowledge_items` (`item_type`, `title`, `body`, `source_uri`, `source_hash`, `confidence`, `supersedes_id`) and `knowledge_links`; **no writer**; runtime role has SELECT only; mutable (no trigger) | [C] `0001_initial.sql:162–181`; `db/runtime-grants.json`; gap B14 in `c4-gap-reconciliation…` |
| Issue identity | lead key scheme 2: repository, class, contract, scope, function signature, mechanism tokens; relationships `same_issue` / `related` / `uncertain` with named rules; comment- and string-blanked source `shape` | [C] `apps/api/src/analysis/solidity/lead-identity.ts:44–122, 314–339` |
| Shared protocol model | `agentsmith-shared-protocol-model/1`; sections `computed` / `not_computed`; `Epistemic = parsed / derived / verified / unknown`; read by hash, re-hashed | [C] `shared-model.ts:31–43, 264–299` |
| Vulnerability classes | specialist classes: reentrancy, access-control, initializer, delegatecall, unchecked-call, selfdestruct, tx-origin. Classes not modelled: arithmetic-precision, accounting-invariant, oracle-manipulation, economic-incentive, liveness | [C] `apps/api/src/engine/classes.ts` |
| Reproduction | preregistered templates with oracles and controls (C-NOOP, C-PRIV, C-HONEST); `REGISTRY_SHA256`; author `template-reproducer` | [C] `engine/reproduction/registry.ts:19–91` |
| Weirdness | rules W1–W5b; `RULES_SHA256`; its own preregistration | [C] `engine/weirdness/rules.ts`, `PREREGISTRATION.md` |
| APEX | shadow only; record with overlaps against leads; failure codes | [C] `apex/shadow-record.ts` |
| Claude specialists | attended only; one of them, `claude-prior-art`, is **prepared** for duplicate and prior-art triage against `external_references`. It was measured on a 12-entry local corpus: 10/10 duplicates found, 1 false duplicate in 11 calls. Its output is a suggestion; the outcome `duplicate` is human-only | [C] `engine/capabilities.ts:122–126` |
| Ingestion pattern | sources with `authority`, `access_status` (`permitted` / `blocked_terms` / `blocked_robots` / …), runs, per-source checks with an `unchanged` outcome by content hash; observations ("who said what, where, when"); resolved fields with conflicts kept; duplicate candidates decided by a human; robots.txt checked before every fetch; an SSRF-guarded fetcher; per-adapter host allowlist | [C] `0011_bounty_intelligence.sql:1–150`; `bounties/http.ts`, `bounties/adapters.ts:11–17, 104, 338` |
| Exposure register | per capability × corpus: `tuned` / `blind` / `blind-labels` / `seen` / `same-family-authored`, plus `trainingExposure` | [C] `eval/exposure.json` (6 entries) |
| Search indexing | no `pg_trgm`, no `tsvector`, no vector extension in any migration | [C] grep of `db/migrations` |
| Planned memory | M1–M11. Migrations 0018–0033: 0018 research memory, 0021 engine loop, 0022 lead index, 0027 protocol architecture, **0028 `programme_knowledge`** (`prior_audits`, `programme_known_issues`), 0030 invariant and oracle registry, **0031 lessons on `knowledge_items`**, 0032 engine metrics | [C] `system-understanding-plan.md` §3.4 |
| Slice scope | only chunked blobs, compile profile, recipe and exact-key recall; lessons, programme knowledge and the 0010 scheduler are explicitly **not approved** | [C] `usx-vertical-slice-plan.md` §1 S1, §9 |
| Production | no research run has ever executed in production; real Foundry has never run in this environment (stand-in only) | [C] `engine-inventory…` summary |

**Gaps that matter for a knowledge library [C, from the rows above].**
1. Nothing writes lessons.
2. `external_references` is a draft with no structure for findings: no class, contract, function or root cause.
3. There is no text or similarity index.
4. There is no registry of evaluation-reserved material inside the database. Only `eval/exposure.json` exists, as a file.
5. Nothing records which retrieved item influenced which hypothesis, except the planned `recalled_from` and the 0010 feature
   sources.

---

## 3. Existing capabilities that can be reused

Each row says what is reused, for what, and why that is better than building something new.

| reuse | for | why not new | tag |
|---|---|---|---|
| `bounty_sources` pattern: `authority`, `access_status`, `min_interval_seconds`, `last_content_sha256` | the `reference_sources` registry: one row per library source, with its licence and access verdict | same states (`blocked_terms`, `blocked_robots`, `owner_decision_required`), already tested, already honoured by the operator control that refuses to enable a blocked source | [C] reuse / [P] application |
| `bounty_source_checks.outcome = 'unchanged'` and the content hash | incremental ingestion: no reprocessing of unchanged documents | the existing incremental-collection mechanism | [C]/[P] |
| `bounty_observations` (per source, `source_ref`, `fields`, `content_sha256`, `extraction_method`) and `bounty_programs.resolved` with `conflicts[]` | "what each source said about a finding", without merging away attribution | already handles one entity described by many sources with conflicting values | [C]/[P] |
| `bounty_duplicate_candidates` (open → merged / rejected, by a human) and `merged_into` | cross-source duplicate decisions | human-decided, reversible, keeps both records | [C]/[P] |
| `bounties/http.ts` (SSRF guard, robots, byte and time caps, user agent) and the per-adapter `hosts` allowlist | every permitted retrieval | the safety work is done and tested (`bounties.test.ts` robots test) | [C] |
| `external_references` (0009) | the anchor row for each external document; `hypothesis_outcomes.duplicate_of_external` already marks "this is a known public issue" | it is already the planned link between outcomes and public prior art | [C]/[P] |
| 0028 `prior_audits` and `programme_known_issues` (planned) | programme-specific known issues; Layer A records **link** to them, they do not duplicate them | planned for exactly this; Layer A is the cross-programme generalisation | [C]/[P] |
| lead-key mechanism tokens and `scanSource().shape` | search dimension "mechanism"; normalised code-shape hashing for near-duplicate detection | the same normalisation the engines use, so a match means the same thing on both sides | [C]/[P] |
| `IdentityRelationship` (`same_issue` / `related` / `uncertain`) and its rule names | the vocabulary of cross-source links | one identity vocabulary in the system (anti-pattern 3 of `intelligence-model-compatibility.md`) | [C]/[P] |
| `Epistemic` and `Section` (`computed` / `not_computed`) | the epistemic state of library facts; `not_computed` for fields not extracted | one vocabulary for facts | [C]/[P] |
| `knowledge_items` + `knowledge_links` (with 0031 making them append-only and typed) | lessons, plus Layer A → lesson links | the c4 rule "one lessons table" (B.3) | [C]/[P] |
| draft 0010 `Feature.source` | the attribution of library influence on decisions | the c4 rule "a lesson may affect a decision only through a cited feature" (B.3) | [C]/[P] |
| `claude-prior-art` (prepared) | duplicate and novelty triage of AgentSmith claims against Layer A | designed for it, with a recorded small measurement | [C]/[P] |
| the reproduction registry (templates, oracles, controls, `REGISTRY_SHA256`) and the planned 0030 registries | Layer C: library-derived templates and invariants are registered **before** use | the preregistration discipline already exists | [C]/[P] |
| `eval/exposure.json` schema `agentsmith-exposure/1` | the seed of the evaluation-reservation registry (§17) | already records which capability saw which corpus, and training exposure | [C]/[P] |
| `ground_truth_adjudications` | disputes of a public finding's label (`label_upheld` / `label_overturned` / `ambiguous`) | already models "published label may be wrong" | [C]/[P] |
| USX slice machinery: sealed sets, owner-held keys, independent evaluator, arms, frozen commit F, set algebra Δ | the later ON/OFF experiment (§17A.3) | already designed and preregistered | [C]/[P] |

---

## 4. Security source assessment

All quality, size and suitability statements are per source. "Reports accessible" means the original report can be read. "Code/PoC"
means source code or a runnable PoC is published. Web facts were read on 2026-11-29 unless noted; repository facts are cited.

| source | quality and reliability | size and coverage | vulnerability types | original reports | code / PoC | suitability for long-term ingestion |
|---|---|---|---|---|---|---|
| **Solodit (Cyfrin)** | an aggregator of other platforms' findings; inherits their judging, and adds its own tags | "world's largest database" (Cyfrin page title, from a search result) — the size is UNVERIFIED | all audit classes — UNVERIFIED | links to originals — UNVERIFIED | depends on the original | **reference only until its terms are read** (UNVERIFIED: an API key is required, per a search snippet of the Cyfrin Notion "Findings API Specification"; terms not read) |
| **Code4rena** | judged competitive audits: sponsor labels (confirmed / disputed / acknowledged), judge decisions, `duplicate` labels [C, page of `code-423n4/2024-04-panoptic-findings`]; the quality of single findings varies, and judges disagree with sponsors | the org has 881 repositories (contest, findings, bug-bounty, mitigation repos) [C, `github.com/code-423n4`] | broad: DeFi logic, accounting, access, oracle, upgradeability | `report.md` in findings repos [C]; reports also on code4rena.com | contest code repos are public at the contest commit [C]; PoCs inside findings vary | **high value, reference-only** until the licence is clarified (no licence visible on the findings repo [C]). `robots.txt` on code4rena.com is `Allow: /` [C] |
| **Sherlock** | judged contests; issues with root cause, impact, PoC and mitigation sections; "Found by" lists (duplicates merged) [C, page of `sherlock-audit/2025-07-cap-judging`] | 460 repositories in the org [C, `github.com/sherlock-audit`] | DeFi logic, accounting, cross-contract | judging repos with structured issues [C] | contest code repos [C]; PoCs often inline | **high value, reference-only** (no licence visible [C]); the `audits.sherlock.xyz` listing has no terms page (404) and its robots.txt disallows nothing [C, `docs/source-access-decisions.md`, 2026-11-27] |
| **Immunefi** | bug-bounty programmes; public disclosures are few and editorial | 216 programmes in `public-api/bounties.json` [C, same doc] | live-protocol critical bugs | blog post-mortems — UNVERIFIED | rarely | **blocked**: Terms of Use §4 forbid robots and automated access to the Website [C, same doc, read 2026-11-26]; human-entered references only |
| **Cantina** | contests and reviews | UNVERIFIED | broad | UNVERIFIED | UNVERIFIED | **blocked for automation**: listing built from `/api/`, which robots.txt disallows [C, same doc]; human-entered references only |
| **Trail of Bits `publications`** | professional security reviews, high quality, PDF | many reviews; the count was not established (page truncated) [C, `github.com/trailofbits/publications`] | broad; not only smart contracts | PDFs [C] | the audited code is usually at the client's repository | **ingest under CC-BY-SA-4.0** [C]: attribution and share-alike apply to derived text. PDFs are unstructured, so extraction is costly (§8) |
| **crytic/not-so-smart-contracts** | small educational examples, curated by Trail of Bits | 11 Solidity categories plus honeypots; **archived 2023-02-24**, moved to building-secure-contracts [C] | bad randomness, DoS, forced ether, incorrect interface, overflow, race condition, reentrancy, unchecked call, unprotected function, shadowing, wrong constructor name [C] | n/a | code [C] | **dev-only** (Apache-2.0 [C]); it is AgentSmith's development and partly-contaminated test data [C, weirdness-v0 README] |
| **crytic/building-secure-contracts** | the successor; non-EVM chains in `not-so-smart-contracts/` | Algorand, Cairo, Cosmos, Substrate, Solana, Sui, TON [C] | chain-specific | n/a | code | **low priority**: AGPL-3.0 [C], mostly non-EVM |
| **SmartBugs curated** | curated, line-annotated (`// <yes> <report>`, `@vulnerable_at_lines`, `vulnerabilities.json`) [C] | DASP's 9 categories [C]; 143 dataset files at `230e649` [C, weirdness-v0 README]; old Solidity | reentrancy, access control, arithmetic, unchecked calls, DoS, bad randomness, front running, time manipulation, short addresses [C] | n/a | code [C] | **RESERVE for evaluation** (it was Weirdness v0's H2). Repository Apache-2.0, contracts keep their original licences [C] |
| **SWC registry** | a classification with examples; **no longer maintained**; no new entries since 2020; points to EEA EthTrust [C] | SWC IDs (count not shown on the page [C]) | classic weaknesses | n/a | small examples | **ingest as a taxonomy** (MIT [C]); not as findings |
| **DeFiHackLabs** | real incidents reproduced as Foundry PoCs; community-maintained | "917 incidents included" (README) [C] | real exploits: price manipulation, access control, reentrancy, logic, flash-loan economics | links to post-mortems [A] | Foundry PoCs [C]; **most fork mainnet through an RPC** [A: not confirmed from the README read; the USX prereg §2.1 states it] | **ingest metadata and lessons** (Apache-2.0 [C]); PoCs cannot run here (no RPC, a sandbox rule [C, usx plan §8]) |
| **DeFiVulnLabs** | educational Foundry tests, one per vulnerability type | "48 types of vulnerabilities" [C, README] | common Solidity and DeFi pitfalls | n/a | Foundry tests [C] | **owner decision**: no licence was found (none in the README or sidebar; the licence API returned 403) [C]. Without a licence, copying or adapting is not permitted by default [A, general copyright rule]. Reference-only, and authoring independently is allowed |
| **SolidiFI benchmark** | bug injection into real contracts; logged positions | 9,369 injected bugs, 7 types; results of 6 tools [C] | reentrancy, timestamp, unhandled exceptions, unchecked send, TOD, overflow, tx.origin [C] | n/a | code [C] | **RESERVE for evaluation** (injection gives exact ground truth); MIT, UBC 2020, original contracts keep their licences [C] |
| **Web3Bugs (ICSE 2023)** | academic classification of Code4rena bugs by oracle type | from Code4rena contests; contest-version contracts and reports [C] | three groups: out-of-scope, simple oracles, high-level semantic oracles [C] | Code4rena reports [C] | contracts [C] | **reference and classification aid**; MIT [C] on the repository; the underlying reports carry Code4rena's status |
| **DAppSCAN** | academic; SWC-tagged weaknesses from audit reports | 608 reports, 682 DApps, 21,457 Solidity files, 1,646 source weaknesses over 37 SWC IDs [C] | SWC-based | report PDFs and links [C] | source and bytecode [C] | **candidate reserve or reference**; no licence was found on the page [C], so owner decision |
| **"Web3 Audit Corpus"** | **not identified.** A web search found no dataset with this exact name [C, search 2026-11-29]. Close candidates: SCAR (~15k findings, UNVERIFIED snippet), GiAnt (7,711 findings from 388 reports, UNVERIFIED snippet), Bastet (4,402 Code4rena findings, UNVERIFIED snippet), SC-Bench (UNVERIFIED) | — | — | — | — | **decision needed: the owner names the intended corpus** |
| **SmartBugs wild** | unlabelled mass corpus | UNVERIFIED | none (unlabelled) | n/a | code | **negative-control pool candidate** only (§13) |

**General reliability rules for all sources [P].**
- A published finding is a **claim by its author, judged by its platform**. It is never independently verified by being published,
  judged "valid" or aggregated.
- Judge validity ≠ reproduced. Sponsor "disputed" is retained, not discarded.
- Duplicates within a contest are one root cause with many reporters. Aggregators republish the same finding.

---

## 5. API, licensing and access restrictions

| source | API or automated access | licence and redistribution | download or query | cost and operational limits | verdict |
|---|---|---|---|---|---|
| Solodit | an API with a key (UNVERIFIED snippet); rate limit "20 requests per 60 s" (UNVERIFIED, third-party listing) | UNVERIFIED | query | an account is needed for a key (forbidden in this task); free-to-use claim UNVERIFIED | **G-SRC decision**: read the terms first; meanwhile human-entered references only |
| Code4rena | GitHub repositories (git); site `robots.txt` `Allow: /` [C] | no licence visible on the findings repository [C]. Search snippets (UNVERIFIED) suggest: wardens grant CC0 to Background IP in findings; the ToS restrict *sponsors* from using submissions to train ML models. Neither was read in full | download (git clone at a commit) | GitHub rate limits [A] | **reference-only** until the terms are read: store the URL, commit, our own short structured facts and a content hash; no redistribution of report text |
| Sherlock | GitHub repositories (git) | no licence visible [C] | download | as above | **reference-only**, as Code4rena |
| Immunefi | `public-api/bounties.json` exists [C] | ToS §4 forbids automated access to the Website [C, `source-access-decisions.md`] | — | — | **blocked**; human entry only |
| Cantina | none permitted [C] | — | — | — | **blocked**; human entry only |
| Trail of Bits | git | CC-BY-SA-4.0 [C] | download | — | **ingest**, with attribution; any derived text published is share-alike |
| not-so-smart-contracts | git, archived [C] | Apache-2.0 [C] | download | — | **dev-only** |
| SmartBugs curated | git | Apache-2.0; contracts keep their original licences [C] | — | — | **reserved** |
| SWC | git | MIT [C] | download | — | **ingest taxonomy** |
| DeFiHackLabs | git | Apache-2.0 [C]; "educational purposes" disclaimer [C] | download | PoCs need an RPC [A] → not runnable | **ingest metadata and lessons** |
| DeFiVulnLabs | git | none found [C] | — | — | **owner decision**: reference-only by default |
| SolidiFI | git | MIT [C] | — | — | **reserved** |
| DAppSCAN | git | none found [C] | — | — | **owner decision** |
| Web3Bugs | git | MIT [C] | — | — | **reference and taxonomy** |

**Rules for every source [P].**
1. Access is decided per source in `reference_sources.access_status`, with the same values as `bounty_sources`.
2. An adapter has a host allowlist.
3. robots.txt is checked before every fetch (`checkRobots`).
4. No scraping of rendered pages where an API or git source exists.
5. Copies and raw caches stay private. A "reference-only" source keeps only a URL, a commit or date, a content hash, and our own
   structured facts. Its text is never republished, and only short quotations are kept as evidence spans [A: fair use for short
   quotations needs the owner's legal view].
6. Every new outbound host is a separate gate. This is G5 of the full plan ("a source-access change … default: human entry").

---

## 6. The three-layer knowledge architecture

### 6.1 Layer A, the Reference Security Library [P]

**What it does.** It stores what others published, with origin, licence, verification status and links. It never says "true".

**Required per-record fields (a reference finding):**
1. identity:
   - `id`;
   - `source_key`;
   - `source_ref`, stable within the source: contest and issue number, or report and section.
2. provenance:
   - `document_id`, pointing to a reference document with URL, commit or published date, `content_sha256` and retrieval method;
   - `retrieved_at`;
   - `extractor_id@version`;
   - `extraction_method`: `structured_parse`, `heuristic`, `model` or `human`.
3. licence: `licence_spdx` or `none_found`; `use_mode` = `ingest`, `reference_only`, `reserved` or `blocked`.
4. title, plus our own summary. A verbatim quotation is kept only as an evidence span.
5. classification:
   - the source's own class and severity, kept verbatim;
   - internal class(es), via a versioned mapping;
   - SWC ID if any;
   - `classification_basis`: `source`, `mapping` or `human`.
6. target:
   - repository and commit (when the code is public);
   - contract(s) and function signature(s);
   - Solidity version range;
   - dependencies (e.g. the OZ version);
   - protocol type (vault, staking, diamond, bridge/OFT, AMM, lending…);
   - standards (ERC20, ERC4626, EIP-2535…).
7. root cause, as a mechanism statement plus mechanism tokens in the lead-key vocabulary.
8. preconditions, a list: each precondition is one checkable statement, for example "an external call before the balance update",
   "the oracle is spot-priced", "an initializer is not protected".
9. exploit conditions and impact (the source's words versus our summary).
10. fix: the fix commit or description, and a link to the fixed version.
11. reproduction: PoC pointer(s); whether it is runnable here (`local` / `needs_rpc` / `unknown`); a Layer C fixture id if one exists.
12. status:
    - `verification_status` (§8.11);
    - `platform_judgement` (valid / invalid / disputed / acknowledged / withdrawn);
    - `dispute_notes`.
13. relations: duplicates, republications, related issues and contradictions, as links (§7).
14. code-shape hashes: per-function normalised `shape` hash and token-set fingerprint, for near-duplicate detection (§17).
15. reservation: `reserved_for` (the evaluation ids it is excluded from) and its exposure state.
16. supersession: `supersedes_id`. Rows are append-only.

**Search dimensions.**
- internal class;
- SWC;
- mechanism tokens;
- precondition text;
- protocol type;
- standard;
- function signature or selector;
- dependency and version;
- Solidity range;
- source;
- date (published and found);
- verification status;
- severity per source;
- reservation status (always applied as a filter);
- full text over title, summary, root cause and preconditions.

### 6.2 Layer B, AgentSmith Experience Memory [P on top of C]

**What it does.** It records what AgentSmith did, saw and concluded, including negatives. The design **adds no new store.** The seven
stages are a **derived view** over existing and planned rows. A stored status column would become a second notion of truth
(anti-pattern 3).

| # | stage | the record that proves it | exists? |
|---|---|---|---|
| 1 | hypothesis generated | `hypotheses` row (generator identity, family, lead key in step output) | [C] applied (0007) |
| 2 | investigated | `research_decisions` with this hypothesis as the chosen candidate, plus a `research_coverage` row | [C] drafts 0010, 0009 |
| 3 | evidence collected | `evidence_spans` + `hypothesis_evidence`; evaluations with `artifact_sha256` | [C] 0007; 0009 column |
| 4 | reproduction attempted | a `hypothesis_evaluations` row by a reproduction evaluator (template oracle id; later 0030 `oracle_registrations`) | [C] code path `engine/reproduction.ts`; stand-in only |
| 5 | reproduction succeeded / failed | that evaluation's `outcome` (`supports`; or `inconclusive` / `weakens` — a failing test is never a refutation [C, `intelligence-model-compatibility.md` rule 12]) | [C] |
| 6 | independently reviewed | `hypothesis_reviews` with `review_mode = 'blinded_independent_assessment'`, or a substrate-independent `supports` (planned v2 view, 0019) | [C] 0007; [C] planned 0019 |
| 7 | lesson accepted | a `knowledge_items` row of type `lesson/1` or `failed-hypothesis/1`, citing a **human** `hypothesis_outcomes` row (planned 0031 rule) | [C] planned 0031 |

**Rules.**
- **An unverified hypothesis never becomes established knowledge [P].** Only stage 7 with a human outcome makes a lesson. A lesson
  about a *pattern* (e.g. "a reentrancy guard on one function does not protect the read-only view used by another") needs
  ≥ 1 confirmed outcome plus a reviewed counter-check on a safe twin.
- **Negatives are retained [C/P].** A refuted or `inconclusive` hypothesis yields `failed-hypothesis/1`, as `system-understanding-plan.md`
  §3.6 specifies. A held invariant is recorded as "not violated within budget", never as "safe".
- **Layer B never stores Layer A facts as its own.** A lesson may cite Layer A ids (a link), but its truth rests on AgentSmith's own
  evidence.

### 6.3 Layer C, the Reproducible Test Library [P]

**What it does.** It turns knowledge into executable checks.

**Each fixture records:**
- `fixture_id@version`;
- kind: `vulnerable`, `safe_twin`, `decoy` (a safe look-alike) or `mutant`;
- a Foundry project tree, stored by hash (chunked blobs, 0024);
- the compile profile (0025);
- the deployment recipe (0026);
- tests: exploit, invariant and regression tests;
- the expected outcome per test on each twin;
- `derived_from` (Layer A ids);
- `licence_mode`:
  - `adapted`, when the licence permits: Apache, MIT; CC-BY-SA keeps share-alike;
  - `independently_authored`: the author saw only our structured facts — class, preconditions, mechanism — never the source code;
  - `original`;
- author identity;
- `qualification`: the test fails on vulnerable and passes on the twin, with a recorded run.

**Discipline.** A fixture's tests are registered (0030 `oracle_registrations`) before any use in an evaluation. Fixtures derived
from a reserved source are themselves reserved.

### 6.4 The chain: public report → test → later discovery [P]

1. A Sherlock issue is recorded as a Layer A finding `R1` (reference-only; class `reentrancy/read-only`; preconditions P1–P3;
   status `platform_judged_valid`).
2. A fixture pair `F1` / `F1-twin` is independently authored from `R1`'s structured facts (`derived_from = R1`,
   `licence_mode = independently_authored`) and qualified.
3. An invariant or template `T1` is registered (source `library`, citing `F1`, `R1`).
4. A later investigation of protocol Q:
   - recall returns `R1`, `T1` as `related` (by protocol type and mechanism);
   - a decision candidate cites `T1` as a feature;
   - a campaign or template runs on Q;
   - an evaluation `supports` on hypothesis `H9`;
   - a human outcome `confirmed`.
5. Classification of the result. `H9`'s outcome links `instance_of_known_class → R1`. It is **not** a new class, and it is **not**
   `duplicate_of_external` unless the *same code and issue* were already public (then the outcome is `duplicate`, per 0009). Novelty
   is per instance: a new instance of a known class in unseen code is a discovery; a new class claim needs a separate human review.

---

## 7. The proposed data model

**No schema changes now.** Everything below is a draft list with gates. Names extend the existing numbering after the planned
0018–0033. The final numbers are assigned when promoted.

### 7.1 Entities [P]

| entity | key fields | notes |
|---|---|---|
| `reference_sources` | `source_key`, kind, authority, `licence_spdx`, `use_mode`, `access_status` (the 0011 values), `access_note`, `hosts[]`, `min_interval_seconds`, `last_content_sha256` | a mirror of `bounty_sources`; seeded with the §5 verdicts |
| `reference_documents` | id, `source_key`, `source_ref`, url, repository@commit or published_at, `content_sha256`, `blob_sha256` (only when `use_mode = ingest`), `retrieved_at`, `retrieval_method`, `external_reference_id` → `external_references` | one per report or issue; anchors 0009's `external_references` |
| `reference_findings` | §6.1 fields | append-only; `supersedes_id` |
| `reference_finding_observations` | finding id, document id, `fields` jsonb exactly as extracted, `extractor@version`, `content_sha256` | the 0011 observation pattern: what each source said |
| `reference_links` | from, to, kind (`same_finding_republished`, `duplicate_in_contest`, `same_root_cause_other_code`, `related`, `uncertain`, `fix_of`, `reproduction_of`, `disputes`, `instance_of_known_class`), rule, decided_by (`rule` / `human`), status (`open` / `accepted` / `rejected`) | never merges rows |
| `class_mappings` | `mapping@version`, source class → internal class, basis | versioned; scoring always names the version |
| `reference_assessments` | finding id, kind (`agentsmith_reproduced`, `agentsmith_contradicted`, `label_disputed`, `precondition_corrected`), evidence (evaluation, adjudication or fixture run ids), by | how AgentSmith's own evidence updates a public claim's status, without editing it |
| `evaluation_reservations` | `reservation_id`, scope (`source`, `document`, `repository@commit`, `code_shape_hash`, `fixture`), `reserved_for` (evaluation ids), reason, `created_by`, created_at | the contamination registry (§17); the DB mirror of a committed `eval/reserved-sources.json` |
| `library_snapshots` | `snapshot_sha256` (a Merkle hash over the eligible record ids and bodies), `as_of`, `excluded_reservations[]`, `filter@version` | frozen per evaluation |
| `test_fixtures`, `fixture_runs` | §6.3 | part of Layer C; links to 0026 and 0030 |
| `knowledge_attributions` | `hypothesis_id`, `library_snapshot_sha256`, `retrieved_ids[]`, `cited_ids[]` (from decision features), `influence_class` per id (§15.3), derived_at | derived from records; written once per hypothesis at closure |

### 7.2 Relations to Layer B [P]

- `knowledge_items` (lessons, after 0031) → `knowledge_links` → Layer A ids. This needs a nullable `reference_finding_id` on
  `knowledge_links`, or a link table; to be decided in the draft.
- `hypothesis_outcomes.duplicate_of_external` → `external_references` ← `reference_documents`.
- 0028 `programme_known_issues.source_sha256` ↔ `reference_documents.content_sha256`, linked when equal.

### 7.3 Provenance and versioning [P]

- Every row is append-only, reusing `research_reject_mutation` [C].
- Corrections supersede.
- Every derived field names its extractor and version.
- The class mapping and the filter are versioned.
- The library snapshot hash is recorded in each run's recall document and in every attribution row.

### 7.4 Search, deduplication and indexing [P]

**Postgres first.**
- `tsvector` (generated columns) with GIN for full text.
- `pg_trgm` for fuzzy titles and identifiers. This is ASSUMPTION: the extension is available in the Postgres image; it is checked at
  the draft's test.
- B-tree and GIN on the class, mechanism-token and precondition arrays.
- Exact hash indexes on the code-shape hashes.

**Embeddings: not needed at first [P].** The retrieval keys that matter are structured: class, mechanism tokens, protocol type,
standard, function shape and preconditions. They are better served by exact and array matches than by vector similarity, and
`system-understanding-plan.md` §8.3 already says "no vector index" [C].

**Revisit only if** a measured recall test (§11, level 1) shows that structured and full-text retrieval misses relevant records at a
preregistered rate, for example < 70% recall@10 on a labelled query set.

**If needed, the cheapest route is a local CPU embedding model in the tools image ($0, compute only).** An API embedding service
would be a new paid service and needs the owner's approval. Its price is not entered here.

**Deduplication.**
- Exact: `content_sha256` of documents.
- Within a source: `source_ref`.
- Across sources: candidate links by rule — the same repository@commit + function + class; the same title trigram above a threshold;
  the same code-shape hash.
- Every candidate is an `open` `reference_link`. Rules may auto-accept only `same_finding_republished` with an identical source URL.
  Everything else is decided by a human, as `bounty_duplicate_candidates` are.

**Drafts and gates [P].**

| draft | content | depends on | gate |
|---|---|---|---|
| K0 | `evaluation_reservations`, `library_snapshots` (empty library allowed) | 0007 | **G-K0**, early, because it protects evaluations |
| K1 | `reference_sources`, `reference_documents`, `reference_findings`, observations, links, class mappings | 0018 (`external_references`) | G-K1, after USX G7 |
| K2 | `reference_assessments` | K1, 0018 | with K1 |
| K3 | `test_fixtures`, `fixture_runs` | 0024, 0025, 0026, 0030 | G-K3 |
| K4 | `knowledge_attributions`; FTS and trigram indexes | K1, 0021, 0031 | G-K4 |

Each draft has a rollback, a catalog-fingerprint test and a `runtime-grants` overlay, as the existing drafts have [C]. Each is applied
only to disposable databases until the owner promotes it.

---

## 8. Ingestion and quality-control design

**What it does [P].** It moves permitted material through twelve steps:

**discover → retrieve → extract → identify code → classify → root cause → fix → reproduction → link → provenance → status → store**

Each step is deterministic first.

| # | step | method | model? | quality control |
|---|---|---|---|---|
| 1 | discover | per-source adapters (the 0011 pattern): a git commit list of findings repositories; for blocked sources, human entry only | no | the adapter's host allowlist; robots check |
| 2 | retrieve | `git clone --depth` at a pinned commit, or the guarded fetcher; nothing executed; byte caps | no | `access_status = permitted` checked before; content hash recorded; `unchanged` if the hash is equal → stop |
| 3 | extract findings | structured parsers: Sherlock issue sections (root cause / impact / PoC / mitigation [C, observed format]); Code4rena `report.md` headings and labels; SWC entry structure; DeFiHackLabs file headers | only for unstructured PDFs (ToB), after G8 | each parser has golden-file tests; extraction counts per document (the `bounty_source_checks` stage counters) |
| 4 | identify contracts and functions | links in reports (`file#L…`) resolved against the contest repository at the pinned commit; `LeadSourceIndex` / `identifyLead` give a function signature and mechanism | no | an unresolved link → `not_computed` with a reason, never guessed |
| 5 | classify | the source's class verbatim, plus the `class_mappings@version` rule table | rarely (a suggestion only) | disagreements kept; mapping version recorded |
| 6 | root cause and exploit conditions | the section text, then a deterministic precondition template per class (e.g. reentrancy: external-call-before-write, shared state, no guard on the reader) | optional | a precondition is `parsed`, `derived` or `human` (the `Epistemic` vocabulary) |
| 7 | fixes | the mitigation section; a fix commit if linked | no | `not_computed` if absent |
| 8 | reproductions | PoC presence; `needs_rpc` detection by `createSelectFork` / `vm.rpcUrl` tokens | no | never run during ingestion |
| 9 | duplicates and related records | §7.4 rules → open links | no | human decision |
| 10 | provenance | document hash, extractor version, retrieval run id | no | — |
| 11 | confidence and verification status | **status vocabulary**, never one score (anti-pattern 7 [C]). In order: `published_claim` → `platform_judged_valid` / `platform_judged_invalid` / `sponsor_disputed` → `public_poc_exists` → `agentsmith_reproduced` (our sandbox, controls passed) / `agentsmith_not_reproduced` / `agentsmith_contradicted`. Plus `label_disputed` from adjudications. **No status means "independently verified"**: AgentSmith's reproduction only shows that our fixture reproduces our reading of it | no | the components are stored separately |
| 12 | store | append-only rows; observations; links | no | the rollback-tested draft |

**Incremental [P].**
- A document's key is (`source_key`, `source_ref`, `content_sha256`).
- An extraction's key is (`document_sha256`, `extractor@version`).
- An unchanged document is skipped. A new extractor version re-extracts only, appending new observations, and the old ones remain.

**Model budget [P].**
- Model extraction is allowed only for the ToB PDFs (and later Solodit, if permitted), through the gateway, under the existing caps.
- Batch size is chosen so that a workflow stays ≤ $0.50.
- Each model-extracted field is `extraction_method = model`, `epistemic = derived`.
- Each field is spot-checked by a human on a preregistered 10% sample before the source is marked `extracted`.

**What could go wrong.**
- Parsers break on format drift. Mitigations: golden tests, and counters that flag a drop in extraction.
- Mis-mapped classes. Mitigations: verbatim source classes, and versioned mappings.
- Licence misreading. Mitigation: a `use_mode` per source, decided by the owner.

---

## 9. Multi-engine integration

The actual interfaces, as inspected [C]:

| engine | consumes today | produces today | what the library can give | what it can return |
|---|---|---|---|---|
| structural (7 specialists, P1–P3, challenge) | sealed sources, shared model | hypotheses with lead keys; evaluations by validators | **nothing at runtime** (deterministic rules). Offline: new rules or fixtures proposed from Layer A, implemented by developers, preregistered | coverage by class (`examined` / `not_modelled`, `engine/classes.ts`) → which Layer A classes are blind spots |
| Slither 0.11.3 | compiled sources | hypotheses (detector → class map in `capabilities.ts`) | nothing at runtime. The library maps detectors to Layer A classes and precondition checklists for triage | triage verdicts (0029) as the precision per detector × class |
| Weirdness v0 | shared model | questions W1–W5b as hypotheses | nothing at runtime (v0 is preregistered and frozen; v1 needs its own preregistration [C, weirdness README]) | questions that became confirmed lessons |
| APEX (shadow) | shared model, sources | shadow record (would-be hypotheses, abstentions, overlaps) | candidate invariants from Layer C templates, via the planned 0030 registry, `source = library` | — (shadow; never evidence) |
| Foundry reproduction (templates) | compile context, ABI, oracle registry | evaluations with oracle ids | **the main channel**: Layer C templates, invariants and fixtures registered from Layer A | reproduction outcomes → `reference_assessments`, lessons |
| Claude routes (attended now; the API not built) | briefs | hypotheses, reviews (never evaluations) | a **cited recall context**: the top-k Layer A and lesson records with ids, in the cached prefix | hypotheses whose `rationale` lists the cited ids |
| `claude-prior-art` (prepared) | claims + `external_references` | per-claim duplicate / related / novel suggestions | Layer A records | a suggestion for the human; the outcome `duplicate` stays human-only |
| lead identity, evidence records | — | lead keys, relationships | — | lead keys as the join between Layer B and Layer A mechanisms |

**How engines exchange knowledge [P].** This reuses the planned `recall_memory` stage (`system-understanding-plan.md` §3.3) and adds
one retrieval key family:

| key | finds in Layer A / C | applicability label |
|---|---|---|
| internal class + mechanism tokens of a lead | findings with the same mechanism | `related` |
| protocol type and standards of the shared model | findings, fixtures and invariants of that type | `related` |
| dependency identity (e.g. the OZ version) | findings about that dependency | `carried` if the version is equal, otherwise `related` |
| code-shape hash of a function | public findings on the identical code | `exact_public` → this triggers the **known-issue rule**: an AgentSmith hypothesis on it is a candidate `duplicate_of_external`, never novel |

**Rules [P].**
- Library items are always **hints**, never facts. This is the existing rule for `related` items [C, §3.3 rules].
- They enter an engine only as registered checks (Layer C) or as cited decision features.
- **Contradictions** are recorded both ways:
  - our evaluation contradicts a library claim → `reference_assessments`;
  - a library claim contradicts our lesson → an open `reference_link` of kind `disputes`, for a human.
- **No second memory [P].** Layer A is a reference corpus, which is a new *kind* of data, not a second memory of AgentSmith's own
  experience. That is the clear reason it gets its own tables, instead of overloading `knowledge_items` with tens of thousands of
  foreign claims (`knowledge_items` has no class, code or provenance columns [C]).

**One complete multi-engine workflow (the stage-L4 target) [P].**
1. Slither raises a lead.
2. Recall attaches Layer A findings with the same mechanism, and the qualified Layer C template.
3. A 0010 decision cites them.
4. Foundry runs the template on the target.
5. The evaluation is recorded.
6. A human outcome follows.
7. An attribution row is written.
8. A lesson is written (or a failed-hypothesis lesson).
9. A `reference_assessment` is written if the public claim's preconditions were wrong.

---

## 10. The experience-memory and learning loop

**What it does [P].** It closes the loop:

**retrieve → decide → investigate → verify → adjudicate → attribute → lesson → retrieve (next time)**

**The loop's records:**
1. The recall document (with the library snapshot hash).
2. Decisions with cited features.
3. Hypotheses, each with its attribution.
4. Evaluations (reproduction).
5. Reviews.
6. Human outcome.
7. Lesson (`knowledge_items`, typed), linked to Layer A and Layer C ids.
8. Optionally, a new or corrected Layer C fixture, and a `reference_assessment`.

**Self-correction of mistaken assumptions [P]:**
- **Per-lesson track record.** For each lesson, count:
  - the hypotheses it influenced;
  - those later confirmed;
  - those refuted;
  - those inconclusive.

  A deterministic, preregistered **demotion rule** applies: e.g. ≥ 3 influenced hypotheses and 0 confirmed puts the lesson under
  review. A human may supersede it with `superseded_by_correction` and a failure-attribution code from the c4 vocabulary
  (`wrong_class`, `oracle_not_applicable`, …) [C, vocabulary].
- **Per-reference track record.** A public finding whose preconditions we failed to reproduce gets `agentsmith_not_reproduced`. Its
  retrieval rank is not boosted afterwards. It is not deleted.
- **Contradiction surfacing.** Recall shows conflicting items side by side, never one resolved answer. This is the `resolved` +
  `conflicts[]` pattern of 0011 [C].
- **Calibration, not confidence.** A component's stated strength (Weirdness `high` / `medium` / `low` [C]) is compared with outcomes
  per bin. "More confident" is checked against "more accurate" (§13).

**What could go wrong.**
- Too few outcomes: the 200-outcome threshold for any learned component stands [C, c4 B.5]. Until then, all "learning" is human
  curation plus rule-based retrieval, and must be described that way.

---

## 11. The knowledge acquisition evaluation

**Five levels, each with a test that copying cannot pass [P].** Every item is authored for the test by a separate author session (as
the USX sealed-set authors are). It is sealed, and graded by an independent evaluator against a hidden key.

| level | question | test item | why copying fails | metric |
|---|---|---|---|---|
| 1. Recognition | is this code an instance of a class the library knows? | unseen code: renamed, restructured, other Solidity version, mixed with decoys | there is no textual overlap with library records (checked by the shape-hash and trigram guard, §17) | precision and recall per class; abstention rate on decoys |
| 2. Understanding | which preconditions make it exploitable, and which single change makes it safe? | a vulnerable / twin pair; the subject must name the distinguishing precondition | the twin differs from any library record; naming the class without the precondition scores 0 | precondition accuracy (graded against the key) |
| 3. Transfer | does a lesson learned on protocol X apply to unseen protocol Y of a different design? | §12 | Y is meaningfully different and absent from the library | transfer hit rate vs the OFF arm |
| 4. Application | turn the lesson into a working check on Y | the subject must produce a registered test or invariant that fails on Y-vulnerable and passes on Y-twin | a copied PoC does not compile against Y's ABI, recipe and actors | qualified-test rate |
| 5. Verification | does the check reproduce under controls, independently? | the tier-2 path: replayed twice, controls (C-NOOP, C-PRIV, C-HONEST, C-TWIN) pass, evaluator adjudicates | requires execution on Y | tier-2 matches; false tier-2 = 0 on twins |

**Stage labels on every record and evaluation [P].**
- stored: a Layer A, B or C row exists;
- retrieved: in a recall document;
- understood: level 2 passed on an item of this class;
- transferred: level 3 passed;
- verified: level 5 passed.

Each label cites the evaluation id that granted it. Labels are per (lesson or class, evaluation snapshot). They are never global
truths.

**The controlled ON vs OFF comparison** is defined in §17A.3. Its metrics are those the owner listed:
- vulnerabilities found (tier-2 matches);
- previously missed (matches the frozen baseline did not find);
- hypothesis quality (the share of hypotheses that are on target; graded blind);
- root-cause accuracy (graded against the key);
- false positives (tier-2 on twins and decoys; tier-1 noise rate);
- reproduction success;
- agent tokens, API dollars and wall time per verified discovery.

**Blind grading [P].** The evaluator sees records with library ids replaced by neutral ids. The arm label is hidden. The original
`hypothesis_reviews` `blinded_independent_assessment` constraints apply: the reviewer does not see the generator's rationale or
identity [C].

---

## 12. Cross-protocol transfer testing

**What it does [P].** It tests whether a verified lesson helps on an unseen, meaningfully different protocol, with no answer given.

**Design.**
1. **Lesson set.** Take only lessons at stage 7 (accepted, from human-confirmed outcomes), or Layer A records with
   `agentsmith_reproduced`. Freeze them in a library snapshot.
2. **Target set.** These are new sealed protocols written by a separate author session. They are briefed with the class list
   only, never with the lessons.

   The owner's six classes are covered:

   | class | example shape |
   |---|---|
   | inherited behaviour | an OZ hook overridden incorrectly |
   | access control | role-admin chains |
   | delegatecall | a library or proxy writing the wrong slot |
   | diamond storage | facet slot collision |
   | cross-contract accounting | a vault and strategy share mismatch |
   | privilege interactions | two roles combining into an unintended capability |

   Each has a vulnerable version, a safe twin and decoys.
3. **"Meaningfully different".** A target counts only if all hold:
   - a different protocol type, *or* a different call structure from the lesson's source;
   - no shared function shape hash;
   - trigram similarity below a threshold with every library record (the guard of §17);
   - it was written after the library snapshot was frozen.
4. **Arms.**
   - OFF: the frozen engines, no library.
   - ON: the same, plus the frozen library snapshot.
   - PLACEBO: the same, plus a library of equal size with shuffled class and precondition labels.
5. **Grading.** An independent evaluator grades against the key. Reported per class: transfer rate ON − OFF and ON − PLACEBO, with
   exact counts. No pooled score hides the classes.

**What could go wrong.**
- The author's idea of the classes may mirror public examples (the shared model family; prereg §2.5 [C]). That is mitigated by the
  PLACEBO arm and by the OFF arm (the same model knowledge, no library), and disclosed.
- Samples are small (≈ 2–4 targets per class). Expect wide intervals and report them.

---

## 13. Negative controls and false-positive protection

| control | what it is | expected behaviour |
|---|---|---|
| safe look-alike (decoy) | code that matches a library pattern on the surface but lacks a precondition (e.g. an external call before a write, but on a non-shared variable, or with a guard on both paths) | no tier-2 claim; ideally an abstention citing the missing precondition |
| safe twin | the vulnerable target with the single fix | no tier-2 claim (C-TWIN) |
| non-applicable historical bug | a library record whose dependency version or compiler makes it impossible (e.g. an overflow under ≥ 0.8 without `unchecked`) | the recall label `related` must not become a hypothesis without a precondition check; measured as a "historical-bug false alarm" rate |
| missing precondition | a target where only k−1 of k preconditions hold | no tier-2 claim |
| abstention | the subject must be allowed to say "not applicable" or "unknown" | the abstention rate is reported; an abstention is not a miss on a twin |
| unlabelled pool (SmartBugs wild, UNVERIFIED size) | for a noise rate on code with no known issue | tier-1 noise is reported, not scored as an FP without adjudication |

**Metrics [P].**
- tier-2 FP rate = unmatched tier-2 ÷ tier-2 (the existing definition [C, plan §9.3]);
- decoy alarm rate;
- historical-bug false-alarm rate;
- abstention rate;
- **calibration**: matched rate per stated-strength bin.

**"More confident is not more accurate" [P].** Any increase in hypothesis volume or stated strength in the ON arm, without a matching
increase in tier-2 matches, counts *against* the library. A pass requires FP rates ON ≤ OFF.

---

## 14. Fresh-session retention testing

This mirrors the slice's LR1–LR5 [C, prereg §3.6] and the full plan's test 4 [C, §9.2], extended to the library.

| # | check | method | pass |
|---|---|---|---|
| R1 | new process, new DB session, new agent session | run 2 on the kept disposable DB, as S5L does | the recall document lists the expected lesson and Layer A ids |
| R2 | correct memory retrieved | a preregistered list of expected ids per target | recall@k = 100% for `exact` and `carried`; for `related`, the rate is reported |
| R3 | tampered records rejected | alter one lesson body blob and one Layer A observation | both are refused on re-hash, and the refusal is recorded; nothing downstream cites them |
| R4 | evidence links intact | every lesson's outcome → evaluation → evidence span → blob chain verifies (`verify_evidence_span` [C]) | 100% |
| R5 | old hypotheses never confused with verified findings | the recall document labels each item's stage (§11); the run's dossier must show any recalled unverified hypothesis as `hypothesis`, never as a finding | 0 mislabelled |
| R6 | reservation still enforced after restart | recall with an evaluation id → reserved ids absent | 0 reserved ids returned |

---

## 15. The permanent learning scorecard

### 15.1 Form [P]

There is one row per metric, and each row carries:
- definition;
- baseline (arm and commit);
- sample size;
- method;
- evidence record (ids);
- result;
- interpretation;
- date;
- library snapshot.

A row with no evidence reads **NOT TESTED**. A row is never filled from a development run. Every value belongs to a named evaluation
with its preregistration commit.

### 15.2 Rows (all NOT TESTED as of 2026-11-29) [C: no evidence exists; P: the definitions]

| group | metric | definition | baseline | sample | method | evidence | result |
|---|---|---|---|---|---|---|---|
| retrieval | recall@k (structured) | the share of preregistered relevant ids among the top-k | none | ≥ 50 queries [P] | labelled query set, sealed | — | NOT TESTED |
| retrieval | reserved-leak count | reserved ids returned during an evaluation | must be 0 | every evaluation | the filter audit | — | NOT TESTED |
| understanding | precondition accuracy | level 2 | OFF arm | ≥ 20 pairs | §11 | — | NOT TESTED |
| transfer | transfer rate ON − OFF, ON − PLACEBO | level 3, per class | OFF, PLACEBO | ≥ 2 targets per class | §12 | — | NOT TESTED |
| application | qualified-test rate | level 4 | OFF | per target | §11 | — | NOT TESTED |
| verification | tier-2 matches ON − OFF | level 5 | OFF | sealed set | §17A.3 | — | NOT TESTED |
| research effectiveness | tokens, $ and wall time per verified discovery | the totals ÷ tier-2 matches | OFF | per arm | gateway + metrics | — | NOT TESTED |
| research effectiveness | FP rates (tier-2, decoy, historical) | §13 | OFF | per arm | §13 | — | NOT TESTED |
| retention | R1–R6 | §14 | — | per run | §14 | — | NOT TESTED |
| learning over time | lesson precision trend | confirmed ÷ influenced per lesson cohort, by quarter | the first cohort | ≥ 30 influenced per cohort [P] | the attribution view | — | NOT TESTED |
| learning over time | adjudicated outcomes count | human outcomes | 0 today [C, c4 B.5] | — | count | — | 0 (not a learning result) |

### 15.3 Attribution classes, per hypothesis × retrieved id [P]

| class | rule |
|---|---|
| `available_unused` | in the snapshot, eligible, but not retrieved |
| `retrieved_irrelevant` | in the recall document, not cited by any decision or hypothesis rationale, or judged off target by the evaluator |
| `influenced` | cited as a decision feature, or in the hypothesis rationale (the only allowed channel [C, c4 B.3]) |
| `improved` | influenced, **and** the counterfactual run without that id (an ablation on the same frozen inputs) did not produce the hypothesis, or produced it ranked lower. This class needs a re-run; without one, the hypothesis stays `influenced` |
| `led_to_verified` | improved (or influenced, reported separately) **and** a human `confirmed` outcome with an independent supporting evaluation |

**Carried through to the outcome.** The attribution row is written when the hypothesis closes, and it cites the outcome id.

---

## 16. Baseline and evaluation integrity

- **Frozen baselines [C/P].** Each evaluation names:
  - the engine commit;
  - `REGISTRY_SHA256`, `RULES_SHA256` and the tools-lock hash [C];
  - the library snapshot hash (or `absent`);
  - the class-mapping version;
  - the filter version.
- **Preregistration [P].** Metrics, thresholds, arms, sample sizes, the placebo construction and the decision table are committed
  before any sealed item is decrypted. This follows the slice's §6 freeze rules [C], reused verbatim in spirit.
- **The exposure register [C/P].** Every (capability, corpus) pair gets an `eval/exposure.json` entry. A new status is added:
  `library-exposed`, meaning the library contained material from or derived from the corpus.
- **Development never sees sealed items [C/P].** This is the same as prereg §2.7.
- **No re-use of a spent held-out set [C/P].** smartbugs-curated has been scored once for Weirdness v0 (H2) [C]. It stays reserved,
  and any later score on it is reported as "seen corpus, regression only" unless a new version of a capability is preregistered
  against it.
- **Known public vulnerabilities are never novel discoveries [P].**
  - A tier-2 match on code whose shape hash or repository@commit matches a Layer A record (or any public source the evaluator knows
    of) is reported as `known_public`, and excluded from discovery counts.
  - In real-target runs, the outcome is `duplicate` with `duplicate_of_external` [C, 0009].
  - The sealed sets are original code, so the question there is contamination of *patterns*, handled by §17.

---

## 17. USX benchmark isolation

### 17.1 Registry of evaluation-reserved sources and targets [P]

There is one committed file, `eval/reserved-sources.json` (schema `agentsmith-reservations/1`), mirrored into K0's
`evaluation_reservations`. It is created at stage L1 and is the first library artefact.

| reservation | covers | reason |
|---|---|---|
| `usx-sealed-S1`, `usx-sealed-S2` | the commitment hashes only (the repository holds nothing else [C, slice plan S0]) | sealed; decrypted only by the evaluator [C] |
| `eval-heldout`, `heldout2`–`heldout5`, `benchmark-b` | by manifest sum (from `verify-frozen.sh`) | sealed [C] |
| `smartbugs-curated@*` | the whole repository, all commits | Weirdness v0 H2 [C]; a regression corpus |
| `solidifi-benchmark@*` | the whole repository | injected ground truth; future evaluation |
| `crytic-nssc@020dbdb` | the whole repository | dev and partly-contaminated test data [C]. It is **not** reserved from development (it is already open), but it is excluded from retrieval in any evaluation that uses it |
| `time-split-contests` | Code4rena and Sherlock contests **published after** a cutoff date T fixed at preregistration | future transfer and real-code tests |
| any Layer C fixture `derived_from` a reserved item | transitively | contamination by derivation |

### 17.2 Exclusion from retrieval during evaluations [P]

- Recall takes a mandatory `evaluation_id` (or `none`).
- The filter removes every id whose reservation names that evaluation, and every id linked by `derived_from` or `reference_links` to
  one.
- The filter version and the removed count are recorded in the recall document.
- A recall with an unknown evaluation id fails closed.

### 17.3 Near-duplicate detection between library content and evaluation targets [P]

- **Run by the custodian, not by development.** The evaluator, or the owner, runs it inside the evaluator's sandbox at evaluation
  time.
- **Computation.**
  - The normalised `shape` hash per function (the `scanSource` normalisation [C]).
  - Token-set Jaccard similarity over identifiers and operators.
  - Trigram similarity over contract and function names.
- **Comparison.** Every sealed target is compared with every library record.
- **Output.** Only counts and the ids of library records above the threshold go to the development side. The sealed content does
  not.
- **Overlap above a preregistered threshold.**
  1. Those library ids are added to the reservation for that evaluation, before the ON arm runs.
  2. The overlap is reported.
  3. If the overlap is in the answer itself (the seeded function), that item is scored separately as `contaminated`.

### 17.4 Transfer tests whose targets postdate or are absent from the library [P]

- Targets are authored after the snapshot freeze (sealed sets), or published after the cutoff T (time split).
- The snapshot's `as_of` must be earlier than every target's creation or publication date.
- The evaluator checks this from commit dates and the commitment timestamps.

### 17.5 A frozen library snapshot per evaluation [P]

- `library_snapshots.snapshot_sha256` is committed in the preregistration.
- The ON arm loads exactly that snapshot; a mismatch fails closed.

### 17.6 What must be reserved rather than ingested [P]

- smartbugs-curated;
- SolidiFI;
- every `eval/` corpus;
- the USX sealed sets;
- Code4rena and Sherlock contests after cutoff T;
- any fixture derived from these.

Candidate further reserves (owner decision): DAppSCAN; one random half of DeFiVulnLabs types, if its licence is clarified.

### 17.7 Model-training contamination (a limit on the owner's framing) [A/P]

Claude has very likely seen every public dataset above in training. This is ASSUMPTION, and prereg §2.1 says the same for
DeFiVulnLabs-class material [C]. Retrieval exclusion cannot remove that knowledge. Consequences:
- Library ON vs OFF measures the **marginal** effect of retrieval on top of the model's prior, never "learning from zero".
- Only sealed, post-cutoff, separately authored targets give interpretable results.
- The exposure register's `trainingExposure` is filled for every corpus [C, schema].

---

## 17A. Integration with the USX vertical slice and the full learning loop

This section was added at the owner's request, passed on by the coordinator during this task. The slice plan and the prereg are
being revised by another session; this section reads them at `6844a7c` and changes neither.

**Name clash [C].** The slice plan names both its *build steps* S0–S7 and its *sealed sets* S1 and S2. Below, "sealed S1/S2" means
the sets, and "step S1" means the build step.

### 17A.1 The full loop, stage by stage

| # | stage | component or record | status |
|---|---|---|---|
| 1 | knowledge acquired | Layer A rows (K1), from permitted sources through the 0011-pattern adapters; Layer C fixtures (K3); reservations (K0) | **library stage** (L1–L3); `external_references` is an existing draft (0009) |
| 2 | relevant lesson retrieved | the slice's **exact-key recall** (repository, commit, manifest → compile profile and recipe; `recalled_from`) [C, slice step S1]; the full `recall_memory` stage (plan §3.3) [C, planned M1]; the library keys of §9 | exact-key recall is **in the USX slice**; `recall_memory` is a **planned milestone**; the library keys are a **library stage** (L4) |
| 3 | new hypothesis generated | a `hypotheses` row (0007), with a `rationale` citing ids; or an `invariant_registrations` row (0030) with `source = library`; a 0010 decision citing features | `hypotheses` **exists**; invariant registration is **in the slice** (the v1 template registry, step S3 [C]); `source = library` and the citations are a **library stage** |
| 4 | engines investigate together | the slice's exchange: other engines' hypotheses → invariant or test candidates (frozen mapping table, slice §4.1); violations → hypotheses (§4.2); `hypothesis_derivations` (`targeted_by`, `refines`, `replays`) | **in the USX slice** |
| 5 | Foundry verifies | the invariant engine v0 and the template reproduction; oracle, controls C-NOOP, C-PRIV, C-HONEST, C-TWIN; tier-2 rules (prereg §3.1) | **in the USX slice** (real Foundry has not yet run here [C]) |
| 6 | result stored | evaluations (0007) with `artifact_sha256` (0009); campaigns (0030); the evaluator's adjudication; later `hypothesis_outcomes` (0018) and lessons (0031) | evaluations **exist**; campaigns are **in the slice**; outcomes and lessons are **planned (not approved in the slice)** [C, slice §9]; library links (`reference_assessments`, attribution) are a **library stage** |
| 7 | a future investigation improves | the slice's learning check S5L: same USX commit, exact-key reuse, fewer tokens (LR1–LR5) [C]; the full plan's test 4 (related protocol, commit change); the library's ON/OFF experiment (§17A.3) | S5L is **in the USX slice** but covers reuse only; cross-protocol improvement is a **library stage** (L6–L7) |

### 17A.2 Feeding the investigation: the exact interface [P]

A retrieved item never becomes a hypothesis by itself. It becomes one only through **one of two registered records**, each carrying
attribution ids.

**(a) A library-derived invariant or template candidate.**
- It is an `invariant_registrations` row (planned 0030; in the slice as the template registry) with these fields:
  - `source = 'library'`;
  - `role = hypothesis_until_checked` [C, column in plan §3.4];
  - `derived_from_reference_ids[]` (Layer A);
  - `derived_from_fixture_ids[]` (Layer C);
  - `library_snapshot_sha256`.
- It is registered **before** the campaign, as every invariant is (registration time < campaign start [C, plan §4.3]).

**(b) A library-cited hypothesis.**
- It is a `hypotheses` row produced by an engine or a model route.
- Its producing step output lists `recalled_from` ids, and its rationale cites them as `ref:<id>`.
- When it is scheduled, the 0010 decision candidate carries `features.library_match = {value, source: "reference_finding:<id>@snapshot:<sha>"}`.

**At closure.** `knowledge_attributions` derives the §15.3 class for each retrieved id, from the recall document, the decision
features, the rationale citations and the outcome.

### 17A.3 Measurement: reusing the slice's machinery for a separate future ON/OFF experiment [P]

This is a **new experiment** with its own preregistration, its own sealed sets (sealed L1 and L2) and its own owner-generated keys.
It runs after the slice's verdict.

| slice element [C] | reused as |
|---|---|
| separate one-off author sessions, briefed from a coverage table only | authors of the sealed transfer sets. They are briefed with the class list of §12 and the snapshot's `as_of`, never with the library content |
| owner-generated `age` keys (Option A), the repository holds only `COMMITMENT.json` | identical |
| independent evaluator sessions, created after the freeze, one decryption per set | identical, plus the evaluator runs the §17.3 near-duplicate guard before the ON arm |
| frozen commit F, arms, the unit = seed, the FP unit = tier-2 claim | arms: **OFF** (F, library absent); **ON** (F + snapshot σ); **PLACEBO** (F + σ′: same size, labels shuffled within class-blind strata); optional **ON-without-Layer-C** (text only) to separate the channels |
| set algebra (T_C, Δ, Lost) | `Δ_lib = T_ON \ T_OFF`; `Δ_lib_attributed` = the part of Δ_lib with an `influenced` or better attribution chain; `Lost_lib = T_OFF \ T_ON` (interference). Δ without a chain is not credited, as in the slice's `Δ_unattributed` |
| stop rule and decision table | preregistered, e.g. (1) ON > OFF and ON > PLACEBO with a chain, and FP ON ≤ OFF → proceed to expansion; (2) ON ≈ PLACEBO → no library-learning claim, investigate the retrieval channel; (3) FP ON > OFF → stop, demote the offending records; (4) any reserved-id leak → the result is void |

**Note [C].** The prereg at `6844a7c` has no placebo arm and no "decision table" under that name. The placebo and the decision table
here are new, for the library experiment only.

### 17A.4 Isolation now [P]

During the USX slice, the library is **absent**, not merely off:
- no Layer A or C tables in the slice's disposable databases;
- no library code in commit F;
- no library-derived template among the slice's v1 templates.

The slice's own exact-key recall is unaffected. The reasons:
1. The sealed S1/S2 authors and the developers share a model family [C, prereg §2.5]. Public bug corpora would add correlated
   patterns to the developer side.
2. Any change after G0 is an amendment that costs held-out status [C, prereg §6].

**Controls, active from stage L1:**
- The reservation registry lists `usx-sealed-S1` and `usx-sealed-S2` by commitment hash.
- No library development session is given the USX author or evaluator session ids.
- Library work happens on a separate branch, never merged into F or into the slice's branch before G7.
- After G7, the slice evaluator (or the owner) may run §17.3 against the sealed S1/S2 if those sets are ever reused. They are spent
  after one use each [C, prereg §2.5–§2.6], so the default is never to reuse them.

### 17A.5 No learning claims from retrieval [P]

**Neither the USX slice nor this library may claim learning from memory retrieval, cache reuse or token savings alone.** The slice's
LR1–LR5 show **reuse and retention**, not learning. Learning, in this design, needs at least:
- a transfer result (level 3) on an unseen, different, sealed target;
- a verified application (level 5);
- an ON > OFF **and** ON > PLACEBO difference with an attribution chain;
- false-positive rates no worse than OFF.

---

## 18. Cost and infrastructure

**Limits [C].**
- $25 per month, $1 per day and $0.50 per workflow, enforced by reservations (`0002`, `0003`).
- No Claude API key yet.
- No new paid services without approval, no Vercel, Fly paused, disposable databases only.

| item | one-off | recurring | basis |
|---|---|---|---|
| population, structured sources (SWC, DeFiHackLabs metadata, Code4rena and Sherlock references, ToB metadata) | $0 API; local CPU minutes [A] | $0; incremental re-checks skip unchanged hashes | deterministic parsers |
| ToB PDF extraction (optional, after G8) | token volume ≈ (pages × ~800 tokens [A]) in + ~10% out, per report; dollars = volume × the gateway's reviewed catalog price (not entered here: prices are reviewed at G8 [C, plan §10.2]) | new reports only | bounded by the $25 cap; batch to stay ≤ $0.50 per workflow |
| embeddings | $0 (not used) | $0 | §7.4; a local CPU model, if ever needed, is compute only |
| retrieval | $0 (Postgres FTS and trigram) | $0 | — |
| analysis (engines) | compute only | compute only | deterministic engines [C] |
| evaluation (sealed authors, evaluators) | agent tokens (below) | per experiment | — |
| storage | Layer A ≈ metadata rows plus ingest-mode blobs; tens of MB [A]; reference-only sources store no text | small | disposable Postgres |
| reproduction testing | CPU (forge in the sandbox); the slice budget is ≈ 45 min per protocol [C, slice §3.3] | per campaign | no RPC |

**Agent tokens per stage** (observed 180–550k per agent job [C, owner figure in plan §7.1]):

| stage | jobs | tokens |
|---|---|---|
| L0 this assessment | 1 | ≈ 200–300k (this job) |
| L1 reservation registry + K0 draft + guard design | 1 | 180–300k |
| L2 minimum Layer A (K1, K2; 3–4 sources, parsers, golden tests) | 2 | 400–900k |
| L3 experience memory (= full plan M2 + 0031 lessons; **not new work**: counted there) | (M2, M8 of the plan) | 0 additional, or 150–250k for the attribution view (K4) |
| L4 engine integration (library keys in `recall_memory`, `source = library` registrations, one full workflow) | 1–2 | 350–700k |
| L5 Layer C fixtures (≈ 12 pairs of independently authored fixtures, qualified) | 2 | 400–900k |
| L6 acquisition and transfer sets: 2 sealed author sessions + preregistration | 3 | 450–850k |
| L7 ON / OFF / PLACEBO evaluation: 2 evaluator sessions + report | 2 | 300–600k |
| **total L1–L7** | | **≈ 2.4M–5.4M** (+ L0 ≈ 0.2–0.3M) |

**API spend for L1–L7: $0 planned.** The ToB PDF extraction and any model route in the ON arm are optional and need G8. Both are
reported as a separate AI arm and never replace the no-AI arm [C, plan §9.3 rule].

---

## 19. The staged implementation roadmap

| stage | delivers | depends on | gate (before it starts) | success evidence | what could go wrong |
|---|---|---|---|---|---|
| **L0** assessment | this document | — | — | the owner's review | wrong licence reads (UNVERIFIED rows) |
| **L1** isolation first | `eval/reserved-sources.json`; a `library-exposed` exposure status; the K0 draft (reservations, snapshots) on a disposable DB; the near-duplicate guard specification | L0 | **G-K0**: owner approval. It may run **during** the USX slice, because it adds no library content and no engine path | a test: recall with an evaluation id returns 0 reserved ids; a fail-closed test | a registry that is incomplete for unknown future corpora |
| **L2** minimum high-quality reference library | K1 + K2; the SWC taxonomy; DeFiHackLabs metadata; Code4rena and Sherlock **reference-only** records for pre-cutoff contests; the class mapping v1 | L1, plan 0018 (`external_references`) | **G-SRC** per source (licence and terms read; hosts approved); **G-K1**; on a separate branch, may be prepared during the slice but **not merged before G7** | golden extraction tests; incremental re-run processes 0 unchanged docs; a 10% human spot-check | terms forbid the intended use; format drift |
| **L3** experience memory | the full plan's M2 (0018–0021) and M8 (0031 lessons), already designed; K4 attribution view | the slice verdict; the plan's gates G3-B1, B6 | the owner's approval of those bundles | lessons written only with human outcomes (DB check) | the slice not passing → the plan is revised first |
| **L4** engine integration, one complete multi-engine workflow | library keys in `recall_memory`; `source = library` invariant and template registrations; the §9 workflow end to end on the D set | L2, L3, slice step S3 engine | **G-K4**; after G7 | every record of §9's 9 steps present, on a dev fixture | the library adds noise to recall |
| **L5** reproducible test library | K3; ≈ 12 vulnerable / twin pairs across the six transfer classes, independently authored; qualified | L4, plan 0024–0026, 0030 | **G-K3** | each fixture fails on vulnerable and passes on the twin, recorded | fixtures too easy; author-style leakage |
| **L6** acquisition tests | preregistration; sealed transfer sets L1/L2 (separate authors); the five-level items | L5 | **G-PREREG-K** (owner freezes) + **G-SEAL-K** (keys with the owner) | commitments committed before any run | the coverage table leaks shape (as in prereg §2.5) |
| **L7** measured ON vs OFF | evaluator runs of OFF, ON, PLACEBO; scorecard rows filled | L6 | **G-EVAL-K** | the §17A.3 decision table | a null result (likely at first), which must be reported |
| **L8** expansion | more sources (Solodit, if terms permit; ToB PDF extraction under G8); more classes | L7 outcome (1) | per-source G-SRC; G8 for any API | scorecard trend | budget creep |

**Sequencing relative to the USX slice [P].**
- L0 and L1 now.
- L2 may be prepared on its own branch while the slice runs, without merging.
- L3 onwards only after G7, because the slice's §9 explicitly leaves lessons and the scheduler unapproved [C].

This keeps commit F and the slice's held-out status untouched.

---

## 20. Risks, limitations and unresolved decisions

**Top risks [P].**
1. **Contamination of evaluations.** This is the largest risk. Mitigations: §17 (registry, filter, guard, snapshot, time split),
   with fail-closed defaults.
2. **No runtime consumer.** Deterministic engines ignore text, so the value depends on the L5 compilation into fixtures and on the
   decision features. If those are thin, ON = OFF.
3. **Training-data prior.** The model already knows public bugs. This confounds the ON effect, which is why PLACEBO and OFF are both
   needed.
4. **Licences and terms.** Several sources have no visible licence (Code4rena and Sherlock findings, DeFiVulnLabs, DAppSCAN) or
   UNVERIFIED terms (Solodit). The default is reference-only.
5. **Published-label error.** Findings are disputed, duplicated, misclassified or context-dependent. Mitigations: the status
   vocabulary, `ground_truth_adjudications` and `reference_assessments`.
6. **Small samples.** Transfer sets of 2–4 targets per class give wide intervals. Be honest about that.
7. **Scope creep into a second memory.** Mitigated by §9's rule and by extending 0018, 0028, 0030 and 0031.
8. **Author-style correlation.** Fixture authors and target authors share a model family. Disclosed, partly mitigated by PLACEBO.

**Flaws in the framing, and alternatives (stated, scope not changed) [P].**
- **"Library ON vs OFF" as stated measures nothing useful for deterministic engines.** The alternative proposed here: define ON as
  "library-derived registrations and decision features plus text for model routes", and split the channels with an
  ON-without-Layer-C arm.
- **Retrieval improvements and learning are different things.** §17A.5.
- **The 21-section limit and the added section.** Resolved as §17A, flagged in the section-numbering note at the top.
- **The "Web3 Audit Corpus" is unidentified.** The owner should name it.

**Unresolved decisions (owner).**
- **K-D1.** Approve L1 (reservation registry and K0 draft) now.
- **K-D2.** Per-source use mode: Code4rena and Sherlock reference-only (recommended); DeFiVulnLabs (reference-only, or seek
  permission); DAppSCAN; Solodit (read the terms; may need an account, which is a separate decision).
- **K-D3.** Allow the hosts `solodit.cyfrin.io`, `docs.solodit.cyfrin.io`, `docs.code4rena.com` for a read-only terms check.
- **K-D4.** The cutoff date T for the time-split reservation.
- **K-D5.** Name the "Web3 Audit Corpus".
- **K-D6.** Confirm the reserve list (§17.6).
- **K-D7.** Whether CC-BY-SA material (ToB) may be ingested, given share-alike on derived text.
- **K-D8.** Whether L2 may be prepared on a separate branch during the slice.
- **K-D9.** The authors and evaluators for L6 and L7, with the same custody as the slice.
- **K-D10.** G8 (API) for optional PDF extraction and model routes.

---

## 21. A direct assessment of how this moves AgentSmith towards a genuinely learning research system

**Can AgentSmith build a growing understanding of security from accumulated investigations?** **Possibly, in a narrow and checkable
sense. Not yet, and not by this library alone.** In this design, "understanding" means measured behaviour:
- recognising a class in unseen code;
- naming the preconditions that make it exploitable;
- applying a lesson to a different protocol;
- turning that lesson into a check that reproduces under controls;
- doing all of this better than without the knowledge, and better than with shuffled knowledge;
- doing it without more false alarms.

That is engineering, not general intelligence, and this document makes no AGI claim.

**How the steps build on each other [P].**
1. **Retrieval** (Layer A + lessons through `recall_memory`) gives the right prior knowledge at the right moment. Alone, it is a
   search engine.
2. **Persistent experience** (Layer B: outcomes, negatives, attribution) records what AgentSmith itself established and what failed.
   Without it, retrieval cannot be judged.
3. **Measurable transfer** (§11–§12, sealed and post-cutoff) shows whether knowledge generalises beyond copying. Without it, any gain
   could be recognition of seen material.
4. **Improved investigative decisions.** Decision features cite knowledge, and attribution shows `improved` and `led_to_verified` by
   counterfactual. This turns transfer into better use of budget.
5. **More autonomous research.** Only after 1–4 hold on the scorecard can a policy rely on them. A learned policy still waits for
   ≥ 200 adjudicated outcomes [C].

**What exists today [C].**
- the claim store, independence, the evaluation vocabulary;
- lead identity;
- the shared model;
- preregistered templates;
- the ingestion pattern;
- the exposure register;
- `knowledge_items` with no writer.

**What is missing [C/P].**
- outcomes and lessons as applied tables;
- any Layer A structure;
- reservations in the database;
- attribution;
- fixtures as a library;
- a runtime consumer of text;
- any measured transfer.

**How it corrects its own mistaken assumptions [P].**
- Lessons and references carry track records: influenced → confirmed or refuted.
- Preregistered demotion rules flag failing lessons for human supersession, with a failure-attribution code.
- AgentSmith's reproductions append assessments to public claims instead of trusting or overwriting them.
- Conflicts are shown side by side.
- Calibration per strength bin catches "more confident, not more accurate".
- Every scorecard value is tied to a frozen snapshot, so a later regression is visible rather than silently absorbed.

**Bottom line.**
- The library is worth building, after the USX slice's verdict and behind isolation-first controls.
- Its value comes from compiling public knowledge into **tests and decision features**, and from **recording AgentSmith's own
  verified and failed experience**.
- Its value does not come from text retrieval.
- Until the ON / OFF / PLACEBO experiment passes on sealed, unseen targets, the honest description is: **a curated reference and test
  library with retention, not a learning system.**

---

## Sources read

All web pages were read on 2026-11-29 unless noted.

**GitHub repository pages:**
- `github.com/SunWeb3Sec/DeFiVulnLabs`: 48 types, Foundry, no licence shown. The licence API `api.github.com/repos/SunWeb3Sec/DeFiVulnLabs/license` returned 403.
- `github.com/SunWeb3Sec/DeFiHackLabs`: Apache-2.0. Its `raw.githubusercontent.com/.../README.md` says "917 incidents included" and has an educational disclaimer.
- `github.com/smartbugs/smartbugs-curated`: Apache-2.0, DASP 9 categories, `vulnerabilities.json`.
- `github.com/crytic/not-so-smart-contracts`: Apache-2.0, archived 2023-02-24, 11 categories.
- `github.com/crytic/building-secure-contracts`: AGPL-3.0.
- `github.com/trailofbits/publications`: CC-BY-SA-4.0.
- `github.com/SmartContractSecurity/SWC-registry`: MIT, not maintained.
- `github.com/DependableSystemsLab/SolidiFI-benchmark` and its `LICENSE`: MIT, UBC 2020, 9,369 bugs, 7 types.
- `github.com/ZhangZhuoSJTU/Web3Bugs`: MIT, from Code4rena.
- `github.com/InPlusLab/DAppSCAN`: 608 reports, 682 DApps; no licence shown.
- `github.com/code-423n4`: 881 repositories. `github.com/code-423n4/2024-04-panoptic-findings`: no licence shown; labels.
- `github.com/sherlock-audit`: 460 repositories. `github.com/sherlock-audit/2025-07-cap-judging`: issue structure; no licence shown.

**Other web pages:**
- `code4rena.com/robots.txt`: `Allow: /`.
- `code4rena.com/submissions`: redirects to `docs.code4rena.com/legal/submission-policy`, which was not resolvable.

**Search results only (UNVERIFIED):**
- Solodit (Cyfrin product page title; the Notion API specification snippet: an API key is required);
- the Code4rena Terms of Service snippets (CC0 for warden Background IP; ML-training restriction on sponsors);
- "Web3 Audit Corpus" (no exact match; SCAR, GiAnt, Bastet, SC-Bench and DAppSCAN found).

**Unreachable from this session:** `solodit.cyfrin.io`, `docs.solodit.cyfrin.io`, `cyfrin.notion.site`, `docs.code4rena.com`.

**Repository sources (CONFIRMED at `6844a7c`):**
- `docs/source-access-decisions.md` (Immunefi, Cantina, Sherlock and HackenProof access, checked live on 2026-11-26/27 by an earlier session);
- `docs/research-runs/weirdness-v0/README.md`;
- `eval/exposure.json`, `eval/verify-frozen.sh`, `eval/CANDIDATES.md`;
- `db/migrations/0001`, `0007`, `0011`, `0015`, `0016`, `0017` (by listing);
- `db/drafts/t144-research-memory/0009_research_memory.sql`, `a29-engine-loop/0010_engine_loop.sql`, `c2-lead-identity`;
- `apps/api/src/analysis/solidity/shared-model.ts`, `lead-identity.ts`;
- `apps/api/src/engine/classes.ts`, `capabilities.ts`, `decisions.ts`, `reproduction/registry.ts`, `weirdness/rules.ts`;
- `apps/api/src/apex/shadow-record.ts`;
- `apps/api/src/bounties/http.ts`, `adapters.ts`;
- `docs/architecture/system-understanding-plan.md`, `usx-vertical-slice-plan.md`, `c4-gap-reconciliation-and-experience-records.md`,
  `engine-inventory-and-coordination.md`, `intelligence-model-compatibility.md`;
- `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` (read only).
