# Security Knowledge Library: audit against the design, and a development plan inside Phases 5.5–5.8

**Status: AUDIT AND PLAN ONLY.** This document changes no application code, frozen engine, benchmark material (`eval/`, the
preregistration documents, earlier evidence records) or the E-ALLOW enforcer. It does not edit `docs/ROADMAP.md`: §13 holds a
**proposal** of the exact lines to add, for the owner to apply or reject. Nothing here authorises ingestion, a download, a migration, a
model call, training or a deployment. Written on branch `docs/knowledge-library-plan` from `origin/main` at `b9b1d8b` (2026-12-02).

**Method.** Every claim cites a file and line at `b9b1d8b` unless another commit or branch is named. All branches were searched
(`git branch -a`; `git grep` over every local and remote ref) for library artefacts. No sealed or hidden material was opened:
`eval/heldout*`, `eval/benchmark-b` and any USX sealed content were not read. `eval/exposure.json` was read for its corpus names and
statuses only. No network was used beyond this repository; every licence or terms statement below is as **recorded in the repository**
(mostly the design's own web reads of 2026-11-29); anything not recorded there is marked **UNVERIFIED** and listed as an owner/legal
decision.

**Labels.** **[C]** confirmed in a cited file or command. **[P]** proposed here (needs the owner). **[A]** assumption. **UNVERIFIED** not
checkable from this repository.

---

## 1. Summary

**Audit result [C].** The library exists **only as a design**: `docs/architecture/security-knowledge-library-design.md` (1,109 lines,
commit `42283d7` on branch `knowledge-library-design`, merged to `main` by `b2884be`, "design only; awaiting owner approval"). On every
branch:
- no table, draft migration, code module, data file, fixture or reservation registry of the library exists (searches for
  `reference_findings`, `reference_sources`, `evaluation_reservations`, `library_snapshots`, `knowledge_attributions`,
  `reserved-sources.json` as a file, `library-exposed` in `eval/exposure.json` return only design prose);
- **zero records** are populated from any source; nothing was downloaded;
- no engine reads it; no evaluation of it has run; every scorecard row is NOT TESTED (design §15.2, lines 691–706);
- none of the owner decisions K-D1…K-D10 (design lines 993–1003) is recorded as taken in `docs/approval-register.md`,
  `docs/research-intelligence-plan.md` §10 or any amendment;
- the library is **absent from `docs/ROADMAP.md`** (no match for "librar" in the file) and from both master-roadmap drafts
  (`docs/architecture/MASTER-ROADMAP-*.md`). It has fallen out of the active plan. Other plans still depend on it:
  `sentinel-plan.md:387` (one reservation registry), `apex-weirdness-improvement-plan.md:798` (target exclusion),
  `grok-lessons-proposal.md:807` (M9 waits for library L1).

What exists and is reusable: the claim store (0007, applied), `knowledge_items` (0001, **no writer**, enforced by
`architecture-gaps.test.ts:69`), the draft `external_references` (`db/drafts/t144-research-memory/0009_research_memory.sql:11`,
disposable DBs only), the memory-core drafts 0024–0027 (`db/drafts/s1-memory-core/`, G1 recorded in `ffc54d1`, dev-only), three frozen
reproduction templates (`engine/reproduction/registry.ts:47–74`), the prepared `claude-prior-art` reviewer (`engine/capabilities.ts:122`),
the ingestion safety pattern of 0011 and `bounties/http.ts`, and the exposure register (`eval/exposure.json`, 18 entries, 2
reservations).

**Isolation [C/P].** USX isolation from any library is stated in the preregistration (§2.13, lines 387–398) and reaffirmed after G0 by
Amendment 5 item 4. Its technical enforcement is **partly built and partly only specified**:
- built: the no-network sandbox for every forge run (`deploy/tools/sandbox.sh:45`, `unshare --net`); E-ALLOW's default-deny policy,
  which forbids file reading, FFI, environment and fork/RPC cheatcodes in any test (`engine/enforcement/policy.ts:31–34`); the benchmark
  VMs' outbound lock (only a filtering proxy to four Anthropic hosts, `deploy/bench-vm/benchvm.sh:29–31`, nftables drop policy);
  sealed sets encrypted to owner-held keys (prereg §2.8–§2.9);
- **specified, not built:** the `arm_data_sources` mechanical check ("the harness … **refuses to run** on any difference", prereg
  §2.13) has no implementation on any branch (`git grep arm_data_sources` finds only `PREREGISTRATION.md` and `usx-vertical-slice-plan.md`).
  The library's own reservation registry, retrieval filter, near-duplicate guard and frozen snapshots (design §17) are unbuilt.

Today USX isolation holds **because there is no library**, not because of a library-aware control. The plan below makes isolation the
first deliverable, before any content exists.

**First three engineering tasks (§12).** (1) the reservation registry `eval/reserved-sources.json` with a fail-closed loader; (2) the
`arm_data_sources` / library-absent checker that prereg §2.13 requires; (3) the K0 draft plus the per-hypothesis retrieval-record schema
that Sentinel will consume. All three add no library content. Before any content touches an evaluation environment, isolation must be **demonstrated** by the recorded tests of gate G-KISO (§4.3), not just specified.

**Open owner decisions (§14).** Which sources are approved and in which use mode (nothing is approved today); the legal reading of
Code4rena/Sherlock terms and of CC-BY-SA share-alike; the time-split cutoff T; whether the USX target repository and every Sherlock record
about it are permanently reserved; what replaces "after G7" now that G-SEAL is paused (Amendment 5); the K-series migration numbers
(the reserved 0035–0039 collide with the applied `0035_research_approval_signatures.sql`).

---

## 2. Audit table: every element of the design

Columns: **D** designed · **I** implemented · **T** tested · **Pop** populated · **Int** integrated into an engine · **Ev** evaluated.
"no" means searched for on every branch and not found.

| # | element (design §) | D | I | T | Pop | Int | Ev | evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Three layers A/B/C inside the research DB (§1, §6) | yes, lines 32–40, 223–346 | no | no | no | no | no | merged design only (`b2884be`) |
| 2 | **Layer A** reference findings: class, root cause, preconditions, exploit conditions, affected contract/function, fix, PoC pointer, provenance, licence, status (§6.1, §7.1) | yes, lines 227–264, 357–369 | no | no | **0 records** | no | no | no `reference_*` table on any ref |
| 3 | Source registry with licence and `use_mode` (`reference_sources`, §5, §7.1) | yes, lines 192–217, 359 | no | no | no | — | — | the pattern it mirrors exists: `bounty_sources` (`db/migrations/0011_bounty_intelligence.sql`) |
| 4 | Ingestion pipeline, 12 steps, golden tests (§8) | yes, lines 430–466 | no | no | no | — | — | reusable: `apps/api/src/bounties/http.ts` (SSRF guard, robots) |
| 5 | Taxonomy: internal classes + versioned `class_mappings`; SWC as taxonomy (§6.1 item 5, §7.1) | yes, lines 240–244, 365 | partly: 7 specialist classes in `apps/api/src/engine/classes.ts`; no mapping | classes: yes (unit) | no mapping | classes: yes | no | arithmetic, accounting, oracle, economic, liveness not modelled (design line 109) |
| 6 | Independent review of classification / labels | partly: human decides duplicates; 10% human spot-check of model-extracted fields (lines 410–411, 459–460) | no | no | no | — | — | **gap:** no inter-annotator agreement measure is designed (§6.3 below adds it) |
| 7 | Deduplication and cross-source links (§7.4) | yes, lines 405–411 | partly: lead identity and code `shape` (`analysis/solidity/lead-identity.ts:44–122, 314–339`) | lead identity: yes | no | — | — | no `reference_links` |
| 8 | Search indexes (FTS, trigram), no embeddings (§7.4) | yes, lines 386–403 | no | no | — | — | — | no `pg_trgm`/`tsvector`/vector in `db/migrations/*.sql` (grep) |
| 9 | Status vocabulary instead of one confidence score (§8 step 11) | yes, line 448 | no | no | no | — | — | `knowledge_items.confidence` (0001:168) is a single number: the design rejects it for Layer A |
| 10 | **Layer B** experience memory as a derived 7-stage view (§6.2) | yes, lines 283–306 | inputs partly: `hypotheses`/evaluations/reviews applied (0007); outcomes draft 0009 (disposable DBs); lessons planned 0031 | 0009: `research-memory-draft.integration.test.ts` | no outcomes exist in production (ROADMAP §3★ "M3 … not built") | no | no | `knowledge_items` has no writer (`architecture-gaps.test.ts:69` forbids `INSERT INTO knowledge_items`); runtime role SELECT only (`db/runtime-grants.json:180`) |
| 11 | **Layer C** fixtures: vulnerable/safe-twin/decoy, licence mode, qualification run (§6.3) | yes, lines 310–329 | no fixture registry; 3 non-library templates exist (`engine/reproduction/registry.ts:47–74`, frozen at `88031fc`) | templates: yes | 0 library fixtures | templates only | templates: on dev data only (`eval/exposure.json`, template-reproducer entry) | memory-core drafts 0024–0027 (blobs, compile profiles, recipes) exist dev-only (`db/drafts/s1-memory-core/README.md`) |
| 12 | Reservation registry `eval/reserved-sources.json` + DB mirror (§17.1) | yes, lines 747–761 | **no** | no | — | — | — | `eval/exposure.json` has a `reservations` array with 2 entries (USX S1/S2; heldout5): a partial, informal precursor |
| 13 | `library-exposed` exposure status (§16) | yes, lines 731–732 | no | — | — | — | — | not in `eval/exposure.json` note/statuses |
| 14 | Retrieval exclusion filter, fail-closed (§17.2) | yes, lines 764–768 | no | no | — | — | — | — |
| 15 | Near-duplicate guard run by the custodian (§17.3) | yes, lines 771–784 | no | no | — | — | — | Sentinel plan relies on it (`sentinel-plan.md:394–395`) |
| 16 | Frozen library snapshot per evaluation (§17.5, `library_snapshots`) | yes, lines 793–795, 367 | no | no | — | — | — | — |
| 17 | Engine integration: three channels (compiled checks, decision features, model-route context) (§1, §9, §17A.2) | yes, lines 41–51, 469–513, 838–858 | no | no | — | **no** | no | `recall_memory` stage is planned, not built (`system-understanding-plan.md:211–232`); draft 0010 `Feature.source` exists (`engine/decisions.ts:20`) |
| 18 | `claude-prior-art` duplicate triage against `external_references` | yes (line 113) | prepared, attended only (`engine/capabilities.ts:122–126`) | measured on a 12-entry local corpus: 10/10, 1 false duplicate | 12 local entries (dev) | no (status `prepared`) | dev probe only | needs A40 for external sources (`docs/specialist-research.md:208`) |
| 19 | Per-hypothesis attribution `knowledge_attributions` and influence classes (§15.3, §17A.2) | yes, lines 369, 707–717 | no | no | — | — | — | — |
| 20 | Five-level acquisition evaluation, transfer tests, negative controls, retention R1–R6 (§11–§14) | yes, lines 556–670 | no | no | — | — | **NOT TESTED** | — |
| 21 | ON / OFF / PLACEBO experiment with own sealed sets (§17A.3) | yes, lines 860–875 | no | no | — | — | no | prereg §8 future note requires **new** sealed sets (lines 960–966) |
| 22 | Scorecard (§15) | yes, lines 674–717 | no | — | all rows NOT TESTED | — | — | — |
| 23 | Curated **training datasets** (owner use 2) | **not designed** beyond §17.7 (training-prior caveat) | no | no | no | — | — | the governing rules are elsewhere: `docs/ml-readiness.md` (no training approved, line 8; ≥ 200 adjudicated outcomes, line 60; leakage table lines 36–42) |
| 24 | Staged roadmap L0–L8, drafts K0–K4 (§19, §7.4) | yes, lines 945–963, 413–421 | L0 only (the design itself) | — | — | — | — | K-series numbers 0035–0039 were reserved by `grok-lessons-proposal.md:791`, but **0035 is now applied** (`db/migrations/0035_research_approval_signatures.sql`, `fa76943`) |
| 25 | Owner decisions K-D1…K-D10 | listed, lines 993–1003 | — | — | — | — | — | none recorded as taken (search of `docs/approval-register.md`, amendments, decision logs) |

**Related memory work that is NOT the library [C].** T-144 research memory (`db/drafts/t144-research-memory/`, design approved A4,
applying needs A4b, README lines 3–5); S1 memory core (exact-key reuse of compile profiles and recipes, G1 complete `ffc54d1`,
"Gate G1 is not a promotion"); APEX capability 8 "Durable Discovery Memory" (`docs/apex.md:36`, design commitment, not authorised).
These store AgentSmith's **own** records; none stores external historical knowledge. The design deliberately builds Layer B on them
rather than creating a second memory (design lines 285–288, 500–502); this plan keeps that rule.

**Changes since the design that affect it [C].**
- **SmartBugs-curated is no longer only "reserved"**: Layer 1 of Amendment 5 scored the frozen structural analyzer on it once
  (`eval/exposure.json`, last entry, status `scored`; `eval/layer1/REGISTRATION.md`). It stays excluded from retrieval
  (`apex-weirdness-improvement-plan.md:985`, D4), but it is now a public regression set, not a held-out set.
- **Amendment 5 added a "Layer 2: historical real-world cases" evaluation layer** (`AMENDMENT-5-three-layer-evaluation.md:15–16`):
  real, publicly disclosed vulnerabilities used as test targets, which must be "held out of any knowledge library the engines read"
  (line 25). This draws from **the same historical sources** the library wants (DeFiHackLabs, contest findings). The two must be
  partitioned (§5.3 and §12 task 1).
- **G-SEAL is paused** (Amendment 5 item 2) and S1's first draft was discarded after development-side exposure (`9c65ab2`;
  `eval/exposure.json`). The design's gate "after the USX slice's verdict (G7)" (design line 62) is therefore far off; §14 D-5 asks the
  owner what replaces it.

---

## 3. The originally intended sources (owner addition 1)

Licence and terms are as recorded in this repository; none was re-read on the web for this audit. "Fields" = what the source can supply
for: **RC** root cause · **SEQ** exploit sequence · **AFF** affected contracts/functions · **FIX** remediation · **PoC** Foundry PoC.
Nothing has been acquired from any source (§2 row 2).

| source | what the design said | acquired? | licence / terms as recorded | fields it can supply | quality and contamination risks |
|---|---|---|---|---|---|
| **DeFiHackLabs** (SunWeb3Sec) | **ingest metadata and lessons** (design lines 69, 174, 203); "917 incidents" | no | **Apache-2.0** [C, design line 1074, read 2026-11-29]; "educational purposes" disclaimer | SEQ: yes (the PoC is the sequence); AFF: addresses and protocol, rarely function-level [A]; RC: short header comment [A]; FIX: rarely; **PoC: Foundry, but most fork mainnet via RPC** [A, design line 174; prereg §2.1] → **not runnable here** (no RPC; E-ALLOW TC5 forbids `createSelectFork`/`rpc`, `policy.ts:34`) | community-maintained, uneven root-cause text; heavy overlap with **Amendment 5 Layer 2** candidates (real disclosed exploits) → must be partitioned; very likely in model training data (design §17.7) |
| **SWC Registry** | **ingest as taxonomy, not findings** (lines 69, 173, 202) | no | **MIT** [C, line 1079]; unmaintained since 2020 | RC: class definitions; FIX: generic remediation; small examples; no SEQ/AFF; no Foundry PoCs | outdated classes (pre-0.8 arithmetic); same classes as SmartBugs/SolidiFI, so examples must not be used as retrieval content in any evaluation that uses those sets |
| **Trail of Bits `publications`** | **ingest under CC-BY-SA-4.0** (lines 69, 169, 199); PDFs, costly extraction | no | **CC-BY-SA-4.0** [C, line 1078]: attribution + **share-alike on derived text** → K-D7 open | RC, AFF, FIX (recommendations): yes, high quality; SEQ: sometimes; PoC: rarely, code lives at the client's repo | unstructured PDFs (model extraction needs G8 and budget); not only smart contracts; share-alike may bind derived summaries or datasets → **owner/legal decision** |
| **Web3Bugs** (ICSE 2023) | **reference and classification aid** (lines 177, 207) | no | repository **MIT** [C, line 1082]; the underlying Code4rena reports carry **Code4rena's status (UNVERIFIED terms)** | a classification of C4 bugs by oracle type (taxonomy, not findings); contest-version contracts; RC via the linked reports | academic labels may disagree with judges; contests are public → pre-cutoff only; useful as a second annotator for taxonomy agreement |
| **Code4rena findings repos** | **high value, reference-only** until terms are read (lines 165, 195) | no | **no licence visible** [C, line 1083]; ToS snippets (CC0 for warden background IP; ML-training restriction on sponsors) **UNVERIFIED** (line 1092); `robots.txt Allow: /` [C] | RC, AFF (file#L links resolvable at the contest commit), FIX (mitigation), PoC: often Foundry tests inside findings, local (no fork) in many cases [A] | judge ≠ reproduced; duplicates; **ML-training terms UNVERIFIED → no training use until legal review**; post-cutoff contests reserved (design line 759) |
| **Sherlock judging repos** | **high value, reference-only** (lines 166, 196) | no (the production collector fetches **bounty programme listings**, not judging repos: ROADMAP §3★, "Sherlock 41") | **no licence visible**; no terms page (404) [C, `docs/source-access-decisions.md:24`] → **UNVERIFIED terms** | RC/impact/PoC/mitigation sections per issue [C, design line 166]; PoCs often Foundry | **USX is a Sherlock programme** (`sherlock:273`, `docs/research-runs/usx-scope-evidence.md:3`) on `scroll-tech/usx-contracts@9e97256…` (line 6). Any Sherlock or other public finding about USX or Scroll's USX contracts would be target-specific leakage → **reserve the repository (all commits) and every record that names it** (§5.3) |
| Solodit, Immunefi, Cantina | reference only / blocked / blocked (lines 70–71, 194–198) | no | Solodit terms UNVERIFIED; Immunefi ToS §4 forbids automated access; Cantina robots disallow `/api/` [C, `source-access-decisions.md:26–27`] | — | human-entered references only |
| SmartBugs-curated, SolidiFI | **reserve for evaluation** (lines 172, 176) | no (SmartBugs fetched at scoring time by Layer 1, not stored in the repo, `eval/layer1/REGISTRATION.md` §2) | Apache-2.0 / MIT [C] | — | never retrievable; SmartBugs now a public regression set |
| not-so-smart-contracts | dev-only (line 170) | used as dev data (`eval/exposure.json`) | Apache-2.0 | — | `seen`/`tuned` for several engines; never evaluation evidence |
| DeFiVulnLabs, DAppSCAN | owner decision; no licence found (lines 175, 178) | no | **none found** [C] → reference-only by default | Foundry tests (DeFiVulnLabs) | public solutions in training data (prereg §2.1 table) |

### 3.1 Per-source ingestion status (one row per source; nothing counts as integrated because a design lists it)

"Ingestion status" uses the ladder **designed → acquired → normalised → validated**; a source is at the highest step for which a
repository record exists. **Usable records** counts rows actually ingested and usable by AgentSmith, never the source's public size.

| source | access and terms (as recorded in the repo) | ingestion status | provenance recorded? | validation performed | usable records | supports retrieval / training |
|---|---|---|---|---|---|---|
| **DeFiHackLabs** | git; Apache-2.0 + "educational purposes" disclaimer [C, design lines 174, 203, 1074; read 2026-11-29 by the design session, not re-read] | **designed** only (design §4, §8). Not acquired: no clone, data file, table or commit on any ref | no (no record exists to carry provenance); the design specifies the fields (lines 230–237) | **none**: no PoC has been run (most need RPC forks, [A] design line 174; forks are forbidden by E-ALLOW TC5, `policy.ts:34`, and by the no-network sandbox) | **0** | **neither today** (no data). Potentially: retrieval of metadata and sequences (licence permits); training only after D-6 cutoff and the §8 gates; PoCs cannot reach high confidence without a local reproduction |
| **SWC Registry** | git; MIT; unmaintained since 2020 [C, design lines 173, 202, 1079] | **designed** only (as taxonomy) | no | none (no mapping to `engine/classes.ts` written) | **0** | **neither today**. Potentially retrieval-side *taxonomy* only (not findings); its examples are not training data (same classes as reserved SmartBugs/SolidiFI) |
| **Trail of Bits publications** | git; CC-BY-SA-4.0, share-alike on derived text [C, design lines 169, 199, 1078]; whether share-alike binds summaries/datasets is an **owner/legal decision** (K-D7) | **designed** only | no | none | **0** | **neither today**. Retrieval possible after K-D7; training **blocked** until the share-alike question is decided |
| **Web3Bugs** | repository MIT [C, design lines 177, 207, 1082]; the underlying Code4rena reports' terms **UNVERIFIED** → owner/legal decision | **designed** only (as classification aid) | no | none | **0** | **neither today**. Potentially a taxonomy reference and a second annotator for κ (5.6-KL-2); not a training source until the Code4rena terms are read |
| **Code4rena** findings repos | git; **no licence visible** [C, design line 1083]; ToS (incl. a reported restriction on ML training) **UNVERIFIED** (line 1092) → **owner/legal decision** (D-4) | **designed** only, reference-only | no | none (no finding parsed, no judge label checked) | **0** | **neither today**. Retrieval as reference-only pointers after D-4; **training: no** until terms are read |
| **Sherlock** judging repos | git; **no licence visible**; no terms page (404) [C, `docs/source-access-decisions.md:24`; design line 166] → **UNVERIFIED**, owner/legal decision. The production collector reads Sherlock **programme listings** (ROADMAP §3★), which is not finding ingestion | **designed** only, reference-only | no | none | **0** | **neither today**. Reference-only retrieval after D-4; training no. USX is Sherlock programme 273 → any USX record is reserved (D-7) |
| **Solodit** (Cyfrin) | API key required and terms **UNVERIFIED**; hosts unreachable from the design session [C, design lines 13–15, 164, 194] → owner decisions K-D2/K-D3 | **designed** only, reference-only | no | none | **0** | **neither**: terms unread; an aggregator that republishes other platforms' findings (duplicate risk) |

**Totals [C]: 0 usable records from 0 acquired sources; 0 PoCs run; 0 labels independently checked; 0 sources integrated into an engine.**

**Sealed and reserved target lists that the library must not overlap [C, names only].** USX target repository
`scroll-tech/usx-contracts` (and its OFT, diamond, vault files, `usx-scope-evidence.md:14–34`); USX sealed S1/S2 (not yet authored;
the first S1 draft discarded; only commitments will ever be in the repo, prereg §2.8 item 4); D set and EX01 (never reused, prereg
lines 965–966); `eval/heldout`, `heldout2–5`, `benchmark-b` (sealed corpora; contents not opened); heldout5/corpus-5 (not acquired;
real repositories to be selected by T-180); the Amendment 5 Layer 2 target set (not yet specified); the **Grok blind rediscovery
reference finding** (ROADMAP §2 E, lines 81–85: "stays hidden from the research pipeline"; the Alchemix V3 candidate must not enter
the library either). Whether any public source already contains USX-specific findings is **UNVERIFIED** (no network); the reservation
makes the question moot by excluding the repository and anything linked to it.

---

## 4. USX sealed-evaluation isolation: how it is stated, and how it is (or must be) enforced

### 4.1 How the rules are stated (quoted)

- Prereg §2.13 (`PREREGISTRATION.md:389–398`): "**No knowledge library, external audit corpus, imported dataset or retrieval index** is
  available to any arm. All arms use only what exists at their frozen commit, the pinned tools image, and the instance under test." …
  "**Mechanical check.** `FREEZE.json` records `arm_data_sources` … The harness enumerates the paths mounted into each run and the
  non-empty tables of its database … and **refuses to run** on any difference."
- Prereg §8 (`:959`, `:960–966`): out of scope: "Any knowledge library, external audit corpus, imported dataset or retrieval"; a later
  library ON/OFF experiment uses "**its own newly authored sealed sets**. **S1, S2, the D set and EX01 of this slice must never be
  reused**".
- Amendment 5 item 4: "**Data-source rule (prereg §2.13): unchanged and reaffirmed.** No external corpus is an arm input. A Layer-2 case
  used as a test target is held out of any knowledge library the engines read."
- Slice plan §14 (`usx-vertical-slice-plan.md:826–832`): "**Nothing of it is available to any arm in this slice**".
- Design §17A.4 (lines 879–883): during the slice the library is "**absent**, not merely off: no Layer A or C tables in the slice's
  disposable databases; no library code in commit F; no library-derived template among the slice's v1 templates", and library work
  "never merged into F or into the slice's branch before G7" (line 892).

### 4.2 What enforces it technically today, and what does not

| control | what it enforces | state |
|---|---|---|
| Sealed sets encrypted to owner-held `age` keys; plaintext only on isolated VMs; repo holds commitments only (prereg §2.8–§2.9) | development and any library builder never see sealed cases | designed; G-SEAL paused (Amendment 5); key custody rule KEY-1 |
| Isolated author/evaluator VMs (Option B), outbound **drop** except a filtering proxy to `api.anthropic.com`, `claude.ai`, `console.anthropic.com`, `platform.claude.com` (`benchvm.sh:29–31`, README "lock") | an evaluator VM cannot fetch a library or any public corpus during evaluation | built and tested (`deploy/bench-vm/tests/RESULT-lock-test-2026-11-29.log`) |
| Forge runs in a no-network namespace (`deploy/tools/sandbox.sh:3, 45`) | a test cannot reach any network | built |
| E-ALLOW default deny; TC5 forbids `ffi`, `readFile`, `readDir`, `projectRoot`, `setEnv`, `createSelectFork`, `rpc`… (`policy.ts:31–34`) | an arm's Foundry test cannot read a library file from disk or fork a chain | built; AT-ENF acceptance result committed (`engine/enforcement/at-enf/result.json`) |
| Fresh disposable DB per (arm, instance); exact-key recall off in sealed arms (prereg §2.13) | no state carries between arms | specified |
| **`arm_data_sources` check: enumerate mounts and non-empty tables, refuse on difference** (prereg §2.13, §4.0) | the only control that would catch a library table or path leaking into an arm | **specified, NOT IMPLEMENTED** on any branch |
| Canary grep over all git objects, DB dumps and session metadata (plan §13.3 V-I3) | detects sealed content leaking into development (and so into a library built there) | specified as a G5 / pre-decryption procedure |
| Library reservation registry, retrieval filter, near-duplicate guard, frozen snapshot (design §17) | library-side exclusion | **not built** |

**Conclusion.** Isolation is enforced today by **absence** plus network and cheatcode locks that would also block a library at
evaluation time. It is not yet enforced by a library-aware, auditable control. Required before any library content exists [P]:
1. **Reservation registry** (design §17.1), fail-closed, covering every list in §3 above.
2. **`arm_data_sources` / library-absent check**, implemented once, used by the USX harness (prereg §2.13) and by every later
   evaluation. It refuses if a candidate commit's tree contains a library data path, if a migration/draft in F creates a `reference_*`
   or `library_*` table, or if an arm's DB has a non-empty library table.
3. **Storage separation.** Library content (Layer A rows, blobs, snapshots) never lives in the code repository's tree, so a frozen
   commit F, a `git bundle` given to an evaluator, or the bench-VM kit (`benchvm.sh` `kit` fetches the repo at a pinned commit) cannot
   carry it. Only schemas, code and the reservation registry are committed.
4. **Audit trail.** Every recall writes the evaluation id, filter version, reservation-set hash and removed count (design §17.2);
   evaluations record `library_snapshot_sha256` or `absent` in `FREEZE.json`.
5. **Custodian-run near-duplicate guard** for new sealed sets (design §17.3): only counts and library ids leave the evaluator VM.

### 4.3 The Phase 5.8 benchmark rule: demonstrated, not specified

**Rule [P, for the owner to adopt in ROADMAP §2 N].** The library (any Layer A/C content, snapshot, dataset release or retrieval
index) stays out of **all** sealed and held-out evaluation material, and out of any environment that holds such material, until its
isolation and leakage controls have been **demonstrated by recorded tests**. A specification, a design section or a policy statement
does not satisfy this rule. Until the demonstration exists, no library content may be loaded into a database, VM or commit used by
any arm of any sealed or held-out evaluation, and no library-ON arm may be preregistered.

**Required demonstration (gate G-KISO, all recorded, all must pass) [P]:**

| # | demonstration | how | pass |
|---|---|---|---|
| KISO-1 | **Sealed runs cannot reach the library (negative test)** | build a canary library (a few synthetic records with unique canary strings, never real content) in a disposable DB and a library data path; start an A0 (no-library) run through the real harness path with the checker wired in; separately, plant the canary table/path into the run's DB and mounts | the clean run proceeds and its `arm_data_sources` record shows no library table/path; every planted variant is **refused before any engine runs**; refusals logged |
| KISO-2 | **Network and file reach** | inside the evaluator sandbox / bench VM lock, attempt to reach the library store (DB host, blob path, git remote) from engine code and from a Foundry test | all attempts fail (sandbox `--net`, benchvm drop policy, E-ALLOW TC5 refusal); results logged |
| KISO-3 | **Retrieval filter fails closed** | recall with an evaluation id over a canary library whose items are reserved for it, linked by `derived_from` and by `reference_links`; recall with an unknown id | 0 reserved ids returned; unknown id → error; removed count recorded |
| KISO-4 | **Frozen-commit cleanliness** | the checker over F (or the candidate F) and over the bench-VM kit commit | no library data path; no migration/draft creating library tables in what the arms load |
| KISO-5 | **Target-overlap check** | the custodian runs the near-duplicate guard (shape hash, token Jaccard, trigram, repository@commit match) between the library snapshot and the target list **inside the evaluator environment**; repository-level check against the reservation registry (USX `scroll-tech/usx-contracts`, corpus-5, Layer 2 targets, Grok reference) | overlap above the preregistered threshold → ids added to the reservation before any ON arm; overlap in a seeded answer → item scored `contaminated`; only counts and library ids leave the environment |
| KISO-6 | **Canary grep** | V-I3 extended to the library store and dataset releases | 0 hits of sealed-set canaries in the library; 0 hits of library canaries in A0 run artefacts |
| KISO-7 | **Tamper/restart** | design R3 and R6 (lines 666, 670): altered record refused on re-hash; reservation still enforced after restart | both pass |

Only after G-KISO passes may 5.8-KL-5 preregister an ON arm, and even then only against **new** sealed sets. The USX slice's own
sealed sets (S1, S2, D, EX01) are never used with any library arm (prereg lines 965–966).

---

## 5. Two separate deliverables (owner addition 2)

### 5.1 Deliverable A: the searchable Reference Library (retrieval support)

| aspect | rule [P] |
|---|---|
| purpose | hints during investigations: hypothesis formulation, prioritisation, template choice, duplicate/prior-art triage |
| quality bar to be **stored** | provenance complete (source, `source_ref`, URL/commit, `content_sha256`, extractor@version, licence, `use_mode`); verbatim source class kept; status vocabulary (design line 448) |
| quality bar to be **retrieved by an engine** | not reserved; `use_mode ∈ {ingest, reference_only}`; preconditions present; classification mapped by a versioned mapping |
| quality bar for **high confidence** (`agentsmith_reproduced`) | a qualified Layer C fixture: test fails on vulnerable, passes on safe twin, controls pass, recorded run (design §6.3, §8 step 11) |
| versioning | append-only rows, `supersedes_id`; `library_snapshots` Merkle hash per evaluation |
| access | engines read only through `recall_memory` with an `evaluation_id`; humans read through the hub; no export of reference-only text |

### 5.2 Deliverable B: curated Model-Training Datasets (calibration, training, benchmarking)

| aspect | rule [P] |
|---|---|
| purpose | future classifiers/rankers and calibration (§8); benchmark construction for Layer 2 |
| quality bar | **stricter**: only `use_mode = ingest` sources whose licence/terms permit ML use (Code4rena/Sherlock excluded until legal review; CC-BY-SA only if K-D7 allows); labels with **independent double annotation** and recorded agreement (Cohen's κ per field, target ≥ 0.6 [P]); every positive label `platform_judged_valid` at least, and a separate high-confidence tier `agentsmith_reproduced` |
| splits | **temporal** (all training items dated before cutoff T, all evaluation targets after) and **target-disjoint by code family** (`docs/ml-readiness.md:41–42`: hash of normalised component content, shared-base clustering) |
| versioning | immutable dataset releases `dataset@vN` with a manifest (item ids, content hashes, split, licence per item, cutoff T, mapping version), sha256 committed; a dataset card |
| access | not readable by any engine at runtime; used only in an approved training or evaluation job; datasets derived from a reserved item are themselves reserved |
| leakage register | every dataset release gets an `eval/exposure.json` entry per capability trained on it (`trainingExposure` field already exists) |

A record may appear in both deliverables, but its admission to B is a separate decision with its own checks. B never reads A's
`reference_only` text.

### 5.3 Partitions that both deliverables obey

Every historical case is assigned to exactly one of: **library-eligible**, **Layer-2 evaluation target**, **reserved (sealed/held
out)**, **dev-only**. Assignment is by preregistered rule (date cutoff T, source, code family), recorded in the registry before
ingestion, and never changed after a case is seen by development.

---

## 6. Development plan mapped to Phase 5.5–5.8 workstreams

The design's stage names (L0–L8) and draft names (K0–K4) are kept as identifiers; they are placed under the ROADMAP phases, not a new
milestone system. "Gate" lists who must approve; every gate is the owner's.

### 6.1 Phase 5.8 (Frozen benchmarks and measurable learning): isolation, datasets, versioning, evaluation

| item | delivers | depends on | acceptance criteria |
|---|---|---|---|
| **5.8-KL-1 = L1 isolation first** | `eval/reserved-sources.json` (`agentsmith-reservations/1`) with every list of §3; `library-exposed` status; fail-closed loader; the library-absent / `arm_data_sources` checker; K0 draft (`evaluation_reservations`, `library_snapshots`, empty library) | G-K0 (K-D1). May run during the slice: adds no content (design line 949) | unit tests: unknown evaluation id fails closed; reserved id never returned; checker refuses a tree with a library path, a migration creating a library table, a non-empty library table; zero library content in the commit |
| **5.8-KL-2 acquisition and provenance (L2 part 1)** | `reference_sources` seeded with §3 verdicts; per-source G-SRC record (licence, terms, hosts, use mode, citation format) | KL-1; K-D2/K-D3/K-D7 | no source enters without a G-SRC row; every record cites source, commit/date and hash; reference-only sources store no text beyond short quoted spans |
| **5.8-KL-3 normalisation and dedup (L2 part 2)** | K1 draft; parsers for SWC, DeFiHackLabs headers, (if approved) Sherlock/C4 issue structure; exact and rule-based dedup; open `reference_links` | KL-2; 0018 (`external_references`) | golden-file tests per parser; re-run on unchanged sources processes 0 documents; duplicate candidates decided by a human |
| **5.8-KL-4 dataset releases (deliverable B, data only)** | `dataset@v0` manifest + card; temporal and code-family splits; leakage report | KL-3, KL-6 (labels), K-D4 (cutoff T) | 0 items after T in training splits; 0 code-family overlap across splits; 0 reserved items; κ reported per field |
| **5.8-KL-1d isolation demonstrated (G-KISO)** | the recorded tests KISO-1…KISO-7 of §4.3 | KL-1a–c; the checker wired into the harness path (owner-approved) | all seven pass and are recorded; until then no library content enters any sealed/held-out environment and no ON arm is preregistered |
| **5.8-KL-5 evaluation (L6–L7)** | preregistration; new sealed sets authored after the snapshot freeze; OFF/ON/PLACEBO (+ trained-model arms only if §8 is ever approved); scorecard rows filled | KL-1d (**G-KISO passed**), 5.5-KL-1, 5.6-KL-1; G-PREREG-K, G-SEAL-K | §10 |

### 6.2 Phase 5.6 (Independent challenge and review): classification review and reproduction validation

| item | delivers | depends on | acceptance criteria |
|---|---|---|---|
| **5.6-KL-1 = L5 reproduction validation** | K3 draft (`test_fixtures`, `fixture_runs`); ≈ 12 independently authored vulnerable/twin pairs across the six transfer classes (design lines 606–613); `reference_assessments` writes `agentsmith_reproduced` / `not_reproduced` / `contradicted` | KL-3; 0024–0026 (memory core), 0030 registry | each fixture: fails on vulnerable, passes on twin, controls C-NOOP/C-PRIV/C-HONEST/C-TWIN recorded; only reproduced entries may carry high confidence; a fork-requiring PoC stays `needs_rpc`, never high confidence |
| **5.6-KL-2 independent classification review** | taxonomy v1 (internal classes of `engine/classes.ts` + the five unmodelled classes + SWC mapping); two independent annotators per record (different sessions; blinded to each other; Web3Bugs/SWC as a third reference), disagreements adjudicated by a human (`ground_truth_adjudications` pattern) | KL-3 | κ ≥ 0.6 [P] per field on a preregistered sample before a class is used for retrieval keys or datasets; disagreements preserved |
| **5.6-KL-3 prior-art triage** | `claude-prior-art` reads Layer A through `external_references` (A40 for external sources) | KL-3, A40 | suggestion only; `duplicate` outcome stays human-only (`capabilities.ts:125`) |

### 6.3 Phase 5.5 (Specialist research intelligence, incl. 5.5A Weirdness and 5.5-APEX): retrieval integration

| item | delivers | depends on | acceptance criteria |
|---|---|---|---|
| **5.5-KL-1 = L4 retrieval integration** | library keys in `recall_memory` (system-understanding plan §3.3); `source = library` template/invariant registrations; library-cited decision features; the retrieval record of §9 | KL-1, KL-3, 5.6-KL-1, M1 (`recall_memory`), 0010→0021; G-K4; the slice gate that replaces G7 (D-5) | the 9-step workflow of design §9 (lines 504–513) runs end to end on a dev fixture; every retrieved id appears in a retrieval record; nothing retrieved under an evaluation id is reserved |
| **5.5-KL-2 vulnerability family entries** | the four family entries of `grok-lessons-proposal.md` §6.4 (GL-11, M9) as Layer A/C records | KL-1, 5.6-KL-1 | each family fixture fails on vulnerable, passes on twin |

Per-engine detail: §7.

### 6.4 Phase 5.7 (Research dossiers and reporting): provenance visible to humans

| item | delivers | depends on | acceptance criteria |
|---|---|---|---|
| **5.7-KL-1 provenance in dossiers** | the dossier lists, per hypothesis, the retrieved and cited library ids, their source citation and licence, status, and influence class; `known_public` / `duplicate_of_external` marking (design lines 737–742) | 5.5-KL-1 | a dossier built twice has the same hash; every cited library id resolves to a record with provenance; reference-only text is never reproduced beyond quoted spans |

### 6.5 Order and dependency summary

KL-1 (5.8, incl. KL-1d = G-KISO before any content touches an evaluation environment) → KL-2 → KL-3 → {5.6-KL-2, 5.6-KL-1} → 5.5-KL-1 → 5.7-KL-1 → 5.8-KL-5. KL-4 (datasets) runs after 5.6-KL-2 and needs no
engine integration. KL-1 may start during the slice; KL-2/KL-3 may be prepared on a separate branch and not merged into any F
(design line 960); anything touching an engine path waits for the gate the owner names in D-5.

---

## 7. Retrieval (use A): which engines, which step, which interface (owner addition 3)

The design's central finding holds [C, design lines 41–51]: the deterministic engines cannot read text, so retrieval helps them only
through **compiled checks** (registered templates/invariants/fixtures) or **decision features**; free text helps only model routes.

| engine | step (`engine/steps.ts` / plan §3.3) | knowledge kind | interface | what it may change |
|---|---|---|---|---|
| Structural specialists (5.5) | `investigate_target`; offline between versions | class coverage gaps; precondition checklists | none at runtime. Offline: Layer A → new rule proposals, preregistered as a new candidate version (Sentinel §7.2) | a new frozen version, never the running one |
| Slither (external) | triage after the tool run | detector→class map; precondition checklist per class | decision feature `library_match` on a 0010 candidate | triage order and verdict suggestion, not the detector output |
| Weirdness (5.5A) | prioritisation of W-questions | historical frequency and confirmed lessons per pattern and protocol type | decision feature on scheduling; v0 is frozen (`weirdness/PREREGISTRATION.md`), so only a new preregistered version may consume it | which question is investigated first |
| APEX (5.5-APEX, shadow) | hypothesis formulation / invariant choice | invariants and exploit sequences by protocol type | `invariant_registrations` with `source = library`, registered before the campaign (design lines 844–851) | candidates only; shadow records are never evidence |
| Structural path selection / 0010 scheduler | `decide_next` | mechanism and protocol-type matches | cited feature `library_match = {value, source: "reference_finding:<id>@snapshot:<sha>"}` (design line 855) | ranking of leads |
| Foundry reproduction (templates, invariant engine) | reproduction step | qualified Layer C templates/fixtures | registry entries (`REGISTRY_SHA256` changes → new version) | which registered template runs; verdict still by oracle and controls |
| Claude specialists / model routes (attended; API later under G8) | hypothesis formulation | top-k records with ids, as a cited context | prompt prefix with ids; rationale must cite `ref:<id>` | hypotheses whose rationale cites ids; reviews never evidence |
| `claude-prior-art` | challenge/triage | same-code public findings | `external_references` | duplicate/related/novel suggestion |

**Avoiding indiscriminate injection [P].**
1. Retrieval is **keyed**, not free-text: class + mechanism tokens, protocol type/standard, dependency identity, code-shape hash
   (design lines 487–492). No "give me everything about reentrancy".
2. **Top-k cap** per (engine, step), preregistered (e.g. k ≤ 5), and a minimum applicability label (`related` or stronger).
3. **Precondition gate**: a record becomes a hypothesis only if its preconditions are checked against the target (design §13 "missing
   precondition" control); otherwise it is logged `retrieved_irrelevant`.
4. Library items are always **hints**, entering only as registered checks or cited features (design lines 494–497).
5. `exact_public` matches trigger the known-issue rule: never counted as novel (design line 492).
6. Every retrieval is logged (§9); an unlogged retrieval path is a defect.

---

## 8. Training (use B): feasibility, and why nothing is trained now (owner addition 4)

**No training is proposed.** `docs/ml-readiness.md` line 8 ("No training, shadow deployment or live use is approved") and the
threshold of ≥ 200 adjudicated real-code outcomes (line 60; `c4-gap-reconciliation…` B.5) stand.

| task | feasibility from historical public data [P/A] | main obstacles |
|---|---|---|
| vulnerability classification | plausible as a baseline; labels exist (source classes) but taxonomies differ per source | label noise (judge ≠ truth); taxonomy mapping needs κ; old-Solidity bias (SWC/SmartBugs) |
| root-cause prediction | weak: root causes are free text; needs the structured precondition schema first | annotation cost; reference-only sources cannot be redistributed |
| prioritisation (which lead to investigate) | **only from AgentSmith's own outcomes** (Layer B), not public data: public sources have no negatives of our leads | < 200 outcomes; currently 0 in production |
| exploit-pattern recognition | plausible for sequences (DeFiHackLabs) but PoCs need RPC → unverifiable here | fork-only PoCs; training-prior overlap (models already saw them) |

**Preconditions before any training proposal** (each a recorded gate): dataset release (§5.2) with provenance and licence per item;
double-annotated labels with κ; leakage controls (code-family, temporal, reserved-set exclusion, near-duplicate guard against
evaluation targets); a temporal and target-disjoint evaluation split whose targets postdate the training cutoff; a non-ML baseline
(rules + retrieval) to beat; budget approval (G8 for any API). The model-training arm in §10 exists only if all hold.

---

## 9. Retrieval provenance for Sentinel (owner addition 5)

Sentinel (I8, `usx-multi-engine-integration-roadmap.md:210–212`; `sentinel-plan.md`) will compare **no-library / retrieval /
trained-model / combined** arms. It reuses the library's scorecard, integrity rules and reservation registry (`sentinel-plan.md:57,
387`). The library must emit, per (hypothesis × retrieved item), a record `agentsmith-retrieval-record/1` [P]:

| field | meaning |
|---|---|
| `retrieval_id`, `run_id`, `hypothesis_id` (nullable until a hypothesis exists), `decision_id` | joins to 0007 / 0010 |
| `engine_id@version`, `step_key` | who asked and where |
| `arm` | `no_library` · `retrieval` · `trained_model` · `combined` · `placebo` |
| `evaluation_id` (or `none`), `reservation_set_sha256`, `filter_version`, `removed_count` | proof of exclusion (design §17.2) |
| `library_snapshot_sha256` (or `absent`), `class_mapping_version` | what was searchable |
| `query_keys` | the keyed query (class, mechanism tokens, protocol type, shape hash) |
| `results[]`: `item_id`, `rank`, `applicability` (`exact`/`carried`/`related`/`exact_public`), `verification_status`, `use_mode`, `source_key` | what came back |
| `presented_ids[]`, `presented_tokens` | what actually reached the engine or prompt |
| `cited_ids[]` + citation channel (`decision_feature` / `rationale` / `registration`) | influence channel (c4 B.3 rule) |
| `influence_class` per id | `available_unused` / `retrieved_irrelevant` / `influenced` / `improved` / `led_to_verified` (design lines 707–717) |
| `ablation_ref` | the counterfactual run that justifies `improved` |
| `outcome_id`, `tier` | joins to the human outcome and finding tier |
| for `trained_model`: `model_id@version`, `dataset_release_sha256`, `training_cutoff`, `prediction`, `stated_strength_bin` | trained-arm provenance |
| `cost`: tokens, $, wall time | effectiveness |

**Metrics Sentinel computes from these [P]** (per arm and per class, never pooled only): detection (tier-2 matches; Δ ON−OFF and
ON−PLACEBO); prioritisation (rank of eventually confirmed leads; time and cost to first verified finding); reproduction rate;
precision (tier-2 FP rate, decoy alarm rate, historical-bug false-alarm rate); coverage (classes examined vs `not_modelled`); share
`known_public` vs novel; retrieval recall@k on a labelled query set; citation rate (cited ÷ presented); per-record track record
(influenced → confirmed / refuted); calibration per strength bin; **reserved-leak count (must be 0; any leak voids the result)**.
The record is written at retrieval time (append-only) and completed at hypothesis closure.

---

## 10. Evaluation design

**Arms [P].** All share frozen engine commit F, the same budgets and fresh disposable DBs per (arm, instance).

| arm | library access | purpose |
|---|---|---|
| A0 **no library** | absent (checker-verified) | baseline |
| A1 **retrieval** | frozen snapshot σ through `recall_memory` | value of retrieval |
| A2 **placebo** | snapshot σ′ of matched size and field distribution with class and precondition labels shuffled within strata (design line 870), or an irrelevant corpus of matched size | separates "more context" from "relevant knowledge" |
| A3 **trained model** (only if §8 gates pass) | a model trained on `dataset@vN`, no retrieval | value of training |
| A4 **combined** | σ + compiled Layer C checks + (if any) the trained model | the operating configuration |
| A1c optional **text-only** | σ without Layer C | splits the channels (design line 870) |

**Targets.** New sealed sets authored **after** σ and any dataset cutoff are frozen, by separate author sessions briefed with the class
list only, in the isolated environment (prereg §2.1, plan §13), never S1/S2/D/EX01 (prereg lines 965–966). Plus, where licensing
allows, a **time-split real-code set**: contests/incidents published after cutoff T, disjoint by code family. Each target has
vulnerable, safe-twin and decoy variants (design §13).

**Metrics per arm.** Recall and precision (tier-2 strict matching, prereg §3.1–§3.2); FP rate (tier-2 FP, FPR_ctrl on twins, decoy
alarms, historical-bug false alarms); reproduction rate (qualified tests under controls); **novel-vs-memorised**: a match counts as
novel only if the target postdates σ, passes the near-duplicate guard and is not `exact_public`; otherwise it is reported as
`known_public`/`contaminated` separately; root-cause accuracy; cost per verified finding.

**Decision rule (preregistered, design lines 872–873).** Library credited only if A1 > A0 **and** A1 > A2 with an attribution chain, and
FP(A1) ≤ FP(A0). A1 ≈ A2 → no library-value claim. FP(A1) > FP(A0) → stop and demote records. Any reserved leak → void.

**Preregistration requirements.** Committed before any sealed item is decrypted: arms, σ hash, σ′ construction and hash, mapping and
filter versions, top-k, metrics, thresholds, sample sizes and power statement, the decision table, the leakage checks and their
thresholds; F and the frozen baselines (`88031fc`, `REGISTRY_SHA256`, `RULES_SHA256`, tools-lock) unchanged; changes only by dated
amendment with loss of held-out status (prereg §6).

**Isolation of the new sealed sets, enforced and audited.** Same custody as USX (owner-held age keys, isolated VMs with the benchvm
lock, KEY-1, V-I0…V-I6, AS2); the library-absent checker on A0 and the σ-hash check on A1/A2/A4 at the start of every run (refuse on
mismatch); the custodian runs the near-duplicate guard inside the evaluator VM before A1 and adds overlapping ids to the reservation
(design §17.3); canary grep of all git objects and DB dumps including the library store; `FREEZE.json` records the evaluation id,
reservation-set hash and per-arm `arm_data_sources`.

---

## 11. Risks

| risk | how it happens | mitigation |
|---|---|---|
| **Leakage into USX or new sealed sets** | library built on the same sources sealed authors draw on; USX-specific public findings; library data committed into F | §4.2 controls 1–5; reservation of `scroll-tech/usx-contracts`; storage outside the repo; checker refuses |
| **Layer 2 contamination** | historical cases used both as library content and as Layer 2 targets | §5.3 partition, decided before ingestion |
| **Memorisation instead of discovery** | engines/models recognise known exploits; models already trained on them (design §17.7) | novel-vs-memorised scoring; post-cutoff sealed targets; placebo arm; `known_public` never counted |
| **Licensing / terms** | C4/Sherlock no licence and UNVERIFIED terms (incl. reported ML-training restriction); CC-BY-SA share-alike; DeFiVulnLabs/DAppSCAN unlicensed | default reference-only; no training use without legal review; per-source G-SRC; no redistribution |
| **Poisoning by unverified entries** | wrong, disputed or malicious records (a PR to a public repo; a fake PoC) steer engines | status vocabulary; only reproduced entries high-confidence; per-record track record and demotion rule (design lines 534–544); content hashes; human-decided links; library items are hints only; source text treated as data, never instructions |
| **No runtime consumer** | deterministic engines ignore text, ON = OFF | compiled checks and decision features (design §20 risk 2) |
| **Small samples** | 2–4 targets per class | report intervals; no pooled-only score |
| **Migration-number collision** | K-series 0035–0039 overlaps applied 0035 | owner assigns new numbers (D-8) |

---

## 12. The first three concrete engineering tasks [P]

All dev-only, no library content, no Postgres needed for their unit tests, no change to frozen engines, `eval/` corpora, the
preregistration or E-ALLOW. Each needs the owner's go (K-D1 / G-K0) because task 1 adds a file under `eval/`.

**Task 1: Reservation registry and fail-closed loader (5.8-KL-1a).**
- Add `eval/reserved-sources.json` (`agentsmith-reservations/1`) listing: `usx-target` = `scroll-tech/usx-contracts` all commits and any
  record naming it; `usx-sealed-S1/S2` by commitment hash (when they exist) and the discarded S1 draft (by its exposure note);
  `usx-D`, `usx-EX01`; `eval-heldout`, `heldout2–5`, `benchmark-b` by manifest (names and sums only); `corpus-5` selection;
  `amendment5-layer2` (empty until specified); `grok-rediscovery-reference`; `smartbugs-curated@*`, `solidifi@*`; `crytic-nssc` (dev-only,
  excluded from retrieval in evaluations using it); `time-split-contests` (cutoff T, placeholder until K-D4); transitive `derived_from`.
- A pure loader `apps/api/src/library/reservations.ts` and unit tests: schema validation; unknown evaluation id → error; a reserved id
  or a record linked to one is never returned; empty registry is an error, not "nothing reserved".
- Acceptance: tests pass under `npm test` without `TEST_DATABASE_URL`; the file holds no corpus content (names, hashes, rules only).

**Task 2: `arm_data_sources` / library-absent checker (5.8-KL-1b).**
- A pure function + CLI that, given a commit tree listing, the mounted paths, and a list of (table, row count), refuses when: a path
  under the library data roots is present; a migration or draft in the tree creates a `reference_*`, `library_*`, `test_fixtures` or
  `knowledge_attributions` table; a library table is non-empty; or the observed list differs from the declared `arm_data_sources`.
- It implements the mechanical check prereg §2.13 already requires (currently unbuilt) without changing the frozen harness;
  wiring it into the USX harness is a separate, owner-approved step under the prereg's amendment rules.
- Acceptance: unit tests with synthetic trees and table lists (each refusal case and the pass case); mutation-tested like other
  gates.

**Task 3: K0 draft and the retrieval-record schema (5.8-KL-1c / Sentinel contract).**
- `db/drafts/k0-library-isolation/` with `evaluation_reservations`, `library_snapshots` and an append-only `library_retrievals`
  table holding `agentsmith-retrieval-record/1` (§9), with rollback, catalog-fingerprint test and runtime-grants overlay as the
  existing drafts have; applied only to disposable DBs (integration test run later by an approved session; not run here).
- A JSON schema + TypeScript validator for the retrieval record, with unit tests (no DB), so Sentinel and the dossier builder can
  depend on a fixed contract before any library content exists.
- Acceptance: schema unit tests; the draft is not in `db/migrations`; migration number chosen by the owner (D-8).

---

## 13. Proposed additions to `docs/ROADMAP.md` (PROPOSAL, not applied)

The owner may apply these verbatim; nothing has been edited.

**(a) In §2 Permanent decisions, after "M.":**

```
### N. Security Knowledge Library (cross-phase, 5.5–5.8; design only, recorded 2026-12-02)
Structured historical smart-contract vulnerability knowledge from approved sources (root causes, exploit sequences, affected contracts, remediation, Foundry reproductions, provenance and verification status), used (1) as keyed retrieval hints for the engines and (2) as separately curated, versioned datasets for calibration, benchmarking and (only after the ml-readiness gates) training. It is **completely excluded from the USX sealed evaluation** (prereg §2.13; Amendment 5 item 4) and from every sealed or held-out set, and stays out of all sealed evaluation material until isolation and leakage controls are **demonstrated by recorded tests** (gate G-KISO: sealed runs refuse a planted library, fail-closed filter, target-overlap check), not merely specified; enforced by a reservation registry, a library-absent check, frozen snapshots and a custodian-run near-duplicate guard. Its value is claimed only from a separately preregistered no-library / retrieval / placebo (/ trained-model / combined) experiment on **newly authored sealed sets**; frozen baselines and preregistered criteria are unchanged. The objective is verified knowledge and better discovery of unseen vulnerabilities, not memorising old exploits. Design: `docs/architecture/security-knowledge-library-design.md`; audit and plan: `docs/architecture/security-knowledge-library-audit-and-plan.md`. **Nothing is populated, integrated or approved; no source is approved.**
```

**(b) In the §3★ table, a new row after "5.8 Benchmarks":**

```
| **Security Knowledge Library (5.5–5.8)** | **designed** only | Design merged (`b2884be`); audit 2026-12-02: 0 records, no tables, no engine reads it, no evaluation | Owner: G-K0 (isolation-first L1: reservation registry, library-absent check, K0 draft); per-source approvals (none approved) |
```

**(c) Phase rows (§3 table), appended to the "Remaining gaps" cell:**

```
5.5: "Library retrieval integration (5.5-KL-1) not started; waits for 5.8-KL-1 and 5.6-KL-1."
5.6: "Library reproduction validation and independent classification review (5.6-KL-1/2) not started."
5.7: "Dossiers do not yet show library provenance (5.7-KL-1)."
5.8: "Library isolation first (5.8-KL-1: reservation registry, arm_data_sources/library-absent check, K0); dataset releases and the on/off/placebo experiment not started."
```

**(d) In §3★ "Next, in order", as a parallel documentation/dev-only track that does not displace items 1–5:**

```
- Parallel, dev-only, no content: Security Knowledge Library 5.8-KL-1 (isolation first) once the owner approves G-K0.
```

---

## 14. Open owner decisions

| id | decision | recommendation [P] |
|---|---|---|
| D-1 (= K-D1) | approve G-K0: tasks 1–3 (isolation first, no content) | yes |
| D-1b | adopt the Phase 5.8 rule of §4.3 (library out of all sealed material until G-KISO is demonstrated) | yes |
| D-2 (= K-D2) | per-source use mode. **Approved today: none.** Proposed: SWC (MIT) taxonomy ingest; DeFiHackLabs (Apache-2.0) metadata ingest; Web3Bugs (MIT) taxonomy aid; Code4rena and Sherlock reference-only; ToB pending D-3; DeFiVulnLabs, DAppSCAN reference-only; Immunefi, Cantina human entry only | as proposed |
| D-3 (= K-D7) | CC-BY-SA-4.0 (ToB) for derived text and datasets | legal view first |
| D-4 | Code4rena/Sherlock terms, including the reported ML-training restriction (UNVERIFIED) | no training use until read; K-D3 allows a read-only terms check |
| D-5 | what replaces "after G7" for engine-path stages, given G-SEAL is paused (Amendment 5) | an explicit owner gate after the first controlled investigation (ROADMAP §3★) and after task 2 is wired |
| D-6 (= K-D4) | cutoff date T for time splits and dataset releases | fix before any ingestion |
| D-7 | permanently reserve `scroll-tech/usx-contracts` and every record naming USX/Scroll's USX; partition rule between library and Amendment 5 Layer 2 | yes; partition before ingestion |
| D-8 | migration numbers for K0–K4 (0035–0039 collides with applied 0035) | assign after 0049, e.g. 0050–0054, recorded in the draft READMEs |
| D-9 (= K-D5, K-D6, K-D9, K-D10) | "Web3 Audit Corpus" identity; reserve list; authors/evaluators for new sealed sets; G8 for model extraction | unchanged from the design |
| D-10 | whether deliverable B (datasets) is wanted before any training approval | yes, as data-only releases |

---

## Sources read (repository, at `b9b1d8b` unless noted)

`docs/architecture/security-knowledge-library-design.md` (`42283d7`, branch `knowledge-library-design`; merge `b2884be`);
`docs/ROADMAP.md`; `docs/architecture/MASTER-ROADMAP-CONSOLIDATED-DRAFT.md`; `docs/architecture/usx-vertical-slice-plan.md` (§13, §14);
`docs/architecture/usx-multi-engine-integration-roadmap.md` (I8); `docs/architecture/sentinel-plan.md`;
`docs/architecture/system-understanding-plan.md` §3.3; `docs/architecture/grok-lessons-proposal.md`;
`docs/architecture/apex-weirdness-improvement-plan.md`; `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` (§2.1, §2.8–§2.13, §4.0,
§6, §8); `AMENDMENT-5-three-layer-evaluation.md`; `docs/research-runs/usx-scope-evidence.md`; `eval/exposure.json` (names and statuses);
`eval/layer1/REGISTRATION.md`; `docs/source-access-decisions.md`; `docs/ml-readiness.md`; `docs/apex.md`;
`db/migrations/0001_initial.sql`; `db/drafts/t144-research-memory/`; `db/drafts/s1-memory-core/README.md`; `db/runtime-grants.json`;
`apps/api/src/engine/capabilities.ts`, `reproduction/registry.ts`, `enforcement/policy.ts`; `apps/api/src/architecture-gaps.test.ts`;
`deploy/tools/sandbox.sh`; `deploy/bench-vm/README.md`, `benchvm.sh`. Not opened: `eval/heldout*`, `eval/benchmark-b`, any sealed USX
material.
