# System-understanding plan: durable research memory, invariant fuzzing, multi-engine integration

> **Status: PLANNING DOCUMENT ONLY.** No code, schema or migration was written for it. Nothing here is approved. Every migration
> named below is applied only to disposable databases until the owner approves its promotion. Written at `88031fc`
> (branch `system-understanding-plan`), 2026-11-29.
>
> **Labels.** **CONFIRMED** means verified in a cited file, record or run. **ASSUMPTION** means believed but not verified here.
> **PROPOSED** means a design decision this plan asks the owner to approve; it is not a fact. **MISSING** means the information
> needed is not available; it is listed in §11 rather than invented. Where a label is omitted inside a table, the table's heading
> carries it.

## Summary

### Where the system is, and where this plan moves it

| stage | today | after this plan (if every acceptance test passes) |
|---|---|---|
| 1. Pattern recognition | **demonstrated** (CONFIRMED: Slither 20/20 in-scope files compiled on USX; structural TOTALs frozen; `usx-investigation-1/README.md` §2, §9) | unchanged; it becomes an input to hypotheses, not the end product |
| 2. Independent investigation | **demonstrated in controlled runs** (CONFIRMED: stage-4 Foundry templates reproduced 0.4-era behaviour with controls, `local-real-run-2/README.md` "What we learned"; 0 tier-2 items on USX, `usx-investigation-1` §5) | extended from single contracts with no-argument constructors to whole deployed protocols |
| 3. System understanding | **next; not demonstrated** (CONFIRMED: no engine models multi-contract deployment, `usx-investigation-1` §7) | **the target of this plan**: the whole protocol is deployed from a recorded recipe, system invariants are fuzzed on real bytecode, and the knowledge survives between investigations |
| 4. Collaborative intelligence | future (CONFIRMED: on USX the engines had zero overlaps and the combination added nothing in scope, §4) | **started**: findings travel as hypotheses between engines on recorded decisions, and the combination effect is measured per run |
| 5. Continuous improvement | long-term (CONFIRMED: 0 adjudicated outcomes; the threshold for learning is 200, `c4-gap-reconciliation…` B.5) | **not attempted**. This plan only produces the labelled records that a later learner would need; no learned model is built |

### The three phases (owner direction, approved) and the core idea

1. **Phase 1, durable research memory** (milestones M1–M6): what was learned about a target (repository and commits, dependencies,
   compile profile, deployment recipe, architecture, prior audits and known issues, every engine's output, human verdicts,
   reproduction attempts and failed hypotheses, engine performance) is stored in the existing research store, extended by promoted
   drafts and a few new tables, and is retrieved **automatically** at the start of the next investigation.
2. **Phase 2, system-level intelligence** (M7–M8): an invariant-fuzzing engine, **Foundry invariant testing first**, Echidna later and
   optional. It deploys the whole protocol from the recipe and tests registered system invariants on the compiled bytecode.
3. **Phase 3, multi-engine integration** (M9–M10): findings become hypotheses for other engines through the decision records of draft
   0010. Reproduction updates the shared evidence. Failed hypotheses become lessons. The combination effect is measured.

**The core idea (PROPOSED).** The blind spots found on USX were inherited behaviour, diamond storage, LayerZero OFT and multi-contract
accounting (CONFIRMED, `usx-investigation-1` §7). All four are blind spots of **parser-based** models. Compiled bytecode executed in an
EVM contains inherited code, diamond storage and OFT logic as they really are. The plan therefore puts system understanding into
**execution on the deployed protocol** and uses the parser only to propose, not to judge. Memory supplies what execution needs and
cannot derive by itself: the compile profile, the deployment recipe, the actors and the invariants.

### Decisions needed from the owner (in this order; details in §7.3)

| # | decision | needed before |
|---|---|---|
| D1 | Approve this plan, its acceptance criteria (§9) and the untouched-target selection rule. They are frozen by a preregistration commit **before** M1 begins | M0 |
| D2 | Who authors the sealed seeded benchmark (recommended: the owner, or one separate session that never touches development), and where the sealed artefacts are kept (outside this repository) | M0 |
| D3 | Promotion of the memory-core migrations (0018–0021: T-144 = draft 0009, substrates, R3b amended, A29 = draft 0010 with M4) **to the disposable test databases of the demo scripts** (already done for 0009/0010 in earlier runs), and later to `db/migrations` | M2 |
| D4 | Running a target protocol's own deployment scripts inside the no-network tools sandbox (local EVM only, no RPC) | M5 |
| D5 | Echidna in the tools image (optional; only after M8 passes) | O1 |
| D6 | A Claude API key and a budget for the optional Claude routes; the existing caps stay ($25/month, $1/day, $0.50 per workflow: CONFIRMED, `db/migrations/0002_initial_ai_budget.sql`) | O2 |
| D7 | Opening the untouched real target chosen by the rule (passive, local, no contact with deployments) | M11 |
| D8 | Any production step (release, production migration, Fly deployment) | never inside this plan |

**Size.** 12 core milestones (M11 in two runs), about **3.6M–6.6M agent tokens** in total, plus two optional milestones of about 0.45M–0.85M (§10.1).
The per-investigation target, once memory, caching, routing and the scripted pipeline exist: **≤ 60k agent tokens for a repeat
investigation and ≤ 150k for a first investigation of a new protocol, against about 410k for USX** (§10.2). That target is an
ASSUMPTION, to be measured by acceptance test 4.

---

## 1. Audit of the existing architecture (short; reuses Parts 9–11 of the engine inventory)

The full audit is `engine-inventory-and-coordination.md` Parts 9–11 and is not re-derived here. These are the facts this plan relies
on, each CONFIRMED in the source given.

| fact | source |
|---|---|
| One shared pipeline: every engine reads the shared protocol model by hash and writes through `ResearchStore` under a step lease | inventory Part 11, "Architectural rules"; `shared-model.ts` header |
| The shared model (`agentsmith-shared-protocol-model/1`) has 10 sections, each `computed` or `not_computed` with a reason. `assets_accounting` and `invariants` are `not_computed`. `upgradeability` is computed from syntax only (`delegatecall`, proxy boundaries, initializers) | `apps/api/src/analysis/solidity/shared-model.ts:43, 243–247` |
| Blobs are capped at 1 MiB (`research_blobs.size_bytes`, `SHARED_MODEL_BLOB_LIMIT`). The USX shared model (1.9 MB) could not be stored, and was re-derived and hash-checked instead | `0007_research_state.sql:36–43`; `shared-model.ts:33`; `usx-investigation-1` §6.3 |
| Lead identity is key scheme 2 (`agentsmith-lead-key/2`), derived from semantic facts; keys live in step outputs; draft `c2-lead-identity` adds an index table that is not needed for correctness | `lead-identity.ts:45`; `db/drafts/c2-lead-identity/README.md` |
| Dependencies are acquired only at the gitlink commit; the link is JSON in the manifest; draft `c3-dependency-records` adds tables | `db/drafts/c3-dependency-records/README.md` |
| Independence is enforced at the **family** level (0016: `analysis_identities.analysis_family`, `evaluation_independence`, a self-evaluation trigger). There is no substrate column, so a parser validator's `supports` on a Weirdness question is labelled `cross_family` though both share the parser | `0016_research_independence.sql`; `weirdness-v0/README.md` record table and "Designed vs implemented" |
| Decisions, coverage, effort, outcomes and missed items are drafts (0009, 0010, R3b), applied only to disposable databases | `db/drafts/*/README.md`; `local-real-run-2` stage 4 "Disclosures" |
| Foundry reproduction: preregistered, ABI-only templates and oracles (`O-PRIV-B@1`, `O-STATE@1`, `O-SILENT@1`, two measurement-only oracles). The author reads the compiler's ABI, never the shared model | `apps/api/src/engine/reproduction/registry.ts` header |
| Echidna, Mythril and Semgrep: no code | inventory Part 10 table, §1.6 |
| The AI budget gateway exists (reservations, a reviewed price catalog, no model enabled by default). It has no prompt-caching or batch accounting | `ai-budget-gateway.ts`; `0003`, `0004` headers; grep for `cache`/`batch` in the gateway is empty |
| No paid AI call is made by any pipeline stage | inventory Part 11, row 7 |
| Three tiers (hypothesis, reproduced technical issue, bounty submission) are kept apart; tier 3 is owner-only | inventory Part 11 |

**Verdict of the audit (PROPOSED).** The architecture is sound for single-contract pattern work and has the right invariants
(hash-addressed model, one claim store, append-only records, family independence, preregistration). It lacks: (a) memory that outlives
a run, (b) any representation of the deployed system, (c) an engine that executes the system, and (d) substrate-level independence.
This plan adds those four and nothing else.

---

## 2. APEX: performance and limitations

### 2.1 What happened on USX (CONFIRMED, `docs/research-runs/usx-investigation-1/apex-shadow.json`)

| status | contracts | stated reason in the record |
|---|---|---|
| `explored` | 2: `AssetManagerAllocatorFacet`, `RewardDistributorFacet` | every entry point then abstained on `member _getStorage().governance` (`src/TreasuryStorage.sol:70`, feature `other`, phase `honest`) |
| `abstained_at_deployment` | 7: `AssetManager`, `BridgedToken`, `StakedUSX`, `TreasuryDiamond`, `USX` (`unresolved call _disableInitializers`), `ERC20Relayer` (`unresolved call _grantRole`), `MockAssetManager` (`unresolved call IERC20`) | deployment not modelled |
| `no_entry_points` | 6: five OFT contracts and `TreasuryStorage` | no state-changing entry points |

All 13 abstentions are classified `other`. Statements reached 6/93, entry points completed 0/9, guard sides exercised 0/19, in-scope
files explored 2/20 (CONFIRMED: the record's coverage block; README §2). The README says "8 contracts abstained at deployment"; the
record lists 7 with that status (MISSING: the reconciliation; §11).

### 2.2 The seven questions

**Q1. Why did APEX explore only 2 contracts?** Four causes, all CONFIRMED in code:
1. **Only the in-scope sources are given to it.** `shadow-step.ts:94–95` filters the snapshot's sources to the 20 in-scope paths.
   OpenZeppelin and LayerZero code is in the dependency snapshots but never reaches APEX, so the inherited `_disableInitializers` and
   `_grantRole` are "unresolved calls".
2. **It deploys one contract at a time.** `engine/state-explorer-prototype.ts:214`: "One deployed contract under the instrumented
   interpreter". There is no world of several contracts.
3. **It synthesises constructor arguments itself or refuses.** `state-explorer-prototype.ts:314` throws `constructor parameters of …`
   when `argsFor` cannot supply them. No deployment information is read.
4. **Entry points are the deployed contract's own definitions within the given sources.** The OFT contracts inherit their whole
   surface from LayerZero, which is absent (cause 1), so they show `no_entry_points`.

**Q2. Why did it abstain on every diamond facet (`_getStorage()`)?** The facets reach state only through `_getStorage().field`.
`fidelity.ts: classifyUnsupported` (lines 43–56) recognises a struct member only on an identifier (`x.field`); a member of a call
result falls through to `other` (CONFIRMED). In addition, the interpreter treats structs, hashing and inline assembly as unsupported
(`UNSUPPORTED_FEATURES`, `fidelity.ts:27`, CONFIRMED). The diamond-storage pattern normally computes its slot with `keccak256` and binds
it with `assembly { s.slot := position }` (ASSUMPTION: `TreasuryStorage.sol` was not re-read for this plan). So even a fix to the
member-access rule would move the abstention to assembly or hashing.

**Q3. Are the eligibility rules too restrictive?** These are two different mechanisms:
- **Eligibility** (`shadow-target.ts`) decides *which run may have an APEX stage*: exactly the one owner-approved target (repository,
  commit, scope-page sha256, the 20 paths, an approval). It is checked at run creation, at stage start and at record storage. There is
  a local-development flag for fixtures only (CONFIRMED: `shadow-target.ts:100–153`). On USX eligibility **passed** through the real
  path (CONFIRMED, README "Run"). **Eligibility did not cause the 2/15.** It is a safety rule and should not be loosened. Adding a target
  (for example the sealed benchmark) is a per-target owner approval (PROPOSED: gate G-APEX in §7.3).
- **The fidelity gate** (`engine/fidelity.ts`) decides *which constructs APEX may trust*. It refuses rather than guesses. **This, plus
  the missing inputs of Q1, is what produced the result.** The gate is correct by design. What is missing is modelled semantics and
  inputs, not permission.

**Q4. Does it understand inherited contracts and OpenZeppelin behaviour?** It follows inheritance among the sources it is given
(`shadow.ts:145`: functions are found "searching its linearisation (most derived first)", CONFIRMED). It is not given dependency
sources (Q1). Even if it were, OpenZeppelin upgradeable contracts at the pinned commit probably use namespaced (ERC-7201) storage
bound by assembly and computed with `keccak256` (ASSUMPTION: the OZ commit `e725abdd` was not read), so the gate would still abstain.
**Answer: no, and supplying the sources alone would not be enough.**

**Q5. Can it resolve proxy implementations, storage layouts and facet relationships?** No. `proxy` and `delegatecall` are unsupported
features (CONFIRMED, `fidelity.ts:27, 46`). There is no storage-layout model, and no facet/selector table exists anywhere in the
system (CONFIRMED: the shared model's `upgradeability` section records syntactic markers only, `shared-model.ts:75, 247`).

**Q6. Is it missing deployment information?** Yes (CONFIRMED: `usx-investigation-1` §8, gap 3; Q1 cause 3). Constructor and initializer
arguments, role grants, proxy wiring and the diamond's cut are not recorded anywhere.

**Q7. What would let it investigate complete protocols without loosening eligibility or accuracy?** All PROPOSED. Each change has a
preregistered fixture test committed before it is built, and APEX stays shadow (measurement only, never evidence) throughout.

| # | change | what it removes | preregistered test (positive / negative) |
|---|---|---|---|
| A1 | Give APEX the dependency sources the compile profile actually uses (read-only, from the dependency snapshots, digest re-checked) | "unresolved call" at deployment | a fixture inheriting a pinned OZ contract must move its abstention from `unresolved call` to a named feature or complete; a fixture whose dependency digest does not match must refuse |
| A2 | Read the shared model through chunked storage (M1) | the APEX child reading the model as `unavailable` (CONFIRMED known issue, README §6) | the model hash APEX records equals the stored hash on a model > 1 MiB |
| A3 | **Named storage regions**: recognise only the canonical diamond / ERC-7201 pattern (a constant `keccak256("…")` position, a function whose only statement binds `s.slot` to it) and model the struct as a named region of scalar fields. Anything else still abstains | `_getStorage()` abstentions | positive: the canonical pattern; negatives that must abstain: a computed or caller-supplied slot, two regions at the same position, a non-scalar field |
| A4 | **Pinned semantic summaries** for a short list of OZ functions (`initializer`, `_disableInitializers`, `_grantRole`, `onlyRole`, `_checkRole`), keyed by the sha256 of the OZ source file they summarise. A summary applies only when the hash matches | inherited-guard abstentions | each summary is checked by **differential execution in Foundry** (a different substrate) on fixtures: the summary's predicted reverts and writes equal forge's |
| A5 | **Recipe-driven multi-contract world**: deploy the contracts named by the deployment recipe (M5) with its arguments and roles; a call to an address the recipe names is a call into that modelled contract; any other external call still abstains | deployment by guesswork; `other-contract` abstentions inside the recipe's set | a two-contract fixture must reach a cross-contract state; a call to an unknown address must abstain |

**APEX acceptance before any graduation (PROPOSED).** Measured on the USX supervised target and on the sealed benchmark: contracts
explored, statements reached, abstentions by feature, would-be claims. To pass: coverage rises; **zero** would-be claims on the safe
twins; every would-be claim is replayed by the invariant engine on bytecode (§4) and the replay result is recorded. APEX can stop being
shadow only by a separate owner decision after an independent (cross-substrate) evaluation; this plan does not request it.

### 2.3 Overlap with the invariant-fuzzing engine, and the division of labour (PROPOSED)

The two overlap in purpose (both look for state sequences that break a relation) and differ in substrate and fidelity:

| | APEX | Foundry invariant engine |
|---|---|---|
| substrate | AgentSmith parser + bounded interpreter (`agentsmith-solidity-parser`) | solc + EVM (forge) |
| strength | exhaustive within a bounded abstract model; already **infers invariant candidates** (`ShadowCandidate`, one-way and relation candidates, CONFIRMED `shadow.ts`, `state-explorer-prototype.ts:287`); short, minimised sequences | executes real bytecode, so inherited code, diamond storage, proxies and OFT logic run as compiled |
| weakness | abstains on most real constructs (§2.1) | random search; needs a recipe, handlers and stated invariants; says nothing about paths it did not try |

**Division of labour:**
1. **APEX is a proposer and explorer.** Its invariant candidates are registered as *hypotheses* (source `apex`, measurement-only)
   in the invariant registry (§4.3), and its counterexample sequences are offered to the fuzzer as seed sequences.
2. **The Foundry invariant engine is the executor and the evaluator.** It decides on real bytecode. An APEX candidate violated on
   bytecode becomes a tier-1 hypothesis with execution evidence. An APEX counterexample that does not replay is recorded as a
   failed hypothesis (a lesson, §3.6).
3. **No second invariant inferencer is built inside the fuzzer.** Invariants come from templates, the shared model, memory, APEX
   and (optionally) Claude, all through one registry.
4. Because the two engines run on different substrates, a Foundry replay of an APEX candidate is cross-substrate evidence (§5.4).

---

## 3. Durable research memory

### 3.1 Requirements (owner) and how each is met (PROPOSED unless marked)

| requirement | met by |
|---|---|
| survives between investigations | everything is stored in the research database (0007 store plus the migrations of §3.4), never in step-local files or agent context |
| searchable and reusable | indexed tables for the things that are looked up (repository, commit, dependency identity, file hash, lead key, programme, protocol type); bodies as hash-addressed documents |
| versioned and auditable | append-only rows (the existing `research_reject_mutation` trigger, CONFIRMED `0007`), `supersedes_id` for corrections, every row with its writer and step |
| chunked storage for large models | `research_chunked_blobs` (0024): a manifest over ≤ 1 MiB `research_blobs` chunks; the whole document is addressed by its own sha256 and re-hashed on read |
| **automatic** retrieval of relevant prior research | a mandatory first pipeline stage, `recall_memory`, that runs the retrieval keys of §3.3 and writes a **recall document** (a blob cited by the step output) before any engine runs |
| provenance on every fact | every memory row cites: the snapshot (repository, commit, manifest digest), the producing step or human, the tool and version, and the hash of its body |
| verified facts kept separate from assumptions and hypotheses | one `epistemic` column on every memory fact, with the shared model's vocabulary (`parsed`, `derived`, `verified`, `unknown`, CONFIRMED `shared-model.ts:35`) plus `human_asserted`; claims stay in `hypotheses` (0007) and never become facts by being stored. A fact is `verified` only when an execution or a byte comparison checked it (for example a recipe that deployed) |

### 3.2 What is stored, and where (PROPOSED)

| owner item | stored in | reuses |
|---|---|---|
| target repositories, pinned commits, dependencies | `repo_snapshots`, `repo_snapshot_files` (existing); `snapshot_dependencies`, `package_snapshots` (c3 draft → 0023); **`dependency_usage`** (new, in 0025): which dependency paths compilation actually read (gap 6) | C3 resolver and manifest |
| compiler profiles and remappings | **`compile_profiles`** (0025): solc version, `via_ir`, optimizer and runs, EVM version, explicit **and implicit** remappings (`forge-std/` → `lib/forge-std/src/`), libraries, source (`foundry.toml` / hardhat config / derived / human), status (`derived`, `verified_by_compile`, `human_asserted`) | the tools lock (solc 0.8.30 etc.) |
| deployment recipes | **`deployment_recipes`** and **`deployment_recipe_validations`** (0026); recipe body as a document (§4.2) | forge, the sandbox |
| protocol architecture and cross-contract relationships | **`protocol_identities`**, **`protocol_architecture_versions`**, **`protocol_relations`** (0027) | the shared model (`contracts`, `functions`, `upgradeability`) |
| prior audits and known vulnerabilities per programme | **`prior_audits`**, **`programme_known_issues`** (0028), linked to `bounty_programs` (0011) and optionally to lead keys | 0011 programme identity; `external_references` (0009) |
| every engine's findings and evidence | `hypotheses`, `evidence_spans`, `hypothesis_evaluations`, `evaluation_provenance` (existing 0007, 0015); `hypothesis_leads` (c2 → 0022) | unchanged |
| human triage decisions and verdicts per lead key | **`lead_triage_verdicts`** (0029), append-only, human-only | lead key scheme 2 |
| reproduction attempts, outcomes, failed hypotheses | `hypothesis_evaluations` + reproduction documents (existing); `hypothesis_outcomes`, `research_coverage`, `research_effort`, `missed_in_runs` (0009 → 0018); lessons on `knowledge_items` (0031) | stage-4 reproduction records |
| engine performance | **`engine_step_metrics`** (0032) and a derived view `engine_scorecard` | the scorecard scripts |

### 3.3 Automatic retrieval: the `recall_memory` stage (PROPOSED)

It runs after acquisition and before analysis, needs no AI, and is deterministic. Retrieval keys, in order of strength:

| key | finds | applicability label written in the recall document |
|---|---|---|
| repository + exact commit | everything for that snapshot | `exact` |
| repository + **commit lineage** (an ancestor commit already investigated; git ancestry from the acquisition record) | the earlier snapshot's records; files whose content hash is unchanged | `carried` for unchanged inputs, `stale` for changed ones |
| **dependency identity** (repository@commit of each dependency) | compile facts, summaries (A4) and known issues for that dependency | `carried` |
| **contract and code hashes** (per-file sha256 in `repo_snapshot_files`; a per-function normalised-body hash from lead-key facts) | forks and copies in other repositories | `related` |
| **lead keys** (scheme 2) | earlier hypotheses, evaluations, triage verdicts and lessons on the same issue | `exact` (same commit) or `carried` |
| programme | prior audits, known and excluded issues | `exact` |
| protocol type (ERC4626 vault, staking, diamond treasury, bridge/OFT) | invariant templates and lessons of that type | `related` |

**Rules (PROPOSED):**
- `exact` and `carried` facts may be used as inputs. `stale` and `related` items are **hints**: they are offered (for example a
  recipe from the previous commit), and become inputs only after they are re-validated in this run (the recipe deploys again).
- Every consumer records in its own step output the ids of the recalled items it used (`recalled_from`). That is what acceptance test
  4 measures.
- A triage verdict applies only to the **same lead key**. Key scheme 2 includes the semantic facts of the lead (CONFIRMED,
  `lead-identity.ts`), so changed code produces a new key and the old verdict does not silently hide it.
- A lesson may influence a decision only as a cited feature of a draft-0010 decision candidate (CONFIRMED rule,
  `c4-gap-reconciliation…` B.3).

### 3.4 Database changes

All are **expand-only** (new tables, new nullable columns, new views; existing rows are not rewritten) unless stated. Each ships with a
rollback file in `db/rollbacks/`, a catalog-fingerprint rollback test (the pattern of 0015/0016 and the drafts, CONFIRMED), and a
`runtime-grants` overlay. All are applied **only to disposable databases** (the demo scripts create and drop them) until the owner
promotes each into `db/migrations`. The next free number is 0018 (CONFIRMED: `db/migrations` ends at 0017). Drafts 0009 and 0010 are
promoted under new numbers, as their READMEs require (CONFIRMED).

| # | migration | purpose | tables / columns (outline) | requires | data affected | rollback | approval gate |
|---|---|---|---|---|---|---|---|
| 0018 | `research_memory` (draft **0009**, T-144) | outcomes, coverage, effort, missed items, adjudications | `hypothesis_outcomes`, `research_coverage`, `research_effort`, `missed_in_runs`, `ground_truth_adjudications`, `external_references`; `hypothesis_evaluations.artifact_sha256` | 0007, 0016 | none existing; one nullable column | the draft's rollback file | A4b (owner) |
| 0019 | `analysis_substrates` (**new**, includes draft `w0-weirdness-identity`) | substrate-level independence (§5.4) | `analysis_substrates (substrate_id, kind: parser/compiler/evm/fuzzer/model/human, description)`; `analysis_identity_substrates (actor_id, substrate_id, dimension: reads_code_via / executes_on / authored_by)`; new identity rows (`weirdness-rules`, `template-reproducer`); new view `evaluation_independence_v2` with `relation ∈ {self, same_substrate, shares_compiler, substrate_independent, unknown}`. **0016's views are unchanged** | 0016 | none existing; appends identity rows | drop the new objects | R3 decision + this plan |
| 0020 | `outcome_independence` (draft **R3b**, amended) | `confirmed` needs a `supports` that is `substrate_independent` in v2 (the draft says `cross_family`); `refuted` on an independent `contradicts` (gap B9) | replaces `hypothesis_outcome_rules()` | 0018, 0019 | function replaced; no rows | restore 0018's function (draft's rollback, re-tested) | with 0018 |
| 0021 | `engine_loop` (draft **0010**, A29) + **M4** | decisions before acting, non-actions, engine as a candidate | `research_decisions`, `research_decision_candidates` with `candidate_kind` gaining `capability`; the draft's opportunity-registry changes (it alters 0008 constraints, CONFIRMED `0010_engine_loop.sql:11–13`) | 0018 | 0008 check constraints widened; no rows rewritten | the draft's rollback | A29; **the owner should decide whether to split the opportunity-registry part out first** |
| 0022 | `lead_index` (draft **c2**) | indexed cross-run lookup by lead key | `hypothesis_leads`, `lead_investigations`, view `lead_key_groups` | 0007 | none | draft rollback | decision 11 of the inventory |
| 0023 | `dependency_links` (draft **c3**) | dependency links as rows | `snapshot_dependencies`, `package_snapshots`, `package_snapshot_files` (package **acquisition** stays off: a separate approval, it adds an outbound host) | 0007 | none | draft rollback | owner (schema only) |
| 0024 | `chunked_blobs` (**new**) | documents > 1 MiB (gap 1) | `research_chunked_blobs (content_sha256 PK, size_bytes ≤ 256 MiB, chunk_size, chunk_count)`, `research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256 → research_blobs)`; `evict_research_blob()` must refuse a chunk any manifest cites | 0007 | none; one function extended | drop tables, restore function | owner |
| 0025 | `build_profiles` (**new**) | compile profile and dependency usage (gaps 2, 6) | `compile_profiles` (§3.2 columns, `profile_sha256`, `epistemic`, `supersedes_id`); `compile_profile_observations` (a compile that used the profile: tool, version, outcome, digests); `dependency_usage (snapshot, dependency, path, used_by_profile)` | 0007, 0023 | none | drop | owner |
| 0026 | `deployment_recipes` (**new**) | deployment recipes (gap 3) | `deployment_recipes (id, repository, snapshot, recipe_schema, body_sha256 → blob or chunked blob, provenance: derived_from_scripts / human_authored / mixed, author, status: draft / validated / rejected, supersedes_id)`; `deployment_recipe_validations (recipe, compile_profile, tool run digests, outcome: deployed / failed(code), deployed_addresses_sha256)` | 0024, 0025 | none | drop | owner + **D4** for executing scripts |
| 0027 | `protocol_architecture` (**new**) | protocol identity across repositories; components and relations | `protocol_identities (id, name, programme nullable)`, `protocol_snapshot_links`, `protocol_architecture_versions (snapshot, body_sha256, builder@version, epistemic)`, `protocol_relations (from_component, to_component, kind: calls / holds_asset_of / mints_or_burns / grants_role / proxy_of / facet_of / inherits_from_dependency / bridges_to, epistemic, source: shared_model / recipe / execution / human)`, `protocol_type_tags` | 0007, 0026 | none | drop | owner |
| 0028 | `programme_knowledge` (**new**) | prior audits and known issues (gap 4) | `prior_audits (programme, auditor, report_uri, report_sha256, audited_commit, published_at)`; `programme_known_issues (programme, source_kind: prior_audit / known_issues_page / excluded_list / public_disclosure, source_sha256, title, class, components, lead_key nullable, status)` | 0011, 0022 | none | drop | owner; **fetching** reports from new hosts is a separate source-access decision (default: entered by a human) |
| 0029 | `triage_verdicts` (**new**) | human verdict per lead key (gap 5) | `lead_triage_verdicts (lead_key, scheme, repository, snapshot, verdict: noise / by_design / informational / known_issue / needs_investigation / candidate, reason_code, rationale, decided_by (human only, a check), supersedes_id)`. **A verdict is not an outcome**: it never confirms or refutes, it only routes attention | 0022 | none | drop | owner |
| 0030 | `invariants_and_campaigns` (**new**; includes the oracle registry M9 of the c4 document) | invariant registry, campaigns, derivations | `oracle_registrations (id@version, kind: reproduction / invariant, body_sha256, registered_at, preregistration_commit)`; `invariant_registrations (key, template@version or source, statement, predicate_sha256, binding_sha256, source: template / shared_model / memory / apex / claude / human, role: hypothesis_until_checked)`; `fuzz_campaigns (recipe, invariant set sha, tool@version, seed, runs, depth, time budget, outcome per invariant)`; `hypothesis_derivations (child, parent, kind: targeted_by / refines / replays)`; identity row `foundry-invariant` (substrates solc + evm-revm) | 0018, 0019, 0026, 0027 | none | drop | owner |
| 0031 | `lessons` (c4 **M5**, on `knowledge_items`) | failed hypotheses as reusable knowledge | on `knowledge_items` (0001): append-only trigger; `item_type` check (`lesson/1`, `failure-attribution/1`, `failed-hypothesis/1`); nullable `lead_key`, `hypothesis_outcome_id`, `decision_id`, `shared_model_sha256`, `invariant_registration_id`; INSERT grant | 0018, 0021, 0030 | existing `knowledge_items` rows (CONFIRMED: no writer, so expected empty; MISSING: production row count) become immutable | drop trigger and columns | owner |
| 0032 | `engine_performance` (**new**) | per-engine metrics per run | `engine_step_metrics (run, step, actor_id, version, substrate set, coverage numerators/denominators, emitted, in_scope, unique, survived_independent, reproduced, abstentions by code, wall_ms, agent_tokens, api_tokens, usd)`; view `engine_scorecard` joining `lead_triage_verdicts` for noise | 0019, 0029 | none | drop | owner |
| 0033 | `ai_usage_cache` (**new**) | caching, batch and routing accounting | `model_usage_events` + nullable `cache_read_tokens`, `cache_write_tokens`, `batch`, `route`; `ai_routes (route, purpose, model, max_tokens, enabled)`; `ai_response_cache (request_sha256, model, response_blob_sha256)` | 0001–0004 | nullable columns on existing rows | drop | **D6** |

**Order of approval (PROPOSED):** bundle B1 = 0018–0021 (memory core); B2 = 0022–0024 (indexes, chunks); B3 = 0025–0027 (build,
deployment, architecture); B4 = 0028–0029 (programme knowledge, triage); B5 = 0030; B6 = 0031–0032; B7 = 0033 (only with D6). Each
bundle is applied to disposable databases at its milestone and **promoted to `db/migrations` only by an explicit owner approval**.
Production application is a further, separate approval (D8).

### 3.5 How each engine reads and writes memory (PROPOSED)

| engine | reads | writes |
|---|---|---|
| acquisition / C3 | earlier snapshots of the lineage; dependency identities | snapshots; dependency links; `dependency_usage` (after compilation) |
| `recall_memory` (new stage) | all keys of §3.3 | the recall document |
| structural, validators, Weirdness | the shared model (chunked); triage verdicts (for display only) | hypotheses with lead keys; evaluations; `engine_step_metrics` |
| Slither | compile profile; dependency sources | hypotheses; compile observations |
| APEX (shadow) | shared model; dependency sources (A1); recipe (A5) | shadow record; invariant candidates (source `apex`) |
| Foundry templates | compile profile; recipe (for anchors with arguments) | evaluations with oracle id; failed attempts as lessons |
| invariant engine (new) | recipe; architecture; invariant registry; prior campaigns; lessons | campaigns; hypotheses on violations; evaluations of targeted leads; recipe validations |
| Claude routes (optional) | recall document, architecture, recipe (cached prefix) | **hypotheses and invariant proposals only**, never evaluations that count as evidence |
| human | the dossier | triage verdicts; outcomes; recipe corrections; known issues; lessons' attribution |

### 3.6 Failed hypotheses as reusable knowledge (PROPOSED)

A failed hypothesis is recorded once as a lesson (`failed-hypothesis/1`, 0031) citing: the lead key or invariant key, the
experiment (oracle or campaign, tool version, input digests), the outcome (`weakens` / held for N runs at depth D / not applicable),
and the shared-model hash. On a later run, `recall_memory` offers it. The scheduler (draft 0010) may **skip** re-running the same
experiment on an unchanged input digest and records the skip as a decision with the lesson as a cited feature. If any input changed,
the experiment runs again. A held invariant is never recorded as "safe"; it is recorded as "not violated within this budget".

---

## 4. Invariant-fuzzing architecture

### 4.1 Tool order: Foundry first, Echidna optional (PROPOSED, justified)

| reason | evidence |
|---|---|
| forge 1.5.1 and forge-std v1.9.7 are already pinned in the verified tools image; adding nothing to the image is the cheapest and safest start | CONFIRMED: `deploy/tools/tools.lock.json` |
| stage 4 already runs forge in the sandbox with preregistered oracles, controls and raw outputs | CONFIRMED: `local-real-run-2` stage 4 |
| Foundry invariant testing (handlers, `targetContract`, `targetSelector`, ghost variables) and deployment scripts share one language and one compile profile, so the recipe and the harness are the same artefacts | ASSUMPTION (Foundry documentation, not re-checked here) |
| Echidna adds a **different fuzzer and a different EVM implementation** (hevm rather than revm), so an Echidna replay of a Foundry counterexample shares only solc. That is real substrate diversity, but it needs a new binary in the image (approval D5) and has no code today | ASSUMPTION for hevm/revm; CONFIRMED for no code (inventory §1.6) |

Echidna is therefore milestone O1, after the Foundry engine has passed acceptance tests 1–3, as a **replayer and second campaign**, not
as a second inferencer.

### 4.2 Deployment recipe (PROPOSED)

A recipe is a versioned JSON document (`agentsmith-deployment-recipe/1`), stored by hash (0026), with:
- **contracts**: name, source file, compile profile id, constructor arguments (literals or references to other deployed contracts or
  actors);
- **proxies**: kind (ERC1967 / transparent / UUPS / beacon), implementation, initializer and its calldata;
- **diamond**: facets, the selector table, the `diamondCut` and init call;
- **roles**: grants, as (role, account, granted by);
- **wiring calls**: set-asset-manager, set-treasury and similar post-deployment calls;
- **actors**: deployer, admin, users, attacker, keeper, with funding;
- **test doubles**: mock tokens and mock endpoints, taken from the protocol's own dependencies where they exist (for example a
  LayerZero mock endpoint in `lib/devtools`: ASSUMPTION, not verified for the pinned commit);
- **provenance and epistemic status** per element.

**How recipes are produced, in order of preference:**
1. **Derived** deterministically from the protocol's own deployment scripts and tests (`script/*.s.sol`, `test/` `setUp`), by running
   them in the sandbox and recording what they deployed. This needs D4.
2. **Human-authored or corrected**, recorded as `human_authored`.
3. **Drafted by Claude** (optional, route `extraction`), always recorded as `draft` and never used until it **validates**: it deploys
   in the sandbox, and every contract it names has code at its address.

A recipe is `validated` only by a recorded deployment (0026 `deployment_recipe_validations`). For real protocols, step 2 will often
be needed (§8).

### 4.3 Invariant sources and the registry (PROPOSED)

All invariants go into one registry (0030), are **preregistered before a campaign** (registration time < campaign start, enforced by
the step order), and carry their source:

| source | example | status |
|---|---|---|
| **templates per protocol type**, versioned and preregistered at M7 | see the table below | statement of intended behaviour, human-authored |
| the **shared model** | `ledger`/`aggregate` roles from `state-roles` (a conservation relation `aggregate == Σ ledger[a]`, the idea of the parked protocol-invariant patch, CONFIRMED `docs/proposals/protocol-invariant.md`) | derived; parameters fixed before scoring |
| **memory** | invariants that were useful on a related protocol or an earlier commit | carried |
| **APEX** | its inferred candidates | hypothesis, measurement-only |
| **Claude** (optional, later) | proposed for unusual protocol types | **always a hypothesis, never evidence**; acceptance must pass without them |

**Templates (PROPOSED, v1):**

| protocol type | invariants |
|---|---|
| generic accounting | no actor can withdraw more than it deposited plus its recorded entitlement (ghost ledger in the handler); sum of balances equals total supply; no value is created by any sequence of honest calls |
| ERC4626 vault | `totalAssets()` ≥ assets owed to all shares within preregistered rounding; `previewDeposit/Redeem` agree with the executed result; no share-price jump beyond a preregistered bound in one transaction (exchange-rate manipulation, donation and first-depositor inflation) |
| staking / rewards | rewards paid ≤ rewards funded; Σ pending rewards ≤ reward balance; staked total equals the token balance held for stakers |
| diamond treasury | every selector maps to exactly one facet; only the authorised role can cut; facet storage writes stay in their region; treasury book balance equals the assets held plus what was recorded as allocated |
| bridge / OFT | across mock chains, minted on the destination ≤ burned or locked on the source; no mint without a delivered message |
| roles and initialisation | a role changes only by an authorised call; an initializer runs once; implementations behind proxies are not initialisable |
| cross-contract | the relations recorded in `protocol_relations` hold after every call (for example the staked token's `totalAssets` equals what the treasury reports as distributed) |

### 4.4 Execution, controls and outcomes (PROPOSED)

1. **Compile** with the recorded compile profile (via-IR, optimizer, remappings).
2. **Deploy** from the validated recipe in the sandbox (no network, no RPC, no fork).
3. **Generate handlers** from the **compiler's ABI** and the recipe's actor set (as the template author does today, CONFIRMED
   `registry.ts` header), never from the parser model. Inputs are bounded by preregistered ranges.
4. **Run the campaign** with a recorded seed, runs, depth and time budget.
5. **On a violation**: shrink; **replay** the shrunk sequence as a standalone forge test twice (determinism); run the controls.

| control | purpose | a failed control means |
|---|---|---|
| C-INIT: the invariant holds right after deployment | the invariant or the recipe is wrong | `harness_failed`, never a finding |
| C-HONEST: a campaign restricted to honest actors and no attacker actions | separates "the protocol allows it" from "an attacker causes it" | the result is recorded as "violated by honest use" (likely a wrong invariant: human review) |
| C-QUAL: a preregistered mutant fixture where the invariant must fire | the harness can detect what it claims to detect | the template is not qualified for evidence |
| C-TWIN (benchmark only): the same campaign on the safe twin | false positives | any violation on a twin fails acceptance test 2 |

**Outcomes:** `violated` (a tier-1 hypothesis with execution evidence; tier 2 needs the replay and controls above, and a human
outcome), `held(runs, depth)` (at most `weakens` for a targeted lead; never "safe"), `not_applicable`, `deployment_failed(code)`,
`harness_failed(code)`, `budget_exhausted`. All are recorded; none is deleted.

**"Executing is not success" (owner).** A campaign that deploys and runs proves only that it ran. Success is defined only by §9:
seeded positives found, safe controls clean, measured against the frozen baseline.

### 4.5 USX as the first supervised evaluation target (PROPOSED)

USX (`scroll-tech/usx-contracts@9e972566`) is the first **supervised** target: the team already knows it, its records exist, and the
recipe will need human input (UUPS-style initializers, a diamond treasury, OFT adapters, roles; CONFIRMED from the contract list and
abstention reasons in §2.1). Because development will look at USX, **it is not an untouched target**, and no USX result counts towards
acceptance test 5. On USX the plan measures: the recipe validates; contracts deployed / 15; in-scope files executed / 20 (baseline
0/20, CONFIRMED); invariants registered and their outcomes; noise. USX is passive and local only, with no contact with the deployments.

---

## 5. Multi-engine collaboration

### 5.1 How a hypothesis travels (PROPOSED; reuses 0007, the lead key and draft 0010)

1. An engine writes a hypothesis (0007) with a lead key.
2. The scheduler writes a **decision** (0021) at level `hypothesis`: candidates are capabilities (M4), each with features and their
   sources (including recalled lessons and engine-performance rows). The chosen one is recorded with its reason; the others too.
3. The receiving engine either **evaluates** the hypothesis (an evaluation row, checked by the independence trigger) or **derives** a
   new one (a `hypothesis_derivations` row, 0030: `targeted_by`, `refines`, `replays`).
4. Evidence accumulates on the original lead key (the investigation view of `lead-identity.ts`, CONFIRMED).
5. A human verdict or outcome closes it (0029, 0018). A negative result becomes a lesson (0031).

### 5.2 The owner's 7-step example, end to end (PROPOSED)

| step | what happens | record |
|---|---|---|
| 1. Slither flags an accounting function (for example `StakedUSX._pendingRewards`) | hypothesis `slither@0.11.3`, lead key K | 0007, lead key |
| 2. APEX examines the architecture | with A1–A5 it explores the contracts the recipe connects to K's function and proposes a candidate relation (for example rewards paid ≤ rewards funded); without them it records its abstention. **Measurement only** | shadow record; invariant registration (source `apex`) |
| 3. Memory supplies related contracts and prior research | `recall_memory` returns the architecture relations around the function, prior verdicts on K, known issues of the programme, and lessons for this protocol type | recall document; `recalled_from` ids |
| 4. Foundry tests the interaction | the invariant engine deploys the whole protocol, registers the template invariant plus APEX's candidate, and targets the handlers on K's contracts | decision (0021); campaign (0030); evaluation of K: `supports` on a replayed violation, at most `weakens` if it held |
| 5. Claude analyses and proposes hypotheses (optional route) | with the recall document as a cached prefix, it proposes further invariants or attack sequences | new hypotheses and invariant registrations, source `claude`; **never evidence** |
| 6. Another engine challenges or verifies, independently by substrate | Claude's proposals are tested by the fuzzer (EVM); a fuzz violation is replayed by Echidna (O1) or checked by a stage-4 template oracle; a parser engine's agreement counts only as corroboration | evaluations; `evaluation_independence_v2.relation` |
| 7. The verdict is stored permanently | a human writes an outcome on the hypothesis and a triage verdict on K; a failure is attributed | 0018 outcome, 0029 verdict, 0031 lesson |

### 5.3 Measuring the combination effect (PROPOSED)

For every run, the scorecard (extending `scripts/weirdness-scorecard.ts`) reports per engine, from `engine_step_metrics`:
found, in scope, unique (no other engine raised the same lead key or contract.function), survived **substrate-independent** challenge,
reproduced (tier 2), noise (by triage verdict), abstentions by code, cost. The combination effect is measured by **ablation**: the
same sealed target is run (a) with each engine alone and (b) with all engines and exchange enabled. The effect is the set of tier-2
items found only in (b), and the items found earlier or more cheaply in (b). An ablation run is a scripted pipeline with no agent, so
it costs compute, not tokens.

### 5.4 Shared-substrate independence model (PROPOSED; 0019, 0020)

**Problem (CONFIRMED).** 0016 counts families by name. Structural, the execution validators, Weirdness and APEX's interpreter all read
code through the AgentSmith parser; Slither and forge share solc; every Claude role shares one model family
(`weirdness-v0/README.md`; `c5-oracle-and-independence.md` §6.3–6.4).

**Model.** Each analysis identity has a set of substrates on three dimensions:
- `reads_code_via` (parser, Slither IR, solc AST/ABI, bytecode);
- `executes_on` (bounded interpreter, revm, hevm, none);
- `authored_by` (who wrote the rules, templates, harness or invariant: human-template, claude-model, parser-derived).

| relation in `evaluation_independence_v2` | rule | counts as |
|---|---|---|
| `self` | same actor | refused (existing trigger) |
| `same_substrate` | shares the `reads_code_via` substrate, or the `authored_by` substrate | corroboration only |
| `shares_compiler` | only solc in common (for example Slither → forge) | independent for R3b, **disclosed** in every report (residual dependence 5 of c5 §6.4) |
| `substrate_independent` | no shared substrate on any dimension, compiler aside | independent |
| `unknown` | any identity without substrate rows | nothing counts (conservative, as 0016 does for unknown families) |

The test author's family is the `authored_by` dimension, which closes the first gap of c5 §6.3. One evaluation per (hypothesis,
oracle) and the "latest wins" rule (OD-8) stay as the c5 document proposes.

---

## 6. Reusable existing components (CONFIRMED paths)

| component | path | reused for |
|---|---|---|
| shared protocol model, verification by hash, re-derivation | `apps/api/src/analysis/solidity/shared-model.ts`, `pipeline.ts` (`readOrRederiveSharedModelOfRun`) | architecture inputs; chunked read |
| lead identity, investigations, continuity | `apps/api/src/analysis/solidity/lead-identity.ts` | retrieval by lead key; travel of hypotheses |
| state roles (ledger, aggregate) | `apps/api/src/analysis/solidity/state-roles.ts` | shared-model invariants |
| research store and research API | `apps/api/src/research-state.ts`, `research-api.ts`, `research-port.ts` | every write |
| analysis identities | `apps/api/src/analysis-identity.ts` (mirror of 0016) | substrate rows |
| acquisition and dependencies | `apps/api/src/acquisition/` (`dependencies.ts`, `dependency-step.ts`, `loopback-github.ts`, `testing/git-fixture.ts`) | lineage, dependency identity, local stand-in |
| Slither stage | `apps/api/src/analysis/solidity/slither-step.ts`, `engine/tools/slither.ts` | compile profile consumer |
| tools sandbox and lock | `apps/api/src/engine/tools/` (`run-tool.ts`, `foundry.ts`, `solc-select.ts`, `tools-image.ts`), `deploy/tools/` | recipe validation, campaigns |
| reproduction templates and oracles | `apps/api/src/engine/reproduction/` (`registry.ts`, `template-author.ts`, `run-template.ts`, `derive.ts`, `steps.ts`) | handler generation pattern, controls, raw-output records |
| Weirdness | `apps/api/src/engine/weirdness/` | scorecard pattern; preregistration pattern (`PREREGISTRATION.md`) |
| APEX | `apps/api/src/apex/` (`shadow*.ts`, `engine/fidelity.ts`, `engine/deep-explorer.ts`, `engine/state-explorer-prototype.ts`) | invariant candidates; changes A1–A5 |
| engine loop and decisions | `apps/api/src/engine/loop.ts`, `decisions.ts`, `capabilities.ts`, `registry.ts` | scheduling hypotheses between engines |
| bounded compute | `apps/api/src/analysis/solidity/bounded-compute.ts` | APEX and campaign time limits |
| worker option D | `apps/api/src/worker-api.ts`, `worker-remote.ts` | run-scoped tokens; no database credential in workers |
| AI budget gateway | `apps/api/src/ai-budget-gateway.ts`, `ai-budget.ts`; migrations 0002–0004 | the only path to a paid call |
| priority | `apps/api/src/priority/` | target ranking for the untouched-target rule |
| demo and scorecards | `scripts/local-research-demo.ts`, `scripts/weirdness-scorecard.ts`, `scripts/c2-draft-check.ts` | base of the scripted pipeline |
| frozen evaluation | `eval/verify-frozen.sh`, `eval/candidates.sh`, `eval/candidates.json` | baseline freeze and regression |
| drafts | `db/drafts/t144-research-memory`, `a29-engine-loop`, `r3b-outcome-independence`, `c2-lead-identity`, `c3-dependency-records`, `w0-weirdness-identity` | migrations 0018–0023 |
| parked invariant detector | `docs/proposals/protocol-invariant-ae048ad.patch` | idea for shared-model invariants; **not applied, not re-tuned** on scored corpora |

**New (PROPOSED):** the `recall_memory` stage; chunked blobs; compile profiles; deployment recipes and their validator; the protocol
architecture builder; the invariant registry, templates, handler generator and campaign runner (`apps/api/src/engine/invariants/`); the
substrate tables and v2 view; triage and known-issue writers; engine metrics; the scripted pipeline runner (`scripts/investigate.ts`);
gateway caching, routing and batch accounting.

---

## 7. Prioritised roadmap

### 7.1 Milestones

Token estimates are **agent tokens** for the development job, based on the observed cost of **about 180k–550k per agent job** this
week (owner figure) and on USX's ~410k for one investigation. "Dev-only" means disposable databases and local tools; nothing is
deployed. Recommended model per job (from the user's stored preference: Opus 5.5 by default, Fable 5.2 only for a few high-stakes
design or review jobs, asked first).

| # | delivers | reuse | new | tests | acceptance criteria | status | tokens | model |
|---|---|---|---|---|---|---|---|---|
| **M0** | Preregistration: this plan's §9 criteria, the frozen baseline (engines at `88031fc`, USX scorecard, structural TOTALs), the untouched-target selection output, the seed-author arrangement and the sealed commitments | `eval/candidates.*`, `verify-frozen.sh` | `eval/preregistration/system-understanding/` (commitments only) | `verify-frozen.sh`; commitment hashes recomputable | committed before any M1 code; the owner signs D1/D2 | dev-only, needs D1, D2 | 180–300k | Fable 5.2 for the review of the criteria (ask first); Opus 5.5 otherwise |
| **M1** | Chunked blobs (0024) and the `recall_memory` stage skeleton reading what exists today; APEX and direct-mode Slither read the model by hash | shared-model read, `research_blobs` | 0024; recall stage | integration on disposable DB; USX model (1.9 MB) stored and read by hash; eviction refuses cited chunks | APEX child no longer reads `unavailable` on USX | dev-only | 200–400k | Opus 5.5 |
| **M2** | Memory core on disposable DBs: 0018–0023 including substrates and R3b amended; `ANALYSIS_IDENTITIES` mirror | the six drafts and their integration tests | 0019 substrate model and v2 view; M4 change | draft tests re-run; substrate view relabels the Weirdness/validator case as `same_substrate` | rollback fingerprints equal; no existing test changes outcome | dev-only; promotion needs D3 | 250–450k | Opus 5.5 |
| **M3** | Build memory: compile profiles (via-IR, optimizer, implicit remappings) and dependency usage, consumed by Slither, templates and forge | C3 manifest; `compileTarget` compile context | 0025 | USX: profile derived from `foundry.toml`; the forge-std implicit remapping recorded; the 14 out-of-scope files that failed on `forge-std/` now compile or abstain with a named code | bytecode compiled with the recorded profile; a second run reuses it (`recalled_from`) | dev-only | 200–400k | Opus 5.5 |
| **M4** | Human verdicts and programme knowledge: triage verdicts per lead key, prior audits and known issues (entered by a human), shown in the dossier | dossier, lead keys | 0028, 0029; writers | re-run USX at the same commit: the 15 in-scope Slither leads show the recorded verdicts, not `unreviewed` | 15/15 verdicts recalled; a changed lead key is **not** suppressed | dev-only | 250–450k | Opus 5.5 |
| **M5** | Deployment recipes: schema, validator, derivation from scripts, human correction; first validated recipe for a dev seeded protocol and for USX | forge sandbox; stage-4 raw-output records | 0026; recipe deriver and validator | dev fixture: proxies, a diamond cut, roles; USX: recipe validates (human corrections recorded as such) | dev fixture deploys 100%; USX ≥ 12/15 contracts deployed (PROPOSED threshold) | dev-only; needs **D4** | 350–550k | Opus 5.5 |
| **M6** | Protocol architecture: relations from the shared model, the recipe and executed deployment; protocol type tags; APEX changes A1–A2 measured in shadow | shared model; APEX | 0027; builder; A1, A2 | preregistered APEX fixtures (§2.2); architecture of the dev fixture equals its hand-written ground truth | APEX coverage on USX recorded before/after; no APEX output counted as evidence | dev-only | 350–550k | Opus 5.5 |
| **M7** | Invariant engine v0 (Foundry): registry, templates v1 (preregistered), handler generator from ABI + recipe, campaigns, controls, replay | reproduction registry pattern; sandbox | 0030; `engine/invariants/` | qualification mutants (C-QUAL) per template; dev seeded protocol; USX supervised run | every template qualified on its mutant; dev twins clean; USX run recorded with all outcomes | dev-only | 450–1,000k (two jobs) | Opus 5.5; Fable 5.2 for the review of oracle/control design (ask first) |
| **M8** | Hypothesis exchange: leads → targeted campaigns via decisions; APEX candidates → campaigns; violations → template oracles; lessons for failed hypotheses | draft 0010 loop; lead identity | 0031; derivations; scheduler rules | a Slither lead on the dev fixture produces a targeted campaign; a held invariant produces a lesson that suppresses an identical re-run | the 7-step example runs end to end on the dev fixture with every record present | dev-only | 350–550k | Opus 5.5 |
| **M9** | Engine performance and the combination scorecard; ablation runner | scorecard scripts | 0032; ablation mode | scorecard reproduces the USX §3 numbers from the database | per-engine rows for every step of a run | dev-only | 200–400k | Opus 5.5 |
| **M10** | Scripted pipeline and cost architecture: `scripts/investigate.ts` (manifest in, records and a ≤ 10k-token summary out); gateway support for caching, routes and batch, **disabled** | `local-research-demo.ts`; gateway | runner; 0033 on disposable DB; routes off | a full USX investigation runs with no agent and no paid call; summary is deterministic | agent tokens per repeat investigation measured (§10.2) | dev-only | 250–450k | Opus 5.5 |
| **M11** | Acceptance runs: tests 1–4 on the sealed benchmark S1; test 5 on S2 and the untouched real target | everything above | none (runs only) | §9 | §9, judged against the preregistered criteria | needs **D7** (and the unsealing record) | 300–550k (tests 1–4) + 300–550k (test 5) | Opus 5.5; Fable 5.2 to check any suspected real vulnerability before it is reported (ask first) |
| O1 | Echidna as replayer and second campaign | campaign records | tools-lock entry; adapter | replay of every Foundry violation on S1 | replay agreement recorded; substrate relation `shares_compiler` | needs **D5** | 250–450k | Opus 5.5 |
| O2 | Claude routes live: extraction (known issues, recipe drafts), challenge, invariant proposals; prompt caching; batch | gateway; 0033 | route prompts | cache-read tokens > 0 on repeated prefixes; every output stored as hypothesis/draft | tests 1–4 still pass in the **no-AI arm**; spend within caps | needs **D6** | 200–400k + API spend under the caps | Opus 5.5 |

M11 counts as one milestone in two runs; the core total in §10.1 counts it as 600k–1,100k.

### 7.2 Dependencies between milestones

M0 → M1 → M2 → {M3, M4} → M5 → M6 → M7 → M8 → M9 → M10 → M11. M3 and M4 can run in either order. O1 needs M8; O2 needs M10.
**One heavy agent at a time** (user preference, from memory).

### 7.3 Approval gates, in order

| gate | what | before |
|---|---|---|
| G1 = D1 | this plan, criteria and selection rule, frozen by a preregistration commit | M0 ends |
| G2 = D2 | seed author and sealed storage | M0 ends |
| G3 | each migration bundle on disposable DBs is within dev-only work; **each bundle's promotion to `db/migrations`** is an approval: B1 (0018–0021; A4b, R3, A29, and whether to split 0010's opportunity part), B2, B3, B4, B5, B6, B7 | when the bundle is to be kept |
| G4 = D4 | executing target deployment scripts in the sandbox | M5 |
| G-APEX | each additional APEX target (the dev fixtures under the existing local-development flag excepted) | M6, M11 |
| G5 | a source-access change to fetch audit reports or known-issue pages from new hosts (default: human entry) | M4, only if wanted |
| G6 = D7 | opening the untouched real target | M11 |
| G7 = D5 | Echidna in the tools image | O1 |
| G8 = D6 | Claude API key, price-catalog rows (reviewed, `enabled`), and budget use; any raise of the existing caps is separate | O2 |
| G9 | any tier-3 candidate (bounty submission) | never automatic |
| G10 = D8 | any production step: release, production migration, Fly deployment | outside this plan |

---

## 8. Dependencies and technical risks

### 8.1 External dependencies

| dependency | status |
|---|---|
| forge 1.5.1, forge-std v1.9.7, solc 0.8.30, Slither 0.11.3 in the tools image | CONFIRMED pinned (`tools.lock.json`, usx §6.1) |
| Echidna | not in the image (CONFIRMED); needs G7 |
| Foundry invariant-testing features used (handlers, target selectors, shrinking, deterministic seeds) | ASSUMPTION for 1.5.1; verified at M7 start on fixtures |
| LayerZero test doubles for OFT recipes | ASSUMPTION (MISSING: whether the pinned `devtools` commit has a usable mock endpoint) |
| a second real bounty repository meeting the selection rule | MISSING until the rule is run at M0 |

### 8.2 Risks and honest limits

| risk | why it matters | mitigation (PROPOSED) |
|---|---|---|
| **Invariant quality is the crux** | a wrong invariant produces false findings; a weak one finds nothing | templates are human-written, preregistered, qualified on mutants (C-QUAL); C-INIT and C-HONEST controls; a violation is a hypothesis until a human outcome |
| **Recipes for real protocols need human input** | initializer arguments, roles and wiring are often only in off-chain scripts or deployment logs | human correction is a first-class recipe provenance; acceptance counts recipe effort as cost; USX is supervised, not counted |
| **Seeded bugs are easier than real ones** | a pass on seeds can overstate real capability | seeds include cross-contract and economic classes; a second sealed set (S2) and a real untouched target in test 5; real results reported separately and honestly (expected: few or no real findings) |
| **Fuzzing cost and time** | campaigns can run for hours | preregistered budgets per campaign; bounded compute; campaigns are compute, not tokens; budget exhaustion is a recorded outcome |
| **Leakage of the sealed benchmark** | development could tune to the seeds | seeds written before templates, outside the repository, committed by hash only; only coarse classes are public; any leak is recorded and voids S1 |
| **Memory serves stale facts** | a recalled recipe or verdict no longer matches the code | applicability labels; `stale` items are hints until re-validated; verdicts keyed by lead key scheme 2 |
| **Substrate model is a judgement** | the dimensions may miss a shared assumption (one person wrote both templates and seeds' style) | `unknown` counts as not independent; residual dependences listed in every report (c5 §6.4) |
| **APEX changes widen what it trusts** | A3/A4 could model something wrongly | only canonical patterns, hash-keyed summaries checked by differential execution in forge; APEX stays shadow |
| **Migration bundle 0021 drags in the opportunity registry** | approving it approves unrelated 0008 changes | owner decides whether to split it before G3-B1 |
| **Token estimates are uncertain** | the 180–550k range is wide | measured per milestone in `engine_step_metrics` and in each job's report; a milestone stops at its upper bound and reports |

### 8.3 What NOT to build (to stay out of isolated-engine sprawl)

- No vector index, embedding store or separate memory service. One claim store (0007), one issue identity (the lead key), one
  decision record (0010), one lessons table (`knowledge_items`), as the c4 document already requires (CONFIRMED B.3).
- No second invariant inferencer in the fuzzer; APEX and templates propose, the registry holds, Foundry executes.
- No Mythril or other symbolic engine, no Semgrep, no new scanners in this plan.
- No learned model, ranker or policy (the 200-outcome threshold stands, CONFIRMED B.5).
- No autonomous agent loops for investigations; agents only build and review, investigations are scripted pipelines.
- No live fork, RPC or contact with deployed contracts; no live-target exploitation of any kind.
- No automatic submission; tier 3 is the owner's alone.
- No Claude output in the evidence path; Claude proposes, engines test.
- No relaxing of the parked protocol-invariant detector's gates against already-scored corpora.
- No Echidna before the Foundry engine passes tests 1–3; no Claude routes before the no-AI arm passes.
- No new dashboard pages beyond read-only views of the new records.

---

## 9. Acceptance tests and measurable success criteria

**Preregistration rule.** Everything in this section (targets, thresholds, metrics, the selection rule and the sealing protocol) is
committed at M0 before any M1 code. **Criteria are never changed after results.** A change before results is a new, dated version of
the preregistration and voids the held-out status of any result obtained under the old one. After results, the only permitted change
is an added note.

### 9.1 The benchmarks

| set | content | who writes it | when | visibility |
|---|---|---|---|---|
| **D (development)** | 2–3 small multi-contract protocols with seeds, written by the developers | development sessions | M5–M8 | open; **never counted** |
| **S1 (sealed, tests 1–4)** | ≥ 3 protocols of 5–10 contracts each (vault + strategy; staking + treasury diamond; bridge/OFT-style mint/burn with a mock endpoint), each with its own deployment script; **≥ 12 seeds, ≥ 6 cross-contract**; for every seeded protocol a **safe twin** without seeds; decoys (safe constructs that look suspicious) | the owner, or one separate session that never touches development (D2) | **at M0, before templates exist** | outside the repository. The repository holds only `COMMITMENTS.json`: sha256 of each protocol tarball, of each twin, of the answer key, the seed count per coarse class (protocol type × cross-contract or not), and the author's statement |
| **S2 (sealed, test 5)** | the same design and author, different protocols and seeds | same | at M0 | same |
| **N (real safe)** | ≥ 2 real, audited protocols at pinned post-audit commits with no known valid finding, chosen by a rule fixed at M0 | rule | M0 | untouched until M11 |
| **U (untouched real target)** | one real bounty repository chosen by the rule below | rule | M0 (selection output only; content not opened) | opened at M11 after G6 |

**Answer key**: for each seed, the contracts involved, the functions in the violating sequence, and the broken property in plain words.
A detection **matches** a seed when a human adjudicator, comparing the tier-2 record with the unsealed key, finds the same contracts
and the same property. The adjudication is recorded (`ground_truth_adjudications`, 0018).

**Selection rule for U (PROPOSED, frozen at M0):** among programmes in the hub's registry (`bounty_programs`, 0011) with
`verification = official_confirmed`, a public GitHub repository with `foundry.toml`, Solidity ≥ 0.8, ≥ 4 in-scope deployable
contracts, and no snapshot or document in this repository mentioning it (checked by a script whose output is committed), order by
sha256(programme key ‖ M0 commit sha) and take the first. USX and Scroll repositories are excluded. Its content is not opened before
G6. Passive and local only.

**Existing corpora:** the structural TOTALs (dev 17/0/0/14, heldout 18/0/0/29, heldout2 31/8/6/51, heldout3 21/1/10/47, heldout4
20/1/18/40, benchmark-b 0/0/8/8: CONFIRMED, usx §9) are a **regression check only**; totals are printed, the held-out content is not
read. heldout5 and benchmark-b are not read and are not used by this plan.

**Frozen baseline:** the engines at `88031fc` run through the same scripted pipeline on S1, S2, N and U. Its USX scorecard is the
reference: 0 tier-2, 15 in-scope tier-1 all noise, APEX 2/15 contracts, 0/20 in-scope files executed (CONFIRMED, usx §2–§5).

### 9.2 The five tests

| # | test | metric | pass (PROPOSED thresholds, frozen at M0) |
|---|---|---|---|
| 1 | **Known-positive** on S1 | seeds matched at tier 2 (replayed twice, controls passed, human-adjudicated against the key) | ≥ 50% of all seeds **and** ≥ 50% of cross-contract seeds; baseline is reported beside it |
| 2 | **Known-negative** on S1 twins and N | tier-2 claims; invariant violations; tier-1 hypotheses left `needs_investigation` after triage | **0** tier-2 claims and **0** invariant violations on twins and N (a violation traced to a harness defect still fails the test and is reported); tier-1 false-positive rate per protocol reported against the baseline, no worse than baseline |
| 3 | **Cross-contract** on S1 | matched seeds whose shrunk sequence changes the state of ≥ 2 contracts (checked in the trace) | ≥ 4 cross-contract seeds matched, of which ≥ 1 no single-contract engine at baseline raised at any tier |
| 4 | **Memory recovery** | see the protocol below | 100% of applicable `exact`/`carried` items reused; 0 previously triaged lead keys shown as `unreviewed`; 0 identical failed experiments re-run on unchanged inputs; **≥ 50% fewer agent tokens and ≥ 30% less wall time** than the first run (ASSUMPTION thresholds, to be confirmed at M0) |
| 5 | **Independent evaluation** on S2, N and U | as tests 1–3 on S2; coverage and noise on U | on S2: tier-2 seed recall ≥ baseline + 30 percentage points, 0 tier-2 on S2 twins; on U: in-scope deployable contracts executed under a validated recipe ≥ 60% (baseline measured on the same target), noise no worse than baseline, every result reported, including "no finding" |

**Memory-recovery protocol (test 4).**
1. Run 1: a first investigation of protocol P from S1 at commit c1, on a disposable database DB-T that is kept for the test (and
   dropped after it); humans record triage verdicts and recipe corrections as they would.
2. Stop every process. Start a **new process** with a **new database session** on DB-T. No agent context is carried over.
3. Run 2a: P at a later commit c2 (a sealed, preregistered change). Run 2b: a related protocol P′ that shares dependencies and some
   code. Run 2c (control): P at c2 with `recall_memory` disabled.
4. Measure from the records: the recall document's items; each consumer's `recalled_from`; skipped decisions with cited lessons;
   agent tokens, API tokens, wall time and human minutes; results compared with 2c.

### 9.3 False-positive rates and reporting

Every report gives, per engine and in total: tier-1 count, in-scope count, triaged noise, tier-2 count, matched seeds, unmatched
tier-2 claims (false positives), abstentions by code, and cost. False-positive rate = unmatched tier-2 claims ÷ tier-2 claims, and
tier-1 noise rate = triaged-noise ÷ tier-1, both with the baseline beside them. The no-AI arm is always reported; if O2 is active,
the AI arm is reported separately and never replaces the no-AI arm in a pass decision.

---

## 10. Estimated token and infrastructure costs

### 10.1 Per milestone (agent tokens; from §7.1)

| milestone | low | high |
|---|---|---|
| M0 | 180k | 300k |
| M1 | 200k | 400k |
| M2 | 250k | 450k |
| M3 | 200k | 400k |
| M4 | 250k | 450k |
| M5 | 350k | 550k |
| M6 | 350k | 550k |
| M7 | 450k | 1,000k |
| M8 | 350k | 550k |
| M9 | 200k | 400k |
| M10 | 250k | 450k |
| M11 (two runs) | 600k | 1,100k |
| **core total** | **3,630k** | **6,600k** |
| O1 Echidna | 250k | 450k |
| O2 Claude routes | 200k | 400k |
| **with options** | **4,080k** | **7,450k** |


**Infrastructure (ASSUMPTION; MISSING: measured campaign times).** Local only: the tools image, a disposable Postgres, CPU for
campaigns. Budget per campaign fixed at preregistration (proposed: ≤ 30 minutes wall time per protocol in acceptance runs, ≤ 4 hours
per full acceptance suite). No cloud cost is planned; no production resource is used.

### 10.2 Per future investigation, compared with USX's ~410k

| cost item | USX (CONFIRMED ~410k total, mostly agent orchestration) | first investigation of a new protocol (ASSUMPTION) | repeat or related investigation (ASSUMPTION) |
|---|---|---|---|
| deterministic engines (structural, Slither, Weirdness, APEX, templates, fuzzing) | 0 tokens | 0 tokens (compute only) | 0 tokens |
| agent orchestration | most of the 410k | ≤ 100k: a scripted pipeline; the agent writes the manifest, helps with the recipe, reads a ≤ 10k summary | ≤ 40k: recall supplies profile, recipe, verdicts; the agent reads the summary and the diff |
| human input | ad hoc | recipe corrections, triage | only for new or changed leads |
| optional Claude API (O2) | 0 | ≤ $0.50 per workflow (existing cap) | lower, from cache hits and the response cache |
| **total agent tokens** | **~410k** | **≤ 150k** | **≤ 60k** |

**Routing (PROPOSED, O2 only; every call through the gateway):**

| route | model | use | why |
|---|---|---|---|
| extraction | `claude-haiku-5-5` | known issues from audit reports; recipe drafts from scripts | cheap, structured output |
| challenge | `claude-sonnet-5-5` | adversarial reading of the top-N tier-1 leads with the architecture as context | judgement at moderate cost |
| proposal (rare, owner-triggered) | `claude-opus-5-5` | invariant proposals for an unusual protocol type | hardest reasoning, used rarely |
| non-urgent | Message Batches | bulk extraction, re-triage suggestions | about half price; asynchronous |

**Prompt caching (PROPOSED).** A stable prefix in a fixed order (frozen system prompt, then the architecture document, then the
recipe, then sources sorted by path), with the varying lead last; cache hits recorded from `usage.cache_read_input_tokens` into
0033. Caches are per model, so one model per route (a cascade would forfeit cache reuse). An identical request is served from
`ai_response_cache`, which is also the record of what the model said. Prices are **not** entered by this plan: the gateway's catalog
rows (0004) are reviewed and enabled at G8 from the provider's current price list (the figures this plan's author saw were a cached
list dated 2026-11-03: ASSUMPTION until reviewed).

**Hard limits and usage reporting (PROPOSED).**
- **API spend:** the existing caps stay: $25 per month, $1 per day, $0.50 per workflow, enforced by reservations before each call
  (CONFIRMED `0002`, `0003`). No raise without a separate approval.
- **Agent tokens:** each milestone job stops at the upper bound of its range and reports instead of continuing; each investigation
  manifest carries an agent-token ceiling (150k first, 60k repeat) and the runner stops at it.
- **Compute:** every campaign and APEX run has a preregistered wall-time budget enforced by bounded compute.
- **Reporting:** every run writes `engine_step_metrics` (tokens, USD, wall time per step) and its summary states agent tokens, API
  tokens, cache-read share, batch share, USD and wall time, beside the USX 410k reference.

---

## 11. Missing information (not invented here)

1. The reconciliation between the USX README ("8 contracts abstained at deployment") and the APEX record (7 with that status).
2. Whether `TreasuryStorage._getStorage()` uses the canonical `keccak256` + `assembly` pattern (A3 assumes the canonical form).
3. Whether the pinned OpenZeppelin upgradeable commit (`e725abdd`) uses ERC-7201 namespaced storage (Q4 assumes so).
4. Whether the pinned LayerZero `devtools` commit contains a usable mock endpoint for OFT recipes.
5. Which Foundry 1.5.1 invariant-testing features behave as this plan assumes (verified at M7 start).
6. The measured split of the 410k USX tokens between orchestration, reading and writing (the §10.2 targets assume "mostly
   orchestration", as the owner states).
7. Campaign wall times on protocols of this size.
8. The production row count of `knowledge_items` before 0031 makes it append-only (expected 0).
9. Which programme and repository the selection rule for U will pick (known only after M0 runs it).
10. Whether USX's deployment parameters (initializer arguments, roles) can be derived from its own scripts, or need human input.
11. The owner's choices on D1–D8, and whether draft 0010's opportunity-registry part is split before promotion.
