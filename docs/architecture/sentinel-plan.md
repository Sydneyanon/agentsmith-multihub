# SENTINEL: engine performance, accountability and continuous-improvement engine (design only, for owner review)

> **Status.** DESIGN ONLY. Branch `dev/research-readiness` at `fff57b6`. This document adds no code, schema, migration, test, hub
> change or data file, and changes no other file. Nothing here is implemented.
>
> **Not read.** `eval/heldout*` (including heldout5), `eval/benchmark-b`, any sealed USX material. `eval/*` structure files
> (`CANDIDATES.md`, `candidates.json` keys, `exposure.json` entries, `verify-frozen.sh`, file listings) were read for their structure only.
> No score file under `eval/results/` was opened.
>
> **Not changed.** The hash-locked USX documents (`PREREGISTRATION.md`, `DECISION-SHEET-G0.md`, `ISOLATION-VERIFICATION-PLAN.md`,
> `G0-APPROVAL.md`, `usx-vertical-slice-plan.md`). Also unchanged: the enforcer (`apps/api/src/engine/enforcement/{abi,policy,e-allow,e-allow-run}.ts`),
> the frozen reproduction templates, `system-understanding-plan.md`, `apex-weirdness-improvement-plan.md` and
> `security-knowledge-library-design.md`.
>
> **Labels.** **[C] CONFIRMED** means cited to a path, and to a line or record where it matters. **[P] PROPOSED** means this plan.
> **[A] ASSUMPTION** means not verified here, and stated so it can be checked.
>
> **Model for this work.** This document was written on Opus 5.5, following the user's stored preference to default to Opus 5.5
> (from memory). §11 recommends a model for each milestone.

---

## 0. Summary

**What Sentinel is [P].** Sentinel is a read-only observer, scorer and improvement *clerk* for every AgentSmith engine. It does five
things:
- measures each engine from records that already exist;
- classifies weaknesses and diagnoses their likely cause;
- proposes changes;
- runs each candidate against the frozen current version, in isolation, on data the candidate has never seen;
- writes everything to an append-only improvement ledger.

It **never** promotes anything. Promotion is a human decision, made on a ledger entry.

Sentinel is **not** a workflow step, an evaluator of hypotheses, or a writer of research records. It cannot change an investigation's
evidence, because it has no write path to the research tables.

**The honest starting point [C].**
- **No engine has a statistically sound performance profile today.**
  - The three local real runs are one teaching repository (`crytic/not-so-smart-contracts@020dbdb`) analysed three times with
    identical inputs: snapshot manifest, shared model and Slither raw output are all identical
    (`docs/research-runs/local-real-run-3/README.md`, "The run"). They are **replicates**: evidence of determinism, not three samples.
  - Run 3: 83 investigations, of which 1 reproduced, 0 supported, 62 inconclusive, 2 weakened and 18 hypothesis. Only 3 of 36
    template claims executed.
  - USX gave 0 tier-2 items, and APEX explored 2 of 15 deployable contracts (`usx-investigation-1/README.md` §2).
  - Weirdness v0 is "mostly noise" (0.802 against a 0.8 threshold) on one spent corpus (`weirdness-v0/README.md`).
  - There are **0 human-adjudicated real-code outcomes** (`c4-gap-reconciliation-and-experience-records.md` B.5).
- **No genuinely trainable model exists in AgentSmith today** (`docs/ml-readiness.md`: "no ML model can be trained honestly today").
  Every engine is deterministic code, a pinned external tool, a measurement-only explorer, or an attended model session steered by a
  hashed prompt.

**What Sentinel reuses rather than duplicates [P].**

| Sentinel needs | it reuses |
|---|---|
| per-run engine metrics | the system-understanding plan's **0032 `engine_performance` / M9** (Sentinel is proposed as M9's implementation, owner decision OD2) |
| scorecard form and integrity rules | the knowledge library's **§15 scorecard form**, **§16 integrity rules** and **§17.1 reservation registry** |
| the APEX/Weirdness improvement programme | **AW-v1** (owner decisions D1–D10). It is ledgered by Sentinel, not competed with (§7.8) |
| candidate identity | the frozen-candidate precedent of the structural engine (`eval/candidates.json`, `eval/CANDIDATES.md`) |
| evidence semantics | the tier rule `agentsmith-finding-tier/1`, lead key scheme 2, and the 0016 independence views, read as they are |

**What can be built now, before G-SEAL (§10).** Everything read-only:
- engine descriptors and version-digest audit (SN1);
- an offline scorecard that reproduces the published numbers exactly (SN2);
- a read-only collector and API (SN3);
- weakness and diagnosis rules (SN4);
- the hub's **Sentinel – Engine Control Centre** (SN5).

**What waits.**
- The ledger tables wait for owner migration approval. They are applied only to disposable databases first.
- Any real engine candidate waits for the USX verdict (G7), for the same reason as AW-v1's D1.
- USX scoring waits until USX is built and evaluated.
- S1/S2 outcomes enter Sentinel only after the slice verdict, and only as evaluation records.

**Cost [P].** About 2.0–3.5M agent tokens for SN1–SN12, 2.2–3.9M with optional reviews (§11). SN1–SN5, about 0.87–1.45M, are safe now.

---

## 1. Audit of the current architecture and every existing engine

### 1.1 How engines run today [C]

- There is **one workflow**, `repository_research`, made of steps such as `acquire`, `analyze_structure`, `slither_scan`,
  `challenge_leads`, `build_dossier` and `apex_shadow`. The optional rounds (template reproduction, `weirdness_questions` and
  `weirdness_challenge`) are appended by `scripts/local-research-demo.ts` (`engine-inventory-and-coordination.md` Part 2;
  `local-real-run-3/README.md`).
- **Capabilities** are declarations, not a registry: id, version, kind, step key, classes, profile (`apps/api/src/engine/capabilities.ts`).
  - `apps/api/src/engine/registry.ts` is the **opportunity** registry. It is not an engine registry.
- **Claims are hypotheses and evidence is evaluations.**
  - Claims go into `hypotheses` (generator id and version, family) and evidence into `hypothesis_evaluations` (evaluator id and
    version, outcome `supports`/`weakens`/`contradicts`/`inconclusive`, `input_sha256`). Both are append-only
    (`db/migrations/0007_research_state.sql:293–397`).
  - 0016 adds `analysis_identities`, a trigger that refuses self-evaluation, and the views `evaluation_independence` and
    `hypothesis_independence` (`db/migrations/0016_research_independence.sql`).
- **Tiers** are computed at read time, never stored (`apps/api/src/analysis/solidity/findings.ts` `TIER_RULES`, `decideTier`;
  `docs/architecture/finding-tiers-standard.md`). Legacy `contradicts` maps to `weakened` (owner decision A).
- **Lead identity** uses `agentsmith-lead-key/2`, with the relation `same_statement`/`same_function`/`none` between investigations
  (`apps/api/src/analysis/solidity/lead-identity.ts:45, 93`).
- **Tools.** A pinned, byte-verified image (`deploy/tools/tools.lock.json`, `apps/api/src/engine/tools/tools-image.ts`) and a no-network
  sandbox (`deploy/tools/sandbox.sh`).
- **Engine status.** `/v1/engine/status` (`apps/api/src/engine-status.ts`) and `/v1/engine/components` (`operations-api.ts:680`) report
  counts. The operations API already labels every metric `{numerator, denominator, kind, measurable, basis: verified | worker_reported}`
  (`operations-api.ts:23–31`).

### 1.2 Engine-by-engine

| engine | what it does | family / substrate | outputs | version identity today | determinism | improvement surface |
|---|---|---|---|---|---|---|
| **Structural** (`solidity-structural-specialists`) | pattern rules over the AgentSmith parser and the shared model (P1–P3): reentrancy, access control, initializer, delegatecall, unchecked call, selfdestruct, tx-origin | `agentsmith-solidity-parser` [C, `analysis-identity.ts`] | `hypotheses` with spans; dossier; shared-model hash in the step output | `SPECIALIST_VERSION = "1"` (`pipeline.ts:27`), **unchanged since `3e9af26` although `specialists.ts` changed in 7 later commits** [C, git log]. The step output's `ANALYZER_VERSION` string and build commit (`keys.ts:13`, `pipeline.ts:421`) are a partial identity. Frozen candidates 1–3 are identified by commit and tree in `eval/candidates.json` | deterministic (runs 1–3 identical [C]) | rule logic and thresholds: **deterministic code, not trainable** |
| **Execution validators** (6 ids) | bounded execution of the modelled contract as an unprivileged caller; validate, refute (`contradicts` for an executed counterexample, `weakens` otherwise) or abstain (`analysis/solidity/challenge.ts:6–23`) | parser, the **same family as Structural** and Weirdness | `hypothesis_evaluations` | `VALIDATOR_VERSION = "1"` | deterministic | part of the **challenge system** (§4.6) |
| **Slither** | external static analyser, pinned at 0.11.3, with fixed arguments (`engine/tools/slither.ts:18`) | `slither-ir` | `hypotheses` for detectors mapped to a class; informational detections are counted, not stored | `slither@0.11.3`. **The AgentSmith detector→class map (`capabilities.ts` `SLITHER_DETECTOR_CLASS`) and the informational filter are in no version string or hash** [C, `capabilities.ts:47–68, 140`] | deterministic (raw output identical in runs 2 and 3 [C]) | configuration (detector selection, class map, suppression, wrappers, path filters): **not trainable** |
| **APEX** (shadow) | a bounded-model state explorer over one contract per world; **measurement only**, it never produces a hypothesis or evaluation (`apps/api/src/apex/shadow-target.ts:9–15`) | parser (the shadow label is "unvalidated, not evidence") | a `apex_shadow` step record (coverage, abstentions, would-be claims) | `APEX_SHADOW_VERSION = "apex-shadow/1"`, bumped by hand | deterministic within limits [A: bounded child, transition budget] | semantics, fidelity gate, actor model (AW-v1 AP-0…AP-10): **not trainable** |
| **Weirdness v0** (EXPERIMENTAL) | comparative anomaly rules W1–W5b; questions, not findings (`engine/weirdness/rules.ts`) | family `weirdness-anomaly`, substrate parser; **no row in `analysis_identities`** (draft `db/drafts/w0-weirdness-identity`) | `hypotheses` (questions) plus `weirdness_challenge` evaluations | `weirdness-rules@0`, `RULES_SHA256`. **This hash covers only the schema, the identity and the thresholds, not the rule code** [C, `rules.ts:35`] | deterministic | rule texts and thresholds (AW-v1 WD-0…WD-9): **heuristic, not trainable** |
| **Foundry template reproducer** (stage 4) | preregistered templates and oracles on compiled bytecode; supports, weakens or inconclusive; two identical runs (`engine/reproduction/registry.ts`, `derive.ts`) | `evm-execution` | `hypothesis_evaluations` by `foundry-forge`; `reproduction.json`; raw outputs | `REGISTRY_SHA256`, `oracleVersionTag()` (`registry.ts:86–88`). **Frozen at `88031fc`** | deterministic (3/3 re-derivations equal [C, run 3]) | **frozen**. Changes would be new template versions, after G7, through the slice's or AW-v1's process |
| **Attended Claude specialists** (`claude-*`) | method prompts run in attended sessions; imported anchored to spans | `claude-model` | `hypotheses` / reviews | capability version, with the prompt hash pinning the method (`capabilities.ts:88–127`) | **not deterministic** | prompt and method versions. **The model is not trained by AgentSmith** |
| **USX invariant engine** | recipe-deployed multi-contract world, registered invariants, Foundry campaigns, controls | `evm-execution` (planned identity `foundry-invariant`) | planned 0030 records | **not built** (slice steps S1–S3) [C, `usx-vertical-slice-plan.md`] | seeded stochastic (forge seeds) [A] | invariants, templates, recipes. **Out of scope until built and after G7** |
| **E-ALLOW enforcer** | allow-list enforcement of reproduction harnesses (AT-ENF: 34 pass, A7 pending) [C, `K8-E-ALLOW-RESULTS.md`] | — | AT-ENF `result.json` | module hash `10f94ac7…` | deterministic | **frozen. Sentinel monitors it and never modifies it** |

**Trainable versus deterministic, stated plainly [C/P].**
- **Nothing in AgentSmith is trained.**
  - The learned rankers ML-1 and ML-2 are designs blocked on the threshold of **≥ 200 adjudicated real-code outcomes with positives from
    ≥ 30 code families**. The current count is 0 (`docs/ml-readiness.md`; `c4-gap-reconciliation…` B.5).
  - The Claude routes use a hosted model that AgentSmith does not train. Their "improvement" is a new method prompt (a new version),
    evaluated like any other candidate.
- Sentinel therefore has **no retraining path today**. §7.6 defines one, gated on that threshold.

### 1.3 Existing improvement precedents (Sentinel inherits these) [C]

- **The structural candidates.** Candidates 1–3 were each frozen (commit plus tree) before a fresh held-out corpus was scored, and
  corpora become "spent" after use (`eval/CANDIDATES.md`, `eval/candidates.json` keys `candidates`, `corpora`, `baselineResults`;
  `ml-readiness.md` §1).
  - Result files named `heldout2-after-tuning-DEVELOPMENT-not-heldout.*` and `heldout3-after-cycle4-DEVELOPMENT-not-heldout.*` show
    that corpora were **re-labelled as development** once tuned on. This is the right discipline, and Sentinel adopts it.
- **The claim rules** of `docs/evaluation-protocol.md` §1: sealed-before-freeze data, a candidate registered before scoring, one scoring
  run, and new leads adjudicated by someone other than the author.
- **Weirdness v0** (`apps/api/src/engine/weirdness/PREREGISTRATION.md`, commit `552f4d5`) and the slice prereg: preregistration before
  any target run.
- **AW-v1** (`apex-weirdness-improvement-plan.md` §7–§9 and D1–D10): arms with a current-version solo arm (D9), ablations, a placebo,
  sealed AW1/AW2 sets, and the R-AW selection rule.

---

## 2. Performance data already recorded

| data | where | what it gives Sentinel | quality |
|---|---|---|---|
| hypotheses (generator id and version, family, claim fingerprint, snapshot) | `hypotheses` (0007) [C] | volume per engine, per class (via the step output and lead anchor), per run | good provenance. **Structural's `generator_version` does not distinguish materially different analyzers** (§1.2) |
| evaluations (evaluator id and version, outcome, `input_sha256`) | `hypothesis_evaluations` (0007) [C] | supports/weakens/inconclusive per engine × evaluator | `actor_kind` is restricted to `deterministic_rule`, so human or model evaluations cannot be recorded here [C, 0007:385] |
| events and latest-evaluation ordering | `hypothesis_events`, `hypothesis_status` (0007) | the latest-per-evaluator rule | good |
| independence | `analysis_identities`, `evaluation_independence`, `hypothesis_independence` (0016) | same-family versus cross-family | **parser-substrate overclaim**: with the draft Weirdness row, parser `supports` of a Weirdness question reads `cross_family` (E-W9). No rows for APEX or the template author as generators |
| reviews | `hypothesis_reviews` (0007) | blinded or disclosed human/model reviews | **0 used in runs to date** [C: run READMEs] |
| step outputs: wall_ms, leads, abstentions, tool provenance, `raw_output_sha256`, exit codes, coverage | `workflow_steps.output` (jsonb) [C, e.g. `slither-step.ts:122–124`, `reproduction/steps.ts:138`, `weirdness/steps.ts:82`] | cost, coverage, abstention causes, reproducibility hashes | **unindexed JSON with a different shape per engine**. Under worker mode D, numbers are `worker_reported` (`operations-api.ts:30`) |
| APEX shadow record | `apex_shadow` step output, `audit_events apex_shadow.reported` [C] | contracts explored, statements reached, entry points completed, abstentions by feature, would-be claims | **all 13 abstentions classified `other`** (E-A3): the cause taxonomy is not yet usable |
| finding tiers per investigation and per engine | computed: `GET /v1/research/snapshots/:id/investigations`; `findings.ts` `by_engine` [C] | reproduced/supported/inconclusive/weakened/hypothesis per engine | **`inconclusive` mixes "every evaluator abstained" with "same-family corroboration only"**. The record keeps them apart (`corroboration_only`), but the tier does not |
| reproduction records | `reproduction.json`, `reproduction-raw/` per run; re-derivation check [C, run 3] | executed versus abstained, with reasons (constructor parameters 21, no bytecode 8, `no_pragma` 4) | good. This is the best-instrumented part of the system |
| published run bundles | `docs/research-runs/local-real-run-{1,2,3}/`, `usx-investigation-1/`, `weirdness-v0/{crytic,smartbugs}/`, `c1-c3-rehearsal/` [C] | offline, re-hashable inputs to the first scorecard | runs 1–3 are replicates on one repository |
| Weirdness scorecard | `docs/research-runs/weirdness-v0/scorecard.json`, `scripts/weirdness-scorecard.ts` [C] | found / unique / survived (cross) / corroborated (same) / reproduced / weakened / noise / on target, per set and engine | the most complete per-engine table in the repository. The H2 labels are incomplete ("off target" is an upper bound on noise) |
| frozen candidates and results | `eval/candidates.json`, `eval/results/*` (names only read) [C] | structural candidate history across corpora | the scores were not read for this plan. The corpora are development or spent |
| exposure register | `eval/exposure.json` (`agentsmith-exposure/1`) [C] | the exposure status per (capability, corpus) | **6 entries only**. None for Weirdness, APEX, Foundry templates, smartbugs-curated (H2), crytic, USX, heldout2–4. Its own note says "a capability with no entry here is not scored", yet Weirdness was scored on H2 |
| corpora labels (synthetic) | `eval/dev/labels.json` (31 labels); corpora 1–3 (47/96/79 labels, development); corpus 4 (sealed, spent, labels unopened) [C, `ml-readiness.md` §1] | known-shape detection | all **synthetic, single-function, AI-authored**. They measure shapes, not real-code performance |
| adjudications | `eval/adjudications/` (2 reentrancy, 2 cross-contract) [C, `ml-readiness.md`] | validator ground truth | tiny; sign-off pending per `ml-readiness.md` |
| tool provenance | the tool manifest in every tool output; `tools.lock.json` sha256 [C] | dependency changes (tool or solc version) | good |
| AI cost | `model_usage_events`, budget tables (0002–0004) [C] | spend per route | unused by the engines so far ($0) |
| AT-ENF results | `K8-E-ALLOW-RESULTS.md`, author-kit results [C] | health of the enforcer | good, with a hash-identical rerun |

**Quality, in one sentence.** The *provenance* of what exists is strong: hashes, append-only storage, re-derivation. The *ground truth*
needed to call anything accuracy is almost entirely missing.

---

## 3. Missing measurements

| measurement (owner's list) | status | needs ground truth that does not exist yet? |
|---|---|---|
| detection accuracy (precision = verified ÷ evaluated) | partial: tier counts exist, adjudication does not | **yes**: human outcomes (draft 0009 `hypothesis_outcomes`, not applied) or sealed seeds |
| false-positive rate | only proxies: weakened, decoys on N1, noise against incomplete H2 labels | **yes**: safe controls with execution (the slice's FPR_ctrl) or human triage (draft 0029) |
| false-negative rate | not measurable on real code. Seeded recall only on synthetic or sealed sets | **yes**: seeded sets (S1/S2, AW1/AW2) or audited real code with a known-issue list |
| reproducibility | measurable now: two-run identity, re-derivation, raw-output hashes | no |
| consistency across investigations | measurable for repeat runs (same lead key → same tier); across protocols only with more targets | no for repeats; yes for cross-protocol consistency |
| evidence quality | measurable now: share of hypotheses with hash-verified spans, of reproductions passing R1–R6, of evaluations with raw outputs | no |
| unique discoveries / duplicates / independent contributions | computable now from lead keys and investigation relations; *verified* uniqueness needs a verified numerator | partly: "unique" is measurable, "unique **and** verified" needs tier-2 or human outcomes |
| supported / reproduced / inconclusive counts | computed now (`findings.ts`) | no (they are counts; their meaning is bounded by the challenge system's coverage, §4.6) |
| performance per vulnerability class | counts per class now. Rates need per-class ground truth | yes for rates |
| per codebase / condition | needs ≥ 5 codebases per condition. **Today there is 1 real teaching repository and 1 real protocol (USX)** | yes (more targets) |
| regression over time | needs versioned digests (§4.4) and repeated evaluation on a fixed regression suite | no once the digests exist |
| promising hypotheses without evidence | measurable: hypotheses whose class has no evaluator (run 3: 18) or whose evaluator abstained (33 template abstentions) | no |
| cost per verified discovery | the numerator (verified) is ~0, so the figure is undefined today | yes |
| calibration (stated strength versus outcome) | Weirdness emits high/medium/low. No outcomes | yes |

---

## 4. Sentinel's architecture and data model

### 4.1 Components [P]

```
records (read-only)                     Sentinel (own process, own DB role)                     human
--------------------                    -------------------------------------                   -----
hypotheses, evaluations, events  ─┐     Collector ──► Observation normaliser ──► Scorer          owner
analysis_identities, 0016 views   │       (adapters per engine descriptor)        │(pure, versioned)  ▲
workflow_steps.output, audit      ├──►                                            ▼                    │ approve /
reproduction records, tool manif. │     Diagnoser (preregistered rules) ──► Proposal register       │ reject
eval/candidates.json, exposure    │                                            │                    │
published run bundles (offline)  ─┘     Candidate registry ──► Evaluation harness (disposable DBs,   │
                                                                   isolated sandbox, unseen sets)    │
                                        Improvement ledger (append-only, hash-chained) ──────────────┘
                                        Meta-evaluator (scores Sentinel itself)
                                        Read API ──► Hub: "Sentinel – Engine Control Centre"
```

**Invariants (each is enforced, not merely intended) [P].**
1. **Read-only on research state.**
   - Sentinel connects as a dedicated role (`agentsmith_sentinel`) with SELECT on the research tables and INSERT only on its own
     `sentinel_*` tables.
   - A test asserts that the role cannot INSERT into `hypotheses`, `hypothesis_evaluations`, `hypothesis_reviews` or `workflow_steps`.
   - It reads only steps that are `succeeded` or `failed`. It never takes a lease and never adds a step to a run.
2. **No import boundary crossing.**
   - Sentinel code lives in its own directory (`apps/api/src/sentinel/`).
   - An import-boundary test fails if any engine, step, workflow or enforcement module imports it, or if it imports a writer.
3. **No identity in `analysis_identities`.** Sentinel never generates or evaluates a hypothesis, so it can never count toward a tier.
4. **No sealed reads.**
   - Every path or corpus Sentinel opens is checked against the reservation registry (§5.2). An unknown evaluation id fails closed.
   - `eval/heldout*`, `eval/benchmark-b` and any USX sealed bundle are on a hard deny-list, independent of the registry.
5. **Evaluation in isolation.** Candidates run only in disposable databases and the no-network tools sandbox, never against a
   production or live run.

### 4.2 Engine plug-in contract `agentsmith-sentinel-engine/1` [P]

A new engine needs **one descriptor plus one adapter**, and no schema change. Metrics are keyed by `metric_id@version` strings and engine
ids.

| field | meaning | example (Slither) |
|---|---|---|
| `engine_id` | stable id, matching `analysis_identities.actor_id` where one exists | `slither` |
| `kind` | `producer` / `evaluator` / `measurement_only` / `executor` / `reviewer` | `producer` |
| `families`, `substrates` | as 0016 and the planned 0019 | `slither-ir`; substrate `slither-ir` (+ `solc`) |
| `determinism` | `deterministic` / `seeded` / `nondeterministic` | `deterministic` |
| `improvement_surface` | any of `config`, `rules`, `wrapper`, `thresholds`, `logic`, `prompt`, `trainable_params` | `config`, `wrapper` |
| `version_digest` | the exact list of files, config objects and tool-lock entries whose bytes define a version, hashed canonically | `tools.lock` entry for Slither and solc, `SLITHER_ARGS`, `SLITHER_DETECTOR_CLASS`, the informational filter, `slither-step.ts` |
| `outputs` | which records it writes and how to read them | `hypotheses` with `generator_id = slither`; `slither_scan` step output |
| `class_map` | engine class → AgentSmith class | `SLITHER_DETECTOR_CLASS` |
| `applicable_metrics` | which metric ids apply (§6.1). Measurement-only engines exclude precision and recall | all producer metrics |
| `coverage_denominators` | what "examined" means | compiled files ÷ in-scope Solidity files |
| `status` | `active` / `shadow` / `experimental` / `under_development` / `retired` | `active` |
| `targets_ref` | owner-approved targets (§9.3), absent by default | — |

**Contract tests [P].** Every descriptor must pass these:
- **Digest sensitivity.** Editing any listed file changes the digest. Editing an unlisted engine file the descriptor should cover fails
  a coverage check, which compares the descriptor's file list with the engine's import graph.
- **Adapter round-trip.** On a recorded fixture run, the adapter yields exactly the published counts.
- **No-write.** The adapter performs no write.

**Why the digest matters [C].** Three of the four current engines have version strings that do not change when their behaviour changes:
- Structural: `"1"` across 7 later commits;
- Slither: the class map is outside the version;
- Weirdness: the rule code is outside `RULES_SHA256`.

**How Sentinel handles this [P].**
- **Now.** Sentinel computes digests externally (SN1), from the commit recorded in each step output (`analyzer_build.commit`) or the
  run's build info.
- **Later.** Changing the *emitted* version strings is an engine change. It waits until after G7 (OD7), so records produced before the
  freeze stay comparable.

### 4.3 Data model (draft outlines only; numbers avoid 0018–0034) [P]

**One measurement table, not two.** The system-understanding plan's **0032 `engine_performance`** (`engine_step_metrics` plus the view
`engine_scorecard`) is Sentinel's observation store. The proposed amendments are:
- `version_digest`;
- `basis` (`verified` | `worker_reported`);
- `scorer_sha256`.

Until 0032 can be promoted (it needs 0019 and 0029), Sentinel computes the same rows in memory from the existing records, with the same
keys. Promotion is then a storage change only.

| draft # | name | tables / views (outline) | requires |
|---|---|---|---|
| **0040** | `sentinel_engines` | `sentinel_engine_versions (engine_id, version_digest PK part, descriptor_sha256, label, kind, status: current/candidate/retired/rejected, frozen_commit, tree_sha, supersedes, registered_at)`; `sentinel_evaluation_sets (id, kind: fixture/dev/regression/open_heldout/sealed_reference, reservation_id, single_use bool, manifest_sha256, created_at)`; `sentinel_exposure (engine_version, evaluation_set, status: tuned/seen/blind/blind-labels/same-family-authored/library-exposed, evidence)`: the DB mirror of `eval/exposure.json` | 0007 |
| **0041** | `sentinel_measurements` | `sentinel_metric_definitions (metric_id, version, definition, unit, direction, applicable_kinds, interval_method, sufficiency_rule_id)`; `sentinel_measurements (id, engine_version, metric_id@v, evaluation_set, condition_key: class/codebase/protocol type, numerator, denominator, n_clusters, point, lo, hi, method, label: PROVEN/ESTIMATE/INSUFFICIENT/NOT_MEASURABLE, source_record_ids[], scorer_sha256, computed_at)` | 0040; 0032 when promoted |
| **0042** | `sentinel_diagnoses` | `sentinel_weaknesses (code, engine_version, evidence ids, severity, sufficiency)`; `sentinel_diagnoses (weakness, cause_code §4.5, rationale, evidence ids, falsifiable_prediction, prediction_test, status: open/confirmed/refuted/untestable/superseded)`; `sentinel_proposals (diagnosis, change_type: config/rule/wrapper/threshold/logic/prompt/retrain, expected_effect {metric, direction, size}, author_kind: rule/model/human, author_id)` | 0041 |
| **0043** | `sentinel_candidates` | `sentinel_candidates (proposal, candidate engine_version, baseline engine_version (frozen current), prereg_commit, prereg_sha256, primary metric, guarded metrics, margins, evaluation_sets[])`; `sentinel_evaluations (candidate, set, arm: candidate/current/A-A, result rows, determinism check, decision: auto_rejected(code)/eligible/inconclusive/not_superior, decided_at, harness_sha256)` | 0042 |
| **0044** | `sentinel_ledger` | `sentinel_ledger_events (seq, prev_hash, entry_hash, kind, subject id, body_sha256, at)`, hash-chained and append-only by `research_reject_mutation`; `sentinel_decisions (candidate, decision: promote/reject/defer, decided_by_kind CHECK = 'human', decided_by, reason, approval_record)`; `sentinel_alerts (engine_version, kind: regression/determinism/operational/integrity, evidence, opened_at, closed_by_ledger_event)` | 0043 |
| **0045** | `sentinel_control_centre` | `sentinel_targets (engine_id, metric_id, kind_scope, target, floor, set_by CHECK human, approval_record, valid_from, supersedes)`; `sentinel_score_definitions (score_version, kind_scope, components [{metric_id, weight}], sufficiency_rule_id, approved_by human)`; `sentinel_meta (diagnosis/proposal accuracy rows, §8)`; derived views `sentinel_engine_cards`, `sentinel_component_measurements`, `sentinel_engine_status`, `sentinel_system_health`, `sentinel_recommendations`, `sentinel_engine_timeline` (§9) | 0041–0044 |

**Rules for all of these.**
- Every table is expand-only and append-only. Supersession is by new rows.
- Each ships with a rollback file and a catalog-fingerprint test (the 0016 pattern [C]).
- They are applied to **disposable databases only** until the owner promotes a bundle.
- 0035–0039 are left free: the knowledge library's K-series has no numbers yet [C, `security-knowledge-library-design.md` §19].
- Numbers are drafts and are assigned at promotion.

### 4.4 Reading existing records [P]

- The **tier** of every investigation is computed by calling the existing `decideTier` and `findings.ts` code at the recorded commit,
  never re-implemented. Legacy `contradicts` therefore stays `weakened`, and shadow output stays excluded.
- **Independence** is read from the 0016 views, **plus** a substrate correction computed in Sentinel, as AW-v1 principle 2 requires:
  parser↔parser is `same_substrate`, never credited as independent. This applies until 0019/0020 exist.
- **Uniqueness and duplication** come from lead keys (scheme 2) and the investigation relation.
  - A duplicate is a second hypothesis with the same key.
  - A *duplicate without added value* is one whose investigation tier is no higher than the tier without it. This is computed by
    removing its records (a counterfactual on read, no re-run).
- **Hypothesis-state vocabulary** is read as stored: hypothesis / supported / weakened / inconclusive / reproduced. Later, USX
  execution-based ground truth (strict seed matches, FDP, FPR_ctrl) is imported as evaluation-set results only (§10.3).

### 4.5 Weakness classes and cause codes [P]

| weakness code | rule (computed) | today's example |
|---|---|---|
| `W-FP-REPEAT` | the same mechanism weakened, or on a negative control, ≥ k times across ≥ 2 codebases | — (one codebase only) |
| `W-MISS-KNOWN` | a labelled positive or seeded seed not pointed at | H2 functions outside structural ∪ Slither (38 of 169) [C, `weirdness-v0/README.md`] |
| `W-CLASS-WEAK` | per-class precision or recall LB below its floor, with sufficiency | — (insufficient) |
| `W-INCONSISTENT` | equal lead key and inputs, different tier or output | none: runs 1–3 identical [C] |
| `W-DUP-NOVALUE` | duplicates whose removal changes no tier | candidate: Weirdness W4 ("precise but never unique") [C] |
| `W-DETERIORATION` | a regression rule fires against the previous version (§6.4) | — |
| `W-PROMISING-UNEVIDENCED` | a class with hypotheses but no applicable evaluator, or the evaluator abstained | 18 Slither leads in classes no evaluator examines; 33 template abstentions [C, run 3] |
| `W-COVERAGE` | an examined/examinable ratio below its floor | APEX 2/15 contracts on USX [C] |

| cause code | meaning | test that distinguishes it | example [C] |
|---|---|---|---|
| `engine_logic` | the engine's own rule or semantics is wrong | a fixture with the input fixed still fails | E-A10 variable shadowing; E-A3 abstention classifier |
| `configuration` | thresholds, class map, filters | changing config alone fixes the fixture | E-W5 no scope filter (test files raised) |
| `dependency` | missing dependency sources, tool or compiler version | supplying the dependency fixes it | E-A1 OZ sources never reach APEX |
| `input_quality` | missing pragma, unparseable or out-of-scope files | the input is outside the declared scope | `no_pragma` 4 template abstentions |
| `infrastructure` | limits such as blob size or timeouts | raising the limit alone changes the outcome | E-A13 model > 1 MiB |
| `data_insufficiency` | too few labelled items to judge | the sufficiency rule fails | every per-class rate today |
| `validation_limitation` | the challenge system cannot test the claim | no evaluator or template for the class/shape | constructor parameters 21, no evaluator for strict-equality etc. |
| `benchmark_defect` | label or set error | adjudication or a re-validation failure | the slice's adjudicator outcome |
| `unknown` | none of the above survives its test | — | — |

**The diagnosis rule [P].** A diagnosis must name the cause, cite evidence ids, and state a **falsifiable prediction**, for example:
"if `dependency`, supplying OZ sources moves `unresolved call` 7→0 on the USX dev run". A diagnosis without a prediction is filed as an
*observation*, not a diagnosis.

**A low score in a class whose challenge coverage is low is attributed to `validation_limitation` first** (§4.6). It is never charged to
the engine.

### 4.6 Monitoring the challenge system itself [P]

The challenge system covers the execution validators, the Foundry templates, the tier rule, E-ALLOW and, later, the invariant engine
and the adjudicator. It bounds every engine's measurable performance, so Sentinel profiles it as an engine of kind `evaluator`.

| metric | definition | today [C] |
|---|---|---|
| evaluator coverage by class | hypotheses whose class has a non-abstaining applicable evaluator ÷ hypotheses | run 3: 18 of 93 hypotheses are in classes no evaluator examines; templates applied to 3 of 93 |
| abstention by reason | counts per reason code | constructor parameters 21, no bytecode 8, `no_pragma` 4 |
| determinism | two-run identity; re-derivation agreement | 3/3 equal (run 3) |
| controls | C-NOOP, C-HONEST pass rate; twins clean | passed on the 3 executed |
| cross-evaluator disagreement | the same hypothesis: a parser validator `supports` and Foundry `weakens` | CEOThrone.Stake (1 case) |
| enforcer health | AT-ENF pass, pending, fail; result hash stability | 34 pass, A7 pending |
| known blind spots | listed limits | fuzz and invariant results only partly traced, therefore `unverifiable` [C, K8] |

Sentinel **reports** these. It **never** proposes changes to the frozen templates, registry or enforcer before G7. After G7, changes to
them go through the slice's or AW-v1's own amendment processes, not through Sentinel's ledger alone.

---

## 5. Genuine improvement versus benchmark overfitting

### 5.1 The labelled data that exists, and how small it is [C]

| material | size | status | usable by Sentinel for |
|---|---|---|---|
| `eval/dev` | 31 labels (17 vulnerable) | tuned | fixtures and smoke tests only |
| corpora 1–3 | 47 / 96 / 79 labels | development (tuned or inspected) | regression suite ("seen"), never evidence |
| corpus 4, benchmark-b, heldout5 | — | sealed or spent; **not read** | nothing (deny-listed) |
| smartbugs-curated (H2) | 143 files, 169 vulnerable functions | spent for Weirdness v0; reserved | **count-only regression** (owner D4), never a claim |
| crytic `020dbdb` | 47 files, 1 repository | development; partly contaminated | regression and determinism |
| USX `9e97256` | 1 protocol, 20 in-scope files | supervised; no ground truth | coverage and abstention measurements only |
| adjudications | 2 + 2 | validator labels | validator checks |
| human real-code outcomes | **0** | — | — |
| sealed S1/S2, AW1/AW2 | not yet authored | future | evaluation only, after their verdicts |

**Consequence.** These are all synthetic, AI-authored, single-function labels, on one teaching repository and one real protocol. Three
replicated runs support **almost no statistically sound verdict** about any engine. Two kinds of statement are supportable today:
- **mechanical facts** about the measured set ("3 of 36 template claims executed on crytic@020dbdb": PROVEN);
- **determinism** results.

Every *rate generalised beyond its set* is INSUFFICIENT under §6.2.

### 5.2 Splits and the reservation registry [P]

- **Five strata, never mixed.** Each evaluation set row (0040) carries exactly one:
  - fixture: proves behaviour only;
  - development: tuned on;
  - regression: seen, count-only;
  - open held-out: unseen by this candidate lineage and by the session that diagnosed it; single-use per lineage;
  - sealed reference: authored in isolation; Sentinel never reads it; only results after verdict.
- **One reservation registry.** Sentinel reads the knowledge library's planned `eval/reserved-sources.json` (`agentsmith-reservations/1`,
  §17.1, stage L1, gate G-K0) rather than building its own. Until L1 exists, Sentinel's deny-list is the hard list in §4.1, and no
  open held-out set can be created (OD5).
- **Exposure first.** No measurement counts toward a decision unless its (engine version, set) pair has an exposure entry. The
  existing register is incomplete (§2), and completing it is OD6.
- **Time splits.** Real-code held-out targets must be published or committed **after** the candidate's freeze date. The evaluator
  checks this from commit dates (as library §17.4).
- **Code-family splits.** No codebase, fork or near-duplicate appears on both sides. Near-duplicates are detected with the library's
  §17.3 guard (shape hash, token Jaccard), run by the custodian.
- **Unseen-case requirement.** Every promotion needs a pass on at least one **open held-out or sealed-reference** set with exposure
  `blind` for the candidate. Historical (development and regression) results are required too, but only as non-regression.
- **No tuning on sealed sets, ever.** S1/S2 and AW1/AW2 results reach Sentinel only after their verdicts, as `sealed_reference`
  evaluation rows. They are never an input to a diagnosis that leads to a candidate evaluated on the same set. Sealed sets are
  single-use (slice prereg §2.5–§2.6 [C]).

### 5.3 Preregistration per candidate, and the forking-paths controls [P]

- **Before the candidate is frozen**, a prereg is committed: primary metric (exactly one), guarded metrics with margins, evaluation
  sets, controls, decision table and sample sizes. Its hash goes into `sentinel_candidates.prereg_sha256`. For AW-v1 items, AW-v1's
  prereg *is* this prereg.
- **Multiple comparisons.**
  - There is one primary endpoint. Secondary superiority claims use Holm–Bonferroni at family α = 0.05.
  - Every candidate ever evaluated on a set is in the ledger, so there is no file drawer.
  - An open held-out set is used by **at most one candidate per lineage**. Re-use makes it `seen`.
- **Negative controls in every evaluation.**
  - Safe twins, decoys (legitimate asymmetries, owner sweeps, by-design payments) and wholly safe code, as library §13 and the slice
    define them.
  - An **A/A arm**: the current version run twice through the same harness, to measure the noise floor. For deterministic engines it
    must be exactly 0.
  - A **placebo candidate** for heuristic engines: the same output volume with randomised selection, as AW-v1's P′.
- **Cross-protocol transfer.** A claim that "class c improved" needs the gain on ≥ 2 protocol types absent from development.
- **"More is not better".** Any rise in hypothesis volume without a matching rise in verified items counts against the candidate
  (library §13 [C]).
- **Model contamination.** Claude has likely seen every public corpus (library §17.7 [A]). Results on public corpora are therefore
  reported as "public, possibly in training data" and are never the unseen-case pass.

---

## 6. Objective improvement and regression criteria

### 6.1 Metrics (per engine kind) [P]

| metric id | definition | kinds | direction |
|---|---|---|---|
| `precision.verified` | items at tier ≥ reproduced or human-confirmed ÷ items with a non-abstaining independent evaluation | producer | ↑ |
| `fdp` | the slice's FDP: false ÷ all mechanical candidates (FP-CTRL + FP-TWIN + FP-JUDGE) | producer, executor | ↓ |
| `fpr_ctrl` | alarmed exercised safe controls ÷ exercised safe controls (K10 exercise rule) | all except measurement-only | ↓ (gate 0) |
| `recall.strict` | strictly matched seeds ÷ seeds (sealed or open held-out only) | producer, executor | ↑ |
| `reproducibility` | identical outputs on identical inputs ÷ repeat pairs | all | ↑ (deterministic: must be 1) |
| `consistency` | same lead key → same tier across repeat investigations ÷ pairs | producer | ↑ |
| `evidence_quality` | items with hash-verified spans and complete raw outputs ÷ items | all | ↑ |
| `independent_contribution` | the engine's verified items not verified via any other engine (U_e ∪ Abl_e, AW-v1 §7.2) ÷ the engine's verified items | producer | ↑ |
| `coverage.*` | examined ÷ examinable (files, contracts, entry points) | all | ↑ |
| `abstention.named` | abstentions with a non-`other` cause ÷ abstentions | all | ↑ |
| `noise` | weakened + negative-control + off-target ÷ emitted (Weirdness v0's definition) | heuristic producers | ↓ |
| `fidelity.replay` | would-be claims replayed in EVM with agreement ÷ replayed | measurement-only | ↑ |
| `cost.per_verified` | agent or API tokens, or wall time, ÷ verified items | all | ↓ (undefined at 0) |

**Volume is never a metric.** Emitted counts appear only as denominators, or as cost.

### 6.2 Uncertainty, sufficiency and labels [P]

- **Intervals.**
  - Proportions use Clopper–Pearson exact 95%: two-sided for display, one-sided for gates (the slice's choice [C]).
  - With ≥ 10 codebase clusters, a cluster bootstrap is also run (10,000 resamples, seed 1). The **wider** interval is shown.
  - Zero events: the one-sided upper bound is `1 − 0.05^(1/n)`.
- **Sufficiency rule `SUFF-1`.** A measurement is *sufficient* iff **all** of:
  - denominator n ≥ 30;
  - ≥ 5 independent codebase clusters (≥ 3 for a per-class figure, reported as such);
  - drawn from ≥ 1 set whose exposure for this engine version is `blind` or `blind-labels`;
  - two-sided 95% interval width ≤ 0.30.
  - For a zero-tolerance gate (FPR_ctrl), sufficiency is the K10 exercise minimum instead [C, prereg §3.6.1].
- **No verdict without sufficiency.** No "weak engine" or "weak class" verdict, and no `needs attention` caused by performance,
  rests on an insufficient measurement. Operational and integrity alerts need no sample.

**Labels (shown on every number).**

| label | rule |
|---|---|
| **PROVEN** | a count or ratio computed mechanically from stored, hash-verified records with recorded numerator and denominator, on a named set, `basis = verified`, recomputable by the recorded scorer at the recorded commit. It claims only the measured set |
| **ESTIMATE** | anything generalised beyond the set (a rate with an interval, a trend, a projected figure); anything `worker_reported`; anything resting on unadjudicated triage. Always shown with n, clusters and interval |
| **INSUFFICIENT** | fails SUFF-1. The value is shown greyed, with "Not enough evidence" and the missing conditions |
| **NOT MEASURABLE** | the denominator or ground truth is not recorded (the operations-API convention [C]) |

### 6.3 Improvement (promotion eligibility) [P]

A candidate is **eligible for human review** only if all of these hold, on the preregistered sets:
1. **Superiority on the primary metric**, on the open held-out or sealed-reference set:
   - paired per-item comparison with the frozen current version, on the same items;
   - recall-type metrics: exact one-sided McNemar p < 0.05, and the 95% lower bound of the paired difference (Newcombe hybrid) > 0;
   - other proportions: one-sided 95% lower bound of the difference > 0;
   - SUFF-1 must hold for both arms.
2. **Non-inferiority on every guarded metric.**
   - FDP: the one-sided 95% upper bound of `FDP_cand − FDP_cur` ≤ δ_FDP = **0.05** (absolute; PROPOSED, OD8).
   - `fpr_ctrl` = 0 (no margin).
   - Coverage: the upper bound of the loss ≤ 0.05.
   - Reproducibility: exactly 1 for deterministic engines.
3. **No auto-reject rule fires** (§6.4).
4. **The historical sets do not regress** (development and regression suites): no rule of §6.4 fires there either.
5. **Baseline appropriateness.** The comparison is against the **frozen current version** (D9 [C]). For heuristic engines it is
   *also* against the placebo. A candidate that only matches the placebo is `not_superior`.

**Today's small samples.** If SUFF-1 fails, the decision is `inconclusive`, never "improved". A deterministic candidate whose
*only* change is to fix fixtures, with zero diffs anywhere else, may be offered to the owner as a `behaviour_fix` (PROVEN on fixtures,
no performance claim), clearly labelled as such.

### 6.4 Regressions: auto-reject, defined exactly [P]

A candidate is **auto-rejected** (ledger status `rejected_regression:<code>`) if any of these holds. Auto-rejected means that no human
action can promote it: a fix is a **new** candidate with a new digest.

| code | condition | statistics needed? |
|---|---|---|
| R1 | any FP-CTRL alarm on any exercised safe control, or any tier-2 claim on a twin | no (zero tolerance) |
| R2 | any item of the **pinned regression suite** that the current version passes and the candidate fails. The suite holds every past reproduced or human-confirmed item, every fixture, and every known-answer label in development or regression sets | no (exact) |
| R3 | determinism: two candidate runs on identical inputs differ (deterministic engines), or the A/A spread exceeds the preregistered bound (seeded engines) | no |
| R4 | paired losses `c ≥ 2` with `c > b` on any evaluation set, or one-sided McNemar p < 0.10 in the losing direction | yes (simple) |
| R5 | non-inferiority fails on any guarded metric (§6.3 item 2) | yes |
| R6 | integrity: an incomplete digest, a missing raw output, a prereg committed after the freeze, or a reserved-id leak | no |
| R7 | it touches a frozen artefact: templates, registry, enforcer, prereg, benchmark files | no (path check) |

**Cost** (wall time or tokens > 2× current) is an **alert**, not a rejection, unless the prereg makes it one.

### 6.5 Post-promotion monitoring [P]

- After a human promotes a candidate, the previous version is kept runnable: commit, tree, digest and tools lock.
- The pinned regression suite runs on every new run bundle.
- Any R1–R3 event after promotion opens a `regression` alert. It recommends a rollback, which the human performs.
- Sentinel never rolls back by itself.

---

## 7. Controlled improvement by engine type

### 7.1 The loop (all types) [P]

```
detect (§4.5) → diagnose (cause + prediction) → propose (change_type) → build candidate (new digest; previous preserved)
 → prereg committed → evaluate: historical sets + unseen set + controls + A/A (+ placebo) vs frozen current (isolated)
 → mechanical decision (§6.3/§6.4) → HUMAN approval (promote / reject / defer) → post-promotion monitoring → meta-evaluation (§8)
```

**Who builds the candidate.**
- The candidate is built by a development session, never by Sentinel's scorer.
- The session that **evaluates** is different from the one that **built** the candidate. It is created after the freeze, as the slice's
  evaluator is [C].
- No engine evaluates its own change (0016's self-evaluation refusal, extended to versions by a check:
  `candidate.author_id ≠ evaluation.run_by`).

### 7.2 Deterministic parser engines (Structural, execution validators) [P]

- **Surface.** Rules, shared-model derivations, thresholds.
- **Candidate.** A commit plus tree, following the `eval/candidates.json` precedent (extended, not replaced, with `version_digest`).
- **Tests.**
  - R2 runs exactly on the fixtures, the dev labels and corpora 1–3, all as regression.
  - Unseen: an open held-out set with time and code-family splits (corpus-5 design, `evaluation-protocol.md` §5, needs A22/A23 [C]).
- **Special rule.** Validators share the parser with Structural, so a validator change and a Structural change are never evaluated
  together as "independent confirmation".

### 7.3 External deterministic tools (Slither) [P]

- **Surface.** This is configuration, not retraining:
  - the detector→class map;
  - informational filters;
  - suppression rules (e.g. a `reentrancy-unlimited-gas` on `*_fixed*` twins: N1's one noise item [C]);
  - path filters (exclude `test/`, `script/`);
  - compile wrappers (remappings, solc fallback);
  - a tool-version bump (a new `tools.lock` entry).
- **Every suppression is itself a hypothesis.** It must name the detector, the condition and the evidence.
- **Evaluation.** It must show no R2 loss: no suppressed item may be a past reproduced item or a labelled positive.
- **Tool upgrades.** A Slither or solc upgrade is a `dependency` candidate. Its evaluation adds a raw-output diff on all regression
  sets, with every new or lost detection listed.

### 7.4 Measurement-only engines (APEX shadow) [P]

- **What is measured.** Fidelity and coverage, not detection:
  - coverage (contracts, entry points, statements);
  - named abstention share;
  - would-be claims on twins and decoys (must be 0);
  - replay agreement (`fidelity.replay`, once AP-9 exists).
- **Precision, recall and independent contribution are `not_applicable`.** They are never shown as 0, because APEX produces no
  evidence by design.
- **Improvements** are AW-v1's AP items, under AW-v1's gates (§7.8).
- **Leaving shadow mode** remains the owner's separate decision G-SHADOW-EXIT [C]. Sentinel can only report that the criteria are met.

### 7.5 Heuristic and statistical engines (Weirdness) [P]

- **Surface.** Rule texts, thresholds, scope filters, test-candidate mapping.
- **Evaluation.** Against v0 (frozen, D9) **and** a placebo.
  - The guarded metrics include `noise` and decoy questions.
  - Calibration bins (high/medium/low against outcomes) are reported once outcomes exist.
- **Fixing the identity first.** The `RULES_SHA256` gap (§1.2) is closed by the descriptor digest before any v1 comparison. Otherwise
  "v0 unchanged" cannot be proven mechanically.

### 7.6 Execution-based (USX invariant engine, later) [P]

- **Surface.** Invariants, templates, handler generation, recipes, campaign budgets.
- **Nature.** Seeded stochastic, so R3 uses an A/A spread over preregistered seeds.
- **Ground truth.** USX provides it through strict seed matches and FDP/FPR_ctrl. Those become Sentinel evaluation rows **after** the
  slice verdict.
- **Status today.** Registered as `under_development`, with no score (§9.4).

### 7.7 Genuinely trainable models (none today) [C/P]

- **None exists** (§1.2).
- **When one does** (for example ML-1 after ≥ 200 adjudicated outcomes from ≥ 30 code families [C]), retraining is a candidate like
  any other, plus four requirements:
  - a code-family train/validation/test split, recorded with hashes;
  - training data never drawn from any evaluation set (registry check);
  - shadow mode beside the rule policy;
  - promotion by owner approval only (`ml-readiness.md` §5.3 [C]).
- **Prompts.** Claude prompt and method changes are `prompt` candidates. They are nondeterministic, so R3 uses repeated runs, and
  their results carry `trainingExposure` caveats.

### 7.8 How AW-v1 fits (no competition) [P]

- **AW-v1 is the first programme run through Sentinel's ledger**, after G7 (D1):
  - each AP/WD item is a `proposal`;
  - its frozen F′ versions are `candidates`;
  - AW-v1's prereg is their prereg;
  - its gates (§7.4 of that plan) are the decision rules;
  - its D9 "APEX-current" and "Weirdness v0" arms are the frozen baselines.
- **Sentinel's generic §6 rules never override AW-v1's gates.**
- **Sentinel *proposes* (OD3)** that the AW-v1 prereg, which is drafted after G7, also include:
  - the R1–R7 auto-reject rules;
  - the pinned regression suite for Structural and Slither (unchanged engines must stay byte-identical);
  - the A/A noise floor.
- The evidence ids E-A1…E-A15 and E-W1…E-W11 are imported as Sentinel weaknesses with cause codes (§4.5 gives examples). They are
  not re-diagnosed.

### 7.9 Human approval gates, versioning, ledger [P]

| gate | what | who |
|---|---|---|
| G-SN-D | approve this design | owner |
| G-SN-MIG | each draft bundle 0040–0045 kept, then promoted to `db/migrations`; production is separate | owner |
| G-SN-TGT | each target, floor and score definition (§9.3) | owner |
| G-SN-SET | each open held-out set's creation (selection rule, reservation) | owner |
| G-SN-PROMOTE | each candidate promotion (only `eligible` candidates are offered) | owner; an independent review session is recommended for the first promotion of each engine (OD10) |
| G-SN-PROD | any Sentinel read access to the production database | owner (later) |

**The ledger.** Hash-chained: each event's hash covers the previous hash and the body hash. Each candidate's chain is
diagnosis → proposal → candidate → prereg → evaluations → decision → monitoring events → meta-verdict. It is exportable as JSONL with a
verifier script, like `verify-frozen.sh`.

---

## 8. Sentinel's own accountability

| question | how it is scored | label |
|---|---|---|
| Were the diagnoses accurate? | each diagnosis's falsifiable prediction is tested by its candidate or a probe: confirmed / refuted / untestable. **Diagnosis accuracy** = confirmed ÷ (confirmed + refuted), with an interval | ESTIMATE; INSUFFICIENT below n = 30 |
| Did the proposals work? | **proposal yield** = promoted-and-held (no post-promotion regression in 90 days) ÷ evaluated | ESTIMATE |
| Were the predicted effects calibrated? | predicted against observed effect size per proposal; sign agreement rate | ESTIMATE |
| Were the alerts real? | alert precision = alerts confirmed on re-run or by a human ÷ alerts | ESTIMATE |
| Is Sentinel better than nothing? | against a **trivial diagnoser** (for each weakness, pick the most frequent cause code historically): Sentinel must beat it on diagnosis accuracy before its diagnoses are shown as "recommended" rather than "candidate explanation" | ESTIMATE |
| Is the scorer stable? | the scorer is pure and versioned (`scorer_sha256`). A scorer change recomputes **all** history in a new column, and the hub shows both until a human accepts the new scorer | PROVEN (recompute) |

**Independence.**
- Sentinel never evaluates hypotheses.
- Its scorer is deterministic code, reviewed like an engine.
- A change to Sentinel itself (scorer, rules, sufficiency) goes through the same loop. It is evaluated by a session that did not write
  it, and a human approves it.
- Sentinel cannot approve, promote, roll back, set targets or change a definition.
- Its recommendations show their evidence and prediction, so anyone can test them independently.

---

## 9. Hub dashboard: **Sentinel – Engine Control Centre**

### 9.1 Placement and design language [C/P]

**What the hub already has [C].**
- `apps/web` is vanilla TypeScript, with an `h()` and `s()` DOM/SVG builder and the components `progressBar` and `donut`
  (`apps/web/src/components.ts:45, 81`).
- The dark theme uses tokens (`--panel`, `--line`, `--accent`, `--cyan`, `--amber`, `--red`, `--grey`; `apps/web/public/styles.css:3–6`).
- The views have strict wording rules ("not measurable", never invented percentages: `view-operations.ts`, `view-coordination.ts`).
- The phone tab bar is built from `NAV` (`vocab.ts:73`; `desktopOnly` items are excluded).
- `scripts/hub-layout-check.ts` checks 375/390/430/820/1180/1440 viewports, overflow, overlap, 44px touch targets, the fixed tab bar and
  CSP, on synthetic data from `hub-demo.ts`.

**What this plan adds [P].**
- A NAV entry `{ id: "sentinel", label: "Sentinel – Engine Control Centre", short: "Engines", hash: "#/sentinel" }`, in the phone tab bar
  if the layout check passes with it (OD13).
- The view uses the existing components, plus three small ones:
  - `scoreCard` (a score ring or progress bar with a component breakdown);
  - `intervalBar` (point, lower bound and upper bound against a target tick);
  - `historyChart` (an SVG step chart by version, with interval whiskers).
- No external chart library (CSP).

**Data path.**
- `GET /v1/sentinel/control-centre` returns cards, system health and recommendations.
- `GET /v1/sentinel/engines/:id` returns the profile, history and timeline.
- `GET /v1/sentinel/ledger/:id` returns a chain with hashes.
- All are read-only and behind the operator token, and all are computed from the 0045 views, or before promotion from the collector in
  memory.

### 9.2 Wireframe (desktop; phones stack the cards in one column with the same order)

```
┌ Sentinel – Engine Control Centre ─────────────────────────────── scorer 3f2a…  data as of 2026-…  [PROVEN] [ESTIMATE] legend ┐
│ SYSTEM HEALTH                                                                                                                 │
│  Engines: 5 registered · 3 operational · 1 shadow (measurement-only) · 1 under development                                   │
│  Status:  ● healthy 0   ● needs attention 1   ● under evaluation 3   ● under development 1                                    │
│  Verified capability matrix (no average):                                                                                     │
│            precision  FDP   FPR_ctrl  recall  reproducib.  consistency  indep.contrib  coverage                               │
│  Structural   NE       NE     NE       NE     1.00 PROVEN   1.00 PROVEN     NE         20/20 PROVEN                           │
│  Slither      NE       NE     NE       NE     1.00 PROVEN   1.00 PROVEN     NE         20/20 PROVEN                           │
│  APEX         n/a      n/a    NE       n/a    PROVEN 1.00      n/a          n/a        2/15 PROVEN (USX)                      │
│  Weirdness    NE      noise 0.80 PROVEN(H2)  …                                                                                │
│  USX          — under development: no measurements —                                                                          │
│  Coverage of the matrix: 9 of 34 applicable cells sufficient (26%)   Recent activity: 0 candidates in test · 0 promoted       │
├───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ ENGINE FLEET                                                                                                                  │
│ ┌ Structural  v1 (digest 5c8f…) ┐ ┌ Slither 0.11.3 (digest 9a1e…) ┐ ┌ APEX shadow/1 ────────────┐ ┌ Weirdness v0 ──────┐ ┌ USX ───────┐
│ │ ● under evaluation             │ │ ● under evaluation             │ │ ● under evaluation          │ │ ● needs attention   │ │ ● under    │
│ │ Score: Not enough evidence     │ │ Score: Not enough evidence     │ │ MEASUREMENT-ONLY            │ │ Score: Not enough   │ │ development│
│ │  missing: n<30 blind, 1 cluster│ │  missing: …                    │ │ Fidelity: Not enough evid.  │ │ evidence            │ │ no score   │
│ │ accuracy   NE                  │ │ accuracy   NE                  │ │ coverage ▓░░░░ 2/15 PROVEN  │ │ noise ▓▓▓▓░ 0.80    │ │ built: S1–S3│
│ │ FP rate    NE                  │ │ FP rate    NE                  │ │ named abstentions 0/13      │ │  PROVEN on H2 only  │ │ not started │
│ │ reproduc.  ▓▓▓▓▓ 1.00 PROVEN   │ │ reproduc.  ▓▓▓▓▓ 1.00 PROVEN   │ │ twin claims  0 PROVEN       │ │ target 0.60 (owner) │ │            │
│ │ consistency▓▓▓▓▓ 1.00 PROVEN   │ │ …                              │ │ replay  not measurable      │ │ distance +0.20      │ │            │
│ │ indep.     NE                  │ │                                │ │                             │ │                     │ │            │
│ │ trend: no detectable change    │ │ trend: —                       │ │ trend: —                    │ │ trend: —            │ │            │
│ │ last evaluated: run b572ec2d   │ │ …                              │ │ last: usx-investigation-1   │ │ last: weirdness-v0  │ │            │
│ │ [details ▾]                    │ │ [details ▾]                    │ │ [details ▾]                 │ │ [details ▾]         │ │            │
│ └────────────────────────────────┘ └────────────────────────────────┘ └─────────────────────────────┘ └─────────────────────┘ └────────────┘
├───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ RECOMMENDATIONS (where Sentinel directs work)            filter: [weaknesses] [diagnoses] [proposed] [in test] [done] [rejected]│
│  ▲ Weirdness  W-DUP-NOVALUE  W4 never unique   cause: configuration (prediction: …)  evidence: scorecard.json#H2 ↗  → AW-v1 WD-4│
│  ▲ Challenge  W-PROMISING-UNEVIDENCED  18 Slither leads, no evaluator for 5 classes  cause: validation_limitation  run3 ↗       │
│  ▲ APEX       W-COVERAGE  2/15 contracts  cause: dependency (E-A1)  apex-shadow.json ↗ → AW-v1 AP-1                             │
│  ⚠ Regression warnings: none                                                                                                  │
├───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ CHALLENGE SYSTEM HEALTH  evaluator coverage 75/93 · template executed 3/36 · AT-ENF 34 pass / A7 pending · determinism 3/3     │
└───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
Expanded engine details: component table (numerator/denominator, n, clusters, interval, set, exposure, label, source records ↗),
historyChart per component (x = version/evaluation event, whiskers = 95% interval, target tick), improvement timeline (§9.6), digest
and frozen commit, open diagnoses.
```

The values in the wireframe illustrate layout. Those marked PROVEN are today's published facts [C]. The rest show the *form*: the real
view renders only API values.

### 9.3 Scores, sufficiency and targets [P]

**The Verified Performance Score (VPS, 0–100).** It is defined per engine kind by an owner-approved, versioned
`sentinel_score_definitions` row:

```
VPS = 100 × Σ_k w_k · LB_k        (Σ w_k = 1, over the kind's weight-bearing components)
```

- `LB_k` is the one-sided 95% **lower bound** of component k, in "goodness" form (for example 1 − FDP).
- Using the lower bound means small samples lower the score, and they cannot inflate it.
- **Producer default proposal (OD12):** precision.verified 0.30, 1 − FDP 0.20, recall.strict 0.20, independent_contribution 0.10,
  reproducibility 0.10, consistency 0.10.

**Display rules.**
- The VPS is shown **only if every weight-bearing component satisfies SUFF-1**. Otherwise the card reads **"Not enough evidence"** and
  lists each missing condition, for example "precision: n = 3 < 30; clusters 1 < 5; no blind set".
- Components are always shown individually, each with its own label.
- There are no arbitrary percentages: every percentage is a recorded numerator over a recorded denominator, or an interval bound.
- **Volume never enters a score.**

**Measurement-only engines (APEX).**
- They get a separate **Fidelity score**, never a VPS. Its components are coverage, named-abstention share, the complement of the
  twin/decoy would-be-claim rate, and `fidelity.replay`, weighted per its own owner-approved definition.
- Detection components are `n/a`, never 0. A measurement-only engine is therefore never penalised for not producing evidence, and its
  score is never compared on the same scale as a producer's VPS.

**Engines under development (USX).**
- Status `under development`, with no score and no component values.
- The card shows the build milestones (slice S1–S3) and "not yet evaluated".

**Targets.**
- Per (engine, metric) there is a `target` and a `floor`. They are **set by the owner** (G-SN-TGT), versioned and dated.
- Sentinel may *propose* a target with a justification (for example the AW-v1 gate value), but cannot set one.
- With no target, the card shows "no target set" and no distance bar.
- Distance = target − LB (or UB − target for ↓ metrics). It is shown only for sufficient measurements.

**Trend and "improvements worked".**
- "Improving" or "deteriorating" is shown only when a §6.3 superiority or §6.4 regression comparison between consecutive versions holds.
  Otherwise it reads "no detectable change" or "not enough evidence".
- "Recent improvement worked" means a promoted candidate with no post-promotion alert for 90 days.

### 9.4 Status indicators (exact rules, first match wins) [P]

| status | rule |
|---|---|
| **under development** | the descriptor status is `under_development`, or no completed run of the current version exists |
| **needs attention** | any open alert (regression R1–R3, determinism, integrity, operational: tool unverified, or abstained on > 50% of its last 5 runs), **or** a sufficient component whose LB (UB for ↓) is past its owner floor, **or** an open diagnosis of severity high resting on sufficient evidence |
| **under evaluation** | a candidate for this engine is in test, **or** any weight-bearing component is INSUFFICIENT (evidence still being gathered) |
| **healthy** | operational, every weight-bearing component sufficient and at or above its floor, no open alert |

**Shadow and experimental.** These statuses are shown as an extra badge ("measurement-only", "experimental"). The badge never changes
the rule above.

**Today under these rules [A, to be computed by SN2].**
- Structural, Slither and APEX: **under evaluation**.
- USX: **under development**.
- Weirdness: **needs attention** *if* the owner sets a noise floor and accepts that H2's 101 questions over 143 files satisfy SUFF-1
  as a per-corpus figure. Otherwise it is **under evaluation**.

### 9.5 Recommendations section [P]

- **Six lists:** weaknesses, diagnoses (cause and prediction), proposed improvements, in test, successful, rejected (with the R-code).
- **Regression warnings** are pinned at the top.
- **Every item links to its evidence:** record ids, step ids, run ids, `raw_output_sha256`, harness hashes, the ledger chain. Each link
  opens the existing Evidence, Hypotheses or Investigations views, or the ledger viewer.
- Recommendations from Sentinel's rules are labelled "candidate explanation" until Sentinel beats the trivial diagnoser (§8).

### 9.6 Per-engine improvement timeline (from the immutable ledger) [P]

- **A vertical timeline per engine.** Each version node shows:
  - the digest, frozen commit and component values at that version;
  - the proposal that led to it;
  - the evaluation results (sets, arms, intervals);
  - the decision (who, when, why) and post-promotion events.
- Rejected candidates stay visible as side branches.
- Nothing is ever deleted.

### 9.7 System health (no misleading average) [P]

- **Counts:** registered, operational, shadow, experimental, under development; status counts.
- **The capability matrix:** engines × components, each cell holding the value and label, or NE or n/a. Its **coverage** is the
  sufficient cells ÷ applicable cells.
- **A system-level verified figure exists only as a combination-arm result** (for example the slice's arm C recall on S2, or AW-v1's
  C′), shown with its set and interval. With none, it reads "system performance not yet measured". It is **never an average of engine
  scores**.
- Also shown: engines needing attention, and recent improvement activity (candidates in test, promoted and rejected in the last 30
  days).

### 9.8 No mock data [P]

- The real view renders only API values. An empty database shows the empty states ("No engines registered", "Not enough evidence").
- Synthetic data appears only in `hub-demo.ts`, tests and screenshots. There it is labelled `SYNTHETIC` on every card, as the existing
  screenshot sets are [C, `docs/research-runs/screenshots/step4-synthetic/`].

---

## 10. What is safe now, and what waits

### 10.1 Current gate state [C]

- G0 is approved but takes effect only at G-ISO (`G0-APPROVAL.md`).
- G-SEAL has not happened, and no benchmark material exists.
- AW-v1 waits for G7 (D1, D10).

### 10.2 Table

| work | when | why |
|---|---|---|
| SN1 descriptors and digests (computed outside the engines), SN2 offline scorecard over published bundles, SN3 read-only collector and API, SN4 rules, SN5 Control Centre | **now** (owner's "safe before G-SEAL" list) | no engine path changes, no migration in `db/migrations`, no sealed reads, no benchmark interaction. Branch placement: OD4 |
| SN6 ledger drafts 0040–0045 on disposable DBs | now, as drafts; kept or promoted only by G-SN-MIG | the established draft pattern [C, 0034] |
| SN7 evaluation harness with **synthetic** candidates (a no-op and a deliberately regressing one) | now, on dev and regression data only | exercises R1–R7 with no real engine change |
| any real engine candidate (structural or Slither config, emitted-version fixes) | **after G7** | would alter the engines that the slice arms E_e/B and the frozen commit F measure (same logic as AW-v1 D1) |
| AW-v1 items in the ledger | after G7 and the AW-v1 prereg | D1, D10 |
| USX engine descriptor with measurements | after slice S3 exists; scores only after an evaluation | "under development" until then |
| open held-out sets | after L1/G-K0 (registry) and G-SN-SET | no registry, no unseen set |
| learned-model retraining | after ≥ 200 / 30 adjudicated outcomes | `ml-readiness.md` |

### 10.3 Interaction with the benchmark [P]

- Sentinel holds no reference to S1/S2 content. Its deny-list includes every sealed path and bundle name.
- It runs no process on the author, evaluator, judge or adjudicator VMs, and takes no session ids of them.
- **After the slice verdict (G7)**, the evaluator's published results are imported as `sealed_reference` evaluation rows tagged
  "used once; spent": strict matches, FDP, FPR_ctrl and exercise counts per arm.
  - They are attached to the frozen versions at F and `88031fc`.
  - They may **score** those versions.
  - They may **never** seed a diagnosis that leads to a candidate evaluated on S1/S2 (the sets are spent anyway).
  - They may motivate a candidate evaluated on *new* sealed sets (AW1/AW2 or later).
- The USX exact-key reuse result (A4) is recorded as cache correctness, **"never a learning claim"** [C, prereg §3.8]. Sentinel's
  dashboard shows it under operations, not performance.

---

## 11. Development plan

Each milestone uses one heavy agent at a time (the user's preference, from memory). **The default model is Opus 5.5.** Fable 5.2 is
recommended only where noted, and must be asked first.

| # | delivers | depends on | tests | acceptance criteria | model | tokens | owner approval |
|---|---|---|---|---|---|---|---|
| **SN0** | this design; optional independent review of §5–§8 (criteria, independence) | — | — | owner approves G-SN-D | Opus 5.5; **Fable 5.2 recommended for the §5–§8 review** (ask first) | done + 100–200k review | **G-SN-D** |
| **SN1** | engine descriptors `agentsmith-sentinel-engine/1` for Structural, validators, Slither, APEX, Weirdness, templates, E-ALLOW, Claude routes, USX (`under_development`); external digest computation; a version-gap report | SN0 | digest sensitivity per listed file; import-graph coverage check; no-write test; import-boundary test | every existing engine has a descriptor; the report reproduces the three version gaps of §1.2 | Opus 5.5 | 120–200k | — |
| **SN2** | offline scorecard `scripts/sentinel-scorecard.ts` over published bundles (runs 1–3, USX, Weirdness v0, C1–C3); SUFF-1; the four labels | SN1 | golden tests: reproduces **exactly** run 3's per-engine tier table, the Weirdness H2 table and the USX coverage table; the replicate detector flags runs 1–3 as one sample | every published number reproduced; every generalised rate labelled INSUFFICIENT; scorer hash recorded | Opus 5.5 | 150–250k | — |
| **SN3** | read-only collector over the research store; role `agentsmith_sentinel` (runtime-grants overlay); `GET /v1/sentinel/*` | SN2 | role cannot write research tables; reads only finished steps; disposable-DB integration matches SN2 on the same records; route-coverage and auth tests | identical numbers live and offline; zero writes | Opus 5.5 | 200–350k | grant overlay reviewed by owner |
| **SN4** | weakness and cause rules v1 (preregistered file plus hash); E-A/E-W imports; challenge-system profile | SN3 | each rule on positive and negative fixtures; every diagnosis has a prediction, otherwise it is an observation; the validation-limitation-first rule | today's §4.5 examples produced; no performance verdict on insufficient data | Opus 5.5 | 150–250k | rule file approved (G-SN-D scope) |
| **SN5** | **Sentinel – Engine Control Centre** (fleet cards, system health matrix, recommendations, timeline shell, challenge health, PROVEN/ESTIMATE labels); NAV entry; the three components; API views computed in memory until 0045 | SN3, SN4 | `hub-layout-check` at all six viewports (no overflow or overlap, 44px targets, tab bar); CSP; **empty-DB test** (no number rendered without an API value); **status truth-table test** (§9.4, every row); **SUFF-1 test** ("Not enough evidence" with listed gaps); **APEX test** (no VPS, detection `n/a`, fidelity card); **USX test** (under development, no score); **no-average test** (system health shows no mean of scores); every link resolves to a record; synthetic screenshots labelled SYNTHETIC | renders today's real records with the statuses of §9.4; every displayed value traceable to a record id and label | Opus 5.5 | 250–400k | — |
| **SN6** | drafts 0040–0045 (with rollbacks and fingerprint tests) on disposable DBs; ledger hash chain and verifier; target and score-definition registers (human-only CHECK) | SN3 | catalog fingerprint rollback; append-only refusal; chain verifier detects a 1-byte change; `decided_by_kind = human` enforced; `set_by` human enforced | drafts pass; nothing in `db/migrations` | Opus 5.5 | 200–350k | **G-SN-MIG** to keep or promote |
| **SN7** | evaluation harness: candidate against frozen current in disposable DB plus sandbox; A/A; placebo; R1–R7; §6.3 statistics | SN6, tools image | synthetic no-op candidate → `not_superior` and A/A spread 0; synthetic regressing candidate → `rejected_regression:R2`; R7 path check refuses a template edit; reserved-id leak → R6 | all R-codes demonstrated on fixtures; no real engine changed | Opus 5.5; **Fable 5.2 recommended to review the statistics and auto-reject code** (ask first) | 300–500k | — |
| **SN8** | meta-evaluation (§8): prediction tracking, trivial-diagnoser baseline, alert precision | SN4, SN7 | metrics computed on fixtures with known answers | meta rows shown, all INSUFFICIENT until n ≥ 30 | Opus 5.5 | 100–200k | — |
| **SN9** | AW-v1 interface: AW items as proposals, F′ as candidates, gates as decisions; proposal of R1–R7 for the AW-v1 prereg | G7, AW-v1 prereg (D8 review) | AW-v1 records round-trip into the ledger; AW gates are never overridden | ledger shows the AW-v1 chain | Opus 5.5 | 80–150k | **OD3**, after G7 |
| **SN10** | USX plug-in: invariant-engine descriptor; import of slice results as `sealed_reference` after verdict | slice S3 and G7 | the import refuses any pre-verdict data; FDP and FPR_ctrl reproduced from the evaluator's published record | USX card leaves "under development" only with a recorded evaluation | Opus 5.5 | 150–250k | after G7 |
| **SN11** | first real candidate cycle (recommended: a Slither path filter and twin suppression, or Structural emitted-version digests) | G7, SN7, an open held-out set (G-SN-SET, L1) | the full loop with prereg | a mechanical decision recorded; human decision recorded | Opus 5.5 | 200–400k | **G-SN-SET**, **G-SN-PROMOTE** |
| **SN12** | promotion of the 0040–0045 bundle; optional production read-only | SN6–SN11 | the migration suite on a staging copy | owner sign-off | Opus 5.5 | 80–150k | **G-SN-MIG**, **G-SN-PROD** |

**Totals.** About **2.0–3.5M** tokens, or about **2.2–3.9M** including the optional review jobs. Safe now (SN1–SN5): about
**0.87–1.45M**. Order: SN1 → SN2 → SN3 → SN4 → SN5 → SN6 → SN7 → SN8, then wait for G7 → SN9 → SN10 → SN11 → SN12.

**Budget.** These tokens are outside the slice's 4.94M ceiling only if the owner agrees (OD9).

---

## 12. Risks and open decisions

### 12.1 Risks

| risk | mitigation |
|---|---|
| A dashboard score is read as a verdict on tiny samples | the lower-bound score, SUFF-1, "Not enough evidence", and no system average |
| Sentinel drifts into a second engine-improvement programme | AW-v1 is ledgered, not duplicated; the reuse of 0032 and M9 |
| Overfitting through repeated "unseen" sets | single-use per lineage; ledger of all attempts; time and code-family splits |
| Sentinel itself is wrong and trusted | the meta-evaluation; the trivial-diagnoser baseline; human-only decisions |
| Collector load or locks on live runs | read-only role; finished steps only; rate-limited; disposable DBs for evaluation |
| A version gap hides a regression | external digests now; emitted digests after G7 |
| Interference with the slice | import boundary; no engine changes before G7; deny-list; branch placement (OD4) |

### 12.2 Decisions needed from the owner (in order)

| # | decision | recommendation |
|---|---|---|
| OD1 | approve this design, the four labels and SUFF-1; optional Fable review of §5–§8 first | approve; the review is optional |
| OD2 | Sentinel implements the system-understanding plan's M9 and 0032 (amended), rather than a second metrics table | yes |
| OD3 | AW-v1 runs through Sentinel's ledger; add R1–R7, the pinned regression suite and A/A to the AW-v1 prereg when drafted after G7 | yes |
| OD4 | branch for SN1–SN5 before G-SEAL and G5: a separate `sentinel/dev` branch, or the dev line with the import-boundary test | separate branch, merged by owner approval and never into files frozen in `FREEZE.json` |
| OD5 | one reservation registry, shared with the knowledge library (L1, G-K0) | yes; approve L1 when convenient |
| OD6 | complete `eval/exposure.json` (Weirdness, APEX, templates, H2, crytic, USX, heldout2–4 status) | yes, as a doc-only change by the owner or under the owner's approval |
| OD7 | fix the emitted version identities (Structural `"1"`, Slither class map, Weirdness rule code) **after G7** | yes, after G7 |
| OD8 | numbers: n ≥ 30, ≥ 5 clusters, width ≤ 0.30, δ_FDP = 0.05, R4 `c ≥ 2` | approve or adjust before any candidate |
| OD9 | Sentinel's token budget relative to the slice's 4.94M ceiling | a separate budget, SN1–SN5 first |
| OD10 | promotion approver: the owner alone, or the owner plus an independent review session for each engine's first promotion | owner plus review for first promotions |
| OD11 | smartbugs H2 as a count-only regression set in Sentinel (D4) | yes, labelled "seen, regression only" |
| OD12 | VPS weights per kind; Fidelity-score weights; targets and floors per engine | set by the owner; Sentinel proposes from AW-v1 gate values |
| OD13 | the Control Centre in the phone tab bar, or desktop only | tab bar, if the layout check passes |
| OD14 | read-only production access, later | defer |
