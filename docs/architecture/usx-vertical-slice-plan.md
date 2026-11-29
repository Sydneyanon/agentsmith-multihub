# USX vertical slice: execution-based system understanding, measured against the code-reading engines

> **Status: PLANNING DOCUMENT ONLY (revision 4; DRAFT). Nothing here is built.** No code, schema, migration or benchmark exists for it.
> Revision 2 applied the owner's decisions on independent review 1 (`CHANGELOG-revision-2.md`). Revision 3 applies the owner's decisions
> on conflicts K1–K9: the strict test-command allowlist enforced by E-ALLOW, the FDP and FPR_ctrl measures, the isolation analysis
> for a phone-only owner (`docs/research-runs/usx-vertical-slice/ISOLATION-OPTIONS.md`), costs and risks; every change is mapped in
> `docs/research-runs/usx-vertical-slice/CHANGELOG-revision-3.md`. Revision 4 applies the owner's decisions on isolation (Option B,
> conditionally: `docs/research-runs/usx-vertical-slice/ISOLATION-VERIFICATION-PLAN.md`) and cost (the 4.94M ceiling and the $30 VM
> cap, §6), mapped in `CHANGELOG-revision-4.md` (branch `prereg-revision-4` from `1cfdb73`). Revision 3 written on branch
> `prereg-revision-3` from `b2884be`, 2026-11-29
> (first written on `vertical-slice-prereg` from `e9c6b04` = `88031fc` plus the planning documents). It amends
> [`docs/architecture/system-understanding-plan.md`](system-understanding-plan.md) ("the full plan"). The full plan is **not
> edited** and stays intact as the future reference. The owner approved **only this vertical slice**. The full plan's remaining
> milestones are **postponed, not abandoned**: they stay unapproved (§9) until the slice's verdict, and they are reconsidered only on a
> pass. The measurement rules are in the companion preregistration,
> `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` ("the prereg"). It is frozen when the owner approves it. If the two
> documents disagree, the prereg wins.
>
> **Labels.** **CONFIRMED** means verified in a cited file in this repository. **ASSUMPTION** means believed but not verified here.
> **PROPOSED** means a design choice the owner is asked to approve. **MISSING** means the information is not available; it is listed in
> §11 and not invented.

## 0. Purpose and the one question the slice answers

**Question.** Does execution-based system understanding (the whole multi-contract protocol deployed from a recipe, with invariants
fuzzed on the compiled bytecode) find **materially more** seeded vulnerabilities than the existing code-reading engines? It is measured
on sealed seeded benchmarks, with zero false tier-2 claims allowed on safe controls. The measurement also asks what the **combination**
finds that no single engine finds.

**Why USX and why execution.** The full plan's §2 and `usx-investigation-1` §7 record the blind spots: inherited OZ behaviour, diamond
storage, LayerZero OFT and cross-contract accounting (CONFIRMED). On USX, APEX explored 2 of 15 deployable contracts, and 0 of 20
in-scope files were executed (CONFIRMED, `docs/research-runs/usx-investigation-1/README.md` §2). On real bytecode, inherited code,
diamond storage and OFT logic run as they were compiled. USX is the **supervised** target: it shows that the deployment and the engine
work on a real protocol, and it is where **exact-key reuse** (cache correctness, not learning) is checked (§5.1). Its discovery results never count towards a pass, because
development looks at it. Discovery is decided only on the sealed sets.

**A successful test is not an intelligent system (owner).** The slice is accepted only by row 12 of the prereg's decision table
(§3.10), that is, when **all** of the following hold. Each gate is defined exactly in prereg §3.9.
1. **Reproducible discoveries (A1)**: on S1, arm C's strict seed recall ≥ 50%, cross-contract recall ≥ 50%, and ≥ 1 cross-contract
   seed the baseline did not even point at; on S2, strict recall ≥ 50% (the primary endpoint), ≥ 4 seeds the baseline did not even
   point at, +30 points over the baseline with McNemar p < 0.05, and baseline coverage ≥ 90%; a re-run of one S1 protocol reproduces.
2. **Clean controls (A2)**: no mechanical tier-2 candidate on any safe control in any arm at F (`FPR_ctrl = 0`), and arm C's false
   discovery proportion `FDP ≤ 10%` on each set (prereg §3.6), all candidates judged under the strict test-command allowlist enforced by
   E-ALLOW (prereg §2.6, Appendix A).
3. **A demonstrated combination effect (A3)**: ≥ 2 seeds, pooled over S1 and S2, matched by the combined arm with a recorded chain and
   matched by no single arm **and not by the budget-matched placebo arm**.
4. **Exact-key reuse verified (A4)**: the second, fresh USX investigation reuses the stored compile profile and recipe, with savings
   measured against the recall-off run 2c only. This is cache correctness, **not** a learning claim.

Execution coverage, deployment success or "the campaign ran" never count as success on their own. **No knowledge library, external
audit corpus or imported dataset is available to any arm** (prereg §2.13).

**Scope (owner decision).** The slice contains exactly these items. Anything else is out (§9).
- M0: preregistration and experiment controls.
- A minimal memory core: chunked storage, the compile profile and the deployment recipe.
- A human-assisted USX deployment recipe.
- Foundry invariant engine v0, running on compiled bytecode in a multi-contract world.
- The minimum integration with the existing engines, all of which keep their roles: structural, Slither, APEX shadow, Weirdness and
  Foundry template reproduction.

### 0.1 Resolved: the USX abstention discrepancy (CONFIRMED)

The full plan (§2.1, §11 item 1) left a question open. The `usx-investigation-1` README said **8** contracts `abstained_at_deployment`.
The APEX record says **7**.

**The true figure is 7.** `apex-shadow.json` → `record.payload.result.contracts` lists the 15 deployable contracts:

| status | contracts |
|---|---|
| `explored` (2) | AssetManagerAllocatorFacet, RewardDistributorFacet |
| `abstained_at_deployment` (7) | AssetManager, BridgedToken, StakedUSX, TreasuryDiamond and USX (`_disableInitializers`); ERC20Relayer (`_grantRole`); MockAssetManager (`IERC20`) |
| `no_entry_points` (6) | BridgedTokenOFTAdapter, StakedUSXOFT, StakedUSXOFTAdaptor, USXOFT, USXOFTAdaptor, TreasuryStorage |

The total is 2 + 7 + 6 = 15. The step's `counts.abstentions` of 13 equals 7 + 6, and `contracts_deployable` is 15.

**Cause.** The README's figure was written by hand and never checked against the record. It has been unchanged since commit `963ca73`.
The figure 8 equals 15 − 2 − 5, which would come from subtracting only the five OFT contracts and leaving TreasuryStorage out of the
`no_entry_points` group. That is the most likely slip (ASSUMPTION), but how the number was produced is not recorded. The same README
sentence also attributed TreasuryStorage's `no_entry_points` to LayerZero inheritance, which the record does not say.

The README was corrected in its own commit, `8313e53`, with erratum **E1**. No other figure depended on it.

---

## 1. Build steps

**Conventions for every step.**
- **Dev-only.** Each step runs locally with disposable Postgres databases and the pinned tools image. No step reaches production, Fly,
  secrets, a push, a package install, the Claude API or Echidna.
- **Gates.** Each step ends at its gate. The coordinator reports the step and its measured tokens to the owner, and the next step starts
  only once the gate is passed.
- **Token budget.** A step stops at the upper bound of its token range and reports instead of continuing.
- **Models.** Opus 5.5 is the default (the user's stored preference). Fable 5.2 is used only where marked, and only after the owner is
  asked.
- **Draft migrations.** All slice tables go in one draft directory, `db/drafts/vs-memory-core/` (PROPOSED name). It holds the SQL, a
  rollback file, a catalog-fingerprint rollback test and a `runtime-grants` overlay, following the pattern of the existing drafts
  (CONFIRMED: `db/drafts/*`). It is applied **only** to the disposable databases that the demo and test scripts create and drop. It gets
  no migration number. A number is assigned only if the owner later promotes it, which this slice does not request.

### S0: preregistration, baseline freeze, the isolated environment and the sealed sets (M0)

| | |
|---|---|
| reused | `eval/verify-frozen.sh`, `eval/candidates.*` (the regression check only; the held-out corpora are not read); the preregistration pattern of `apps/api/src/engine/weirdness/PREREGISTRATION.md` and `apps/api/src/engine/reproduction/registry.ts` (CONFIRMED) |
| new | (a) the prereg is frozen by an owner-approved commit; (b) the **baseline commit** `88031fc` and the tools-lock sha256 are recorded; (c) the **author kit** (§13.2): the packaging contract, the facts schema, the threat model, the **bundle validator** (prereg §2.7; it contains no seeds) and the unsealed example protocol **EX01**, proven through acquisition and compile at `88031fc`; (d) the **isolated environment** (§13; the option chosen in `ISOLATION-OPTIONS.md`), set up by the owner and verified; (e) two sealed sets, **S1** and **S2**, each written in the isolated environment by its own author session(s) (at most 3 per set, sequential), validated at sealing, encrypted, with only `COMMITMENT.json` committed (prereg §2.8); (f) the stop-rule and evidence checklist as a committed file |
| migrations | none |
| tests | `verify-frozen.sh` exits 0; the validator passes on EX01 and rejects three hand-made defective variants of EX01 (an exploit that also passes on the twin, a non-ABI-preserving fix, a comment containing a frozen word); each commitment hash is recomputed by the evaluator; the manifest holds counts only |
| model and tokens | (a)+(b)+(c)+(f): Opus 5.5, **100–180k**. Isolation set-up, attestations and audits (G-ISO, G-SEAL, G5, before each decryption): **117–256k** under Option B (§6.2; procedures in `docs/research-runs/usx-vertical-slice/ISOLATION-VERIFICATION-PLAN.md`). S1 authoring: Opus 5.5, **350–550k**. S2 authoring: Opus 5.5, **400–650k**. Validation at sealing, both sets: **60–120k** |
| gate | **G0**: the owner approves both documents; the prereg is frozen. **G-ISO**: the isolated environment (Option B, conditional) exists and checks V-I0, V-I6 and AS2 (`ISOLATION-VERIFICATION-PLAN.md`) and V-I1, V-I2 and V-I5 (§13.3) pass; no authoring and no sealed-material creation (cases, bundles, key pairs for use) starts before; a V-I0, V-I6 or AS2 failure stops the work and Option A2 is presented. **G-SEAL**: V-I0 (new canary), V-I6 and AS2 re-checked on VM-A before the ciphertext leaves; both bundles exist and are validated; their commitments are committed; keys are with the owner only (rule KEY-1, prereg §2.9); VM-A is destroyed; V-I2 is repeated. No development step (S1 onwards) starts before G-SEAL |

**Custody of the hidden benchmark** (prereg §2).
- **The benchmark stays hidden.** Authors receive only the author kit. They never see development code, the template list or the
  template → class table.
- **Key arrangement (owner decision: Option A only).** One owner-generated `age` key pair per set; authors get only the public
  recipient; the owner gives each private key **directly** to that set's evaluator session in the isolated environment, never through
  the coordinator.
- **Benchmark material never enters the development repository.** The repository holds only hashes, counts and the canary list.
- **Cross-contract is counted by counted accounts** (prereg §2.2): a proxy with its implementation, and a diamond with its facets, are
  one protocol account; an ordinary token ledger does not count unless the token holds the root cause; LayerZero messages through mock
  endpoints are interactions between the two OFT accounts; multi-code-unit bugs in one account are `cross_code`.
- **Who decrypts.** Only the evaluator sessions (S6, S7) and the owner.
- **The D set is separate**, open, never counted, and uses the same packaging contract and the same automatic recipe path.

### S1: minimal memory core (chunked storage, compile profile, recipe storage)

| | |
|---|---|
| reused | `research_blobs` and the store (`apps/api/src/research-state.ts`, `MAX_BLOB_BYTES = 1_048_576`, CONFIRMED); `readOrRederiveSharedModelOfRun` (`apps/api/src/analysis/solidity/pipeline.ts`); the C3 manifest and remappings (`apps/api/src/acquisition/dependencies.ts`, `dependency-step.ts`); the compile context of `compileTarget` (reproduction); `apps/api/src/engine/tools/foundry.ts`, `solc-select.ts` |
| new | **Chunked blobs**: a manifest over chunks of 1 MiB or less, addressed by the sha256 of the whole document and re-hashed on read. The USX shared model (1.9 MB) is stored and read by hash, and the APEX child reads it instead of `unavailable`. **Compile profile**: solc version, `via_ir`, optimizer and runs, EVM version, explicit and **implicit** remappings (`forge-std/` → `lib/forge-std/src/`), source and status (`derived` / `verified_by_compile` / `human_asserted`). It is derived from `foundry.toml` and verified by one compile in the sandbox. **Recipe storage**: the `agentsmith-deployment-recipe/1` schema (full plan §4.2), stored by hash, with validation records. **Exact-key recall (the minimal reuse hook; cache correctness, not learning)**: at the start of a run, a deterministic lookup by (repository, commit, manifest sha256) returns the stored compile profile and the latest `validated` recipe. A returned item is re-hashed on read, used only if its hash and its validation's tool-lock hash match, and its id is recorded in the consumer's step output as `recalled_from`. On a mismatch, or with recall disabled, the item is re-derived. This is **not** the full plan's `recall_memory` stage: there is no lineage, no related protocols and no lessons |
| draft tables (outline) | `research_chunked_blobs (content_sha256 PK, size_bytes, chunk_size, chunk_count)`; `research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256 → research_blobs)`, with `evict_research_blob()` extended to refuse a cited chunk; `compile_profiles (id, snapshot, profile_sha256, body, epistemic, supersedes_id)`; `compile_profile_observations (profile, tool@version, outcome, artifact digests)`; `deployment_recipes (id, snapshot, recipe_schema, body_sha256, provenance, author, status, supersedes_id)`; `deployment_recipe_validations (recipe, compile_profile, tool-run digests, outcome, deployed_addresses_sha256)`. These are the full plan's 0024, part of 0025 (no `dependency_usage`) and 0026 |
| tests | integration on a disposable DB: a document larger than 1 MiB round-trips by hash, a tampered chunk is refused, and eviction refuses a cited chunk; recall returns the stored profile in a **new process and a new DB session**; a stored item with a tampered body is refused and re-derived; the USX profile is derived, then compiles all 20 in-scope files in the sandbox with the recorded flags; the rollback fingerprint equals the pre-draft catalog; `npm run verify` and the existing tests are unchanged |
| model and tokens | Opus 5.5, **200–350k** |
| gate | **G1**: the tests pass on a disposable DB, and the owner sees the draft SQL. Approving G1 means the draft may be applied to disposable DBs. **It is not a promotion** |

### S2: human-assisted USX deployment recipe

| | |
|---|---|
| reused | the sandbox (`deploy/tools/sandbox.sh`, `apps/api/src/engine/tools/tool-host/`, `run-tool.ts`); the generated `foundry.toml` restrictions (CONFIRMED, `docs/architecture/c4-tools-image.md` "Foundry specifics"); the stage-4 raw-output recording; the USX snapshot and dependency manifest of `usx-investigation-1` (`dependencies.json`); S1 storage |
| new | the human-assisted recipe deriver for USX (§2); a recipe questionnaire for the owner and coordinator; a generated `RecipeDeploy.t.sol` that executes the recipe and checks each contract's deployment (§2.4); and the **automatic recipe deriver** for packaged protocols (prereg §2.5): code only, from `script/Deploy.sol` and `facts.json`, zero evaluator or LLM input, failure recorded as an outcome; proven on EX01 and used for the D set and the sealed sets |
| migrations | none beyond S1 |
| tests | the recipe validates in the sandbox (prereg §3.4 definition) for at least 12 of the 15 contracts; the validation replays deterministically, giving the same deployed-address set hash twice; a recipe with one wrong initializer argument fails its smoke check (a negative control); no network attempt succeeds, checked by the sandbox's existing no-network evidence |
| model and tokens | Opus 5.5, **250–450k** (including at most two rounds of questions to the owner and the automatic deriver) |
| gate | **G-D4**: before the first execution of any USX script in the sandbox, the owner approves running a target's own Solidity scripts inside the no-network sandbox (decision D4 of the full plan, limited to USX and the sealed sets). **G2**: the USX deployment result is reported (contracts deployed / 15, with every human-supplied value listed) |

### S3: Foundry invariant engine v0, multi-contract

Built in two jobs, S3a then S3b, preceded by a **mandatory** template review.

| | |
|---|---|
| reused | the oracle and template registration discipline (`apps/api/src/engine/reproduction/registry.ts`, CONFIRMED); `template-author.ts`, `run-template.ts`, `derive.ts`; `bounded-compute.ts`; `state-roles.ts`; the APEX `ShadowCandidate` output (read only) |
| before S3a (mandatory, M9) | an **independent template review**: a fresh session with no development role (Fable 5.2 if the owner agrees, otherwise a fresh Opus 5.5 session) reviews the statements of §3.1, the template → class table and the generator-qualification rule, including the review's M9 points (R1 and renounce, D2 and namespaced storage, B3 and in-flight messages, X2 and fees, G1 and contract-held, burned and fee balances, K4). Its findings are applied by dated amendment before construction (prereg §6). Gate **G-TR** |
| new, S3a | the invariant registry with the reviewed **v1 templates**; the **D set**, widened: ≥ 4 small multi-contract protocols covering all six categories, with ≥ 1 cross-contract and ≥ 1 `cross_code` dev seed, their twins, ≥ 1 wholly safe protocol with its dummy, and the C-QUAL mutants, all packaged by the packaging contract with facts files (open, never counted); a handler generator from the compiler ABI plus the **derived** recipe's actors and honest operations, with test doubles reachable only through their enumerated operations |
| new, S3b | the campaign runner (budgets in runs and depth, §3.3; deterministic targeted-campaign priority order); the controls C-INIT, C-HONEST (attacker calls removed), C-QUAL (template or generator), C-DET (normalised hashes) and **C-ALLOW** (the cheatcode and test-double allowlist, prereg §2.6); the shrinker; the minimal reproduction emitter; the tier-2 candidate record. **C-TWIN is not in the engine**: only the evaluator harness (S4) runs it |
| draft tables (outline) | as before: `oracle_registrations`, `invariant_registrations`, `fuzz_campaigns (… seed, runs, depth, outcome, raw_output_sha256)`, `hypothesis_derivations`; identities `foundry-invariant@0` and `vs-evaluator@0` |
| tests | every template qualified on its C-QUAL mutant and its unmutated fixture; every non-template generator qualified on the D set (fires on ≥ 1 D seed mutant, holds on every D control); D-set seeds found; D-set controls clean; repros deterministic; a cross-contract D seed found whose sequence satisfies prereg M2; a repro using `vm.store` or a direct test-double setter is refused by C-ALLOW; a source with a `forge-config:` annotation is refused; a wall kill is recorded as `wall_killed` after one restart |
| model and tokens | template review: **60–120k**. S3a: Opus 5.5, **300–500k**. S3b: Opus 5.5, **250–450k**. Optional review of the oracle and controls before anything sealed: Fable 5.2, 60–120k (ask first; outside the planned total) |
| gate | **G-TR** before S3a. **G3**: the templates' and tables' sha256 committed; the qualification table all green; zero mechanical candidates on the D-set controls (a candidate invokes the stop rule, §7) |

### S4: minimum integration with the existing engines

| | |
|---|---|
| reused | the research store and API (`research-state.ts`, `research-api.ts`, `research-port.ts`); lead keys, scheme 2 (`apps/api/src/analysis/solidity/lead-identity.ts`: `leadKey`, `identifyLead`, `relationToInvestigation`); evidence spans; the existing stage order in `scripts/local-research-demo.ts` (`--slither-scan --apex-shadow --dependencies --reproduce --weirdness`); `computeChallenge` (the parser validators); `runTemplateReproduction`; the 0016 self-evaluation trigger |
| new | (a) **hypothesis → invariant/test candidate**: a frozen mapping table (§4.1); (b) **violation → hypothesis**: the invariant engine writes a tier-1 hypothesis with a lead key and spans; (c) the **linker**, which writes `localises` / `explains` derivations (§4.2); (d) the **ablation arms** and the combined-intelligence scorer (§5), as a deterministic script frozen with the development commit; (e) **E-ALLOW** in the evaluator harness (prereg §2.6, Appendix A: E0 inputs, E1 fixed argv, E2 generated `foundry.toml`, E3 static AST scan, E4 decisive trace check, E5 record) and the **AT-ENF** fixtures (Appendix A.5) |
| migrations | none beyond S3 (`hypothesis_derivations`) |
| tests | on the D set: a Slither hypothesis becomes a targeted campaign, which leads to a replayed violation with a `targeted_by` row; a violation becomes a hypothesis, and the structural/Slither hypotheses on the same function are linked by `localises`; no engine evaluates its own output (the trigger refuses it); the scorer's output on a hand-made fixture of records equals its hand-computed sets; **AT-ENF passes completely** (every must-reject fixture rejected with its rule id, every must-accept fixture accepted, T0 holds), as a build step before any D-set evaluation |
| model and tokens | Opus 5.5, **260–470k** (of which E-ALLOW and AT-ENF **60–120k**) |
| gate | **G-ENF** (precondition): AT-ENF passes and its result sha256 is recorded; without it no evaluation of any kind runs. **G4** (includes A2-D, the formal D-set control gate under E-ALLOW; G3's D-set check uses the engine's C-ALLOW): the 7-step travel of a hypothesis (full plan §5.2, without the Claude step) runs end to end on the D set, with every record present |

### S5: USX supervised run and the development freeze

| | |
|---|---|
| reused | everything above; the `usx-investigation-1` records (for comparison) |
| new | one supervised USX run: recipe, campaigns with every template that applies, exchange enabled, and all outcomes recorded (`violated`, `held(runs, depth)`, `not_applicable`, `deployment_failed`, `harness_failed`, `budget_exhausted`). Any USX violation is a tier-1 hypothesis for **human** review. It is never a pass criterion, never a submission and never shared outward. Then the **freeze**: the development commit **F** is recorded in `FREEZE.json` (prereg §4.0) with the template, registry, table and scorer hashes, the arms' data-source list, the acquisition-limit comparison, the EX01 proof (arms B and C run on it), and the canary grep and session audit (§13.3) |
| migrations | none |
| tests | the USX report: contracts deployed / 15 (threshold at least 12, prereg §3.4); in-scope files executed / 20 (baseline 0/20); the invariants and their outcomes; the noise as judged by a human |
| model and tokens | Opus 5.5, **100–200k** |
| gate | **G5**: the owner sees the USX report and the frozen commit F. If USX reaches fewer than 12 of 15, the owner decides whether the sealed evaluation proceeds; a USX failure does not stop it automatically, since the sealed sets carry their own deployment scripts |

The supervised USX run of S5 is **run 1** of the exact-key reuse check. The check itself (S5L) runs at the frozen commit F, after G5.

### S5L: exact-key reuse check, a second fresh USX investigation (§5.1; prereg §3.8)

| | |
|---|---|
| reused | run 1's database (a disposable database `DB-L`, kept only until the check ends); the S1 exact-key recall; lead keys and the existing evaluation records |
| new | nothing in the engine. Two runs and a measurement: **run 2** is a new run, in a new process, with a new DB session on `DB-L`, a new agent session carrying no context from run 1, and recall on. **Run 2c** is the control: the same, but on a fresh database and with recall disabled |
| migrations | none |
| tests | the thresholds of prereg §3.8 (savings against run 2c only), computed from the records by the scorer at F |
| model and tokens | Opus 5.5, **80–150k** for both runs and the report. The run-2 agent's tokens are themselves a measured quantity, so the run-2 agent is a separate, fresh session |
| gate | **G5L**: the result is reported to the owner as "exact-key reuse verified" or not; it is never reported as learning. A failure does not stop the sealed evaluation; acceptance criterion 4 is then failed |

### S6: independent evaluation on S1, controlled by the evaluator

| | |
|---|---|
| who | in the isolated environment (§13): a **fresh evaluator session**, a separate **judge session** and, only if any false-positive candidate exists, a separate **adjudicator session**, all without a development role or outbound tools. The owner gives the S1 key **directly** to the evaluator |
| procedure | prereg §4.2: verify; decrypt; **re-validate every reference exploit** with the committed validator and apply the frozen exclusion rule; re-blind the ids; run arms B, E_e, X, C and then the placebo P on every instance in isolation; blind judgement of every candidate (one re-blinded packet at a time); then C-TWIN by the harness; adjudication; open the key and score strictly; hand-check (removal only); write the results; destroy the plaintext |
| what goes back | only aggregates, through the owner. Per-case details stay encrypted to the owner |
| model and tokens | Opus 5.5, **110–240k** in total (per-arm breakdown in §6); campaign compute is machine time, not tokens |
| gate | **G6**: the owner applies rows 1–5 of the decision table (prereg §3.10). S2 is decrypted only at row 5 |

### S7: final independent evaluation on S2 (used once)

| | |
|---|---|
| who | new evaluator, judge and adjudicator sessions in the isolated environment; the only decryption of S2 |
| procedure | the same, on S2, with F unchanged, only if G6 reached row 5 |
| model and tokens | Opus 5.5, **120–250k** |
| gate | **G7**: the verdict by rows 6–12 of the decision table. It approves nothing beyond the slice (§9) |

---

## 2. USX deployment

### 2.1 What must deploy (CONFIRMED list; deployment is the goal)

USX has 20 in-scope files (`docs/research-runs/usx-scope-evidence.md`), of which 5 are interfaces. The 15 deployable contracts, as
listed in `apex-shadow.json`, are:

| group | contracts | expected deployment shape (ASSUMPTION until the scripts are read in S2) |
|---|---|---|
| core tokens | `USX`, `StakedUSX`, `BridgedToken` | upgradeable implementations behind proxies (each implementation calls `_disableInitializers`, CONFIRMED by the abstention reasons), each initialised; StakedUSX is ERC4626-style over USX (ASSUMPTION) |
| treasury | `TreasuryDiamond`, `AssetManagerAllocatorFacet`, `RewardDistributorFacet`, `TreasuryStorage` | the diamond with the two facets cut in; the facets use `_getStorage()` (CONFIRMED). TreasuryStorage has no state-changing entry points (CONFIRMED) and may be abstract (MISSING) |
| asset management | `AssetManager`, `MockAssetManager` | AssetManager is upgradeable (`_disableInitializers`, CONFIRMED); MockAssetManager is the repository's own mock |
| relaying | `ERC20Relayer` | grants roles in its constructor or initializer (`_grantRole`, CONFIRMED) |
| OFT | `USXOFTAdaptor`, `StakedUSXOFTAdaptor`, `BridgedTokenOFTAdapter`, `USXOFT`, `StakedUSXOFT` | adapters on a "home" chain and OFTs on a "remote" chain, joined by **two local LayerZero mock endpoints** with peers set (ASSUMPTION) |

**Test doubles** (not counted in the 15): a mock USDC (ERC20); LayerZero mock endpoints (ASSUMPTION: the pinned
`layerzero-labs/devtools@8b1a9948` contains a usable endpoint mock, MISSING); the repository's own `test/mocks/MockUSXInfra.sol` and any
bridge or gateway mock it provides. These doubles are taken from the target's own dependencies and tests wherever possible. Where one
is written by us, it is labelled `test_double/authored` in the recipe.

**Counting rule.** A contract counts only if it has bytecode at **its own** address (prereg §3.4). If TreasuryStorage is abstract, the
most that can deploy is 14 of 15. The threshold of at least 12 is unchanged; the denominator is **not** adjusted after the fact.

### 2.2 How the human-assisted recipe is captured (PROPOSED)

1. **Read, not run.** The S2 agent reads USX's own deployment sources as text from the sealed snapshot:
   `script/DeployHelper.s.sol`, `script/DeployScroll.s.sol`, `script/DeployPrivateGateway.s.sol`, `script/RunDeployment.s.sol` and
   `test/LocalDeployTestSetup.sol` (CONFIRMED to exist, `usx-investigation-1/dossier.json`). It drafts the recipe: contracts and
   constructor arguments, proxies and initializer calldata, the diamond cut and selector table, role grants, wiring calls, actors and
   doubles. **Every element carries provenance**: `derived_from_scripts` (with file and line), `human_supplied` (who, when and the
   quoted answer), or `synthetic_test_value` (for example a deterministic local address standing in for a governance multisig; never a
   real key or address of a live deployment's owner).
2. **One questionnaire.** Whatever the scripts leave open is gathered into a single list (§11 has the expected items). The coordinator
   relays it to the owner, and the answers are recorded verbatim in the recipe's provenance. There are at most two rounds. A question
   left unanswered becomes a `synthetic_test_value`, flagged as such in every report.
3. **Prefer the target's own local setup.** If `test/LocalDeployTestSetup.sol` deploys the system locally, the recipe harness calls it
   and records what it deployed (`derived_from_scripts`). Only the gaps are hand-filled.
4. **Validation.** The generated `RecipeDeploy.t.sol` executes the recipe in the sandbox and records the following, then stores them in
   `deployment_recipe_validations` (S1):
   - each address and its `extcodehash`;
   - the initializer state;
   - the role grants (`hasRole`);
   - the diamond's selector → facet table;
   - the OFT peers;
   - the per-contract smoke checks (prereg §3.4).
5. **Status.** The recipe becomes `validated` only through that recorded run. Human corrections create a new version with
   `supersedes_id`, and nothing is overwritten.

**What the owner or coordinator must supply.** The answers to the questionnaire (§11 items 1–7), and the G-D4 approval.

### 2.3 USX's scripts run only inside the existing sandbox (PROPOSED; the sandbox controls are CONFIRMED)

The sandbox's controls are CONFIRMED in `deploy/tools/sandbox.sh` and `docs/architecture/c4-tools-image.md` "Isolation and limits":

| sandbox control | effect on USX scripts |
|---|---|
| a fresh network namespace with only a loopback interface, which is down (connects fail with ENETUNREACH; DNS fails) | no RPC, no fork, no Etherscan, no package fetch; `--rpc-url`, `--fork-url` and `--broadcast` are never passed. A script that needs a chain fails, and its failure is recorded |
| `env -i` with only PATH, HOME and LANG; nothing from the host's environment | **no credentials exist inside.** A script that reads `vm.envUint("PRIVATE_KEY")` or similar gets nothing. The recipe harness sets **non-secret, recorded, synthetic** values with `vm.setEnv` inside the test process (ASSUMPTION: available in forge 1.5.1; checked at the start of S2). Real keys are never used |
| generated `foundry.toml`: `ffi = false`, `fs_permissions = []`, `offline = true`, explicit solc, output in `/agentsmith-work` | no shell-out, no file reads; any config JSON a script reads is inlined into the recipe as reviewed literals. Widening `fs_permissions` is **not** proposed |
| snapshot mounted read-only and `noexec`; a fresh tmpfs root and a fresh uid for each run; no capabilities; `no_new_privs` | the target cannot modify its own sources or keep state between runs |
| memory 4 GiB and pids 256 (cgroup), `RLIMIT_CPU` 1,200 s, disk 2 GiB tmpfs, `RLIMIT_FSIZE` 1 GiB, 1,024 open files, wall-time group kill | the recipe validation runs well inside the defaults. Campaigns may need a CPU-seconds limit above 1,200 s: that is a per-run parameter of `sandbox.sh` (`<cpu-seconds>`), chosen within the prereg's campaign budget, never removed |
| non-Solidity tooling | USX's TypeScript and npm tooling (`viem`, `axios`, …; CONFIRMED unfetched, `usx-investigation-1` §1) is **never executed**. Anything it would compute is read as text and entered as a recipe literal |

### 2.4 "Deployed" (definition, from prereg §3.4)

A contract counts as **deployed and initialised** only when all four hold in one recorded validation run:
1. it has bytecode at its address (`extcodesize > 0`, `extcodehash` recorded);
2. its initializer (or constructor) ran with the recipe's arguments, and a second initializer call reverts;
3. the roles are set as the recipe states, each checked by a getter;
4. its preregistered **smoke check** holds after one honest call sequence.

---

## 3. Invariant engine v0

### 3.1 Invariant sources (PROPOSED; subject to the mandatory template review at G-TR)

All invariants enter one registry, are hashed and registered before the campaign that uses them, and carry their source. An invariant
is a **hypothesis about intended behaviour** until a violation passes the tier-2 procedure.

**(a) Templates per protocol type, v1 (corrected for review M9).** Frozen at G3. Each statement reads only EVM-observable state
(getters, balances, logs and handler ghost ledgers), never a parser fact. Recipe-dependent parts use **only** the derived recipe and the
facts file (prereg §2.5).

| type | template keys and statements |
|---|---|
| ERC4626 vault | `V1` `totalAssets()` ≥ `convertToAssets(totalSupply())` − ε (ε preregistered rounding); `V2` previews equal executed results within their documented rounding direction; `V3` no single transaction moves the share price by more than a preregistered bound unless the call is an honest operation of kind `report_gain`, `report_loss` or `fund_rewards` in the facts file; `V4` a depositor who deposits and immediately redeems gets back at most the deposit |
| staking / rewards | `K1` cumulative rewards paid ≤ cumulative rewards funded (ghost ledger of `fund_rewards` operations); `K2` Σ pending rewards ≤ the reward-token balance held by the rewards account; `K3` total staked equals the staking-token balance attributed to stakers (ghost ledger). **K4 is withdrawn from v1**: a single time-weighted formula does not fit the different reward models |
| diamond treasury | `D1` every registered selector maps to exactly one facet, and the table changes only through an authorised cut; `D2` a call routed to one facet changes no slot inside another facet's storage namespace, where namespaces are the ERC-7201 or diamond-storage roots that code at F derives from the compiled storage layout and the position constants; where no namespace is derivable, D2 is `not_applicable`; `D3` the treasury's book balance equals assets held plus amounts recorded as allocated; `D4` only the governance role moves treasury assets out |
| OFT / bridge | `B1` Σ minted on the remote chain ≤ Σ locked or burned on the home chain, after every delivery; `B2` no mint without a delivered message from a configured peer; `B3` home circulating supply + remote supply + **in-flight** amounts (sent, not yet delivered, from the endpoint ghost ledger) − fees observed at fee recipients = the initial supply; `B4` only the owner or delegate changes peers or endpoint configuration |
| roles and initialisation | `R1` a role's membership changes only through a call by that role's admin, **or by a member renouncing its own role**; `R2` every initializer runs once; an implementation behind a proxy cannot be initialised directly; `R3` no unprivileged actor makes a privileged-state-changing call succeed (privileged setters from the role table); `R4` upgrades only through the authorised role |
| generic accounting | `G1` for each protocol token, Σ balances over **every holder seen in `Transfer` logs** (contract accounts and fee recipients included; `address(0)` excluded, so burns reduce both sides) = `totalSupply()`; `G2` no unprivileged actor ends with more value than deposited plus recorded entitlement (ghost ledger); `G3` no value is created by honest calls alone |
| cross-contract | `X1` relations that code at F derives between contracts (shared-model aggregate/ledger pairs spanning two accounts, and the facts file's token flows); **no human-written relations on sealed sets** (USX may have them; USX never counts); `X2` a value-moving call between two protocol accounts leaves their books consistent: A's decrease equals B's increase **plus amounts credited to fee recipients or third parties in the same call** |

**(b) Derived from the shared model.** For each `aggregate`/`ledger` pair of `state-roles.ts`, `aggregate == Σ ledger[a]` over the
handler actors, with **every holder seen** included as in G1. Source `shared_model`.

**(c) From the other engines.** The frozen mapping table of §4.1 (source `hypothesis`) and APEX `ShadowCandidate` relations (source
`apex`, measurement-only on the APEX side).

**C-QUAL for non-template invariants (M9).** A non-template invariant reaches tier 2 only if its **generator** (shared-model
conservation, W2 relation, APEX relation) was qualified at G3 on the D set: it fired on ≥ 1 D-set seed mutant and held on every D-set
control. An unqualified generator's violations stay tier 1.

### 3.2 Multi-contract world (PROPOSED; this is central)

- **Deployment.** From the validated recipe derived by code (sealed sets, D set, EX01) or the human-assisted recipe (USX only): all
  protocol accounts, both mock chains for OFT, and the actors of prereg §2.6.
- **Targets.** Every protocol account is a campaign target; handlers wrap each external function with bounded inputs; one handler per
  actor. Honest actors and privileged actors call only facts-file honest operations; the attacker calls anything; test doubles are
  reached only through their enumerated operations.
- **Cross-contract calls** happen through the protocol's own code and interleaved sequences; a cross-chain handler delivers pending
  mock-endpoint messages, so delivery order is fuzzed.
- **Targeted campaigns** weight the hypothesis's function and its callers but keep every account callable.
- **Ghost ledgers** record deposits, entitlements, funded rewards, messages sent, delivered and in flight, and fee credits.

### 3.3 Campaign budgets (in runs and depth only; M10)

| campaign | settings (the budget) | wall cap (a safety margin only) |
|---|---|---|
| **broad**, per instance and execution arm | all applicable templates and qualified derived invariants; `runs = 512`, `depth = 128`, `fail_on_revert = false`; seeds 1, 2, 3 | 60 min per campaign |
| **targeted**, one per hypothesis-derived candidate | `runs = 256`, `depth = 64`, seed 1; **at most 16 per instance per arm**, taken in a deterministic priority order: APEX, Slither, Weirdness, structural, then by lead key | 30 min |
| **placebo** (arm P) | exactly `k_C(p)` extra campaigns at the targeted settings (prereg §3.5) | 30 min |
| **shrink and minimise** | forge shrinking with `shrink_run_limit = 5000`, then removal of one call at a time to a fixpoint | 30 min |

- **No wall-clock budget.** Results depend only on runs, depth and seeds. A wall cap is a safety margin: a killed campaign is restarted
  once in a fresh sandbox with the same seed; a second kill is the outcome `wall_killed` (no violation recorded), counted and reported
  per arm. If more than 5% of an arm's campaigns on a set are `wall_killed`, the set's report carries the flag `compute_limited`. No gate
  changes.
- **Arithmetic (ASSUMPTION: about 1,000 calls per second per campaign; measured on the D set in S3).** Broad: 3 × 512 × 128 ≈ 197k
  calls ≈ 3.3 min per instance and arm. Targeted: ≤ 16 × 256 × 64 ≈ 262k calls ≈ 4.4 min. So per instance: X ≈ 3.3 min, C ≈ 7.7
  min, P ≈ 7.7 min, plus shrink, C-DET and C-TWIN replays. With the code-reading arms (B and four E_e, assumed 2–5 min each per
  instance, so 8–20 min for the four E_e together), one S2 evaluation (≥ 28 instances) is about **15–24 machine hours** on 2 CPUs and
  4 GiB, and S1 (≥ 24 instances) about **13–21 hours** (§6; revision 3 corrects the E_e upper bound, which revision 2 understated). This is machine time, not tokens. If the D set shows lower throughput, wall time grows; runs and depth may be lowered
  only before G3 by dated amendment.
- **Evaluator crash rule:** prereg §4.2 step 5.
- The sandbox `RLIMIT_CPU` for a campaign is its wall cap × 2 CPUs. A held invariant is `held(runs, depth, seed)`, never "safe".

### 3.4 Oracle, controls and the path to a tier-2 candidate

**Oracle.** The registered invariant's assertion on EVM-observable state after each call; key, version and `predicate_sha256` recorded.

**Controls run by the engine** (all must pass for a mechanical candidate, prereg §3.1 items 1–4):

| control | rule | if it fails |
|---|---|---|
| C-INIT | the invariant holds right after deployment | `harness_failed`; never a finding |
| C-QUAL | the template is qualified, or the generator is (§3.1) | stays tier 1 |
| C-HONEST | campaign: honest actors only; repro: the control test with **every attacker call removed** holds | `honest_violation`, human review; not tier 2 |
| C-DET | two fresh sandboxes, identical **normalised** output hashes (prereg §3.1 item 4) | not tier 2 |
| C-ALLOW | the repro uses only allowlisted cheatcodes and enumerated test-double operations (prereg §2.6); an early filter only: the **decisive** check is the evaluator's E-ALLOW, applied identically to every arm (prereg Appendix A) | `allowlist_violation`; not a candidate |

**Run only by the evaluator harness, never by an engine:** the blind judgement (item 5), then **C-TWIN** (item 6) against the partner
from `pairs.json`. Engines never receive pairings. A C-TWIN failure is a **false positive** (prereg §3.6).

**From violation to candidate:** violation → shrink and 1-minimise → emit `Repro_<invariant>_<n>.t.sol` and its control → C-INIT,
C-QUAL, C-HONEST, C-DET, C-ALLOW → record a tier-1 hypothesis with execution evidence, status **mechanical candidate**, with every hash
of prereg §5. It becomes tier 2 only through the evaluator's procedure (prereg §4.2); the self-evaluation trigger (0016, CONFIRMED)
refuses an engine evaluating itself.

Tier 3 stays owner-only and does not arise in the slice.

---

## 4. Integration with the existing engines (PROPOSED)

The existing engines keep their roles and their code at their current behaviour. APEX stays in shadow mode, and no APEX change (A1–A5
of the full plan) is in this slice. Everything travels through the research store (`ResearchStore` writes under a step lease), lead
keys (scheme 2) and hash-verified evidence spans. There is no separate scanner, store or identity.

### 4.1 Other engines' hypotheses → invariant or test candidates (the frozen mapping table)

| producer and class (examples) | becomes |
|---|---|
| Slither `reentrancy-*` on function F | targeted campaign with `G2` and `X2` on F's contract and its callees; a reentrant-receiver actor handler |
| Slither `arbitrary-send-erc20`, `unchecked-transfer`, `incorrect-equality` on F | targeted `G1`/`G2`/`X2` on F; for `incorrect-equality`, also the matching type template on the contract's type |
| Slither or structural access-control classes (`unprotected-*`, `suicidal`, missing modifier) on F | targeted `R3` (and `R4` for upgrade functions) with the attacker handler favouring F |
| structural or Slither initializer classes | `R2` targeted on that contract and its proxy |
| Weirdness W1 (guard gap on F versus its peers) | `R3` targeted on F, plus a stage-4 template reproduction where a template class fits (as today) |
| Weirdness W2 (co-write gap: F writes a without b) | a relation invariant `rel(a, b)` taken from the co-writers' consistent behaviour, registered with source `hypothesis` |
| Weirdness W3 (bound gap) | targeted `G1`/`V1`/`K2` on the arithmetic's variable |
| APEX `ShadowCandidate` (one-way / relation) | registered directly as an invariant (source `apex`); APEX counterexample sequences are added as the campaign's first sequences |
| any class without a mapping | no candidate; the reason `no_mapping` is recorded, so it is never silently dropped |

The table is part of the frozen development commit F. Adding a row after G3 is an amendment.

### 4.2 Violations → hypotheses that the other engines can examine

- **The violation as a hypothesis.** The invariant engine writes each violation (tier-2 candidate or not) as a hypothesis with:
  - generator `foundry-invariant@0`;
  - class `invariant/<template-key>`;
  - a lead key, scheme 2, anchored at the **breaking call's function**: the call after which the invariant first fails in the minimal
    sequence. Its mechanism tokens are the invariant key and the sorted set of contracts whose state the sequence changed;
  - primary evidence: a span of the breaking function;
  - supporting spans: the other functions of the sequence;
  - blobs: the repro, the control and the raw output.
- **"Examine" is honest about what each engine can do without changing its role.** The static engines do not take new inputs, so they
  examine through the following:
  - **Linker (new, deterministic).** For each violation hypothesis, the existing hypotheses from structural, Slither and Weirdness on
    any function in the minimal sequence are linked:
    - `localises` when they share the contract and function;
    - `explains` when, in addition, their mechanism tokens overlap the breaking call's mechanism lines. This is the same
      `same_function` / `same_statement` relation Weirdness already uses (CONFIRMED, `weirdness/PREREGISTRATION.md` "Pipeline
      integration").
  - **Parser validators.** `computeChallenge` challenges the violation hypothesis where a validator exists for its mapped class. This is
    corroboration only, because the validators share the parser substrate.
  - **Template reproduction.** `runTemplateReproduction` runs on violation hypotheses whose class fits a preregistered template. It
    shares forge and solc, so it too is corroboration only, and the shared substrate is disclosed.
  - **APEX shadow.** It is unchanged. Its record is read as it is, and nothing is sent to it.
- **One investigation.** A violation and a static hypothesis on the same function form one investigation through `identifyLead` and
  the investigation view (CONFIRMED, `lead-identity.ts`). Their keys differ (the class is in the key), so nothing is merged; they are
  linked.

### 4.3 Stage order of a combined run

The order is acquisition → structural → Slither → APEX shadow → Weirdness → template reproduction (as in `usx-investigation-1`), then
the following new stages:
1. **recipe validation**;
2. **invariant registration**: templates, shared-model-derived invariants, and the hypothesis-derived invariants from §4.1;
3. **campaigns**;
4. **tier-2 candidate procedure**;
5. **linker and challenges**: §4.2 on each violation hypothesis.

There is exactly one exchange round in each direction (PROPOSED: this bounds cost and keeps the ablation clean).

---

## 5. The combined-intelligence measurement (owner requirement)

The exact definitions, including the matching rule, are in prereg §3. This section names the sets and how they are produced.

**Arms** (each run on every instance of the sealed set, in isolation, by the evaluator, from the frozen commits; prereg §3.5):

| arm | engines | commit |
|---|---|---|
| `B` baseline | structural + Slither + APEX shadow + Weirdness + stage-4 template reproduction on their leads, as at the baseline | `88031fc` |
| `E_e`, solo, for e ∈ {structural, slither, apex, weirdness} | engine e alone, plus stage-4 template reproduction on e's leads | F |
| `X`, execution alone | invariant engine with templates and qualified shared-model invariants only; **no** hypothesis-derived invariants; linker off | F |
| `C`, combined | every engine, with both exchange directions of §4 | F |
| `P`, placebo (budget-matched) | arm X plus, on each instance, as many extra campaigns as arm C ran targeted campaigns there, with the same runs and depth, aimed at randomly drawn functions (deterministic PRNG); run after C | F |

**Units.** The unit is a **seed**. The unit for false positives is a deduplicated **mechanical candidate** (prereg §3.6).
Hypotheses are identified by lead key (scheme 2); links are `hypothesis_derivations` rows.

**The recorded sets** (per sealed set, per category, and cross-contract versus not; all matches strict):

| set | definition |
|---|---|
| `L_e` | seeds for which arm `E_e` produced a tier-1 hypothesis that **localises** the seed (prereg §3.3, rule L) |
| `T_e`, `T_X`, `T_C`, `T_P`, `T_B` | seeds strictly matched at tier 2 in the arm |
| `NP_B` | seeds the baseline did **not even point at** (prereg §3.3) |
| **`Δ`, the combination effect** | `T_C \ (T_X ∪ T_P ∪ ⋃_e T_e)`: seeds that no single arm and not the placebo matched |
| `Δ_confirm` ⊆ Δ | the matching record has a `targeted_by` or `replays` chain to engine e's hypothesis |
| `Δ_localise` ⊆ Δ | arm X's record for the seed was **partial**, and arm C's strict match comes through a `localises` or `explains` link from engine e |
| `Δ_unattributed` = Δ \ (Δ_confirm ∪ Δ_localise) | not credited; each case explained |
| `Lost` = (T_X ∪ ⋃_e T_e) \ T_C | interference; reported, investigated if non-empty |

A3 requires `|Δ_confirm ∪ Δ_localise|` ≥ 2 **pooled** over S1 and S2 (prereg §3.9).

The scorer prints every set with its counts and seed ids (the ids go to the owner only), per category, together with the lead keys and
derivation rows behind each element.

### 5.1 The exact-key reuse check (owner requirement; exact thresholds in prereg §3.8)

**What it shows.** That what one investigation stored is recovered by exact key and reused correctly by the next one: cache
correctness, **not** learning, and not learning from retrieval. Savings are compared against the recall-off run 2c only. The check uses only the
approved minimal memory (chunked storage, the compile profile and the deployment recipe) and what the hypothesis and evidence exchange
already records (hypotheses with lead keys, evaluations, campaign outcomes).

| | run 1 (S5) | run 2 (S5L) | run 2c (control) |
|---|---|---|---|
| database | `DB-L`, fresh | `DB-L`, a **new** DB session | a fresh database |
| process and agent | the S5 process and agent | a **new** process and a **new** agent session with no context from run 1 | new |
| recall | there is nothing to recall | on | **off** |
| what it must do | derive the profile, build the recipe with human answers, run the campaigns, record everything | find the stored profile and recipe by exact key, re-verify their hashes, reuse them, and show the prior records on every lead key | re-derive everything; this shows that the savings in run 2 are caused by the memory |

**Measured, per run.**
- **Reused versus re-derived items.** For the compile profile, the recipe, and each recipe element supplied by a human, from the
  `recalled_from` ids.
- **Human input avoided.** Questionnaire items asked in run 2, against run 1.
- **Agent tokens and wall time.** For the setup phase (profile plus recipe, up to a validated deployment) and for the whole run.
- **Prior results carried forward per lead key.** For every lead key of run 2 that equals a run-1 key, whether its run-1 evaluations
  (validators, template reproduction, campaign outcomes) are shown as carried history. None may be shown as having no history.

**Not tested in this slice (stated plainly).** These remain unapproved milestones:
- lessons across **different** protocols;
- recall by commit lineage, and the handling of stale items;
- recall for related or forked protocols;
- learned or memory-driven prioritisation and scheduling;
- skipping a failed experiment that would be repeated;
- **human** triage verdicts carried forward (there is no triage table; only engine and evaluator records are carried);
- programme knowledge and known issues;
- memory changing which hypotheses are generated.

USX also has a single pinned commit, so carrying memory across a code change is not tested either.

---

## 6. Costs (planning estimate; revision 4; not permission to spend)

**Owner decision COST-4 (revision 4; prereg §9.1).** **4.94M agent tokens is the maximum planning ceiling** (it replaces the 4.60M
ceiling and decision B11). Per-step ceilings stay enforced; any projected overrun stops work and is reported; no new paid AI services;
the **$25/month AI API budget is preserved** (the slice plans $0 of API spend); **VM infrastructure is capped separately at $30**, and
the owner approves **before** any spend or purchase.

### 6.1 Tokens by step (agent tokens; ranges)

| step | activity | model | agent tokens |
|---|---|---|---|
| S0 | preregistration, freeze, author kit, validator, packaging contract, EX01 | Opus 5.5 | 100–180k |
| S0 | isolation set-up, verification and audits under Option B (breakdown in §6.2) | Opus 5.5 | 117–256k |
| S0 | **authoring S1** (≥ 24 instances; ≤ 3 sessions, on VM-A) | Opus 5.5 | 350–550k |
| S0 | **authoring S2** (≥ 28 instances; ≤ 3 sessions, on VM-A) | Opus 5.5 | 400–650k |
| S0 | **validation** at sealing, both sets (validator runs and fix loops) | Opus 5.5 | 60–120k |
| S3a | **mandatory template review** | Fable 5.2 (ask) or fresh Opus 5.5 | 60–120k |
| S1 | build: memory core | Opus 5.5 | 200–350k |
| S2 | build: USX recipe (human-assisted) and the automatic recipe deriver | Opus 5.5 | 250–450k |
| S3a | build: registry, templates, widened D set | Opus 5.5 | 300–500k |
| S3b | build: campaigns, controls (C-ALLOW), repro | Opus 5.5 | 250–450k |
| S4 | build: integration, scorer, evaluator harness (re-blinding, C-TWIN, placebo, data-source check), **E-ALLOW with AT-ENF** (60–120k of it) and the **K10 exercise measurement** (EX1–EX6, ES1–ES3; absorbed in the range, ASSUMPTION) | Opus 5.5 | 260–470k |
| S5 | **USX run** and freeze | Opus 5.5 | 100–200k |
| S5L | **exact-key reuse check** (runs 2 and 2c) | Opus 5.5 | 80–150k |
| S6 | evaluation of S1 (on VM-E1; by arm in §6.3) | Opus 5.5 | 110–240k |
| S7 | evaluation of S2 (on VM-E2; by arm in §6.3) | Opus 5.5 | 120–250k |
| | **total** | | **2.76M–4.94M** (upper bound 4.936M) |

Summed by activity: authoring 0.75–1.20M; validation 0.06–0.12M; review 0.06–0.12M; build steps S1–S4 1.26–2.22M; S0 infrastructure
0.10–0.18M; isolation 0.12–0.26M; the USX run 0.10–0.20M; the reuse check 0.08–0.15M; evaluation 0.23–0.49M.

**Headroom.** At the upper bounds the plan sits **4k tokens under the 4.94M ceiling**. The optional Fable reviews (re-review of revision
2, 60–120k; oracle and controls review, 60–120k) therefore fit **only** if the owner lowers other ceilings by the same amount; they
are not in the total and each needs its own yes.

**Revision documents.** The preregistration revisions 1–4 are drafted against the first S0 row (100–180k). Their measured token use is
held by the coordinator (MISSING here); if that row's 180k is reached, the per-step rule below applies.

### 6.2 Isolation tokens under Option B (revision 4; replaces revision 3's 113–256k breakdown)

| activity | rounds | per round | total |
|---|---|---|---|
| S0 scripts: attestation (V-I1), on-VM egress filter, firewall rule list (the phone instructions are already written, `ISOLATION-VERIFICATION-PLAN.md` §5) | — | — | 20–40k |
| V-I1 attestation, ≈ 12 isolated sessions | 12 | 2–4k | 24–48k |
| V-I0 canary probe with two listings each, plus V-I2 in the same pass (G-ISO, G-SEAL, before S1, before S2) | 4 | 6–10k | 24–40k |
| V-I6 E1 (one read-only listing call) and recording E2–E6 | 4 | 1–2k | 4–8k |
| AS2 (two `memory_list` calls and recording, per VM) | 3 | 2–4k | 6–12k |
| V-I3 canary grep including the KEY-1 prefix `AGE-SECRET-KEY-` | 3 | 3–6k | 9–18k |
| V-I4 tool-call audit | — | — | 30–90k |
| **total** | | | **117–256k** |

A full canary grep of every development transcript is still **not** included (UNKNOWN; `ISOLATION-OPTIONS.md`).

### 6.3 Tokens by evaluation arm (evaluator, judge and adjudicator sessions on the evaluator VMs)

| part | S6 (S1) | S7 (S2) | machine time, S1 / S2 (ASSUMPTION, §3.3) |
|---|---|---|---|
| verify, decrypt, re-validate, re-blind | 15–30k | 15–30k | 1–2 h / 1–2 h |
| arm B | 10–20k | 10–20k | 1–2 h / 1–2.5 h |
| solo arms E_e (4 together) | 20–36k | 20–40k | 3.2–8 h / 3.7–9.3 h |
| arm X | 10–20k | 12–22k | 1.3 h / 1.5 h |
| arm C | 15–30k | 18–32k | 3–3.5 h / 3.5–4 h |
| arm P (placebo) | 10–20k | 12–22k | 3–3.5 h / 3.5–4 h |
| blind judge session, C-TWIN and the E-ALLOW trace runs | 20–40k | 22–44k | 1 h / 1 h |
| adjudicator session (only if needed) | 0–15k | 0–15k | — |
| scoring (with the K10 exercise report), hand-check, report | 10–29k | 11–25k | — |
| **total** | **110–240k** | **120–250k** | **≈ 13–21 h / 15–24 h** |

### 6.4 Money: by VM, hours and transfer (Option B; the $30 cap is separate from the AI API budget)

| item | elapsed hours (ASSUMPTION) | machine hours | rate | expected | label |
|---|---|---|---|---|---|
| **VM-A** (`g6-standard-2`): set-up, G-ISO checks, authoring S1 and S2, G-SEAL checks | 72–168 h (3–7 days, dominated by the owner's response time) | light (CLI sessions, validator runs) | $0.036/h | **$2.59–$6.05** | price CONFIRMED (coordinator, 2026-11-29) |
| **VM-E1**: P-ISO checks, S1 evaluation | 24–72 h | 13–21 h | $0.036/h | **$0.86–$2.59** | |
| **VM-E2**: P-ISO checks, S2 evaluation | 24–72 h | 15–24 h | $0.036/h | **$0.86–$2.59** | |
| contingency inside the cap: one failed set-up (VM destroyed after a failed check) and one evaluation restart | ≤ 24 h + ≤ 24 h | — | $0.036/h | ≤ $1.73 | ASSUMPTION |
| **transfer** | — | — | — | **$0** | ASSUMPTION: inbound (installs, the key file, the git bundle) is free; outbound (API traffic, tens of MB; one ciphertext push or phone pull, size UNKNOWN, assumed ≤ 1 GB; aggregate results, KB) stays inside the plan's included monthly transfer allowance |
| Cloud Firewall | — | — | — | $0 | ASSUMPTION |
| Backups, images, snapshots, volumes | — | — | — | $0 (all off or none; V-I6 E5) | ASSUMPTION; backups would add about $5/month per VM |
| separate Linode account | — | — | — | $0 to open; a payment card is required | ASSUMPTION |
| **total** | **120–312 h** | **≈ 28–45 h** | | **$4.31–$11.23 expected; ≤ $12.96 with contingency** | |
| **cap** | at most ≈ 833 VM-hours at $0.036/h | | | **$30** | OWNER (COST-4) |

**Money rules.** The owner creates every VM personally and approves each one before creating it (VM, expected cost, total so far,
cap). The coordinator never buys, creates or resizes anything. If a provider spending alert or limit exists it is set at $10 and $30;
otherwise the owner checks the uninvoiced balance at each phone session and destroys every VM if the total approaches $25
(`ISOLATION-VERIFICATION-PLAN.md` §5.1). A projected overrun of the $30 cap stops the work and is reported. VMs are destroyed, never
only powered off. Claude usage on the VMs runs under the owner's existing subscription through the CLI login (no API key; the AI-budget
ledger stays at $0, asserted by the evaluator); its tokens are already counted in §6.1. A2's second Anthropic account has an UNKNOWN
cost and would need its own decision.

**Other money items.**

| item | expected | cap | label |
|---|---|---|---|
| sealed-store repository | $0 | — | ASSUMPTION (existing GitHub plan) |
| AI API | $0 (the ledger is asserted unchanged) | $25/month, $1/day, $0.50/workflow | CONFIRMED (`db/migrations/0002_initial_ai_budget.sql`) |
| new paid AI services | none | not allowed (COST-4) | OWNER |
| Option A2 (second Anthropic account), only if Option B fails | UNKNOWN | needs a separate owner decision | not checked |

### 6.5 Assumptions, limitations and stop rules (K5, COST-4)

- Token figures are planning ranges, not measurements. They assume authoring averages roughly 15–23k tokens per instance (≥ 52
  instances over both sets, at most 3 sequential author sessions per set), that each build step fits its range without a second
  attempt, and that evaluation sessions read aggregates and packets, not whole transcripts.
- They exclude: the optional Fable reviews (0.12–0.24M together); a re-authored S1 after an INCONCLUSIVE row 1 or 4b; any amendment
  loop after G0; a full canary grep of every development transcript (UNKNOWN); repeated set-up attempts if V-I0, AS2, V-I6, AS5 or AS6
  fail; any A2 work.
- Machine hours assume about 1,000 calls per second per campaign (measured only in S3) and 2 vCPU / 4 GB; VM money scales with elapsed
  time, which a phone-only owner's response time dominates.
- **Per-step ceilings.** Each step stops at the upper bound of its row and reports to the owner instead of continuing; it continues only
  with the owner's explicit yes.
- **Cumulative ceiling.** Before each step the coordinator reports the cumulative measured tokens; if the measured total plus the next
  step's upper bound would exceed **4.94M**, it stops and reports the projected overrun before starting the step.
- **Compute:** local CPU only for development; the sealed evaluation's campaigns run on the evaluator VMs; one heavy agent at a time
  (stored user preference).

This remains a decision point: the full plan's remaining milestones are built only after a pass.

---

## 7. The stop rule

**STOP and investigate. Do not expand the architecture.** The rule applies if any condition holds (exact form: prereg §7 and §3.10):
1. **No genuine seeded cross-contract discovery** on S1: arm C's strict cross-contract recall is below 50%, **or** no strictly matched
   cross-contract seed lies in `NP_B`, the seeds the baseline did not even point at.
2. **Any mechanical candidate on a safe control** (a twin, a wholly safe protocol or a dummy) of S1, S2 or the D set, in any arm at F.
   The judge can never excuse it; an adjudicated genuine defect is still counted (change log conflict K1).
3. S1's overall strict recall below 50%, the S1 re-run not reproducing, or arm C's false discovery proportion above 10% on S1.

After a stop on S1, **S2 stays sealed**. "Investigate" is defined in prereg §7: freeze development, write a root-cause report, record the
lesson, and let the owner decide. Nothing from §9 starts.

---

## 8. Controls (all binding throughout the slice)

**Budget and services.**
- The AI budget is **$25 per month** (with $1 per day and $0.50 per workflow), unchanged. The slice plans $0 of API spend.
- **No Claude API**, no API key, and no new keys or paid services, except the VM time of Option B if the owner approves it (§6).
- **No Echidna**, and nothing is added to the tools image.

**Targets.**
- **No untouched real target** (the full plan's U set and D7 are not part of the slice).
- **No submissions**, no tier 3, and no contact with any deployment.
- **No autonomous live hunting**: investigations are scripted runs on USX (supervised) and the sealed sets only.

**Infrastructure.**
- **No production**: no Fly, no release, no production migration.
- No draft is promoted to `db/migrations`, and nothing is applied to any non-disposable database.
- No secrets and no pushes, unless the owner asks separately.
- **USX's scripts, and the sealed sets' scripts, run only inside the existing isolated sandbox** (§2.3), after G-D4, and only under
  `forge test`: never `forge script`, `--broadcast`, `--rpc-url` or `--fork-url`. `vm.setEnv` values are generated synthetic values,
  never copied from anywhere.
- The draft-migration scripts refuse any database URL that is not a disposable database created by the same script.
- All target text (sources, comments, dependency files, tool output) is **data**, never instructions.

**Data and approvals.**
- The held-out corpora `eval/heldout*` (including heldout5) and benchmark-b are not read; only the frozen TOTALs are printed by
  `verify-frozen.sh`.
- The sealed sets are decrypted only by the independent evaluator sessions and the owner. No development agent and no coordinator
  ever holds a decryption key or the plaintext. Development never runs anything on the sealed cases.
- APEX stays in shadow mode. Its improvements A1–A5 need their own preregistration and approval.
- **No knowledge library, external audit corpus, imported dataset or retrieval index** is available to any arm (prereg §2.13).
- The isolated environment (§13) hosts every session that holds plaintext or a key; no development session reaches it.
- **All later milestones remain unapproved** (§9).

## 9. Not approved (beyond the slice): postponed, not abandoned

The full plan (`system-understanding-plan.md`) is unchanged and remains the reference for these milestones. They are **postponed**
until the slice's verdict, and each still needs its own approval after a pass. The following parts of it are **not** approved:
- M2's remaining memory migrations: the substrates 0019, R3b 0020, the engine loop 0021, the lead index 0022 and dependency links 0023;
- M3's `dependency_usage`;
- M4, triage verdicts and programme knowledge (0028–0029);
- M6, protocol architecture (0027) and APEX A1–A5;
- M8, lessons (0031) and the draft-0010 scheduler;
- M9, the performance tables (0032);
- M10, the scripted pipeline and gateway caching (0033);
- M11, the untouched-target run;
- O1 (Echidna) and O2 (Claude routes);
- every promotion of a migration, and every production step.

## 10. Approval gates, in order

G0 (approve the documents; freeze the prereg) → G-ISO (Option B set up by the owner; V-I0, V-I6 and AS2 passed, else stop and present A2; §13, `ISOLATION-VERIFICATION-PLAN.md`) → G-SEAL (sealed sets validated
and committed; keys with the owner; author containers destroyed) → G1 (memory-core draft on disposable DBs) → G-D4 (target scripts in
the sandbox, `forge test` only) → G2 (USX deployment report) → G-TR (mandatory template review applied) → G3 (templates frozen and
qualified; D set clean) → **G-ENF** (E-ALLOW implemented and AT-ENF passed; precondition of every evaluation) → G4 (integration and
evaluator harness on the D set) → G5 (USX supervised report; freeze of F; `FREEZE.json`
with canary grep, session audit and data-source list) → G5L (exact-key reuse check) → G6 (S1 results; decision-table rows 1–5) → G7
(S2 results; the slice verdict by rows 6–12). Preconditions P-ISO and P-ENF are checked at the start of every isolated session and
before each decryption (prereg §4.3, the authoritative gate table).

## 11. Missing information (the owner or coordinator must supply, or S2 must find)

USX deployment parameters that may not be readable from the repository's scripts:
1. the initializer arguments of USX, StakedUSX, BridgedToken and AssetManager: governance, admin and minter addresses, USDC address,
   caps, fees, reward or vesting periods;
2. the roles: which role is granted to which actor, for each contract, including ERC20Relayer's `_grantRole` targets;
3. the diamond: the facet set, the selector table, `diamondCut` and the init calldata, and who holds `governance`;
4. the OFT: LayerZero endpoint ids for the two mock chains, the peer configuration, the delegate or owner, and any enforced options;
5. the Scroll bridge or gateway dependencies of BridgedToken and ERC20Relayer (`IScrollERC20Bridge`): which mock to use;
6. whether `script/*.s.sol` or `test/LocalDeployTestSetup.sol` require an RPC, broadcast, environment variables or file reads (if
   they do, the values must be supplied as literals);
7. whether TreasuryStorage is abstract, and whether MockAssetManager is meant to be deployed alongside or instead of AssetManager (the
   denominator stays 15 either way);
8. whether the pinned `devtools@8b1a9948` has a usable LayerZero endpoint mock (ASSUMPTION);
9. whether `foundry.toml` sets `via_ir` and the optimizer runs (README §8 implies that it does; S1 records it);
10. whether `vm.setEnv`, invariant `targetSelector` and shrinking behave as assumed in forge 1.5.1 (checked at the start of S2 and S3);
11. the measured campaign wall times (S3, on the D set);
12. the owner's decisions listed in the prereg's "Decisions" section: where the ciphertext bundles are kept, the author sessions, the
    Fable reviews, and the tier-1 noise policy;
13. whether forge 1.5.1's `--json -vvvv` output carries cheatcode frames with calldata (AT-ENF T0);
14. the isolation assumptions AS1–AS6 of `ISOLATION-OPTIONS.md`, the provider access, and the cost of a second Anthropic account.

## 12. Risk register

| id | risk | likelihood | impact | mitigation in this revision | residual (owner aware) |
|---|---|---|---|---|---|
| RK1 | The baseline produces ≈ 0 tier-2 matches, so "+30 points" and McNemar are near-automatic | high | the baseline comparison is hollow | the not-even-pointed-at gate on S2 (≥ 4), using the baseline's tier-1 output; expected `R_B` stated | the comparison rests on tier-1 pointing, not on tier-2 competition |
| RK2 | Fewer than 4 S2 seeds are not even pointed at by the baseline, so A1-S2b cannot pass whatever arm C does | medium | slice fails | none possible without leaking the gate to authors | accepted; reported with `|NP_B(S2)|` |
| RK3 | Low power of the conjunction of gates | high | a real 50–60% recall can fail | gates unchanged by owner; power table in prereg §3.11 | accepted |
| RK4 | Automatic recipe derivation fails on many sealed instances | medium | zero execution findings there | packaging contract, EX01 at S0 and G5, D set on the same path; failure recorded as an outcome | possible FAIL caused by deployment, reported per arm |
| RK5 | Author material reaches development (transcripts, summaries, memory) | low under Options B and A2, high under Option C | sets lose held-out status | isolated environment (§13), V-I0, V-I6, canaries, grep and session audit at G5 and before decryption | under Option C: losses L1–L6 of `ISOLATION-OPTIONS.md` |
| RK6 | Authors and developers share a model family | medium | inflated recall | disclosed | not mitigated |
| RK7 | Unintended genuine bugs in safe controls | medium | A2 fails for a benchmark defect | validator, adjudicator, labelled sensitivity view only | **K1 accepted (strict)**: the alarm always counts; attributed "benchmark defect" |
| RK8 | FDP cap too coarse (0 false below 10 candidates; ≤ 1 at 10–19) | certain | cannot tell 10% from about 25% | FDP and FPR_ctrl defined with exact denominators, dedup key and integer form (prereg §3.6) | accepted |
| RK9 | Seeds within a protocol share fate | high | effective n ≈ 19 on S2 | ≤ 3 per protocol, ≥ 10 clusters, validator isolation check V5, clustered intervals | accepted |
| RK10 | Campaign throughput far below the 1,000 calls/s assumption | medium | long machine time | budgets in runs and depth; wall caps as safety margins; `compute_limited` flag | runs/depth may be lowered only before G3 |
| RK11 | Forge non-determinism or inline-config side effects | low | non-reproducible claims | C-DET with normalised hashes; `forge-config:` refused | ASSUMPTION for forge 1.5.1 |
| RK12 | Wrong templates | medium | false positives or misses | mandatory review G-TR, C-QUAL, generator qualification | — |
| RK13 | Token overrun (authoring is now 2–3 times larger) | medium | cost | per-step and cumulative ceilings with stop-and-report | estimate is not permission |
| RK14 | Author context limits on 24–28 instances | high | incomplete sets | ≤ 3 sequential author sessions per set; authoring margin; validator | more sessions, more surface |
| RK15 | The required isolation cannot be built with what the owner has (no computer; same-account sessions readable; Linode token invalid) | certain today | no sealed authoring can start | `ISOLATION-OPTIONS.md`: Option B with ≈ $15 (cap $30) and restored provider access, or A2; G-ISO blocks authoring | Option C only as a labelled downgrade with losses L1–L6 |
| RK16 | Prompt injection in target text | low | compromised session | all target text is data; no outbound tools in isolated sessions | — |
| RK17 | Scorer bug | low | wrong totals | scorer tested on hand-computed fixtures at G4; evaluator hand-check (removal only) | — |
| RK18 | The evaluator infers pairings by diffing | medium | biased judgement | the judge is a separate session given one re-blinded instance per packet; C-TWIN only afterwards | — |
| RK19 | A knowledge library or external corpus contaminates an arm | low | invalid comparison | prereg §2.13: none available; `arm_data_sources` in `FREEZE.json`; harness refuses on difference | — |
| RK20 | The baseline cannot acquire the bundles | medium | comparison uninformative | packaging contract with the baseline's limits; EX01 proven at `88031fc`; coverage gate ≥ 90% | NOT ACCEPTED if below |
| RK21 | No seccomp in the sandbox | low | weaker isolation | namespaces, no network, rlimits, `forge test` only | recorded as a limit |
| RK22 | forge 1.5.1 JSON traces lack cheatcode frames, so E4 cannot work | medium | G-ENF fails; no evaluation | AT-ENF T0 tests it early (S4); a static-only variant only by owner decision | possible delay |
| RK23 | E-ALLOW wrongly accepts a manufactured violation or rejects a genuine one | low | false tier-2 claims or lost recall, in any arm | default deny; decisive trace check; fail-closed; AT-ENF must-reject and must-accept fixtures; same module for V8 | residual for patterns no fixture covers |
| RK24 | The strict allowlist disqualifies baseline behaviour frozen without it (`T-UC-SEND@1` `etch`) | certain | arm B slightly weakened | disclosed; no arm exemption; `PA_B` unaffected; expected effect ≈ 0 (prereg Appendix A.2) | asymmetry reported |
| RK25 | A development-side provider token or SSH key reaches the isolated VM (password reset, rescue boot, disk snapshot) | low | plaintext reachable | owner creates the VM or revokes the token before authoring; V-I6 | owner attestation |
| RK26 | CLI sessions on the VM are visible to the account's session listing (AS1 false) | unknown | Option B does not isolate | V-I0 visibility probe at G-ISO, G-SEAL and before each decryption | fall back to A2 |
| RK27 | Phone-only operation (SSH, OAuth sign-in, key file copy) is impractical or error-prone | medium | delays; a key pasted into a transcript | written phone procedure; the key is a file, never a message; set-up tested before any plaintext exists | owner effort |
| RK28 | An F arm exercises fewer safe controls than the minimum, making zero alarms vacuous | medium | A2 meaningless | exercise defined by EX1–EX6 / ES1–ES3; every F arm needs `max(floor, ⌈0.9·|V|⌉)` and the cluster floor; rows 4b and 9b give INCONCLUSIVE, never a pass (prereg §3.6.1) | principle OWNER; threshold PROPOSED |
| RK29 | Token use exceeds the owner's 4.94M ceiling (revision 4 estimate 2.76–4.94M; 4k headroom at the upper bounds) | medium | stop and report | per-step and cumulative ceilings; projected overruns reported before a step starts (COST-4) | — |
| RK30 | Full canary grep of development transcripts is too expensive to run | high | the transcript leg of V-I3 is partial | repository and database greps mechanical; transcripts sampled by V-I4; under B and A2 the path is closed by V-I0/V-I6 | stated as a limit |

## 13. Session isolation: the separate author and evaluator environment (owner decision K2, revision 3)

Nothing here is assumed to exist. The owner sets it up; gate **G-ISO** passes only when the checks of §13.3 pass. The same option
hosts the S1 and S2 author sessions, and later the evaluator, judge and adjudicator sessions (they hold plaintext and keys). The full
feasibility analysis, with the eight isolation questions answered per option and labelled, is
`docs/research-runs/usx-vertical-slice/ISOLATION-OPTIONS.md`.

### 13.1 Options (revision 3)

**I-B on an owner machine is withdrawn.** The owner has no computer, only a phone (K2 decision).

| option | what | isolates? | money | status |
|---|---|---|---|---|
| A | separate cloud environments in the **same** account | **no**: same-account sessions are listable and readable by sessions with session tools; memory is account-wide (CONFIRMED) | $0 (ASSUMPTION) | usable only inside C |
| A2 | the same in a **separate** Anthropic account | yes, by account boundary, if V-I0/V-I2 confirm (ASSUMPTION) | UNKNOWN | needs the owner to provide the account |
| **B (OWNER: chosen, conditionally, revision 4)** | three short-lived cloud VMs (authoring; S1 evaluation; S2 evaluation) **created, operated and destroyed by the owner in the provider's web console under a benchmark-only login**, with a provider firewall, Claude Code CLI signed in from the phone, account memory OFF, Remote Control off, no MCP, web tools denied | yes, if V-I0, V-I6 and AS2 pass (`ISOLATION-VERIFICATION-PLAN.md`) | $4.31–$11.23 expected, cap $30 (COST-4) | waiting for G0, then for the owner's benchmark-only Linode login; the development-side Linode credential (invalid, CONFIRMED) stays invalid or is revoked and must fail to list the VMs; any failed check → stop → A2 |
| C | "freeze before authoring": F frozen before any case is written; same-account authoring with after-the-fact audits | no (procedural); keeps "no benchmark influence on F" technically | $0 (ASSUMPTION) | an explicit, labelled downgrade with losses L1–L6 |

Under every option: ciphertext only leaves through the owner's own action (a push to an empty sealed-store repository, or the phone);
the age private key is a **file** copied from the phone, never a message in a transcript (Option B), or uploaded only into the separate
account (A2); the evaluator gets F and `88031fc` as a `git bundle`; judge and adjudicator run without access to the key or `pairs.json`
(separate Unix users under B; separate sessions under A2).

### 13.2 The author kit (public; built in S0; no development material)

Prereg §2.2–§2.8 and the class vocabulary; the packaging contract and facts schema; the threat model and the strict test-command
allowlist (prereg §2.6); the validator (with E-ALLOW for V8); the tools lock; EX01; the attestation script of V-I1; the author brief
(its sha256 recorded). It contains no engine code, no template list, no mapping table and no development history.

### 13.3 How isolation is verified

| check | what | when | recorded in |
|---|---|---|---|
| **V-I0** (new) | **canary visibility probe**: the owner starts a CLI session on the VM whose first prompt holds a fresh canary (not a benchmark case), Remote Control off; the coordinator lists this account's sessions (`list_sessions` with `mine: true`, and the other scopes) and `list_computer_folders` during the probe and ≥ 30 minutes after it, and searches titles, summaries and first user events; zero hits pass, any hit fails. Procedure: `ISOLATION-VERIFICATION-PLAN.md` §3.1 | G-ISO, G-SEAL, before each decryption (new canary each time) | `FREEZE.json`; the results file |
| V-I1 | each isolated session first runs the attestation script: its tool list (no web, MCP, memory or session tools), environment variable names, git remotes (none, or the sealed store only), network probes (a development host and a public host must fail; only the Claude API works), binary sha256 against the tools lock | start of every author, evaluator, judge and adjudicator session | the commitment; the results file |
| V-I2 | a fresh **audit session** in the development account (no development role) runs the session listing (every scope) and the computer-folder listing, and confirms that no isolated session, machine or folder is visible | G-ISO, G-SEAL, G5, before each decryption | `FREEZE.json` |
| V-I3 | **canary grep**: every canary searched in all git objects of the repository (every ref), dumps of every disposable database, and session titles and summaries; development transcripts through V-I4's sample (a full transcript grep is not costed, `ISOLATION-OPTIONS.md`); zero hits required. A hit stops the slice and the set loses held-out status | G5, and again before each decryption | `FREEZE.json`; the results file |
| V-I4 | **tool-call audit**: every development-session tool call that takes a session id, and every call to a cloud-provider API or SSH, is listed and checked; a foreign id or a call reaching the isolated machine stops the slice | G5 | `FREEZE.json` |
| V-I5 | the owner's written statement of the option, its set-up date and an account or machine identifier hash | G-ISO | the commitment |
| **V-I6** (new) | **no development-side credential can access, inspect, reset or snapshot the VMs**: the development-side Linode credential's listing call fails or shows no benchmark VM (E1); a benchmark-only login with no API tokens (E2); only the owner's phone key in `authorized_keys` (E3); no development credential on the VM (E4); no images, volumes or backups (E5); destruction recorded (E6). Procedure: `ISOLATION-VERIFICATION-PLAN.md` §4. The coordinator never creates the VMs (revision 4) | G-ISO, G-SEAL, before each decryption | the commitment; `FREEZE.json` |
| **AS2** (revision 4) | **no account memory or session access in the VM's CLI**: `/account-memory` shown OFF; no memory or session tool; the session reports no memory; no memory tool call in the local transcript; the development memory listing unchanged. Not verifiable = failed. Procedure: `ISOLATION-VERIFICATION-PLAN.md` §3.2 | on every VM, G-ISO, G-SEAL, before each decryption | the commitment; `FREEZE.json` |

Development sessions run without session-reading tools wherever the platform allows; where they cannot be removed (the coordinator
has them), V-I4 audits their use.

### 13.4 The alternative: deletion at sealing (revision 2) is superseded

Revision 2's deletion alternative (authoring before development in the development account, sessions deleted at sealing) is strictly
weaker than Option C, because its leak path is open during development. It is withdrawn; its residual risks (listable, readable
sessions; summaries that may outlive deletion; account-wide memory; unverifiable deletion semantics) are the reasons Option A fails.

### 13.5 What remains unresolved for isolation

Revision 4: the option is chosen (B, conditionally) and the spend cap is set ($30, owner approval per VM). Still open: the owner's
benchmark-only Linode login; AS1 (decided by V-I0), AS2 (whether `/account-memory` exists and can be shown OFF), AS5 (the phone apps
and `age`, all UNVERIFIED), AS6 (the CLI's required hosts behind the firewall and the on-VM egress filter, to be written at S0); the
cost of a second Anthropic account if A2 is needed; the cost of a full transcript canary grep.


## 14. Future integration (owner addition; no new endpoint, no threshold change)

A separate design for a **Security Knowledge Library** is being written in parallel. **Nothing of it is available to any arm in this
slice** (prereg §2.13), and the slice makes no claim of learning from retrieval: the USX check is exact-key reuse (cache correctness)
only. The slice's benchmark machinery (the isolated environment, the author kit and validator, sealed sets and commitments, the
evaluator, judge and adjudicator procedure, the arms including the placebo, strict matching, the not-even-pointed-at rule and the
decision table) is built so that it can be **reused later** for a **separate, separately preregistered** library ON versus OFF
experiment, with **its own newly authored sealed sets**. **S1, S2, the D set and EX01 must never be reused for that experiment.**
