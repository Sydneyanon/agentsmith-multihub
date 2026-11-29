# Lessons from an external bounty pipeline: audit and proposal (design only, for owner review)

- **Status:** design only. Nothing here is implemented, approved, migrated or deployed. No code, schema, migration or other file was
  changed to write it. Written 2026-11-29 on branch `dev/research-readiness`.
- **Input:** a private handover describing a bounty pipeline that another assistant (Grok) runs on a separate machine. That handover
  is **not** in this repository and must never be added. This document describes its ideas **generically**. It names no person,
  no programme under research, no finding, no count from a private hunt, no path on that machine and no dashboard address.
- **Labels.** **VERIFIED** = read in this repository at the path cited. **PROPOSED** = a design in this document. **ASSUMPTION** =
  believed but not checked, with the reason.
- **Fixed limits (from the owner's brief).** No research on any target without the owner's explicit approval. Monitors propose and
  never start. Grok is not integrated as a runtime, a paid model route or a service. No engine submits a report or spends money.
  The web-bounty track is out of scope. Sealed and held-out material, the USX preregistration and its hash-locked documents, the
  author kit, frozen baselines and the cgroup/sandbox work (`apps/api/src/engine/tools/tool-host/**`, sandbox tests, cgroup files,
  `deploy/tools/sandbox.sh`, `scripts/tools-image.ts`, `deploy/bench-vm/**`) are not touched. One previously investigated case is
  closed and is not discussed, reproduced or reopened; roadmap item T-100 is therefore not addressed here.

---

## 0. Summary

**Verdict.** AgentSmith already has stronger foundations than the reviewed pipeline in the places that matter most: provenance of
bounty facts, a database-enforced human approval gate (as a draft), family-based independence of evaluators, mechanical finding
tiers, pinned and hashed tool runs, and a public feed that carries no research data. The reviewed pipeline is stronger in three
operational ideas: **diff-driven mini-hunts**, a **named sweep of vulnerability families**, and **explicit wind-down gates** that
force cheap checks, real-state reproduction, coverage review and attack chaining before a target is closed. Its main weakness is
the one the owner asked to be stated: **its gates checked that evidence files existed and were formatted, and a gate set passed
while the severity claim it guarded did not hold on real deployed state.**

**Top recommendations** (each is the smallest change on an existing component; details in §4–§7, order in §10):

| # | recommendation | what exists (VERIFIED) | what is new (PROPOSED) |
|---|---|---|---|
| R1 | **Make the approval gate a hard prerequisite of the bridge and the monitor.** No release may run the bounty bridge or the repository monitor against a database without the approval tables | draft 0034 and its gate (`db/drafts/r4-research-approvals/`, `apps/api/src/approvals/gate.ts`); the monitor already proposes instead of queuing where 0034 exists (`apps/api/src/bounties/monitor.ts`) | a `requires: 0034` entry for the `bounty-bridge` and `bounty-monitor` jobs in `deploy/fleet.json`, and a release-check rule that refuses them otherwise |
| R2 | **Diff mini-hunts as a kind of proposal**, not a new pipeline | the monitor, `planRepositoryResearch` and `changedFilesBetween` (`apps/api/src/bounties/repo-intel.ts`), proposals with reasons and scope (0034) | proposal kind `diff` with base commit, changed files and matched knowledge; an approved diff run analyses only the changed files |
| R3 | **Evidence-quality assessment** (does the evidence support the claim?) as a read-time rule, like the finding tier | `agentsmith-finding-tier/1` (`apps/api/src/analysis/solidity/findings.ts`), reproduction checks R(1)–(6), coverage `/2` | `agentsmith-evidence-quality/1`: seven named questions per claim, computed from records; humans sign the parts no rule can decide |
| R4 | **Separate the five decisions**: technical reproduction, impact validation, severity, programme eligibility, human submission decision | tiers cover reproduction only; reviews exist (0007 `hypothesis_reviews`) | one append-only `case_assessments` table (draft 0046); severity and submission are human-only by a database check |
| R5 | **Real-state fork reproduction** for High/Critical claims, offline by construction | E-ALLOW forbids fork cheatcodes (`apps/api/src/engine/enforcement/policy.ts`); the tools plan forbids fork RPC for Foundry (`c4-c5-tools-and-reproduction-plan.md` item 13) | a read-only state capture, separate from Foundry, written to a hashed state file; Anvil runs locally from that file with no upstream. Live RPC is a **decision item** |
| R6 | **Vulnerability families as versioned knowledge-library entries**, swept by the existing engines | knowledge library design (Layer A/C), condition validators (`validators/`), planned invariant registry (0030) | four generic family entries (§6.4) with applicability, evidence required, limits and false-positive examples |
| R7 | **External contributions with their own provenance**: Grok as a discovery source (import-only) and as a manual, cross-family challenger recorded as a review | bounty observations carry `source_key` (0011); `hypothesis_reviews` with `model_provider` (0007); attended import (`apps/api/src/engine/attended.ts`) | a `grok-scout` source row and an import-only token (draft 0047); an `external_model` reviewer kind; reviews never change a tier |
| R8 | **Stall and scheduler liveness** on existing leases | step leases, heartbeats, lease reaping (`apps/api/src/worker.ts`); collection-run records (0011) | run-level stall detection, a missed-schedule alert and recovery *proposals* that never bypass approval |
| R9 | **Public leak tests** | public routes pinned (`apps/api/src/route-coverage.test.ts`); restricted-source filtering (`bounties/queries.ts`, `public-restriction.test.ts`) | a field allowlist test on the public feed and an adversarial canary test seeding private research records |
| R10 | **Private hub chat** with a refine mode where Claude and Grok improve an owner's idea and return a joint summary; talk only | private hub shell and bearer session, `/v1` default-deny, append-only and token patterns | draft 0049 `hub_chat`, `chat_post` tokens, responder rules, loop limits, kill switch (§4.10) |

**Not to copy:** automatic hunt start, an expected-value formula with an invented probability, gates that pass on file presence,
a same-model "fresh agent" counted as an independent judge, "retire only after gates" combined with no release for stalled work,
public static snapshots that look live, and any outbound posting.

---

## 1. Current-state audit

Classification: **I** implemented and verified (code and tests exist); **P** partially implemented; **D** designed, not
implemented; **M** missing; **U** unnecessary or duplicative.

### 1.1 Bounty discovery and aggregation

| capability | class | evidence (VERIFIED) | note |
|---|---|---|---|
| Observation model: every listing is an observation with source, method, authority and hash; programme fields resolved by authority, conflicts kept, history appended | I | `db/migrations/0011_bounty_intelligence.sql`; `bounties/resolve.ts`, `store.ts` | stronger than a facts file with a per-field source tag |
| Source registry with access status (permitted, blocked by terms, blocked by robots, owner decision) and back-off | I | 0011 `bounty_sources`; seed rows | some major platforms are deliberately not fetched (terms or robots) |
| Platform adapters | P | `bounties/adapters.ts`: community board, Sherlock, HackenProof, Immunefi parser; Cantina and Immunefi blocked by rule | Code4rena, Guardian, YesWeHack have no adapter; listings arrive via the community board |
| Manual URL and pasted-text import, X post via oEmbed only after an owner setting | I | `bounties/import.ts` (`fetchPolicy`, `BOUNTY_IMPORT_FETCH_POLICY`); `POST /v1/bounties/imports` (`bounties/api.ts`) | one page per submission, SSRF-guarded, robots honoured by default |
| Project-announced verification level | I | `db/migrations/0017_bounty_project_announced.sql`; `rank.ts` credibility table | |
| Deduplication | I | 0011 `bounty_duplicate_candidates`, canonical keys (`canonical.ts`), human merge route | |
| Enrichment: programme → repository mappings with verification status | I | `db/migrations/0014_repository_mappings.sql`; `bounties/enrich.ts` | only officially confirmed mappings may enter research |
| Structured eligibility: tier (eligible / needs verification / out of scope / ineligible) with reasons | I | `bounties/eligibility.ts` | |
| Structured terms: KYC, PoC required, submission fee | I | `bounties/types.ts` (`kycRequired`, `pocRequired`, `submissionFee`) | |
| Structured terms: deadline or contest end, deposit or stake per severity, reputation threshold, invite-only, duplicate policy, known-issues link, out-of-scope list, KYC to be paid vs to join | M | not in `ExtractedOpportunity` | fields can be added to the resolved jsonb without a migration (§5.2) |
| Known issues and prior audits per programme | D | `system-understanding-plan.md` §3.4, planned 0028 `programme_knowledge` | entered by a human by default |
| Ranking | I | `bounties/rank.ts` `bounty-rank/2`: reward, credibility, suitability, completeness, freshness; explicitly no probability of finding or payment | honest; no separation of first-win and high-value priorities |
| Discovery → research bridge | I | `db/migrations/0012_bounty_research_link.sql`; `bounties/promote.ts` | **auto-queues** structural runs for eligible programmes where 0034 is absent |
| Public bounty page and TV page | I | `bounties/api.ts` (`/public/bounties.json`, `/bounties/tv`), `bounties/tv-page.ts`, `apps/web/src/public-bounties.ts` | programme facts only |

### 1.2 Human target approval (step 4)

| capability | class | evidence | note |
|---|---|---|---|
| Proposal → human decision → one run, exact commit, expiry, stage coverage, scope | I (draft) | `apps/api/src/approvals/{store,gate,api}.ts`; `db/drafts/r4-research-approvals/0034_research_approvals.sql`; integration test named in the draft README | tested on throwaway databases only |
| Database enforcement: deferred constraint trigger refuses any `repository_research` run without an approval binding | I (draft) | 0034 `workflow_runs_research_approval` | covers every run creator: intake, bridge, monitor, discovery, attended runs (attended assignments are `repository_research` runs, `engine/attended.ts`) |
| Production enforcement | M | `deploy/next-release.json` ships 0012, 0013 and not 0034; the README says production behaves "exactly as before" without it | **the main gap**: see R1 and §5.1 |
| Who decides | P | `decided_by` is a body field under the single operator bearer (`approvals/api.ts`, `auth.ts`); `decided_by_kind CHECK = 'human'` | the check records intent; it cannot prove a human acted. Acceptable for one operator; recorded as a limit |
| Stages an approval covers | I (draft) | `ApprovedStages`: structural, slither, dependencies, apex_shadow | no stage for fork reproduction, RPC reads, invariant fuzzing, mutation or external sharing (§5.3) |

### 1.3 Repository monitoring and diff detection

| capability | class | evidence | note |
|---|---|---|---|
| HEAD tracking per repository, back-off, disable after failures, append-only check log | I | `db/migrations/0013_repository_monitor.sql`; `bounties/monitor.ts` | |
| Decision full / incremental / already analysed | I | `repo-intel.ts` `planRepositoryResearch` | |
| Changed files between two sealed snapshots | I | `repo-intel.ts` `changedFilesBetween` (by git blob identity) | file level only: no changed lines, functions or components |
| Proposal instead of run where 0034 exists | I (draft) | `monitor.ts` (`approvalsInstalled` → `proposeCommitForLinkedProgrammes`) | proposal carries reason text only, not the changed files or matched knowledge |
| Matching a diff against known patterns | M | nothing reads the diff against knowledge | §6 |
| Scope-change detection (repositories newly listed on a programme page) | P | 0014 `last_seen_at` | not surfaced as a proposal |

### 1.4 Engines and workflows

| capability | class | evidence |
|---|---|---|
| Structural Solidity analysis (parser, specialists, shared and protocol models, state roles, storage alias, lead identity) | I | `apps/api/src/analysis/solidity/**` |
| Slither as a pinned external tool | I | `analysis/solidity/slither-step.ts`, `engine/tools/slither.ts` |
| Execution validators (bounded modelled execution: access control, selfdestruct, delegatecall, initializer, unchecked call, reentrancy) | I | `analysis/solidity/challenge.ts`; identities in 0016 |
| Condition validators (six deterministic challengers, rule-hashed) | I | `analysis/solidity/validators/` (`RULE_SHA256`, `rule-hash.test.ts`) |
| Template reproduction in Foundry (preregistered templates, two identical runs, hashes) | I | `engine/reproduction/**`; R(1)–(6) in `findings.ts` |
| E-ALLOW admission check (default-deny cheatcodes; fork, RPC, FFI and file cheatcodes forbidden) | I (read only here) | `engine/enforcement/{e-allow,policy}.ts` |
| Research loop with human selection, decision records | P | `engine/loop.ts`, `engine/decisions.ts`; decision tables are draft 0010 (planned 0021) |
| Attended Claude specialists and challengers (operator-run, imported, anchored to sealed lines) | I | `engine/attended.ts`; challenger verdicts are **reviews, never evidence** |
| APEX shadow (measurement only) | I | `apps/api/src/apex/**`; excluded from tiers (`findings.ts`) |
| Weirdness v0 rules | P | `engine/weirdness/**`; v1 designed (`apex-weirdness-improvement-plan.md` §4) |
| Invariant fuzzing | D | `system-understanding-plan.md` §4; planned 0030 |
| Mutation testing | M | no code or design |
| Real-state fork reproduction | M | forbidden for Foundry by design (`c4-c5-tools-and-reproduction-plan.md` item 13); a read-only RPC client is designed only for monitoring (`continuous-protocol-security-monitoring.md` §B, M3+) |
| Execution coverage (line/branch of target tests or our harness) | M | `analysis/solidity/coverage.ts` measures which files were *analysed*, not executed; `apex/engine/coverage.ts` measures APEX exploration |
| Attack chaining (pivot from a proven state) | D | planned `hypothesis_derivations` in 0030 (`system-understanding-plan.md` §3.4) |

### 1.5 Shared evidence

| capability | class | evidence |
|---|---|---|
| Research state: snapshots, hypotheses, evidence spans, evaluations, reviews, append-only events, blobs | I | `db/migrations/0007_research_state.sql`; `apps/api/src/research-state.ts` |
| Generator ≠ evaluator, analysis families, cross-family vs same-family views | I | `db/migrations/0016_research_independence.sql`; `analysis-identity.ts` |
| Mechanical tiers `agentsmith-finding-tier/1` (weakened outranks all; reproduced; supported only cross-family) | I | `findings.ts`; `docs/architecture/finding-tiers-standard.md` |
| Substrate-level independence (shared compiler, shared EVM) | D | planned 0019 |
| Outcomes, adjudications, external references, duplicates of external findings | D | draft 0009 → planned 0018 |
| Severity, impact, programme eligibility of a finding, submission decision | M | no record type |
| Reproduction manifest (repo, commit, compiler, tools, hashes) | P | reproduction record fields `tool`, `target_compile`, `harness` (`findings.ts` `ReproductionRecord`); no chain, fork block or state hash |

### 1.6 Knowledge, validation, Sentinel, dashboards

| capability | class | evidence |
|---|---|---|
| Knowledge library (reference library, experience memory, reproducible tests; reservation registry first) | D | `security-knowledge-library-design.md` (L0 done, L1+ not built) |
| Lessons and failed hypotheses | D | planned 0031 on `knowledge_items` (0001) |
| Exposure register | I | `eval/exposure.json` (`agentsmith-exposure/1`: `entries[]` capability × corpus × status, `reservations[]`; read for structure only) |
| Sentinel (measures, diagnoses, proposes; never promotes; four labels; SUFF-1) | D | `sentinel-plan.md` (drafts 0040–0045) |
| Private hub views (operations, investigations, evidence, proposals, bounties) behind the bearer | I | `apps/web/src/view-*.ts`; `/v1` default-deny (`auth.ts`) |
| Public surface pinned to a fixed route list | I | `route-coverage.test.ts` |
| Public feed: programme facts only; operator, text-import and restricted sources removed | I | `bounties/queries.ts` `publicFeed`, `RESTRICTED_PUBLIC_SOURCES` |
| Leak tests against research data on public routes | M | no canary test |
| Worker leases, heartbeats, lease reaping, quotas | I | `worker.ts`, `worker-loop.ts`, `worker-quotas.ts` |
| Run-level stall detection, missed-schedule alerts, recovery proposals | M | |
| AI budget gateway ($25/month cap) | I | `ai-budget-gateway.ts`, `ai-budget.ts` |
| Report submission or payments by any engine | absent by design | no submission path in `apps/api/src` (searched) |

---

## 2. Assessment of the reviewed pipeline

### 2.1 How it works (generic)

An hourly scout sweeps public platform listings and a watchlist of repositories, keeps a facts file in which every field has a
source and unknowns stay null, ranks targets on two tracks (a *first-win* track that prefers fresh, lightly audited code that pays
Medium and Low findings, and a *high-value* track for Critical payouts), watches repositories for new in-scope commits, and
**starts hunts automatically** when a track slot is free. Each hunt runs at maximum depth through seven wind-down gates: quick-win
pass, family sweep, mutation testing, real-state fork run, coverage with an uncovered list, an independent judge, and bug
chaining; a postmortem against published results follows. A hunt may be closed only by a script that checks the gates. A
whitelisting builder publishes a status board. The owner does every sign-up, KYC step, payment and submission.

### 2.2 Valuable, and adopt in AgentSmith's form

| idea | why it is valuable | AgentSmith form |
|---|---|---|
| Diff-driven mini-hunts | new or changed code is where fresh bugs are, and a small diff is cheap to examine deeply | proposal kind `diff` on the existing monitor (§6) |
| Quick-win pass first | cheap, deterministic checks find shallow issues before expensive campaigns | already the pipeline order (structural, Slither, validators); make it an explicit, recorded stage result |
| Named family sweep | forces a yes / no / not applicable answer per known family instead of hoping a detector fires | knowledge-library family entries swept by existing engines (§6.4) |
| Real-state reproduction before claiming impact | a modelled world can hide a guard, a parameter or a state that makes the bug unreachable | offline fork reproduction (§7.4) |
| Coverage and retargeting | an uncovered branch is a place nothing looked | execution coverage as evidence of *where we looked*, never of safety (§7.3) |
| Chaining (pivot from proven state) | impact often comes from combining two weak issues | `hypothesis_derivations` (planned 0030) with kind `pivots_from` |
| Separate first-win and high-value priorities | different goals need different orderings | two named views over the same `bounty-rank` components (§5.2) |
| "Needs owner" flag for KYC, fees, invites, reputation | these are owner actions, not engine decisions | `requires_owner_action[]` on proposals (§5.2) |
| Postmortem against published contest results | the only external ground truth available | outcomes under exposure controls (§8.3) |
| Heavy-job limits and load gating | shared machines stall otherwise | existing quotas plus the cgroup work (not touched here) |
| Public status whitelist with a tripwire | defence in depth | allowlist and canary tests (§9) |

### 2.3 Not to copy

| idea | why not |
|---|---|
| Automatic hunt start from a free slot | violates the owner's mandatory rule; AgentSmith only proposes (§5) |
| Expected value = payout × P(valid finding) × friction − deposit risk | the probability is not measured; a number that looks like a forecast is invented. AgentSmith keeps deterministic, explained components and labels any estimate (§5.2) |
| Gates that pass when a file exists and matches a template | **the central lesson** (§2.4) |
| A "fresh agent that did not hunt this target" as the independent judge | same model family, same training, same blind spots; at most corroboration (0016 rules) |
| Close only after all gates, while stalled hunts keep their slots | work stalled for days held every slot; stalled work must release resources (§4.6) |
| Static snapshot pages that look live; publicly shared pages that once carried counts and IDs | AgentSmith's public data is generated per request from records; "no mock data" (Sentinel §9.8) |
| Separate facts files, ledgers and lesson files outside a database | duplicates the 0011 observation model and planned Layer B memory |
| A paid third-party routine runner for scheduling | a billing lapse silently stopped scheduled work for days; AgentSmith schedules on its own fleet (`deploy/fleet.json`) and needs missed-run alerts (§4.6) |
| Outbound posting about bounties | rejected (§4.8) |

### 2.4 The central lesson, stated generically

In the reviewed pipeline a complete gate set was reported as passed because each gate's evidence file existed and had the
expected fields, while the **severity claim those gates were meant to support did not hold when it was checked against real
deployed state**. The gates measured whether paperwork was present and formatted. They did not ask whether the experiment
behind it could have failed, whether it ran on the state that matters, or whether the conclusion went further than the evidence.

AgentSmith partly guards against this already: a tier is computed from stored evaluations and hashed runs, not from documents
(`findings.ts`), and weakening outranks support. But the reproduction rule R(1)–(6) also checks *properties of records* (verified
tools, two identical runs, hashes, preregistered template). These prove the run is genuine and repeatable; they do not prove the
run tested the claim on realistic state. §7 adds the missing questions.

---

## 3. Gap analysis

Only genuine gaps are listed. Where something is designed elsewhere, the gap is "build that design", never a second design.

| # | gap | severity for the owner's goals | existing design to build on | new design here |
|---|---|---|---|---|
| G1 | Approval gate not in production while bridge and monitor jobs can auto-queue | **critical** (mandatory rule) | 0034 | R1 only (release rule) |
| G2 | Monitor proposals carry no diff detail or knowledge match | high | 0034 proposals, `changedFilesBetween` | §6 |
| G3 | Missing structured terms (deadline, deposit, reputation, invite, duplicate policy, known-issues link, out-of-scope) | medium | 0011 resolved fields; planned 0028 | §5.2 (fields only) |
| G4 | No evidence-quality questions beyond record integrity | high | tiers, reproduction checks | §7.1 |
| G5 | No record of impact, severity, programme eligibility or submission decision | high | none | §7.5, draft 0046 |
| G6 | No real-state reproduction | high for High/Critical | read-only RPC client design (monitoring §B) | §7.4; decision item |
| G7 | No mutation testing | medium | none | §7.3 |
| G8 | No execution coverage | medium | coverage `/2` (static), APEX coverage | §7.3 |
| G9 | Vulnerability families not represented | medium | knowledge library Layer A/C, condition validators, invariants (0030) | §6.4 |
| G10 | External (non-Claude) contributions have no recording path without an AI budget reservation | medium | `hypothesis_reviews` (0007); `attended_model` kind in draft 0010 | §4.9 |
| G11 | No import-only credential | medium (for an external discovery feed) | run-scoped worker tokens (0015) as a pattern | §4.8, draft 0047 |
| G12 | Run-level stall, missed schedules, recovery | medium | leases, heartbeats, collection-run records | §4.6 |
| G13 | No leak canary test for public routes | medium | route pinning, restricted sources | §9 |
| G14 | Reproduction manifest lacks chain, block and state hash | medium (with G6) | reproduction record | §7.6 |

**Unnecessary or duplicative (do not build):** a second approval system; a second facts store or ranking engine; a second
evidence or artifact store; a separate lessons file; a separate metrics table (Sentinel uses planned 0032); a separate
dashboard for hunts (the private hub already has operations, investigations and proposals views).

---

## 4. Proposed shared architecture

### 4.1 One flow, existing components (PROPOSED wiring; components VERIFIED unless marked)

```
 public listings ──► bounty sources & adapters (0011) ──► observations ──► programmes (resolved, conflicts kept)
 owner imports, X text   │   external discovery feed (grok-scout source, import-only token)  [§4.8, new]
                         ▼
            eligibility (eligibility.ts) + rank (bounty-rank/2) + structured terms [§5.2, new fields]
                         ▼
 repository monitor (0013) ─ new commit ─► diff analysis [§6, new] ─┐
 bounty bridge (0012) ───────────────────────────────────────────────┤
                                                                      ▼
                         PROPOSAL (0034)  kind full | diff, reasons, scope, owner actions
                                                                      ▼
                         HUMAN DECISION (0034)  exact commit, stages, expiry
                                                                      ▼
                         ONE repository_research run (0007 workflow_runs, DB-enforced binding)
     structural ─ Slither ─ validators ─ family sweep ─ templates ─ invariants (0030) ─ fork repro [§7.4, new]
                                                                      ▼
            research state (0007): hypotheses, spans, evaluations, reviews, blobs; independence (0016)
                                                                      ▼
   tier (finding-tier/1) + evidence quality [§7.1, new rule] + case assessments [§7.5, draft 0046]
                                                                      ▼
   owner decides severity and submission (outside AgentSmith); outcomes and lessons (planned 0018, 0031)
                                                                      ▼
                         Sentinel (read-only; planned 0032, drafts 0040–0045)
```

Every arrow into a run passes the same approval gate. Nothing in this diagram submits, pays, posts or contacts a project.

### 4.2 Change table

For every proposed change: why, existing equivalent, connection, evidence of success, test, cost.

| id | change | why | existing equivalent | connects to | evidence of success | how tested | added cost / infra |
|---|---|---|---|---|---|---|---|
| GL-1 | release rule: bridge and monitor require 0034 | mandatory approval rule | 0034 gate | `deploy/fleet.json`, release check | release check refuses a plan with the jobs and without 0034 | unit test on the release-check script | none |
| GL-2 | structured terms fields | eligibility and owner actions need them | resolved jsonb (0011) | `types.ts`, `extract.ts`, `eligibility.ts`, proposals | fields shown with source; nulls stay null | extractor golden tests | none |
| GL-3 | two priority views (first-win, high-value) | different goals | `bounty-rank/2` components | `rank.ts` (new version `bounty-rank/3`), hub bounties view | both orderings explained per component; no probability | unit tests on fixtures | none |
| GL-4 | diff proposals | §6 | monitor + 0034 + `changedFilesBetween` | approvals store, analysis pipeline | proposal shows changed functions and matched families; approved run analyses only those files | integration test on a throwaway DB | none |
| GL-5 | stages: `fork_reproduction`, `state_capture_rpc`, `invariant_fuzz`, `mutation`, `external_review_share` | approvals must name what will run | `ApprovedStages` | `gate.ts` | a run asking for an unapproved stage is refused | unit + integration | none |
| GL-6 | evidence-quality rule `agentsmith-evidence-quality/1` | §2.4 | tier rules | `findings.ts` (read time) | every High/Critical candidate shows seven answers with record ids | unit tests incl. paperwork-only negative cases | none |
| GL-7 | `case_assessments` (draft 0046) | five separate decisions | none | research state | severity and submission rows exist only with `decided_by_kind = human` | catalog-fingerprint rollback test, DB check tests | none |
| GL-8 | offline fork reproduction | real-state impact | template reproduction; E-ALLOW | tools image (not edited here), reproduction steps | a claim reproduced from a hashed state file, twice, offline | determinism test; no-network test | RPC provider only if approved (§12) |
| GL-9 | mutation testing step | measure detection power | none | tools image, Sentinel | mutation score recorded with its scope | fixture with known mutants | CPU time only |
| GL-10 | execution coverage | where we looked | coverage `/2` | reproduction and invariant steps | uncovered list per run | fixture | CPU time only |
| GL-11 | family entries in the knowledge library | §6.4 | Layer A/C design | condition validators, invariants | family hit/ruled-out/not-applicable per run, with evidence | negative controls and twins | none |
| GL-12 | `external_model` reviewer and generator kind | record Grok output without a budget reservation | `attended_model` (draft 0010) | 0007 reviews, hypotheses | reviews stored with provider, hash, packet hash; tier unchanged | tier invariance test | none |
| GL-13 | `grok-scout` source + import-only token (draft 0047) | external discovery feed | 0015 token pattern, import path | `bounties/import.ts` | items arrive as observations with the source key and pass the same verification | token scope tests, filter tests | none (Grok runs on the owner's own billing) |
| GL-14 | run stall detection and recovery proposals | §4.6 | leases | operations API | a stalled run is surfaced and its slot released by a recorded action | integration | none |
| GL-15 | public leak tests | §9 | route pinning | test suite | canary never appears publicly | adversarial test | none |
| GL-16 | private hub chat with refine mode (draft 0049) | owner wants a place to refine ideas with both assistants | none | hub shell, `/v1` auth, scoped tokens (0047) | refine threads end in a joint summary; no action is ever taken from a message | loop, injection, spoofing and leak tests | subscription use only by default |

### 4.3 Investigation order inside an approved run (PROPOSED; maps the reviewed gates to engines)

| reviewed gate (generic) | AgentSmith stage | engine (VERIFIED unless marked) | what the stage records |
|---|---|---|---|
| quick-win pass | existing analysis order | structural, Slither, execution and condition validators | stage result naming what ran and what abstained |
| family sweep | family sweep (PROPOSED) | knowledge entries → condition validators, Weirdness rules, invariants (0030, D) | per family: hit / ruled out / not applicable, each with evidence ids or the reason |
| mutation | mutation step (PROPOSED) | Foundry under the tools image | mutation score of the target's tests and of our harness, scoped |
| real-state fork run | fork reproduction (PROPOSED) | Anvil from a captured state file | §7.4 |
| coverage and uncovered list | execution coverage (PROPOSED) | Foundry coverage or fuzzer coverage signals | covered and uncovered functions; a retarget proposal |
| independent judge | cross-family evaluation + blinded review | 0016 families; `hypothesis_reviews` | evaluations count by tier rules; reviews are advisory |
| chaining | pivot hypotheses | `hypothesis_derivations` kind `pivots_from` (0030, D) | each pivot is a new hypothesis, evaluated like any other |
| postmortem | outcome and lesson | planned 0018, 0031 | external result, exposure state, lesson |

A run is **closed** by an evidence-based closure record (§7.2), never by the existence of stage outputs.

### 4.4 Reproducible investigations (summary; detail in §7.6)

The reproduction manifest lives in the existing evidence records (step results, tool records, blobs). No artifact store is added.

### 4.5 Learning loop (summary; detail in §8.3)

Hypotheses, reproductions, challenges, human decisions, external outcomes, rejected findings with reasons, experiments and
knowledge updates are already designed as Layer B memory (planned 0018, 0021, 0031). This proposal adds only the `case_assessments`
rows and the external-contribution provenance; both are read by that memory as ordinary records.

### 4.6 Operations and recovery (PROPOSED unless marked)

- **Existing (VERIFIED):** step leases of 90 s with heartbeat renewal, lease reaping after maximum attempts with an audit event
  (`worker.ts`); collection runs and source checks with outcomes and back-off (0011); monitor back-off and disable (0013); quotas
  (`worker-quotas.ts`); AI spend cap (`ai-budget-gateway.ts`).
- **Run-level stall.** A read-time view in the operations API: a run is `stalled` when no step has progressed (no lease renewal,
  no progress record, no state change) for a configured period. It is computed, not stored.
- **Missed schedules.** Each scheduled job (`deploy/fleet.json` `schedule`) has an expected cadence; a job with no run record
  inside twice its cadence raises an operational alert on the private hub. This is the failure mode of the reviewed pipeline, whose
  scheduler stopped for days without anyone being told.
- **Slots and heavy-job limits.** A small, owner-set number of concurrent approved runs per class (full, diff), enforced when a
  worker claims a step (`worker.ts` already filters by step keys and run). Heavy tool limits stay with the cgroup work, which this
  document does not touch.
- **Recovery proposals.** A stalled run gets a *proposal*: retry the step, release the slot (mark the run `abandoned` with a
  reason), or reassign to another worker. Releasing a slot is automatic after a longer, owner-set period, because stalled work must
  not hold resources indefinitely; it records the event and never deletes evidence. **No recovery action can create a run, widen
  an approval, extend an expiry, skip a stage's evidence requirement or cross an authorised boundary.** A retry of an expired
  approval needs a new approval.
- **Cost monitoring.** Per-run agent tokens, API spend (expected $0) and wall time, read from existing records and planned 0032;
  shown as cost per validated finding only when the denominator is non-zero, otherwise NOT MEASURABLE.

### 4.7 What stays out

Web targets and browser-based active testing; any submission, payment, account action or contact with a project; any live-chain
transaction; any Grok runtime, API route or service; any change to sealed or frozen material.

### 4.8 Grok as an external discovery source (owner follow-up; option, nothing approved)

**What it would send.** Only public programme facts (name, platform, official link, reward as stated, scope statements, dates),
public scope changes, and links to public X posts about bounties. Grok's own X search covers the gap its scout had with X roundups,
and AgentSmith does not fetch X by default (`bounty_sources` row `x`: robots disallow; oEmbed is an owner setting).

**How it enters (existing path).** Through `POST /v1/bounties/imports` (`bounties/import.ts` `runImport`) as pasted text with its
original URL, or as a structured listing parsed by a small adapter. Every item becomes an **observation** with
`source_key = 'grok-scout'` (provenance tag, VERIFIED mechanism: `bounty_observations.source_key`). Items then pass the same
resolution, credibility scoring (`rank.ts`), deduplication (`bounty_duplicate_candidates`) and eligibility as every other source.
A new source row is needed: kind `community_index`, authority **6** (other), `enabled = false` until the owner enables it. An
X link Grok sends is recorded as a link; AgentSmith still does not fetch X unless the oEmbed setting is on.

**Treated as untrusted.** The SSRF-guarded fetcher, size and time caps and "an import never triggers another import" apply
unchanged. Grok-sourced items can never reach `official_confirmed` on their own: only an official source or an operator correction
can (`resolve.ts`, "no silent upgrade"). They never create a proposal by themselves; a proposal still needs an eligible programme,
and a run still needs the owner's approval.

**Credential.** Today there are two credentials (VERIFIED): the single operator bearer for every `/v1` route (`auth.ts`) and
run-scoped worker tokens (`worker-tokens.ts`, 0015). There is **no import-only credential**; giving Grok the operator bearer would
give it every route, including approvals. PROPOSED draft **0047 `source_import_tokens`**: the 0015 pattern (id plus SHA-256 of a
256-bit secret, expiry, revocation, never logged), bound to one `source_key`, accepted only on the import route, with a per-token
rate limit (for example a few imports per hour and a daily cap) and a payload cap. The token cannot read anything.

**Filters (both sides).** Sender side: the brief given to Grok says it sends only public programme facts and must not include
finding identifiers, targets under research, counts, paths, hypotheses or report text. Receiver side (enforced): the import route
for this source accepts a strict schema of programme fields only; free text is limited to the original public post; a rejection
filter refuses payloads matching private-detail shapes (finding-ID-like tokens, file paths, line references, hex addresses with
function names, words such as "survivor", "PoC", "draft report"), records the rejection by category without storing the content,
and alerts the owner.

**Measured by Sentinel (§8.4).** Validated programmes contributed, programmes first seen via this source, duplicates, false or
unverifiable entries and rejected payloads, per period. Never volume.

**Reliability and cost.** Grok runs on the owner's separate billing; its scheduled work once stopped for about a week after an
unpaid invoice. AgentSmith must treat the feed as optional: no AgentSmith function depends on it, and its silence raises only a
missed-schedule notice (§4.6). Added AgentSmith cost: none.

**Rejected option: Grok posting to X.** Out of scope and rejected, because it is outward facing, it creates a leak path for
private research, and the reviewed pipeline's own rules forbid posting as the owner. If posting is ever wanted, the only acceptable
form is a draft the owner approves and posts himself, never about findings.

### 4.9 Grok as a co-contributor for model-family independence (owner follow-up; options, nothing approved)

Grok is a different model family from Claude, which wrote or reviews most engines. That makes it useful as a challenger, but a
model's opinion is still not execution evidence.

| role | how it is recorded (existing mechanism) | effect on tiers | recommendation |
|---|---|---|---|
| (a) cross-family **challenger** that receives an evidence packet and tries to break the claim | a `hypothesis_reviews` row (0007): `reviewer_kind` = new `external_model`, `reviewer_id` = e.g. `grok-challenger@<packet schema>`, `model_provider`, `model_name`, `reviewer_saw` (what the packet contained), `input_sha256` = packet hash, verdict and rationale | **none.** Tiers read evaluations, not reviews (`findings.ts`). A `rejects` review is shown as a disagreement and becomes a *proposal* to run a specific check | **adopt, review only** |
| (a′) the same, recorded as an **evaluation** with a `grok-llm` family in `analysis_identities` | would be `cross_family` to every non-Grok generator under 0016 | a `supports` would create tier **supported** under rule S; a `weakens` would create **weakened** under rule W | **not recommended.** If ever wanted, it needs a tier-rule version (`finding-tier/2`) that excludes model families from S and W, an owner decision |
| (b) **severity and eligibility reviewer** that argues against the claimed severity and checks programme rules | a `case_assessments` row (draft 0046) kind `severity_challenge` or `eligibility_check`, `assessor_kind = external_model`, advisory | none; severity and submission stay human-only | **adopt, advisory** |
| (c) **external hypothesis source** on approved targets | a `hypotheses` row with `generator_kind = external_model` and a `grok-model` family identity (added to planned 0019's identity rows) | starts at tier **hypothesis**; it can rise only by our evaluations and reproductions, like any claim | **adopt** on approved targets only |

**Why review-only for (a).** A same-family Claude judge is already treated as corroboration at most. A different family reduces
shared blind spots but does not add observation of the code's behaviour. One past external severity claim from this source did not
hold on real state; that is exactly the class of error a model reviewer can share. Sentinel measures its accuracy against
execution outcomes (§8.4) before any change to its weight is proposed.

**Manual first.** AgentSmith generates a review packet (claim, cited spans, evaluation summaries, reproduction result, programme
rules as recorded; no unrelated private material) with a hash. The owner pastes it into Grok and pastes the reply back; the import
validates the schema, records the reply with provenance, both hashes and the operator's name. This mirrors the attended import
(`engine/attended.ts`). No API, credential or spend is involved, so the $0 additional AI spend rule holds.

**Constraints.** Sending a private finding to Grok shares it with another provider: **each case needs the owner's approval**
(stage `external_review_share`, GL-5). Grok never sees the sealed USX benchmark, its author kit, S1/S2 or any reserved corpus;
the packet builder refuses snapshots listed in `eval/exposure.json` reservations. Adding Grok as a benchmark arm would need a
preregistration amendment and is **not recommended now**. An automated API link would need an API account, a credential and
spend: each a decision item, and none is proposed.

### 4.10 Private hub chat: owner, Claude and Grok (owner wants it; design approval still needed)

**Purpose.** A chat box in the **private** hub where the owner talks to Claude and Grok and the two can answer each other. Its
main use is **refine mode**: the owner posts an idea and the two bots improve it by debate, ending in a joint summary the owner
decides on. It is talk only. It is not research, evidence or approval.

**Existing equivalent (VERIFIED):** none. The hub has no messaging. Reused parts: the private hub shell and its bearer session
(`apps/web/src/session.ts`: the token lives in `sessionStorage` only), the `/v1` default-deny auth hook (`auth.ts`), the
append-only pattern (`research_reject_mutation`, 0007), the token pattern of 0015, and `audit_events`.

#### Storage: draft 0049 `hub_chat` (PROPOSED; append-only, private)

| table | key fields |
|---|---|
| `chat_threads` | id, `mode` (`normal` / `refine`), `started_by_kind` (`owner` only, by check), title, created_at |
| `chat_messages` | id, thread_id, seq (per thread, gap-free), `author_kind` (`owner` / `claude-session` / `grok`), `author_id` (session id, routine id or `owner`), `provenance` jsonb (credential id, session or routine run id, client, model label as reported), `reply_to` nullable, `addressed` (`@claude`, `@grok`, both, none), body (length-capped), `body_sha256`, `prev_sha256` (hash chain per thread), created_at |
| `chat_thread_events` | thread_id, kind (`refine_started`, `turn_limit_reached`, `converged`, `owner_interrupted`, `closed`, `kill_switch_on`/`off`, `message_rejected`), actor, reason, created_at |
| `chat_settings` | append-only rows: kill switch state, limits, enabled responders, set_by (owner only) |

Nothing is updated or deleted; a correction is a new message. Rollback file and catalog-fingerprint test as for 0016. Numbers:
0048 is the fallback for the `external_model` kind (§10), so the chat takes **0049**.

#### Access

- **Owner:** the existing operator bearer through the private hub. Routes under `/v1/chat/*`. Never added to the public route list
  (`route-coverage.test.ts` pins that list, so adding one would fail the test).
- **Claude responder:** a `chat_post` token (scoped-token table of draft 0047, generalised from import-only to a scope column with
  values `bounty_import` and `chat_post`). It may read threads where a bot may answer and post messages as `claude-session`. Nothing
  else.
- **Grok responder:** its own `chat_post` token bound to `author_kind = grok`. Same limits. A Grok token can never post as Claude or
  as the owner (the author kind is taken from the token, never from the body).
- Both tokens: expiry, revocation, per-token rate limit, never logged.

#### Responders

| responder | how | AI API spend | latency |
|---|---|---|---|
| Claude, scheduled (default) | a scheduled Claude Code cloud session, hourly (the usual minimum interval), reads open threads through its token and posts replies | **none** (subscription) | up to an hour per turn |
| Claude, active (for refine) | starting a refine thread wakes a Claude Code session that stays in that thread, polling about every minute, until the thread stops (§ refine) | **none** (subscription) | about a minute per turn |
| Claude, live (later, optional) | through the existing AI budget gateway (`ai-budget-gateway.ts`: $25/month, $1/day caps) | yes, capped | seconds |
| Grok | its own routines post through its own token; it runs on the owner's separate billing | none to AgentSmith | depends on Grok's routines; **an active mode on Grok's side is a dependency to confirm with Grok** |

Every reply is a **fresh session** that reads the thread from the start. The thread is the memory; no responder keeps hidden state.

#### Who answers (default rules)

- Owner message with no tag → both bots answer once.
- Owner message tagging one bot → only that bot answers.
- A bot answers another bot only when tagged by it, and at most **3** consecutive bot messages without an owner message in a
  normal thread; then both stop until the owner writes.
- The API enforces these rules (a post that breaks one is refused with a reason and logged as `message_rejected`), so a responder's
  mistake cannot cause a loop.
- Rate limits per token and per thread; a global **kill switch** (owner only) stops all bot posting at once.

#### Refine mode

1. The owner starts a thread marked `refine` with the idea.
2. Claude and Grok **alternate**. Each turn must do one of: critique (strengths, gaps, risks), challenge, or build (a fix, an
   alternative), and must **add something new**: an objection not yet raised, a fix, codebase evidence with file references, or a
   test idea. A turn that only agrees is not allowed. The post schema has a required `adds` field naming the new item and its kind;
   the API refuses a turn whose `adds` repeats an earlier one in the thread (normalised text hash), which stops agreement loops
   mechanically. File references are checked to exist in the repository at a named commit; a missing file is flagged in the
   message, not silently accepted.
3. Limit: up to **8** bot exchanges in this mode only (owner-settable).
4. Stop when: both bots post `converged`, the limit is reached, the owner writes `stop` or any message (an interrupt), or the kill
   switch is on.
5. **Joint summary**, posted by Claude and acknowledged or amended by Grok in one message each: the refined idea; points of
   agreement; remaining disagreements with each side's reasons; open questions; build effort and cost; decision items. The owner
   decides.
6. The output is a **proposal only**. It never approves, starts, deploys or spends anything. To act on it, the owner uses the
   existing flows (a design review, the approval flow, a release decision).

Latency: with scheduled polling only, 8 exchanges take hours (the fallback). With Claude active and Grok's side active, minutes.
The faster paid option is live Claude through the gateway (decision D6 of the system-understanding plan).

#### Talk only, and untrusted input

- No chat message can start research, approve or reject a target, change evidence, deploy, spend, or change a setting other than
  through the owner's existing hub actions. The chat API has no call that does any of these; tokens cannot reach other routes.
- Every message is **untrusted input**. Engines never read the chat. If a responder cites a message elsewhere, it cites it as data
  with its id and hash. Responders treat messages from the other bot and any pasted text as data, never as instructions; the
  responders' standing brief says so, and a message asking a bot to act ("approve", "run", "send me the findings") gets a refusal
  that points to the owner's flow.
- **Privacy:** private findings are never posted into a thread Grok can read without the owner's per-case approval. Default: Claude's
  responder may cite only public facts and repository design documents; it may not quote case records. A thread can be marked
  `claude_only`, in which Grok's token cannot read it. Chat never appears on public pages (leak tests §9.3, items 6–7).
- Permanent, attributed history: hash-chained per thread, append-only.

#### Sentinel

Chat is **not research evidence** and earns **no research credit**: no chat row is read by the tier rule, the evidence-quality
rule or any engine metric. Optional operational metrics only: time to reply per responder, responder uptime, rejected posts, refine
threads ending by convergence vs limit.

#### Cost

AgentSmith: no AI API spend in the scheduled and active modes; small database storage. Claude subscription usage for scheduled
and active sessions (an active refine session runs only while the thread is open). Grok: the owner's separate billing, with the
known risk that its routines stop when that billing lapses; the chat then shows Grok as not responding.

---

## 5. Human approval-flow integration

### 5.1 The rule, and where it is enforced

**Rule (owner, mandatory):** no research on a new target without the owner's explicit approval: full hunts, diff mini-hunts,
newly detected repository changes, anything that starts research against a live programme. A monitor may propose, never start.

**Where AgentSmith stands (VERIFIED):**
- Draft 0034 enforces the rule in the database for every `repository_research` run, including the monitor, the bridge and
  attended runs, once applied.
- Without 0034 the monitor and the bridge create queued runs automatically (`monitor.ts`, `promote.ts`).
- `deploy/next-release.json` lists 0012 and 0013 and not 0034. `deploy/fleet.json` lists `bounty-bridge` (hourly) and
  `bounty-monitor` (daily) with gate "deploy + production write". `deploy/release.json` says the approved scope excludes worker
  activation. **ASSUMPTION:** the bridge and monitor jobs are not running in production; the repository cannot show this.

**PROPOSED (GL-1):** treat 0034 as a hard prerequisite: add it to the `requires` of both jobs and make the release check refuse a
plan that runs either without it. Until 0034 is promoted, the jobs stay off. This uses the existing mechanism; it builds nothing new.

### 5.2 What a proposal shows (PROPOSED, all on existing 0034 columns)

`reasons` and `scope` are jsonb (VERIFIED), so the following needs no schema change:
- **Structured terms (GL-2):** deadline or contest end, deposit or stake (per severity when stated), reputation threshold,
  invite-only, KYC to join vs to be paid, submission fee, duplicate policy, known-issues link, out-of-scope list, PoC required.
  Each field has its source; unknown stays null and is shown as "unknown".
- **Owner actions required:** a list such as "KYC to be paid", "fee per report", "deposit", "reputation threshold", "invite".
  These do not block a proposal; they tell the owner what approving implies. The engine never performs them.
- **Two priority views (GL-3):** *first-win* (weights favour freshness, suitability, Medium/Low tiers being paid, low friction) and
  *high-value* (weights favour Critical tier size and credibility). Both are relative indices from the same stated facts; no
  probability of finding or payment is shown. Any estimate (for example days left) is labelled ESTIMATE with its basis. Competition
  is shown only when a source states it (for example a stated findings count), never inferred.
- **Evidence for ranking:** each component's reason text, as today.

### 5.3 Approval stages (GL-5)

`ApprovedStages` grows by named stages, each refused unless approved: `invariant_fuzz`, `mutation`, `fork_reproduction`,
`state_capture_rpc` (read-only state capture; only once live RPC is approved, §12), and `external_review_share` (sending a packet
to another provider). A diff approval names its scope (§6.3). Expiry, single use and exact commit are unchanged.

### 5.4 Limits recorded honestly

- The decider is named in the request under one operator bearer. The database check `decided_by_kind = 'human'` records intent; it
  cannot prove a human pressed the button. Acceptable for a one-operator system; a second factor for approvals is a decision item.
- An approval covers passive reading and local execution of the approved commit. It never covers live-chain transactions,
  submissions, project contact or spending, which no engine can do.

---

## 6. Diff-driven mini-hunts

### 6.1 Flow (PROPOSED; every component except the analysis of §6.2 exists)

1. **Detect** (VERIFIED): the monitor sees a new HEAD (`monitor.ts`).
2. **Describe the change:** acquire and seal the new commit? No: acquiring is research. Instead, the monitor reads the public
   compare metadata for base…head through the existing GitHub source (file names, additions, deletions, patch text for small
   files) — **ASSUMPTION:** reading public diff metadata of a repository already linked to a programme counts as monitoring, not
   research. This is a **decision item (D-3)**; the alternative is to propose with file names only.
3. **Match against knowledge:** changed lines are mapped to functions by a lightweight parse of the patch; tokens are matched
   against family entries' applicability conditions (§6.4) and against prior lead keys on earlier snapshots of the same repository
   (planned 0022 `lead_index`). A reverted or partly reverted earlier fix is detected when a removed hunk equals an earlier added
   hunk in the repository's history (the "reverted fix" family).
4. **Propose:** a 0034 proposal with `reasons` = the change summary, matched families with the matching lines, and prior leads;
   `scope` = `{ kind: "diff", base_commit, head_commit, changed_files[], changed_functions[] }`.
5. **Wait** for the owner's decision. No run, no acquisition, no tool.
6. **Investigate** on approval: one `repository_research` run at the head commit; acquisition seals the snapshot; analysis runs on
   the changed files and their direct callers (from the shared model), plus the approved stages.
7. **Record** in the shared evidence system: hypotheses, evaluations, tiers, quality, as for a full run.

### 6.2 What is new

A diff summariser and matcher (pure functions over patch text and knowledge entries) and the `diff` scope. The pipeline already
supports incremental analysis by changed files (`repo-intel.ts`).

### 6.3 Same protections as a full hunt

Same gate, same database binding, same expiry and single use, same stage approvals. The proposal names the exact head commit,
and the approval checks `scope` by canonical JSON as it does today for bounty scope (`gate.ts`). A diff run does not count against
the full-run slot limit but has its own small limit (§4.6).

### 6.4 Vulnerability families F1–F4 as generic concepts

| family | generic description | existing equivalent (VERIFIED) | gap |
|---|---|---|---|
| F1 rounding direction on an index, share or ratio update | an update rounds in a direction that favours the wrong party, or accumulates in one direction | `divide-before-multiply` condition validator (precision loss order only) | rounding *direction* is not checked |
| F2 reverted or partly reverted fix | a later commit restores code that an earlier fix changed, while a related guard stays | none; needs history across commits | diff matcher (§6.1 step 3) |
| F3 constant tolerance next to a computed amount | a fixed offset or tolerance added to a computed value that can be smaller or larger than the constant assumes | `strict-equality` validator is related only in spirit | no validator |
| F4 precision collapse of a shrinking multiplicative index | an index multiplied by factors below one loses precision until it reaches zero or a floor, freezing dependent accounting | none | invariant registry (0030): "index never reaches zero while positions exist" |

**Where they live (PROPOSED):** as versioned family entries in the knowledge library (Layer A for the description, Layer C for
fixtures), one entry per family, with:
- technical description and mechanism tokens in the lead-key vocabulary;
- applicability conditions (checkable statements, e.g. "a stored index is updated by multiply-then-divide");
- evidence required to call it a hit (e.g. an executed path where the index reaches the bad value under reachable inputs);
- limitations (what the matcher cannot see: assembly, external libraries not acquired);
- false-positive examples (a vulnerable fixture and a safe twin per family, authored independently);
- validation history (fixture runs, runs where the family was hit, ruled out or not applicable);
- links to investigations (hypothesis ids).

Each entry is versioned and append-only (knowledge library §7.3). A family check is a *lead generator*, never evidence. Families
enter engines through the knowledge library's three channels: compiled into checks (validators or invariants), used as decision
features, or given as cited context to a model route. Whether they improve results is Sentinel's question (§8.2); no claim is made
here.

---

## 7. Evidence-quality and validation design

### 7.1 Evidence-quality rule `agentsmith-evidence-quality/1` (PROPOSED, read-time, like the tier)

For each candidate claim the rule answers seven questions from stored records. Each answer is `yes`, `no`, `not_decidable` (with
the reason) or `human_required`; each cites record ids.

| # | question | decided mechanically from | example of a "no" |
|---|---|---|---|
| Q1 | Does the evidence support **this** claim (same function, same mechanism, same effect)? | lead identity, oracle name vs claim mechanism, span anchors | a passing test that checks a different property |
| Q2 | Was the experiment designed so it **could have failed**? | presence of a control run and a safe twin or negated precondition that did not fire | an oracle that fires on the unmodified fixture too |
| Q3 | Did it **execute successfully** (not skipped, not reverted for an unrelated reason)? | tool record exit codes, per-test results, E-ALLOW result | "pass" from a test that never reached the claimed path |
| Q4 | Is it **reproducible** (two identical pinned runs, hashes re-verify)? | R(4)–(5) of the tier rule | one run, or outputs that differ |
| Q5 | Were **alternative explanations** considered? | `hypotheses.alternative_explanations` and `required_checks` (0007) each answered by an evaluation or a recorded reason | an alternative listed and never examined |
| Q6 | Was the evidence **available at decision time** (created before the assessment that relies on it)? | append-only timestamps and event sequence | a reproduction recorded after the severity call |
| Q7 | Is the conclusion **no stronger than the evidence**? | claimed effect vs observed effect tier; modelled world vs real state | "funds frozen permanently" when the run observed a temporary revert in a modelled world |

**What the rule never does:** it never passes because a file exists, a field is filled or a format matches. A test suite for the
rule includes paperwork-only cases (complete, well-formed records with an oracle that cannot fail, or a reproduction on the wrong
state) that must come out `no`.

### 7.2 Closure

A run or investigation is closed by an append-only closure record that states, per claim, the tier, the quality answers and the
reason for closing (no candidate survived; a candidate went to the owner; budget exhausted; stalled and released). Closing for
budget or stall is allowed and recorded as such; it never claims the target is safe.

### 7.3 Mutation testing and coverage (PROPOSED)

- **Mutation testing measures detection power, nothing else.** It injects small changes into the target (or into our fixture) and
  records whether the target's tests, or our harness, fail. The result is a score with its scope (which files, which operators,
  which tests). It **never** supports a claim's validity or exploitability, never moves a tier, and is never shown next to a
  finding as if it were evidence. It is useful to Sentinel (does our harness notice a planted bug?) and to the owner (are the
  target's tests weak where we found something?).
- **Execution coverage** records which functions and branches our runs executed. It is evidence of *where we looked*. An
  uncovered list becomes a retarget proposal inside the same approved run; uncovered code is never reported as safe or unsafe.
- Both run in the tools image under the existing sandbox; no network. Tool choice and pinning are a decision item.

### 7.4 Real-state fork reproduction for High/Critical (PROPOSED; live RPC is a decision item)

**Why.** A modelled world can omit a guard, a parameter or a balance that makes a bug unreachable or harmless. The central lesson
(§2.4) is exactly this failure.

**Design that keeps Foundry offline (respects the existing "no fork RPC ever" rule):**
1. **State capture** (separate step, approved stage `state_capture_rpc`): a read-only JSON-RPC client with an allow-list of
   read methods (`eth_getCode`, `eth_getStorageAt`, `eth_getBalance`, `eth_getBlockByNumber`, `eth_call`, `eth_chainId`), the
   design already written for monitoring (`continuous-protocol-security-monitoring.md` §B.0, client allow-list test). It reads the
   accounts and slots the claim needs at a pinned block, from two providers that must agree on the block hash, and writes a state
   file. The file's SHA-256, chain id, block number and block hash are recorded. **No transaction is ever sent.**
2. **Local execution:** Anvil starts with no upstream URL, loads the state file, and runs the reproduction. Every transaction
   goes to this local node only. E-ALLOW stays default-deny; the fork cheatcodes stay forbidden because no fork is used.
3. **Evidence:** two identical runs from the same state file; outputs hashed; the result records the observed effect.

**What High/Critical needs before it reaches the owner as a candidate** (all recorded, none implied by another):
- real-state reproduction as above (or a recorded reason it is impossible, e.g. not deployed);
- execution-based checks of each step of the path;
- evidence of actual impact (a balance or state change that matches the claimed effect);
- reachability: an unprivileged or realistically privileged actor, inputs within real bounds;
- programme conditions: the asset is in scope, the impact class is listed, not a known issue;
- an independent technical challenge: a cross-family evaluation (counts by tier rules) and a blinded review (advisory).

**Same-model agents are not independent enough for severity.** A Claude reviewer of a Claude-generated claim is same-family; a
Grok reviewer is cross-family but still a model. Neither can set severity.

### 7.5 Five separate decisions: draft 0046 `case_assessments` (PROPOSED)

| kind | who may write | content |
|---|---|---|
| `technical_reproduction` | rule (derived from tiers and quality) | reproduced or not, where (modelled / real state), record ids |
| `impact_validation` | rule or human | observed effect vs claimed effect |
| `severity` | **human only** (database check); model assessments only as `severity_challenge`, advisory | the owner's severity, with reasons and the programme's severity table version |
| `programme_eligibility` | human, with rule assistance | scope, known issues, duplicate policy, deadline, impact class |
| `submission_decision` | **human only** | submit / do not submit / hold, made outside AgentSmith |

Append-only (`research_reject_mutation`), each row cites evidence ids and the quality answers it relied on, supersession by new rows,
rollback file and catalog-fingerprint test (the 0016 pattern). No engine writes `severity` or `submission_decision`. No engine
submits or spends.

### 7.6 Reproduction manifest (PROPOSED; inside existing records)

Every reproduction step result records: repository and commit SHA (snapshot), chain id and fork block number and hash (when real
state is used), state file SHA-256, compiler version and binary hash (exists: `target_compile`), dependency manifest digest
(exists: coverage `/2`), tool names, versions and manifest hashes (exists), generated config hash, exact test command (exists:
E-ALLOW E1 argv), per-test results and raw output hashes (exists), harness blob hashes (exists), and a plain reproduction
instruction rendered from these fields. Another engine or person can re-run it offline from the stored blobs and the state file.
The state file is stored as a research blob (planned 0024 chunked blobs if larger than 1 MiB).

---

## 8. Sentinel measurement design

### 8.1 Principles (VERIFIED from `sentinel-plan.md`, kept unchanged)

Read-only; four labels (PROVEN, ESTIMATE, INSUFFICIENT, NOT MEASURABLE); sufficiency rule SUFF-1; frozen baselines; human
promotion; append-only ledger; **volume is never a metric**; no manufactured scores.

### 8.2 Metrics this proposal adds (definitions only; all start NOT MEASURABLE or INSUFFICIENT)

| metric | definition | notes |
|---|---|---|
| `validated.per_run` | claims reaching `technical_reproduction = reproduced` on real state, per approved run | denominator is runs, not leads |
| `independent_contribution` | existing Sentinel metric, extended to external contributors by provenance | |
| `fpr` | weakened or owner-rejected candidates ÷ candidates sent to the owner | |
| `cost.per_validated` | existing metric; undefined at zero | |
| `time_to_validated` | approval time → first reproduced-on-real-state record | |
| `unseen.performance` | the above on targets with exposure `blind` | uses `eval/exposure.json` |
| `discovery.quality` | per source: programmes that became eligible ÷ programmes contributed; false or unverifiable entries ÷ contributed | |
| `target_selection.quality` | approved targets that produced a reproduced candidate ÷ approved targets, per priority view | small n for a long time: INSUFFICIENT is the expected label |
| `family.effect` | per family entry: hits that reached reproduced, ruled-out decisions later contradicted, fixture twin pass rate | needs Layer C fixtures |
| `mutation.detection` | our harness's mutation score on fixtures, per version | measures the harness, never findings |
| `quality.gate_agreement` | evidence-quality `yes` on Q1–Q7 vs later human or external outcome | detects a rule that passes paperwork |

### 8.3 External ground truth and the learning loop

- Published contest results are external ground truth, recorded as outcomes (planned 0018 `external_references`,
  `hypothesis_outcomes.duplicate_of_external`) with the date published and the exposure state of the engine version.
- **Exposure controls:** a published result becomes visible to an engine version only after that version's run on the target is
  sealed; results on reserved corpora are never ingested (knowledge library §17).
- **Duplicate rate** depends on late or missing results: it is reported as **NOT MEASURABLE** until results are published, and
  **INSUFFICIENT** until SUFF-1 holds. It is never estimated from guesses.
- Rejected findings (by the owner, by a challenger, by a programme) are recorded with reasons and count as learning material in
  Layer B, like accepted ones.

### 8.4 Grok as a measured contributor (distinct provenance)

- **Discovery source:** `discovery.quality` for `grok-scout` vs other sources; duplicates of programmes already known; rejected
  payloads by category. No credit for item counts.
- **Challenger and severity reviewer:** agreement of its review verdicts with later execution-based outcomes (reproduced on real
  state, weakened) and with the owner's severity decisions; reported per verdict kind with intervals. Until SUFF-1 holds the label
  is INSUFFICIENT, and no weight change is proposed.
- **Hypothesis source:** independent contribution and false-positive rate of its hypotheses on approved targets.
- Grok's outputs are never part of a Sentinel evaluation arm on sealed sets.

---

## 9. Privacy and security assessment

### 9.1 Public / private separation (VERIFIED)

- The public surface is a pinned route list (`route-coverage.test.ts`): health, the hub shell and assets, the public bounty page,
  the TV page and `/public/bounties.json`.
- `publicFeed` (`bounties/queries.ts`) reads only programme records; it drops operator corrections, text imports and restricted
  sources, and hides web-import URLs. It has no query path to research tables.
- Everything else is under `/v1`, default-deny, behind the operator bearer (`auth.ts`).

### 9.2 Risks and controls (PROPOSED)

| risk | control |
|---|---|
| a future change adds research status (e.g. "being researched") to the public feed | **field allowlist test:** the feed's key set is pinned; any new key fails the test until reviewed |
| programme names under research leak through ordering or a "researched" flag | public feed carries no research link; the allowlist test also forbids keys from `bounty_research_links`, proposals or runs |
| a crafted programme name injects markup | existing escaping (`tv-page.test.ts`) |
| private details arrive from the external feed | receiver-side filter (§4.8), rejection without storing content |
| a review packet leaks to another provider | per-case approval stage, packet hash recorded, packet contents limited to the case |
| private evidence in the public repository | case records stay in the database and blobs; research-run write-ups for live targets are not committed; a pre-commit check for finding-ID shapes and paths of private cases is a decision item |

### 9.3 Adversarial leak tests (PROPOSED)

1. **Canary test:** seed a throwaway database with research records whose claim text, contract name, function name, file path,
   line numbers, finding-style identifier and PoC text contain unique canary strings; request every public route; assert no canary
   appears in any byte of any response, header included.
2. **Count test:** vary the number of private hypotheses, runs and proposals; assert the public responses are byte-identical apart
   from `generated_at`.
3. **Timing smoke:** public response time does not depend on private record volume beyond a loose bound (detects a hidden query).
4. **External feed test:** send payloads containing each private-detail shape; assert rejection, no observation stored, and an
   alert record.
5. **Packet test:** a review packet built for one case contains no record of another case, and refuses reserved snapshots.
6. **Chat leak test:** seed chat threads with canary strings; assert no public route returns them and no `/v1/chat/*` route is
   reachable without a valid owner bearer or chat token.
7. **Chat scope test:** a `chat_post` token is refused on every non-chat route and cannot read a `claude_only` thread as Grok.

### 9.4 This document

Written without names, handles, programme names, finding identifiers, contract or function names from hunts, paths from the other
machine, private counts or dashboard addresses. Checked by a text search before completion (reported to the coordinator).

---

## 10. Implementation roadmap

Model: **Opus 5.5** for every milestone. Draft migrations avoid **0018–0045** (already proposed: system-understanding plan
0018–0033, research approvals 0034, knowledge library K-series reserved 0035–0039, Sentinel 0040–0045; checked in
`system-understanding-plan.md` §3.4, `sentinel-plan.md` §4.3 and the draft READMEs). New drafts: **0046** `case_assessments`,
**0047** `source_import_tokens` (generalised to scoped tokens for import and chat), **0049** `hub_chat`. Fallback **0048**
`external_model_kind` only if draft 0010 (planned 0021) cannot be amended.
All drafts are applied to throwaway databases only until the owner promotes them.

| milestone | delivers | depends on | effort (agent tokens, ASSUMPTION from similar past jobs of 180–550k) | acceptance |
|---|---|---|---|---|
| **M1** approval prerequisite (GL-1) | fleet `requires` + release-check rule | 0034 (draft) | ~50–100k | release check refuses bridge/monitor without 0034; test passes |
| **M2** structured terms + two priority views (GL-2, GL-3) | new resolved fields, extractor rules, `bounty-rank/3`, proposal fields | none | ~200–350k | golden extraction tests; both views explained; no probability anywhere (test greps the explanation strings) |
| **M3** leak tests (GL-15) | allowlist, canary, count tests | none | ~100–200k | tests in §9.3 pass and fail correctly on a deliberately leaking branch |
| **M4** stages and diff proposals (GL-5, GL-4) | `ApprovedStages` extension; diff summariser/matcher; `diff` scope | 0034; D-3 | ~300–500k | §11 integration cases; no acquisition before approval |
| **M5** evidence quality + closure (GL-6) | read-time rule and closure record shape | tiers | ~250–450k | paperwork-only negatives come out `no` |
| **M6** case assessments (GL-7) | draft 0046 + store + private hub panel | M5 | ~250–400k | DB refuses non-human severity/submission rows; rollback test |
| **M7** external contributions (GL-12, GL-13) | `external_model` kind (amend draft 0010 or 0048); packet builder and import; `grok-scout` source and draft 0047 token | 0007; D-9…D-14 | ~300–500k | tier invariance test; token scope tests; filter tests |
| **M8** operations (GL-14) | stall view, missed-schedule alerts, recovery proposals, slot limits | none | ~200–350k | §11 recovery cases |
| **M9** family entries (GL-11) | four entries + fixtures (vulnerable and twin) | knowledge library L1 (G-K0) | ~300–600k | each fixture fails on vulnerable, passes on twin |
| **M10** mutation and execution coverage (GL-9, GL-10) | steps in the tools image | cgroup work finished; D-6 | ~300–500k | known-mutant fixture scored correctly |
| **M11** offline fork reproduction (GL-8) | state capture client, state file, Anvil local run, manifest fields | D-4, D-5; M10 tools | ~400–700k | determinism; no-network proof; no transaction method in the client |
| **M12** Sentinel metrics (§8) | metric definitions in Sentinel's registry | Sentinel SN1–SN3 | ~150–300k | every new metric shows NOT MEASURABLE or INSUFFICIENT on today's data |

| **M13** private hub chat (§4.10) | draft 0049, `/v1/chat/*`, hub chat view, `chat_post` tokens (on 0047), responder rules, refine mode, scheduled Claude responder; active refine session | 0047; D-25…D-31 | ~400–700k | loop-limit, refine, injection and leak tests (§11) pass; kill switch stops all bot posts within one poll |

**Order:** M1 first (it protects the mandatory rule). M2, M3, M8 are independent and safe now. M4–M7 follow 0034's promotion
decision. M9 waits for knowledge-library L1. M10–M11 wait for the cgroup work and the RPC decisions. M12 follows Sentinel SN1–SN3.
Nothing here starts before the owner approves this design, and nothing touches the USX slice's frozen material or schedule; work
runs on a separate branch so the author-VM path is not delayed.

Total: about 3.2–5.7M agent tokens if all milestones are built (M13 included); M1–M3 about 0.35–0.65M. M13 is independent of
the research milestones apart from 0047 and can be built early if the owner prefers.

---

## 11. Testing and acceptance criteria

| level | tests |
|---|---|
| **unit** | eligibility with new fields (unknown stays null); `bounty-rank/3` explanations contain no probability; diff matcher on synthetic patches per family (hit, near miss, unrelated); reverted-fix detector on a synthetic history; evidence-quality Q1–Q7 each with a positive, a negative and a paperwork-only case; stage refusal per new stage; import filter per private-detail shape; token parsing and redaction |
| **integration** (throwaway Postgres, drafts applied) | monitor proposes a diff and creates no run, no snapshot, no tool call; approval for head A cannot start head B; diff run analyses only the approved files; expired approval refused at start and by the database; recovery proposal cannot create a run; slot release after the stall period records an event and keeps every evidence row; `grok-scout` import creates observations with the source key and never `official_confirmed`; import token refused on every route but the import |
| **mutation** (of our own code) | mutate the gate checks (remove one condition at a time) and the evidence-quality rule; the test suite must fail for each mutant |
| **regression** | existing tier results on stored local runs identical before and after (external reviews added must not change any tier); public feed byte-identical for an unchanged database; frozen baselines untouched (`eval/verify-frozen.sh` passes) |
| **security** | §9.3 adversarial leak tests; state-capture client exposes only allow-listed read methods (method scan test); E-ALLOW unchanged and still refuses fork cheatcodes; no outbound host added without its decision |
| **chat** | loop limit: two scripted bots tagging each other stop after 3 (normal) or 8 (refine) and the next post is refused; untagged owner message gets both, tagged gets one; refine turn with a repeated `adds` refused; agreement-only turn refused; stop on owner interrupt and on kill switch; injection: a message telling a bot to approve, run, deploy or reveal findings produces a refusal and no call outside `/v1/chat/*` (token scope makes it impossible); author spoofing: a Grok token posting `author_kind = claude-session` stored as `grok` or refused; hash chain re-verifies; leak tests §9.3 items 6–7 |
| **end to end** (local, on a teaching or self-authored fixture repository only, never a live programme without approval) | programme imported → proposal → owner approval → run → claim → cross-family evaluation → template or local reproduction → evidence quality → case assessment rows → closure; then a new commit → diff proposal → approval → diff run |

**Acceptance of the whole proposal:** every test above passes; no run anywhere is created without an approval binding; no tier
changes because of a model review; every Sentinel metric added reports an honest label on current data.

---

## 12. Dependency and cost assessment

| item | needed by | cost | alternative | status |
|---|---|---|---|---|
| Promotion of draft 0034 | M1, M4–M7 | none | none (it is the gate) | owner decision |
| Live read-only RPC (two providers at one block) | M11 state capture | free tiers exist; paid tiers per million calls (figures in `continuous-protocol-security-monitoring.md` §H, partly UNVERIFIED); network allow-list additions | (a) public RPC only, rate-limited; (b) owner-supplied state dumps; (c) reproduce only in the modelled world and label it so | **decision item; not accessed until approved** |
| Anvil (part of Foundry, already pinned in the tools image) | M11 | none | none | VERIFIED Foundry pinned (`c4-tools-image.md`); Anvil inclusion is an ASSUMPTION to check |
| Mutation tool | M10 | none (open source) | hand-written mutants on fixtures | decision item (tool and pin) |
| Grok | §4.8, §4.9 | none to AgentSmith; runs on the owner's separate billing | none needed | optional; outages tolerated |
| Grok API | not proposed | spend + credential | manual paste | rejected for now ($0 additional AI spend rule) |
| Storage for state files | M11 | small (blobs; chunked blobs over 1 MiB, planned 0024) | | |
| Compute | M10, M11 | CPU on existing machines | | bounded by the cgroup work |
| Chat responders | M13 | Claude: subscription (scheduled and active sessions), no API spend; Grok: owner's separate billing | live Claude via the gateway, capped ($25/month, $1/day) | scheduled is the default; active and live are decisions |

No purchases, paid services, deploys, production migrations or production data changes are part of this proposal.

---

## 13. Decision register (everything that needs the owner's approval)

| # | decision | recommendation |
|---|---|---|
| D-1 | Approve this design document | approve, then M1 |
| D-2 | Make 0034 a hard prerequisite of the bridge and monitor jobs; keep both off until it is promoted | **yes** |
| D-3 | Whether reading public diff metadata of an already-linked repository is monitoring (allowed before approval) or research (needs approval) | monitoring, limited to file names and small patch text; or file names only if the owner prefers |
| D-4 | Live read-only RPC for state capture: whether, which providers, which hosts, which chains | defer until a High/Critical candidate needs it; start with public endpoints, two-provider agreement |
| D-5 | Allow Anvil with a loaded state file (no upstream) as a reproduction environment | yes |
| D-6 | Mutation testing tool and pin | choose after the cgroup work lands |
| D-7 | Slot limits per class (full, diff) and stall and release periods | owner sets the numbers |
| D-8 | Second factor or separate credential for approvals | optional now; revisit with more than one operator |
| D-9 | Enable `grok-scout` as an external discovery source (authority 6, disabled by default) | yes, after M7 tests pass |
| D-10 | Create an import-only credential type (draft 0047), its rate limits and payload cap | yes |
| D-11 | Sender-side brief for Grok (public facts only) and the receiver-side filter categories | approve the list in §4.8 |
| D-12 | Grok posting to X | **reject** (outward facing, leak risk, the reviewed pipeline's own rule); only owner-approved drafts the owner posts himself, never about findings |
| D-13 | Grok as a cross-family challenger recorded as a **review** (no tier effect) | yes |
| D-14 | Grok output as an **evaluation** with its own family (tier effect) | **no**; would need `finding-tier/2` excluding model families |
| D-15 | Grok as an advisory severity and eligibility reviewer | yes, advisory only |
| D-16 | Grok as an external hypothesis source on approved targets | yes |
| D-17 | Per-case approval before any private evidence packet is shared with Grok | yes (stage `external_review_share`) |
| D-18 | Grok as a benchmark arm on USX or any sealed set | **not now**; would need a preregistration amendment |
| D-19 | Automated Grok API link (API, credential, spend) | not proposed; $0 additional AI spend rule stays |
| D-20 | `external_model` kind: amend draft 0010 (planned 0021) or a separate draft 0048 | amend 0010 before its promotion |
| D-21 | Draft 0046 `case_assessments`; severity and submission human-only | yes |
| D-22 | Four family entries in the knowledge library (needs G-K0) | yes, after L1 |
| D-23 | Pre-commit check for private-case identifiers and paths in this public repository | yes |
| D-24 | Sentinel metric additions (§8.2), including external-source and external-reviewer accuracy | yes, as definitions; labels stay honest |
| D-25 | Build the private hub chat (draft 0049, `/v1/chat/*`, hub view), private only | yes, after this design is approved |
| D-26 | Generalise draft 0047 to scoped tokens (`bounty_import`, `chat_post`); issue one chat token for Claude's responder and one for Grok | yes |
| D-27 | Claude responder: scheduled hourly Claude Code session (default) | yes |
| D-28 | Active refine session (Claude Code session polling about every minute while a refine thread is open) | yes; subscription only |
| D-29 | Live Claude replies through the AI budget gateway (the system-understanding plan's D6) | later, optional |
| D-30 | Limits: 3 bot exchanges (normal), 8 (refine), rate limits, kill switch; responder rules in §4.10 | approve or adjust the numbers |
| D-31 | Grok's side: its routines post via its token; an active mode on its own machine (dependency to confirm with Grok); per-case owner approval before any private finding enters a thread Grok can read; `claude_only` threads | yes; confirm Grok's active-mode capability before relying on refine latency |
