# Engine capability audit (2026-12-02)

> **What this is.** An evidence-backed audit of every research engine present in the repository, mapped to the canonical roadmap
> (`docs/ROADMAP.md` §1, Phase 5.3–5.8, 5.4B, 5.5A, 5.5-APEX). It creates no milestone and changes no code, frozen engine, benchmark
> material, preregistration, earlier evidence record or the E-ALLOW enforcer.
>
> **Base.** `origin/main` at `b9b1d8b` (2026-12-03 merge of PR #32), branch `docs/engine-capability-audit`.
>
> **Method.** Every claim cites a file:line, a doc, a commit or a result file. Names, adapters, registrations and plans were not taken
> as evidence. Some things were re-checked in this session:
> - `bash eval/verify-frozen.sh` exits 0 (4 held-out manifests, benchmark-b v1–v3, labels, candidates 1–3).
> - `npx tsx eval/run-eval.ts eval/<corpus>/contracts structural` printed only the TOTAL lines (see §3.1). No corpus file or answer key
>   was opened.
> - The engine unit tests were run without `TEST_DATABASE_URL`: 43 files, 452 passed, 20 skipped, 0 failed
>   (`apps/api/src/analysis/solidity`, `apex`, `engine/weirdness`, `engine/reproduction`, `engine/tools`).
> - The APEX abstention classifier was called on the real USX `why` strings.
> - The published run bundles (`dossier.json`, `apex-shadow.json`, `records.json`, `scorecard.json`) were parsed.
>
> No integration test, Postgres, production system, `fly`, secret or network was used.
>
> **Labels.** **UNVERIFIED** marks a claim I could not check. "Prior record" means a statement copied from an earlier record and not
> re-derived here.

## 0. Summary

- **No engine has ever run in production.** The production research-run register has a single row, which says "pending A8"
  (`docs/research-runs.md:7`). Research steps are refused by the production direct worker
  (`apps/api/src/worker-runtime.ts:1037–1054`), and the remote-worker endpoint is not registered (`docs/ROADMAP.md` §3★,
  "worker endpoint not registered"). Every "executed" cell below therefore means **local development runs** on disposable databases.
- **Three real codebases have been run, and one of them is a real protocol:**
  - `crytic/not-so-smart-contracts@020dbdb`, a teaching repository, run four times. Runs 1–4 are replicates
    (`docs/architecture/sentinel-plan.md` "honest starting point").
  - `smartbugs-curated@230e649` (Weirdness H2; Layer 1).
  - `scroll-tech/usx-contracts@9e97256` (Sherlock 273), one run (`docs/research-runs/usx-investigation-1/README.md`).
- **On the one real protocol (USX), the result was:**
  - 58 hypotheses and 0 reproduced (tier 2);
  - the in-scope union equals Slither's 15 leads, and all 15 were judged noise or informational;
  - **0 cross-engine overlaps**, re-verified here from `dossier.json`: `investigation_summary.multi_engine = 0` and
    `independent_generation = 0`. The only 2 "related" identity pairs are Slither↔Slither on out-of-scope mocks.
- **No engine has evidence of improving real vulnerability discovery.** Everything measured is one of:
  - detection on synthetic or teaching corpora;
  - rediscovery of documented teaching bugs;
  - noise on audited code.
- **The highest-value gaps are in what every engine cannot see, more than in rule quality** (§5):
  - inherited and dependency code;
  - multi-contract deployment (proxies, initializers, diamonds);
  - an EVM reproduction path that fits real constructors;
  - durable human adjudication.

---

## 1. Capability matrix

Maturity levels are separate columns. The "integrated" column gives the step key, the switch and the default. The "executed" column
gives where the engine ran: unit/dev, local real run, production.

| # | Engine (phase) | Implemented | Integrated (step key · switch · default) | Executed (where, record) | Tested | Independently validated | Improves real discovery |
|---|---|---|---|---|---|---|---|
| E1 | **Protocol model P1–P3 + shared model** (5.3) | Yes: `analysis/solidity/protocol-model.ts`, `state-roles.ts`, `authority.ts`, `shared-model.ts` (sections at `shared-model.ts:60–77`) | Built inside `analyze_structure` (`keys.ts:2`). It runs whenever `structuralAnalysis` is set (`acquisition/step.ts:101–107`) and the worker has `STRUCTURAL_ANALYSIS_ENABLED=true` (`keys.ts:7`, `worker-runtime.ts:1062`). **Off by default.** | Local real runs: crytic runs 1–4; USX, where the model is 1.9 MB, over the blob limit, and **not stored** (`usx-investigation-1/README.md` §2, §6.3) | Unit tests: protocol-model 16, state-roles 12, authority 21, shared-model 11. Mutation specs: `scripts/mutations/protocol-model.json` (18), `state-roles.json` (12), `authority.json` (18) | No. P1–P3 "change nothing" on corpus 4 (`ROADMAP.md:279`). `assets_accounting` and `invariants` are `not_computed` (`shared-model.ts:243, 246`) | No evidence |
| E2 | **Structural specialists** (7 deterministic rules; 5.4/5.5) | Yes: `analysis/solidity/specialists.ts:257` `analyzeSources`. Frozen at `88031fc`: `git diff 88031fc HEAD` is empty for specialists/trace/parser/index/simulate/challenge | `analyze_structure`, same switch as E1, **off by default**. Engine-loop variant: `investigate_target` with `ENGINE_LOOP_ENABLED` (`engine/steps.ts:23–26`), off | Local real runs: crytic 1–4 (`local-real-run-{1..4}/README.md`); smartbugs (Weirdness H2; Layer 1 `eval/layer1/RESULT.md`); USX (0 in scope, 8 out-of-scope noise, `usx-investigation-1` §3). **Production: none** | Unit tests: analysis 81, plus coverage, lead identity and others. Mutation spec `solidity-analysis.json` (36 mutants). Integration: `structural-research`, `structural-workflow` (not run here). Frozen corpora: §3.1 | **Partly.** Sealed synthetic corpora authored by a separate agent: heldout run 1, heldout2–4 (`eval/results/README.md`). The authors share the model family, and the labels are unverified apart from the EVM adjudication of 2 reentrancy labels (`eval/adjudications/`) | No evidence on real code. On crytic it found 7 of 8 documented examples in its classes (`local-real-run-1/README.md:76`; development, not blind). On USX it found 0 in scope |
| E3 | **Slither 0.11.3** (5.4B) | Yes: `engine/tools/slither.ts` (args at `:20`); class map at `capabilities.ts:51–64` | `slither_scan` between analyse and challenge. It needs `slitherScan` + `structuralAnalysis` (`acquisition/step.ts:37, 77, 103`), plus `SLITHER_SCAN_ENABLED=true` and both binaries (`keys.ts:15–21`, `worker-runtime.ts:1066`). **Off by default** | Local real runs: crytic 2–4; smartbugs H2; USX, where 20/20 in-scope files compiled (`usx-investigation-1` §2). **Production: none** | Unit tests: `tools.test.ts` 15 (1 skipped), `slither-research.test.ts` 4, `slither-step.test.ts` 3. The integration test uses a **stand-in that replays recorded output** (`integration/slither-research.integration.test.ts:11`). There is no mutation spec | Its own leads get parser condition and execution validators, which are cross-family to Slither (`local-real-run-4` §Results). There is no human adjudication. On dev (blind labels) it scored 10/2/7/12 (`eval/results/dev-dual-reading.md`) | No evidence. On USX, all 15 in-scope leads were noise or informational (§3 of that record) |
| E4 | **Foundry template reproducer** (stage 4; 5.4B/5.6) | Yes: `engine/reproduction/registry.ts:52–78` (3 templates), `template-author.ts`, `derive.ts`, `run-template.ts`. Frozen at `88031fc` (registry/author/derive unchanged) | `specialist_reproduce` → `foundry_validate`. **Appended only by `scripts/local-research-demo.ts:159–162, 199–202`**: not created by `createRepositoryResearchRunIn` and not dispatched by `worker-runtime.ts` | Local real runs: crytic 2–4 (3 of 36 claims executed in run 3, `local-real-run-3/README.md:91–98`); USX, where 0 of 20 in-scope files executed (`usx-investigation-1` §2); H2 (17 attempts) | Unit tests: `reproduction-templates.test.ts` 10 (4 skipped without tools), `target-compile` 4, `foundry-research` 6, `compile-consistency` 7. Integration `engine-reproduction` uses a stand-in forge (`:10, :38`). There is no mutation spec | Re-derivation of stored raw outputs, 3/3 equal (`local-real-run-3/README.md:73–75`). There is no reproduction by a different party | One teaching-repository reproduction (`SecureAuction.withdraw`, O-SILENT loss tier) on the README's *secure* contract (`local-real-run-1/README.md` "Leads that are not documented examples"). Nothing on real protocol code |
| E5 | **Execution validators** (6 ids, bounded execution; 5.6) | Yes: `analysis/solidity/challenge.ts`, `simulate.ts:242` | In `challenge_leads` (`keys.ts:3`), always present when `structuralAnalysis` is set. Engine loop: `challenge_target` | Local real runs: crytic, USX (15/15 in scope gave no verdict, `usx-investigation-1` §3), H2 | Unit tests: `challenge.test.ts` 9 and analysis tests. Mutation spec `solidity-analysis.json` (challenge.ts 2, simulate.ts 8 mutants) | **Against EVM:** 19/19 agreement on the reentrancy ground truth (`eval/results/ground-truth-README.md`, via `eval/results/README.md`). Adjudication **overturned 2 of its 3 corpus-3 refutations** (`eval/results/README.md` "ground-truth adjudication") | No evidence |
| E6 | **Condition validators** (6; 5.6) | Yes: `analysis/solidity/validators/*.ts`; rule hashes are pinned (`validators/index.ts`, `rule-hash.test.ts`) | In `challenge_leads` (`pipeline.ts:228–246, 277`). Default on wherever `challenge_leads` runs. The identity row is **draft only** (`db/drafts/v1-condition-validators`; `analysis-identity.ts:30–40`) | **Crytic run 4 only** (`local-real-run-4/README.md`, commit `028bb65`, which **post-dates USX** `963ca73`: never run on a real protocol) | Unit tests: `validators.test.ts` 32, `rule-hash.test.ts` 2. Integration tests reference them (`structural-research`, `challenge-identity`, …). There is no mutation spec | A hand check by the author: 16/16 agree (`local-real-run-4/README.md:150`). One rule was fixed after the first pass (Multiplicator); that is development | No evidence |
| E7 | **Weirdness v0** (5.5A; EXPERIMENTAL) | Yes: `engine/weirdness/rules.ts` (W1–W5b), `steps.ts`. Preregistered at `552f4d5`. The rules are unchanged since | `weirdness_questions`, `weirdness_challenge` (`steps.ts:28–40`). **Appended only by `scripts/local-research-demo.ts:249–254`**: not a `repository_research` stage and not dispatched by any worker | Local real runs: crytic, smartbugs H2, USX (`weirdness-v0/README.md`, `usx-investigation-1` §3) | Unit tests: `rules.test.ts` 10, `rederive.test.ts` 3. There is **no integration test and no mutation spec** | **No.** Its parser-family validators share its substrate. On H2, 1 of 101 questions survived Foundry (`weirdness-v0/README.md:210`) | **No.** On H2 it added 2 documented-vulnerable functions that structural ∪ Slither missed (131 → 133); one of the two asks the right question (`Wallet.refund`) (`weirdness-v0/README.md:130–137`). That is a teaching corpus, not discovery |
| E8 | **APEX shadow** (5.5-APEX; measurement only) | Yes: `apex/shadow-step.ts`, `apex/engine/*` (explorer, fidelity gate, FP rules, deep strategy) | `apex_shadow`, the last stage, after the dossier (`acquisition/step.ts:108–116`). It is created only with `apexShadow` for **the one approved USX target** (`apex/shadow-target.ts:1–40`), plus a local-dev crytic target (`d8631f9`). No switch exists. It never writes evidence | Local real runs: crytic 2–4 (28/51 contracts explored, `local-real-run-2/README.md`); USX (2/15 contracts, 6/93 statements, 0/9 entry points; `apex-shadow.json` `coverage`) | 123 unit tests over 14 files (counted from the vitest output here). Fresh sets 1–2 are **self-authored** (`apex-first-capability.md` §11.1–11.2). Integration: `apex-shadow`. There is no mutation spec | **No.** §10.2.5 independent replay is "not started" (`apex-first-capability.md` §10.4). One would-be lead was measured by Foundry and rejected (`CEOThrone.withdraw`, `local-real-run-3/README.md:148`) | No. Its one non-duplicate signal (`Overflow.add`, a teaching contract) produced 2 false would-be leads in the same run (`local-real-run-2/README.md` APEX table) |
| E9 | **Attended Claude specialists** (`claude-*`; 5.5/5.6) | Method prompts, hashed (`engine/capabilities.ts:88–130`); `engine/attended.ts`, `engine/cli.ts` | `specialist_review`, `specialist_challenge`, `specialist_reproduce` (`capabilities.ts:77–79`). Gated by `AGENTSMITH_ATTENDED_OPERATOR`. **Interactive only, never unattended** | Dev corpus: `claude-hunter@1` blind 17/2/0/12 (`eval/results/dev-dual-reading.md`). Real-code attended work earlier is "not re-verified" (`docs/apex-status-audit.md` tool table). Executions on real protocols: **UNVERIFIED** | Integration `engine-attended.integration.test.ts` (not run here) | No. The `hypothesis_reviews` used in runs to date: 0 (`sentinel-plan.md` §2) | No evidence |
| E10 | **Dossier + finding tiers** (5.7) | Yes: `pipeline.ts:588` `buildDossier`; `findings.ts:38–43` `TIER_RULES` | `build_dossier`, with the same switch as E1. `GET /v1/research/snapshots/:id/dossier` **rebuilds it on read** (`research-api.ts:312–320`) | All local runs; the C1–C3 rehearsal. Production: none | `findings.test.ts` 7 and the dossier integration tests (`bridge-to-dossier`, `refutation-dossier`) | Reproducible content hash (`ROADMAP.md:223`); offline tier recomputation (`local-real-run-3/README.md:73–75`). No human review recorded (`dossier.limitations`) | n/a (reporting) |
| E11 | **Frozen benchmarks** (5.8) | `eval/run-eval.ts`, `eval/bench/*`, `eval/layer1/score*.ts`, `eval/verify-frozen.sh`, `eval/candidates.json`, `eval/exposure.json` | Not in CI (`engine-inventory-and-coordination.md:158`). Not a pipeline step | dev, heldout1–4, benchmark-b: structural only. Layer 1 smartbugs. Heldout5: **not started** (gates A22/A23, `docs/heldout5-b4-assessment.md` §2) | `bench.test.ts`, `adjudicate.integration.test.ts` | Manifests verified here (`verify-frozen.sh` exit 0) | Measures shapes, not real code (`sentinel-plan.md` §2 "corpora labels") |
| E12 | **Engine loop + Priority Engine** (cross-phase) | `engine/loop.ts`, `engine/steps.ts`, `priority/*` | `investigate_target` / `slither_scan` / `challenge_target` / `foundry_validate` need `ENGINE_LOOP_ENABLED` and `STRUCTURAL_ANALYSIS_ENABLED` (`engine/steps.ts:14–26`), off. The effort tables are **draft 0010**, not applied (`db/drafts/a29-engine-loop`) | Disposable DBs (T-199 operator CLI, commit `694d8d5`). Real target: **UNVERIFIED / none found** | Priority mutation spec (16), `priority.test.ts`, `replay.test.ts`; `engine-tools-loop` integration | No | Priority: "does not beat round-robin" on the only (synthetic) replay (`docs/adaptive-priority-engine-design.md:68`) |
| E13 | **Legacy intake chain** (regex mapper → template hypotheses → challenge) | `repository-mapper.ts`; `worker-runtime.ts:465, 596, 766` | `map_attack_surface`, `generate_hypotheses`, `independent_challenge` (`worker-runtime.ts:1025–1029`). In production only the last two are admitted, and they read prior outputs (`:1052`) | URL intake only. It does not feed the 5.1 store (`ROADMAP.md` "two research pipelines coexist") | `repository-mapper.test.ts`, intake tests | No | No evidence. Superseded in design by T-149 |
| E14 | **USX invariant engine** (slice S1–S3) | **Not built** (`sentinel-plan.md` §1.2; `usx-multi-engine-integration-roadmap.md` §1 row 8–9) | — | — | E-ALLOW, its enforcer, is built and frozen; AT-ENF 34 pass, A7 pending (`usx-vertical-slice/K8-E-ALLOW-RESULTS.md`) | — | — |

**Not engines.** The following were excluded after reading them:
- `engine/registry.ts` is the *opportunity* registry (`registry.ts:9`).
- `council/` is "TALK ONLY" (`council/api.ts` header).
- Sentinel has no code (`usx-multi-engine-integration-roadmap.md:42, 210`).

---

## 2. Per-engine detail

### 2.1 E1: intelligence mapping and attack surface (5.3)

**What it analyses.**
- Contracts, the inheritance linearisation, functions with call edges, and modifiers.
- State-variable roles: ledgers, aggregates, authorities, implementation pointers, locks.
- Guards by side, roles and holders, cross-contract paths and proxy boundaries.
- Sources: `ROADMAP.md:277–279`; `shared-model.ts:60–77`.

**What it does not compute.**
- Assets and accounting relations, invariants, and the actor set are `not_computed` (`shared-model.ts:242–246`).
- Upgradeability is "Markers only … diamonds and beacon patterns are not recognised" (`shared-model.ts:248`).
- There is no facet or selector table.

**Weaknesses.**
1. **The model did not fit storage on USX** (1.9 MB against the 1 MiB blob limit).
   - Every consumer now re-derives it with both hashes checked (`pipeline.ts:705` `readOrRederiveSharedModelOfRun`).
   - Chunked blobs exist as draft 0024 (`research-chunked-blobs.ts`, commit `a8482ce`), but **no pipeline code imports them**. A grep
     finds only the module itself.
   - The APEX child therefore still reads the model as `unavailable` (`usx-investigation-1` §6, "known and not fixed").
2. **The dependency code is used for import resolution only.** The specialists analyse the snapshot's own sources, so the analysis is
   intra-repository (dossier limitation text, `pipeline.ts` `limitations[3]`).
3. **Gate observations are never compared with the syntactic prediction** (`shared-model.ts:251`, `gate_observations: not_computed`).

**How output reaches the dossier.** The architecture section is built from the stored model (`architectureFromStoredModel`), and the
shared-model record is listed in the dossier (`dossier.json` `shared_model`).

### 2.2 E2: structural specialists (5.4, 5.5)

**Coverage.**
- Seven classes: reentrancy, access-control, initializer, delegatecall, unchecked-call, selfdestruct, tx-origin
  (`capabilities.ts:STRUCTURAL_CLASSES`).
- Single-function patterns over inlined traces, with helper chains and modifiers inlined.
- Declared limitation: "no accounting, precision, oracle or economic reasoning" (`capabilities.ts:138`).

**Outputs.** Hypotheses with hash-verified spans and C2 lead keys (`analyze_structure.output.lead_keys`). They reach the dossier as
entries and investigations.

**Weaknesses, with evidence.**
- **Coverage and recall.**
  - Held-out recall: clear labels 0.69 on corpus 4; all labels 0.53 (`eval/results/README.md`, corpus-4 table).
  - Weak classes: initializer/upgradeable, proxy fallbacks, some unchecked-call shapes (corpus-3 "honest reading").
  - **benchmark-b recall is 0/8** on accounting, oracle, state-transition, invariant, business-logic, economic, cross-contract and
    ordering (`eval/results/benchmark-b-v3-structural.txt`).
- **Call-path reasoning.** Typed cross-contract calls are not followed as reentrancy paths: the DAO miss
  (`local-real-run-1/README.md:76`).
- **Proxy and inheritance.**
  - In-repository inheritance is handled.
  - Inherited dependency code (OpenZeppelin, LayerZero) is not analysed.
  - Failure class F (unlocked implementation) is "designed, not implemented" (`eval/results/README.md`, corpus-4 differences).
- **Version semantics.** Arithmetic recall on 0.4.x is 0.000: the detector targets 0.8 `unchecked` (`eval/layer1/RESULT.md`).
- **Evidence quality.** Key line exact 10/20 on heldout4 and 14/21 on heldout3 (re-run here, §3.1). Within 2 lines: 16/20 and 18/21.
- **Version identity.** `SPECIALIST_VERSION = "1"` across 7 later commits (`sentinel-plan.md` §1.2). `ANALYZER_VERSION` is a partial
  identity (`keys.ts:13`).

### 2.3 E3: Slither 0.11.3 (5.4B)

**Detectors enabled.**
- All default detectors run: there is no `--detect` or `--exclude` (`slither.ts:20`).
- **25 detectors** are mapped to classes and stored as hypotheses (`capabilities.ts:51–64`). Every other detector is counted as
  informational and never stored (comment at `capabilities.ts:50`).
- On USX: 45 hypotheses plus **398 informational detections** (`usx-investigation-1` §3).
- The class map and the informational filter are **in no version string** (`sentinel-plan.md` §1.2).

**Compile and configuration fidelity.**
- Per-file pragma selection, with dependency sources and remappings when the C3 stage ran (`slither-step.ts:110`).
- **No via-IR or optimizer.** USX compiled "without via-IR, so the bytecode is not the deployed build profile"
  (`usx-investigation-1` §8.2).
- The verified compile-profile path (M3-D, `slither.ts:24–36, 117–128`; real execution `76f9377`) is **not passed by the pipeline
  caller**. `slither-step.ts:110` and `engine/steps.ts:115` have no `compile:` argument.
- That matches "production Slither caller … NOT wired" (`MASTER-ROADMAP-STATUS-AUDIT.md:195`).
- Out-of-scope `test/` and `script/` files fail on the implicit `forge-std/` remapping (`usx-investigation-1` §2).

**Triage.**
- Leads are challenged by parser validators: 6 condition validators since run 4.
- The noise judgments on USX exist **only in the README**. No durable triage verdict exists (`usx-investigation-1` §8.5).

**Reproducibility.** The raw output is identical across crytic runs 2–4 (`local-real-run-4/README.md:33`). Note that those are replicate
runs on one commit.

**Reaches the dossier.** Yes: 45/58 USX entries are `slither@0.11.3`, with `scope_status` (verified from `dossier.json`).

**Lead keys.**
- In direct or worker mode the step emits lead keys only when the model blob is readable (`slither-step.ts:89, 133`).
- The API re-derives them since `48abdc5`.
- "Direct-mode `slither_scan` still reads it by blob only" (`usx-investigation-1` §6, "known and not fixed").

### 2.4 E4: Foundry template reproducer (5.4B, 5.6)

**Workflow.**
- Three preregistered templates: `T-AC-ROLE@1`, `T-UC-SEND@1`, and `T-OVF-WRAP@1`, which is measurement only
  (`registry.ts:52–78`).
- Controls: C-NOOP, C-PRIV, C-HONEST.
- Two identical pinned runs, then a derivation (`derive.ts`).
- A cheatcode allow-list (`registry.ts:83`).

**Independence.** The author reads only the compiler ABI and the lead's location, never the claim (`registry.ts:12–16`;
`reproduction-templates.test.ts` "from a recorded lead key the author gets only file, contract, function name and class").

**Preconditions.** These are the main weakness.
- **The anchor must take no inputs**, or one `uint256` for the overflow measurement.
- **The constructor must take no inputs.**
- **There is no reentrancy template**: "no template for reentrancy" (`local-real-run-3/README.md:122`).
- **Results.**
  - Run 3: 33 of 36 abstained (constructor parameters 21, no bytecode 8, `no_pragma` 4; `local-real-run-3/README.md:93`).
  - USX: 0 of 20 in-scope files executed ("the constructor takes parameters"; initializer deployment not modelled;
    `usx-investigation-1` §2, §6).
- The abstention code `old_solidity_not_compiled` is used for any compile failure (`run-template.ts:100`; a known misnomer,
  `usx-investigation-1` §6).

**Does a PoC demonstrate impact?**
- Partly: oracles carry effect tiers (control, state change, loss).
- The single reproduction is `SecureAuction.withdraw` (O-SILENT, loss tier), on a teaching contract.
- Elsewhere Foundry *weakens* parser over-claims, for example MockUSX pause and CEOThrone (`usx-investigation-1` §4;
  `local-real-run-3/README.md:121`).

**Independent reproduction.** Only self re-derivation (3/3). No third party has reproduced anything.

**Compile profile.** M3-E (`a4999f8`) uses a verified profile only when draft table 0025 or 0027 exists (`reproduction/steps.ts:62–68`).
Those are dev-only drafts.

**Integration.** The whole stage is appended by the demo script, not by run creation (§1 E4).

### 2.5 E5 and E6: independent challenge (5.6)

**Are findings genuinely challenged?**
- Every Slither and structural lead gets a validator or a recorded `no-independent-validator` abstention. In run 4 the
  `no-independent-validator` abstentions are 0 (`local-real-run-4/README.md:93`).
- **All validators share the parser substrate** (`analysis-identity.ts:15–17, 30–40`). For structural leads, and for Weirdness and APEX,
  they are corroboration only.
- They are cross-family only to Slither.

**Is evidence independently checked?**
- The reentrancy validator agrees with EVM execution 19/19 on the ground-truth set.
- Adjudication found **2 of its 3 corpus-3 refutations wrong**, "artefacts of its model" (`eval/results/README.md`).
- On USX, all 15 in-scope leads got no verdict: 9 inconclusive and 6 with no validator, mostly "not modelled: inherited OZ modifiers"
  (`usx-investigation-1` §2).
- The condition validators never ran on USX.

**Are false claims rejected?**
- Yes, on crytic: 13 weakened in run 4, and a hand check agreed 16/16.
- On real code the signal is untested.

**Do challenge results change adjudication?**
- They change the **computed tier**: W dominates R, S and I (`findings.ts:39`).
- Any `weakens`, from **any family, including same-family parser validators**, makes a lead `weakened`, even if Foundry reproduced it.
  Given the 2 wrong refutations above, a parser misreading can bury a true lead. This is a design risk; no observed real-code case.
- There is **no human adjudication path**:
  - M3 human review and outcome API are not built (`ROADMAP.md` §3★);
  - `hypothesis_reviews` has 0 uses (`sentinel-plan.md` §2);
  - `actor_kind` is restricted to `deterministic_rule` (`sentinel-plan.md` §2, 0007:385).
- **Author-independent review (5.6 "review") does not exist.** The attended `claude-challenger` is interactive, and no recorded use was
  found: **UNVERIFIED**.

### 2.6 E7: Weirdness v0 (5.5A)

**The recorded noise result.**
- 0.802 = 81/101 on H2 (`weirdness-v0/README.md:119, 189`).
- Re-verified here: `scorecard.json` `H2_smartbugs.noise_ratio_weirdness = 0.801980…`.
- The preregistered verdict is "mostly noise", borderline against the 0.8 threshold.

**Why it is noisy (from code and evidence).**
- *Definitional.* Noise is weakened + negative-control + off-target over emitted (`sentinel-plan.md:441`). On H2 it equals off-target:
  101 − 20 on target. H2 labels mark about one category per file, so **0.802 is an upper bound** (`weirdness-v0/README.md` "Limitations").
- *W2 co-write gap.* 43 questions, 2 on target, 0 unique on target. Pairs grow quadratically: 1,702 on H2, 882 on USX
  (`weirdness-v0/README.md:121–128`; `usx-investigation-1` §2). `challenge_as: null`, so W2 is never testable (`rules.ts:217`).
- *W5a name contradiction.* 31 questions, 11 on target. It fires on intended owner sweeps and honeypot payouts (README H1).
  `challenge_as: null` (`rules.ts:250`).
- *No scope or code-role filter.* 4 of 5 USX questions are Foundry `test_*` functions. `steps.ts` has no scope filter (confirmed by
  grep).
- *Inherited guards are invisible.* Only functions declared in the component are compared (`rules.ts:169`, `f.component === f.declaredIn`).
  That gives the false W1 on the OpenZeppelin-guarded `initialize`.

**Signals.**
- *Useful:* W5a's `Wallet.refund` question, which states the documented bug, and W3's `Overflow.add`, the first stored hypothesis there
  (`weirdness-v0/README.md:137, 78–80`).
- *Precise but redundant:* W4, 5 of 6 on target and 0 unique (`:126`).
- *Mostly noise:* W2.

**The two documented bugs.** My identification of the "two documented bugs" is an interpretation of the record:

| bug | record | status |
|---|---|---|
| (1) An unstored, over-one-blob shared model makes Weirdness abstain on the whole run. The first H2 run abstained (`weirdness-v0/smartbugs/weirdness-first-run-abstained.json`), and USX runs 1–2 would have too | `weirdness-v0/README.md:30–34`; `usx-investigation-1` §6.3 | **Fixed** by re-derivation with both hashes checked: `cf22741`, generalised in `5b62dad` and `48abdc5` (`pipeline.ts:705`; `rederive.test.ts`) |
| (2) Slither recorded no lead keys on H2 ("a pipeline gap found here"), so Weirdness's cross-engine `investigation.relation` covered structural leads only | `weirdness-v0/README.md:35–37` | **Fixed in the API path** (`48abdc5`: "the API derived NO lead keys for the 45 Slither leads"). **Not fixed in direct mode** (`slither-step.ts:133`; `usx-investigation-1` §6 "known and not fixed") |
| A labelled defect: the 0016 view calls a parser validator's `supports` of a Weirdness question `cross_family` | `weirdness-v0/README.md:173` (E-W9) | **Open but latent**. It appears only with draft `w0-weirdness-identity` applied. `ANALYSIS_IDENTITIES` has no Weirdness row (`analysis-identity.ts:21–40`), so the application tier reads it as unknown-family. Substrate migration 0019 is not built |

The `RULES_SHA256` hash covers schema, identity and thresholds, **not the rule code** (`rules.ts:35`). It is a version-identity gap,
not a behaviour bug.

**Did it ever find something other engines missed?**
- Yes, on teaching data only:
  - `Wallet.refund` and `send_loop.refundAll` (the second is on target by line, not by mechanism);
  - `Overflow.add` (apart from APEX, whose output is never stored).
- On USX: 0 in-scope questions.

**Integration.**
- It reaches the **served** dossier: the USX `dossier.json` holds 5 `weirdness-rules@0` entries and investigations.
- It does not reach the **stored** `build_dossier` output, whose hash differs (§4).
- It is not a pipeline stage.

### 2.7 E8: APEX shadow (5.5-APEX)

Each earlier-observed limitation was **verified against current code**. APEX is unchanged since `88031fc`.

| limitation | still present? | evidence |
|---|---|---|
| Only in-scope sources reach APEX (no OpenZeppelin, LayerZero) | **Yes** | `apex/shadow-step.ts:94–95` `.filter((x) => inScope.has(x.path))` |
| Abstentions all classified `other` | **Yes** | Called here: `classifyUnsupported("unresolved call _disableInitializers")`, `("member _getStorage().governance")` and `("unresolved call IERC20")` all return `other` (`apex/engine/fidelity.ts:43–56`) |
| Diamond storage blocks facets | **Yes** | 6 entry-point abstentions at `_getStorage().x` (`apex-shadow.json`, phase `honest`). There is no selector table (`shared-model.ts:248`) |
| Inherited OpenZeppelin `_disableInitializers` / `_grantRole` stop deployment | **Yes** | 7 `abstained_at_deployment` (`apex-shadow.json` `contracts`) |
| One contract per world; no cross-contract state | **Yes** | `state-explorer-prototype.ts:214` |
| No re-entering attacker | **Yes** | `state-explorer-prototype.ts:241` (`reenter: [], maxDepth: 0, callbacks: false`) |
| Constructor parameters refused; no proxy or initializer deployment | **Yes** | `state-explorer-prototype.ts:314` |
| Fixed actors `owner0`, `alice`, `attacker` | **Yes** | `state-explorer-prototype.ts:46` |
| Shadowing not modelled (false CEOThrone path) | **Yes** | `APPROXIMATION_KINDS` has no shadowing (`fidelity.ts:25`) |
| Shared model unavailable to the APEX child | **Yes** | `apex-shadow.json` `protocol_model.read = unavailable`; chunked blobs are not consumed |

**Entry-point discovery.** It is present, but on USX it completed 0 of 9 entry points and reached 6 of 93 statements
(`apex-shadow.json` `step.output.coverage`).

**Abstention.**
- APEX abstains honestly: no claim has been made from an unmodelled construct (46 fidelity-gate tests).
- The taxonomy is unusable (13 of 13 classified `other`).
- **Record discrepancy found.**
  - `usx-investigation-1` §3 says "13 abstentions (8 deployment, 5 diamond storage)".
  - Erratum E1 decomposes the step's 13 as "7 + 6" with the 6 being `no_entry_points` contracts.
  - The record's `abstentions` array is actually **7 deployment + 6 honest-phase diamond-storage entry-point abstentions**. The 6
    `no_entry_points` contracts are not in that array.
  - The counts coincide; the attribution in both the §3 table and E1 is wrong.
  - `MASTER-ROADMAP-STATUS-AUDIT.md:286` lists the item as "Resolved".

**Deployment and runtime assumptions.** These are as listed in the table above. In addition, the `privilegedFunding` rule hides theft of
owner-funded rewards by design (`apex-first-capability.md` §11.2 "Trade-offs").

**Self-authored measurements.** Fresh set 1: recall 10/10 with 1 false positive. Fresh set 2: 6/7 with 7 false positives
(`apex-first-capability.md` "Results"). The same author wrote the sets, so these are not independent.

**Path to the dossier.** None by design. The dossier excludes APEX output (`pipeline.ts:593–600`, `apex_excluded`).

### 2.8 E9, E12, E13 (brief)

- **E9 attended specialists.** Methods are pinned by prompt hash, and they run interactive only.
  - The only scored execution is the dev corpus: `claude-hunter` 17/2/0/12, blind labels.
  - Two of its "false positives" have pending overturns with executed evidence (`dev-dual-reading.md`).
  - Not usable unattended. There is no model adapter (`docs/apex-status-audit.md`).
- **E12 engine loop and Priority Engine.** Code and tests exist.
  - The effort and memory tables are draft 0009/0010.
  - The priority replay is synthetic only and does not beat round-robin.
- **E13 legacy chain.** A regex mapper plus template hypotheses that do not feed the 5.1 store (`ROADMAP.md` "two research pipelines
  coexist"). It should not be counted as discovery capability.

---

## 3. Metrics and baselines: what exists and what is missing

### 3.1 Frozen corpora (structural only)

The columns of the recurring verification line (for example "dev 17/0/0/14, heldout 18/0/0/29, …",
`docs/activation-record-2026-11-27.md:54`; `usx-investigation-1/README.md:202`) are **TP/FP/FN/TN** of the current structural analyzer
per labelled (file, function, class). The definition is in `eval/run-eval.ts:1–5`, and the table header is in
`weirdness-v0/README.md:275`.

They are **regression totals, not held-out results**. dev and heldout are `tuned`, heldout2 and heldout3 are development after tuning,
and heldout4 is spent (`eval/exposure.json`; `eval/results/README.md`). The figures below were re-run here on `b9b1d8b`.

| corpus | TP/FP/FN/TN | P / R | key line exact (within 2) | exposure | first scored-once (held-out) result |
|---|---|---|---|---|---|
| dev | 17/0/0/14 | 1 / 1 | 17/17 (17) | tuned | n/a (development) |
| heldout | 18/0/0/29 | 1 / 1 | 17/18 (18) | tuned | run 1: 18/1/0/28 |
| heldout2 | 31/8/6/51 | 0.795 / 0.838 | 30/31 (30) | tuned | candidate 1: 27/10/10/49 |
| heldout3 | 21/1/10/47 | 0.955 / 0.677 | 14/21 (18) | tuned | candidates 1–2: 18/2/13/46 |
| heldout4 | 20/1/18/40 | 0.952 / 0.526 | 10/20 (16) | **spent** (scored once) | candidate 3: 20/1/18/40 (clear labels 20/0/9/38) |
| benchmark-b v3 | 0/0/8/8 | – / 0 | – | blind | 0/0/8/8 |

The baseline prototype is recorded in the same files: heldout4 12/6/26/35; Layer 1 pooled recall 0.216 against 0.776.

On heldout3 the current 21/1/10/47 differs from the last recorded file `heldout3-after-cycle4` (18/1/13). The difference is consistent
with the P3 "class C" fix, which found 2 corpus-3 misses (`ROADMAP.md:279`). The third added TP is **UNVERIFIED**: I did not open the
corpus.

### 3.2 Per-engine baseline availability

"–" means there is no record.

| engine | recall | precision | FP rate | reproduction rate | coverage | abstention | evidence quality | runtime / cost |
|---|---|---|---|---|---|---|---|---|
| E1 model | – | – | – | – | P1 "no lost facts" against the old model (`protocol-model-p1-evidence.md`) | sections `not_computed` | basis/rule/lines per fact | step timestamps only |
| E2 structural | synthetic held-out (above); Layer 1 per class; crytic 7/8 (dev) | synthetic only | not measurable: no clean twins (`eval/layer1/RESULT.md`) | 1 reproduced of 35 hypotheses (crytic run 3) | `coverage.ts` per dossier | `problems`, unmodelled list | key-line exact (above) | timestamps (analyse 0.5 s on crytic, 1.0 s on USX) |
| E3 Slither | dev 10/2/7/12 (blind labels) | same | – | 0 on USX | compiled ÷ files (USX 20/20) | `file_abstentions`, `compilations` | spans; informational counted | `wall_ms` (USX about 104 s, from step timestamps) |
| E4 Foundry | – | – | – | executed ÷ attempted (run 3: 3/36; USX 0 in scope) | – | abstention codes with counts | two-run identity, harness hashes | `wall_ms` in `reproduction.json` |
| E5/E6 validators | EVM 19/19 (reentrancy only) | adjudicated: 1 of 3 refutations correct | – | – | applied / not applicable (run 4: 213/57) | inconclusive counts | rule hashes (E6) | – |
| E7 Weirdness | N2 5/14, no FP; H2 2 unique on target | – | noise 0.802 (upper bound) | 1/17 (H2) | `considered` per rule | whole-run abstention record | spans; comparison set in step output only | `wall_ms` (9.7 s, 17 s) |
| E8 APEX | fresh sets (self-authored) | fresh sets | false-invariant rate on controls | – | rich `coverage` block | `abstentions`, all `other` | would-be claims never replayed | `cost` (RSS, transitions) |

**Missing everywhere.**
- Real-code recall, precision and FP rate: there are 0 human-adjudicated real-code outcomes (`sentinel-plan.md` §0).
- Per-class rates with sufficiency.
- Cost per verified discovery: the numerator is about 0.
- Calibration.
- The cross-protocol consistency baseline.
- Heldout5 (the real-CVE layer) is not started.

---

## 4. Combined-engine evidence

- **USX "0 cross-engine corroboration": verified.**
  - `dossier.json` `investigation_summary`: `multi_engine: 0`, `independent_generation: 0`, `merged: 1` (two Slither hypotheses).
  - The 2 `related` pairs are both `slither@0.11.3` ↔ `slither@0.11.3` on out-of-scope mocks.
  - The in-scope union is exactly Slither's 15 leads (`usx-investigation-1` §4).
- **Crytic (Weirdness run):** 6 multi-engine investigations with independent generation, and 7 `corroborated_same_family`
  (`weirdness-v0/crytic/dossier.json` `investigation_summary`). One cross-substrate reproduction: `SecureAuction.withdraw`, structural +
  Slither, reproduced by Foundry.
- **H2:** adding Weirdness to structural ∪ Slither reached 133 instead of 131 of 169 documented functions (`weirdness-v0/README.md:131`).
- **Measured disagreements.**
  - Parser validator against Foundry on MockUSX pause; Foundry is judged correct (`usx-investigation-1` §4).
  - APEX against Slither `shadowing-state` on CEOThrone (`local-real-run-2/README.md`).
  - The same validator gave different verdicts for two producers' spans (`local-real-run-2/README.md` item 2).
- **The dossier is not one frozen artifact.**
  - The stored USX `build_dossier` output has 53 hypotheses and hash `b1d47f20…`.
  - The API-served dossier has 58 entries and hash `a0bcda8d…`. The 5 Weirdness questions appended later are included because
    `GET …/dossier` rebuilds it (`research-api.ts:318`).
  - This contradicts "questions inside the dossier's investigations: not done" (`weirdness-v0/README.md:240`) and E-W10, which hold only
    for the stored copy.
- **The exchange between engines (hypothesis transfer, linker `localises`/`explains`) is planned, not built**
  (`usx-multi-engine-integration-roadmap.md` §3).

---

## 5. Highest-value gaps, ranked by expected impact on finding real vulnerabilities

| rank | gap | evidence | workstream |
|---|---|---|---|
| 1 | **Inherited and dependency code is invisible to every parser-family engine.** APEX filters to in-scope files; validators say "not modelled" on OpenZeppelin modifiers; Weirdness compares declared-in functions only; the structural analysis is intra-repository | `shadow-step.ts:95`; `usx-investigation-1` §2, §7; `rules.ts:169` | 5.3 (P4+, dependency index), 5.5-APEX AP-1/AP-3, 5.6 |
| 2 | **No multi-contract or proxy deployment recipe consumed by any executor.** The recipe store and schema exist (drafts 0026, I3a), but there is no APEX or template consumer. Templates require no-argument constructors. USX executed 0 of 20 | `research-compile-context.ts:5` (only consumer); `registry.ts:52–78`; `usx-investigation-1` §2, §8.3 | 5.4B (Foundry), 5.5-APEX AP-4/AP-6, slice S2/S3 |
| 3 | **No human adjudication or outcome record.** Tiers stop at tier 2; there are 0 adjudicated outcomes; triage is lost between runs; ML and Sentinel thresholds are unreachable | `ROADMAP.md` §3★ (M3 not built); `usx-investigation-1` §8.5; `sentinel-plan.md` §0 | 5.6 (review), 5.7, 5.8 |
| 4 | **No independent challenge for real-code classes.** Validators are parser-substrate, 0 of 15 USX verdicts; there is no reentrancy template; a same-family `weakens` overrides a reproduction | `analysis-identity.ts:15–40`; `findings.ts:39`; `local-real-run-3/README.md:122` | 5.6 |
| 5 | **No economic, accounting or cross-contract reasoning** in any automated producer: benchmark-b 0/8; `assets_accounting` and `invariants` not computed | `benchmark-b-v3-structural.txt`; `shared-model.ts:243, 246` | 5.3, 5.5 (specialists), slice S3 |
| 6 | **No real-code held-out measurement.** Heldout5 is not started; the corpora are synthetic, same-family-authored, and spent or tuned | `heldout5-b4-assessment.md` §2; `eval/exposure.json` | 5.8 |
| 7 | **The production pipeline does not use the verified compile profile.** Slither lacks via-IR and optimizer fidelity; the profile path is dev-only | `slither-step.ts:110`; `MASTER-ROADMAP-STATUS-AUDIT.md:195` | 5.4B |
| 8 | **The large shared model is not stored** (chunked blobs not consumed), so the APEX child is blind and direct-mode Slither has no lead keys | `slither-step.ts:133`; `usx-investigation-1` §6 | 5.3, 5.7 |
| 9 | **Weirdness has no scope or role filter, no inheritance, and noisy W2/W5a;** it is not a pipeline stage | §2.6 | 5.5A (AW-v1, after G7) |
| 10 | **Version identities do not track behaviour** (structural `"1"`, the Slither class map, Weirdness rule code) | `sentinel-plan.md` §4.2 | 5.8 (OD7, after G7) |

Ranks 1–2 decided the USX outcome on their own (`usx-investigation-1` §7, "Where it is blind"). Without them, no improvement in rule
quality can reach the economically relevant code.

---

## 6. Data available for Sentinel (I8)

Sentinel is a planned supervisory layer (`usx-multi-engine-integration-roadmap.md:210`; `sentinel-plan.md`). It is not designed or built
here. This section lists, per signal, what is recorded today and where it is recorded.

**Common stores.**
- `workflow_steps`: status, `output` and `error` jsonb, `started_at`, `completed_at`, `attempt`, `lease_owner` (`db/migrations/0001_initial.sql:67–86`).
- `hypotheses`: generator kind, id, version, family, `produced_by_step_id`.
- `hypothesis_evaluations`: evaluator id and version, outcome, `input_sha256`.
- `evaluation_provenance`: `recorded_by`, `output_blob_sha256` (0015).
- 0016 `analysis_identities` with the views `evaluation_independence` and `hypothesis_independence`.
- `audit_events`.
- Operations metrics labelled `verified | worker_reported` (`operations-api.ts:23–31`).
- `research_effort` and memory tables exist only as **draft 0009/0010** (not in production).

| signal | E2 structural | E3 Slither | E4 Foundry | E5/E6 validators | E7 Weirdness | E8 APEX |
|---|---|---|---|---|---|---|
| **Availability** | in-process; switch `STRUCTURAL_ANALYSIS_ENABLED` (env only, not recorded per run) | the switch plus binaries; failure `tool_unavailable` is recorded in the output (`capabilities.ts:144` failureModes) | binaries in the tools image; `tools.lock.json` | in-process | demo only (**not recorded** as available anywhere) | per-run approval on the run input (`acquisition/step.ts:83, 89`) |
| **Execution status** | `workflow_steps.status` | same | same (`specialist_reproduce`, `foundry_validate`) | `challenge_leads` status | same (two steps) | same, plus `apex_shadow.reported` audit event |
| **Failures and abstentions with reasons** | `output.problems`; the dossier `coverage` not-modelled list | `output.compilations`, `file_abstentions`, `leads_not_recorded`, `unanchored` (USX records) | `reproduction.json` abstention codes (code + reason; `run-template.ts:100`) | `no-independent-validator` and `inconclusive` evaluations with rationale | `considered` per rule; a whole-run abstention record | `abstentions[]` with file:line and phase (feature always `other`) |
| **Runtime and resources** | only `started_at`/`completed_at`; **no `wall_ms`** | `wall_ms`, `limits` | `wall_ms`; tool runs and exit codes in `findings.ts` `ReproductionRecord` | **missing** (step timestamps only) | `wall_ms` (demo bundle) | `cost` (wall time, RSS, transitions) |
| **Version and configuration identity** | `analyzer`, `analyzer_build` commit (`keys.ts:13`); `SPECIALIST_VERSION="1"` is stale | `tool` manifest, `pinned_version`; **class map and informational filter not versioned** | `REGISTRY_SHA256`, `oracleVersionTag()`, `preregistrationDigest()` (`registry.ts:83–98`) | `VALIDATOR_VERSION="1"` (E5); E6 per-rule hash (`validators/index.ts`) | `weirdness-rules@0`, `RULES_SHA256` (**excludes rule code**) | `APEX_SHADOW_VERSION="apex-shadow/1"`, bumped by hand |
| **Evidence produced** | hypotheses + `evidence_spans` (hash-verified) | hypotheses + spans + `raw_output_sha256` | evaluations + harness and raw blobs | evaluations (+ `evaluation_evidence`) | hypotheses + primary spans; **the comparison set lives only in the step output** | measurement record only (`report_sha256`); never hypotheses |
| **Cross-engine link keys** | `lead_keys` (`agentsmith-lead-key/2`, `lead-identity.ts:45, 93`) | `lead_keys`, **only if the model blob is readable** (`slither-step.ts:133`); otherwise API-derived | keyed by `hypothesis_id`, anchor from lead keys (`reproduction/steps.ts:44–46`) | by `hypothesis_id` | `lead_keys` and `investigation.relation` in the step output | **none**: would-be claims are not keyed (`local-real-run-2/README.md`, "APEX output is not keyed") |

**Can corroboration, duplicates and contradictions be computed today?** Mostly yes for stored hypotheses.
- Lead key scheme 2 plus the investigation relation (`same_statement` / `same_function` / `none`) give duplicates and multi-engine
  investigations (`lead-identity.ts`).
- `investigations[].contradictions` and `findings.ts` give per-engine tiers.
- `identity_resolution.relationships` gives related and uncertain pairs.

**Missing for Sentinel.**
- A **substrate** column: 0019 is not built, so parser↔parser agreement is over-credited unless corrected in the scorer.
- Identity rows for Weirdness, APEX and the template author as generators.
- Keys for APEX would-be claims.
- A uniform per-step metrics shape: today it is unindexed jsonb, a different shape per engine (`sentinel-plan.md` §2).
- Runtime for analyse and challenge.
- Behaviour-tracking version digests (§5, rank 10).
- Durable human outcomes as ground truth.
- Under worker mode D, numbers are `worker_reported`, not verified.

---

## 7. Claims not verified here

- The heldout3 regression TP count moved from 18 to 21. Two of the three are explained by `ROADMAP.md:279`; the third is UNVERIFIED.
- Attended Claude specialist executions on real code (E9): UNVERIFIED.
- Engine-loop runs on any real target (E12): none found; UNVERIFIED.
- Integration-test results for any engine: not run here, as the task required; I relied on recorded `npm run verify` results
  (`usx-investigation-1` §9, `weirdness-v0` "Verification").
- The EVM 19/19 validator agreement: prior record (`eval/results/ground-truth-README.md`), not re-run.
