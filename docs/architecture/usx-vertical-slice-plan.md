# USX vertical slice: execution-based system understanding, measured against the code-reading engines

> **Status: PLANNING DOCUMENT ONLY. Nothing here is built.** No code, schema, migration or benchmark exists for it. Written on branch
> `vertical-slice-prereg` from `e9c6b04` (= `88031fc` plus the planning documents), 2026-11-29. It amends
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
work on a real protocol, and it is where **learning** is checked (§5.1). Its discovery results never count towards a pass, because
development looks at it. Discovery is decided only on the sealed sets.

**A successful test is not an intelligent system (owner).** The slice is accepted only if **all** of the following hold. Each is
defined exactly in prereg §3.7.
1. **Reproducible discoveries**: the seed-recall thresholds on S1, and +30 points over the baseline on S2, each match reproducible
   from the recorded evidence.
2. **Clean controls**: no false tier-2 claim on any safe control, and a false-positive rate no worse than the baseline's.
3. **A demonstrated combination effect**: the combined system matches at least one seed that no single engine's arm matched, with a
   recorded chain, on S1 **and** on S2.
4. **Demonstrated learning**: the second, fresh USX investigation reuses the stored memory and meets the preregistered thresholds.

Execution coverage, deployment success or "the campaign ran" never count as success on their own.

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

### S0: preregistration, baseline freeze and the sealed sets (M0)

| | |
|---|---|
| reused | `eval/verify-frozen.sh`, `eval/candidates.*` (the regression check only; the held-out corpora are not read); the preregistration pattern of `apps/api/src/engine/weirdness/PREREGISTRATION.md` and `apps/api/src/engine/reproduction/registry.ts` (CONFIRMED) |
| new | (a) the prereg is frozen by an owner-approved commit; (b) the **baseline commit** is recorded as `88031fc`, together with the tools-lock sha256 (`deploy/tools/tools.lock.json`); (c) two sealed sets, **S1** and **S2**, each written by its own one-off benchmark-author session, encrypted outside the repository, with only `COMMITMENT.json` committed (sha256 of the bundle plus the coarse manifest; prereg §2); (d) the stop-rule and evidence checklist as a committed file |
| migrations | none |
| tests | `verify-frozen.sh` exits 0; each commitment hash is recomputed by the evaluator at decryption time; the manifest is checked to hold category counts only (no names, paths or locations) |
| model and tokens | (a)+(b)+(d): Opus 5.5, **50–100k**. S1 author: Opus 5.5, **200–350k**. S2 author: Opus 5.5, **150–300k**, in a separate session. Optional review of the prereg's oracle and independence design: Fable 5.2, **60–120k** (ask first) |
| gate | **G0**: the owner approves both documents, and the prereg is frozen. **G-SEAL**: both bundles exist, their sha256 values are committed, the decryption keys are held by the owner only, and the authors' plaintext is deleted. No development step (S1 onwards) starts before G-SEAL |

**Custody of the hidden benchmark** (prereg §2).
- **The benchmark stays hidden.** The benchmark authors are briefed **only** from the prereg's coverage table and the tool versions.
  They never see development code after G0.
- **Key arrangement (owner decision: Option A only).** The owner generates one `age` key pair per sealed set on a device they control
  (prereg §2.4 gives practical ways, including from a phone) and gives the authors only the **public** recipient. No AI session
  generates or holds a private key before evaluation; the owner releases each set's key to the evaluator only at that set's
  evaluation step, after development is frozen.
- **Benchmark material never enters the development repository.** Ciphertext lives in owner-controlled storage; plaintext cases and
  answer keys exist only inside the author's and the evaluator's sandboxes. The repository holds only hashes and category counts.
- **Cross-contract is counted by storage context, not code address** (prereg §2.1 "Terms"): a proxy with its implementation, and a
  diamond with its facets, are one protocol account; multi-code-unit bugs in one account are reported separately as `cross_code`.
- **Who decrypts.** Only the **independent evaluator** (S6, S7) and the owner ever decrypt a bundle. The development agents and the
  coordinator never do.
- **The D set is separate.** Development's own fixtures, the **D set**, are written by developers in S3. They are open and never
  counted.

### S1: minimal memory core (chunked storage, compile profile, recipe storage)

| | |
|---|---|
| reused | `research_blobs` and the store (`apps/api/src/research-state.ts`, `MAX_BLOB_BYTES = 1_048_576`, CONFIRMED); `readOrRederiveSharedModelOfRun` (`apps/api/src/analysis/solidity/pipeline.ts`); the C3 manifest and remappings (`apps/api/src/acquisition/dependencies.ts`, `dependency-step.ts`); the compile context of `compileTarget` (reproduction); `apps/api/src/engine/tools/foundry.ts`, `solc-select.ts` |
| new | **Chunked blobs**: a manifest over chunks of 1 MiB or less, addressed by the sha256 of the whole document and re-hashed on read. The USX shared model (1.9 MB) is stored and read by hash, and the APEX child reads it instead of `unavailable`. **Compile profile**: solc version, `via_ir`, optimizer and runs, EVM version, explicit and **implicit** remappings (`forge-std/` → `lib/forge-std/src/`), source and status (`derived` / `verified_by_compile` / `human_asserted`). It is derived from `foundry.toml` and verified by one compile in the sandbox. **Recipe storage**: the `agentsmith-deployment-recipe/1` schema (full plan §4.2), stored by hash, with validation records. **Exact-key recall (the minimal learning hook)**: at the start of a run, a deterministic lookup by (repository, commit, manifest sha256) returns the stored compile profile and the latest `validated` recipe. A returned item is re-hashed on read, used only if its hash and its validation's tool-lock hash match, and its id is recorded in the consumer's step output as `recalled_from`. On a mismatch, or with recall disabled, the item is re-derived. This is **not** the full plan's `recall_memory` stage: there is no lineage, no related protocols and no lessons |
| draft tables (outline) | `research_chunked_blobs (content_sha256 PK, size_bytes, chunk_size, chunk_count)`; `research_chunked_blob_parts (content_sha256, ordinal, chunk_sha256 → research_blobs)`, with `evict_research_blob()` extended to refuse a cited chunk; `compile_profiles (id, snapshot, profile_sha256, body, epistemic, supersedes_id)`; `compile_profile_observations (profile, tool@version, outcome, artifact digests)`; `deployment_recipes (id, snapshot, recipe_schema, body_sha256, provenance, author, status, supersedes_id)`; `deployment_recipe_validations (recipe, compile_profile, tool-run digests, outcome, deployed_addresses_sha256)`. These are the full plan's 0024, part of 0025 (no `dependency_usage`) and 0026 |
| tests | integration on a disposable DB: a document larger than 1 MiB round-trips by hash, a tampered chunk is refused, and eviction refuses a cited chunk; recall returns the stored profile in a **new process and a new DB session**; a stored item with a tampered body is refused and re-derived; the USX profile is derived, then compiles all 20 in-scope files in the sandbox with the recorded flags; the rollback fingerprint equals the pre-draft catalog; `npm run verify` and the existing tests are unchanged |
| model and tokens | Opus 5.5, **200–350k** |
| gate | **G1**: the tests pass on a disposable DB, and the owner sees the draft SQL. Approving G1 means the draft may be applied to disposable DBs. **It is not a promotion** |

### S2: human-assisted USX deployment recipe

| | |
|---|---|
| reused | the sandbox (`deploy/tools/sandbox.sh`, `apps/api/src/engine/tools/tool-host/`, `run-tool.ts`); the generated `foundry.toml` restrictions (CONFIRMED, `docs/architecture/c4-tools-image.md` "Foundry specifics"); the stage-4 raw-output recording; the USX snapshot and dependency manifest of `usx-investigation-1` (`dependencies.json`); S1 storage |
| new | the recipe deriver for USX (§2); a recipe questionnaire for the owner and coordinator; a generated `RecipeDeploy.t.sol` that executes the recipe and checks each contract's deployment (§2.4) |
| migrations | none beyond S1 |
| tests | the recipe validates in the sandbox (prereg §3.3 definition) for at least 12 of the 15 contracts; the validation replays deterministically, giving the same deployed-address set hash twice; a recipe with one wrong initializer argument fails its smoke check (a negative control); no network attempt succeeds, checked by the sandbox's existing no-network evidence |
| model and tokens | Opus 5.5, **250–450k** (including at most two rounds of questions to the owner) |
| gate | **G-D4**: before the first execution of any USX script in the sandbox, the owner approves running a target's own Solidity scripts inside the no-network sandbox (decision D4 of the full plan, limited to USX and the sealed sets). **G2**: the USX deployment result is reported (contracts deployed / 15, with every human-supplied value listed) |

### S3: Foundry invariant engine v0, multi-contract

Built in two jobs, S3a then S3b, followed by a review.

| | |
|---|---|
| reused | the oracle and template registration discipline (`apps/api/src/engine/reproduction/registry.ts`: preregistered, versioned, ABI-only, EVM-observable oracles, CONFIRMED); `template-author.ts` (ABI-driven generation), `run-template.ts` (sandboxed forge run, raw outputs), `derive.ts`; `bounded-compute.ts`; `state-roles.ts` (ledger/aggregate roles for derived conservation invariants); the APEX `ShadowCandidate` output (read only) |
| new, S3a | the invariant registry with **v1 templates** (§3.1), registered and hashed before any run on S1 or S2; the **D set** (2–3 small multi-contract dev protocols with dev seeds, twins and C-QUAL mutants; open, never counted); a handler generator built from the **compiler ABI** plus the recipe's actors and contracts, with every protocol contract a target and cross-contract call paths reachable |
| new, S3b | the campaign runner (seeded and budgeted, in the sandbox); the controls C-INIT, C-HONEST, C-QUAL, C-DET and C-TWIN; the shrinker; the **minimal reproduction emitter** (a standalone forge test with a paired control); the tier-2 candidate record (§3.4) |
| draft tables (outline) | `oracle_registrations (id@version, kind, body_sha256, preregistration_commit)`; `invariant_registrations (key, template@version or source, statement, predicate_sha256, binding_sha256, source: template / shared_model / hypothesis / apex, role = hypothesis_until_checked)`; `fuzz_campaigns (recipe, compile_profile, invariant_set_sha256, tool@version, seed, runs, depth, wall budget, outcome per invariant, raw_output_sha256)`; `hypothesis_derivations (child, parent, kind: targeted_by / replays / localises / explains)`; an `analysis_identities` row, `foundry-invariant@0`, family `evm-invariant`, which shares the forge/solc substrate with the template reproducer (disclosed); an evaluator identity row, `vs-evaluator@0` |
| tests | every template qualified on its C-QUAL mutant (it must fire) and its unmutated fixture (it must hold); D-set seeds found; D-set twins clean; violations reproduced deterministically twice; a cross-contract D seed found whose minimal sequence changes the state of at least 2 protocol contracts; a sandbox wall-time kill recorded as `budget_exhausted`, not as a crash |
| model and tokens | S3a: Opus 5.5, **300–500k**. S3b: Opus 5.5, **250–450k**. Review of the oracle and control design before S3b runs on anything sealed: Fable 5.2, **60–120k** (ask first) |
| gate | **G3**: the templates' sha256 values are committed **before** S5; the qualification table is all green; D-set twins have 0 violations. A violation on a D-set twin invokes the stop rule (§7) |

### S4: minimum integration with the existing engines

| | |
|---|---|
| reused | the research store and API (`research-state.ts`, `research-api.ts`, `research-port.ts`); lead keys, scheme 2 (`apps/api/src/analysis/solidity/lead-identity.ts`: `leadKey`, `identifyLead`, `relationToInvestigation`); evidence spans; the existing stage order in `scripts/local-research-demo.ts` (`--slither-scan --apex-shadow --dependencies --reproduce --weirdness`); `computeChallenge` (the parser validators); `runTemplateReproduction`; the 0016 self-evaluation trigger |
| new | (a) **hypothesis → invariant/test candidate**: a frozen mapping table (§4.1); (b) **violation → hypothesis**: the invariant engine writes a tier-1 hypothesis with a lead key and spans; (c) the **linker**, which writes `localises` / `explains` derivations (§4.2); (d) the **ablation arms** and the combined-intelligence scorer (§5), as a deterministic script frozen with the development commit |
| migrations | none beyond S3 (`hypothesis_derivations`) |
| tests | on the D set: a Slither hypothesis becomes a targeted campaign, which leads to a replayed violation with a `targeted_by` row; a violation becomes a hypothesis, and the structural/Slither hypotheses on the same function are linked by `localises`; no engine evaluates its own output (the trigger refuses it); the scorer's output on a hand-made fixture of records equals its hand-computed sets |
| model and tokens | Opus 5.5, **200–350k** |
| gate | **G4**: the 7-step travel of a hypothesis (full plan §5.2, without the Claude step) runs end to end on the D set, with every record present |

### S5: USX supervised run and the development freeze

| | |
|---|---|
| reused | everything above; the `usx-investigation-1` records (for comparison) |
| new | one supervised USX run: recipe, campaigns with every template that applies, exchange enabled, and all outcomes recorded (`violated`, `held(runs, depth)`, `not_applicable`, `deployment_failed`, `harness_failed`, `budget_exhausted`). Any USX violation is a tier-1 hypothesis for **human** review. It is never a pass criterion, never a submission and never shared outward. Then the **freeze**: the development commit **F** is recorded, along with the template, registry and scorer hashes |
| migrations | none |
| tests | the USX report: contracts deployed / 15 (threshold at least 12, prereg §3.3); in-scope files executed / 20 (baseline 0/20); the invariants and their outcomes; the noise as judged by a human |
| model and tokens | Opus 5.5, **100–200k** |
| gate | **G5**: the owner sees the USX report and the frozen commit F. If USX reaches fewer than 12 of 15, the owner decides whether the sealed evaluation proceeds; a USX failure does not stop it automatically, since the sealed sets carry their own deployment scripts |

The supervised USX run of S5 is **run 1** of the learning check. The learning check itself (S5L) runs at the frozen commit F, after G5.

### S5L: learning check, a second fresh USX investigation (§5.1; prereg §3.6)

| | |
|---|---|
| reused | run 1's database (a disposable database `DB-L`, kept only until the check ends); the S1 exact-key recall; lead keys and the existing evaluation records |
| new | nothing in the engine. Two runs and a measurement: **run 2** is a new run, in a new process, with a new DB session on `DB-L`, a new agent session carrying no context from run 1, and recall on. **Run 2c** is the control: the same, but on a fresh database and with recall disabled |
| migrations | none |
| tests | the learning thresholds of prereg §3.6, computed from the records by the scorer at F |
| model and tokens | Opus 5.5, **80–150k** for both runs and the report. The run-2 agent's tokens are themselves a measured quantity, so the run-2 agent is a separate, fresh session |
| gate | **G5L**: the learning result is reported to the owner. A failure does not stop the sealed evaluation, but acceptance criterion 4 is then failed |

### S6: independent evaluation on S1, controlled by the evaluator

| | |
|---|---|
| who | a **fresh evaluator session** with no development role, created after the freeze. It is the only session that decrypts S1. The owner gives it the decryption key **directly**, not through the coordinator or any development agent |
| procedure | prereg §4. In outline: the evaluator verifies the commitment hash, decrypts into its own working directory (not the development worktree), and runs every arm of §5 (baseline `88031fc` and F) through the scripted pipeline. It judges tier-2 candidates **blind** to the answer key, then opens the key and scores with the scorer at F. It never modifies engine code, writes the results with all their hashes, and deletes the plaintext |
| what goes back | only **aggregate** results reach the coordinator and the development side: counts per category, per arm and per set. Per-case details (ids, contracts, sequences) go to the owner only |
| model and tokens | Opus 5.5, **120–250k** (the compute, mostly campaigns, is not tokens) |
| gate | **G6**: the owner reads the S1 results against the frozen thresholds. On a failure, the stop rule applies (§7) |

### S7: final independent evaluation on S2 (used once)

| | |
|---|---|
| who | a **new** evaluator session; it is the only session that decrypts S2, once |
| procedure | the same evaluator procedure, on S2, with commit F unchanged. It decides the "+30 points" criterion (prereg §3.5) and the S2 half of the combination criterion |
| model and tokens | Opus 5.5, **100–200k** |
| gate | **G7**: the owner's verdict on the slice against all four acceptance criteria (§0; prereg §3.7). The verdict approves nothing beyond the slice (§9) |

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

**Counting rule.** A contract counts only if it has bytecode at **its own** address (prereg §3.3). If TreasuryStorage is abstract, the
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
   - the per-contract smoke checks (prereg §3.3).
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

### 2.4 "Deployed" (definition, from prereg §3.3)

A contract counts as **deployed and initialised** only when all four hold in one recorded validation run:
1. it has bytecode at its address (`extcodesize > 0`, `extcodehash` recorded);
2. its initializer (or constructor) ran with the recipe's arguments, and a second initializer call reverts;
3. the roles are set as the recipe states, each checked by a getter;
4. its preregistered **smoke check** holds after one honest call sequence.

---

## 3. Invariant engine v0

### 3.1 Invariant sources (PROPOSED)

All invariants enter one registry, are hashed and registered before the campaign that uses them, and carry their source. An invariant
is a **hypothesis about intended behaviour** until a violation passes the tier-2 procedure.

**(a) Templates per protocol type, v1.** These are frozen at G3, before any sealed run. Each template's statement reads only
EVM-observable state: getters, balances and handler ghost ledgers. No template reads a parser fact, following the `registry.ts` rule.

| type | template keys and statements |
|---|---|
| ERC4626 vault | `V1` `totalAssets()` ≥ `convertToAssets(totalSupply())` − ε (ε is preregistered rounding, in wei per share); `V2` the preview functions equal the executed result (`previewDeposit`/`previewMint`/`previewWithdraw`/`previewRedeem`), within their documented rounding direction; `V3` no single transaction moves the share price by more than a preregistered bound, unless an authorised reward or loss call (named in the recipe) made the move (covers donation and first-depositor inflation); `V4` a depositor who deposits and immediately redeems gets back at most what they deposited |
| staking / rewards | `K1` cumulative rewards paid ≤ cumulative rewards funded; `K2` Σ pending rewards ≤ reward token balance held for rewards; `K3` total staked equals the staking token balance attributed to stakers (ghost ledger); `K4` no actor's claim exceeds its time-weighted entitlement as computed by the ghost ledger |
| diamond treasury | `D1` every registered selector maps to exactly one facet, and the selector table changes only through an authorised cut; `D2` a facet call writes only its own storage region (checked as: the facet's region root slot and the known protocol-variable slots are unchanged by calls to other facets; layout-free beyond those slots); `D3` the treasury's book balance equals the assets held plus what is recorded as allocated to asset managers; `D4` only the governance role moves treasury assets out |
| OFT / bridge (local mock endpoints) | `B1` Σ minted on the remote chain ≤ Σ locked or burned on the home chain, after every delivered message; `B2` no mint happens without a delivered message from a configured peer; `B3` total supply across both chains is conserved, excluding preregistered fees; `B4` only the owner/delegate changes peers or endpoint configuration |
| roles and initialisation | `R1` a role's membership changes only through a call made by that role's admin; `R2` every initializer runs exactly once; an implementation behind a proxy cannot be initialised directly; `R3` no non-privileged actor makes a privileged-state-changing call succeed (the privileged setters are listed by the recipe's role table); `R4` an upgrade, if any, happens only through the authorised role |
| generic accounting | `G1` Σ balances = `totalSupply()` for each protocol token; `G2` no actor ends with more value than it deposited plus its recorded entitlement (ghost ledger); `G3` no value is created by honest calls alone (controlled by C-HONEST) |
| cross-contract | `X1` each relation the recipe records between contracts holds after every call, for example StakedUSX's backing equals what the treasury reports as distributed, and USX supply equals the supply the treasury records as minted; `X2` a value-moving call between two protocol contracts leaves the two contracts' books equal, so that A's decrease equals B's increase |

**(b) Derived from the shared model.** For every pair of state variables that `state-roles.ts` labels `aggregate` and `ledger`, the
conservation statement `aggregate == Σ ledger[a]` is registered over the actors the handlers use. The parameters are fixed at
registration. The parked detector's gates are **not** re-tuned (full plan §8.3). Source `shared_model`.

**(c) Hypotheses from the other engines turned into invariants or tests.** This is the frozen mapping table of §4.1 (source
`hypothesis`, with `targeted_by` set to the parent hypothesis). An APEX `ShadowCandidate` (one-way or relation) is registered as source
`apex`, **measurement-only** on the APEX side. If it is violated on bytecode, the violation is the invariant engine's evidence, never
APEX's.

### 3.2 Multi-contract world (PROPOSED; this is central)

- **Deployment.** The world is deployed from the validated recipe: all protocol contracts, both mock chains for OFT, and the actors
  (`deployer`, `admin`/`governance`, three users, `attacker`, `keeper`).
- **Targets.** Every protocol contract is a campaign target (`targetContract`); handlers wrap each external function of the ABI with
  bounded inputs; a **handler per actor** selects the actor (`vm.prank`).
- **Cross-contract calls.** Calls happen naturally: the protocol's own code calls across, and the sequences interleave calls to
  different contracts. A cross-chain handler delivers pending mock-endpoint messages, so delivery order is fuzzed.
- **Targeted campaigns.** A targeted campaign (one derived from a hypothesis) weights the selectors of the hypothesis's function and
  its callers (`targetSelector`) but keeps every contract callable.
- **Ghost ledgers.** These live in the handlers and record deposits, entitlements, funded rewards and messages sent and delivered.

### 3.3 Campaign budgets (PROPOSED, frozen with the prereg)

| campaign | settings | wall-time cap (sandbox) |
|---|---|---|
| **broad**: all applicable templates and derived invariants on one protocol | `runs = 256`, `depth = 100`, `fail_on_revert = false`; seeds `1`, `2`, `3` (three campaigns) | 10 min per seed |
| **targeted**: one per hypothesis-derived candidate | `runs = 128`, `depth = 50`, seed `1` | 3 min |
| **replay / shrink** of one violation | forge shrinking, then 1-minimisation by removing calls | 5 min |
| per sealed protocol, total | | 45 min |
| per sealed set, total (all arms of §5) | | 12 h compute, 2 CPUs, 4 GiB |

The sandbox's `RLIMIT_CPU` for campaign runs is set to the wall-time cap × 2 CPUs. Running out of budget is the recorded outcome
`budget_exhausted`, never a pass or a failure of the invariant. A held invariant is recorded as `held(runs, depth, seed)` and never as
"safe". The budgets are ASSUMPTIONS until S3 measures the D set. If the D set shows they are too small, they may be changed **before**
G3 by a dated amendment. After G3 they are frozen.

### 3.4 Oracle, controls and the path to a tier-2 candidate

**Oracle.** The oracle is the registered invariant's assertion, evaluated on EVM-observable state after each call. Its key, version
and `predicate_sha256` are recorded.

**Controls** (all must pass for tier 2):

| control | rule | if it fails |
|---|---|---|
| C-INIT | the invariant holds right after deployment, before any call | `harness_failed`: the recipe or invariant is wrong; never a finding |
| C-QUAL | the template fires on its preregistered mutant fixture and holds on the unmutated fixture | the template is not qualified; its violations cannot reach tier 2 |
| C-HONEST | the same campaign restricted to honest actors and honest handlers, with no attacker or admin-misuse handlers. For the minimal repro: the paired **control test**, which is the same setup with the attacker's calls removed or replaced by honest equivalents, must hold | the invariant is broken by honest use: `honest_violation`, routed to human review as a likely wrong invariant; not tier 2 |
| C-DET | the minimal repro test reproduces the violation twice, in two fresh sandboxes, with identical forge output hashes | non-deterministic: not tier 2 |
| C-TWIN (sealed sets) | the minimal repro test, run unchanged against the protocol's **safe twin**, does not show the violation | the violation is not specific to the defect: a false-positive candidate, recorded and scored as prereg §3 says |

**From violation to tier-2 candidate:**
1. **Violation.** The campaign reports a counterexample sequence.
2. **Shrink.** The sequence is shrunk, then 1-minimised: no single call can be removed while keeping the violation.
3. **Emit.** The engine emits `Repro_<invariant>_<n>.t.sol`, a standalone test with the recipe's `setUp`, the minimal call sequence and
   the assertion, plus its control test. No fuzzing is involved.
4. **Checks.** C-INIT, C-QUAL, C-HONEST and C-DET are run, and C-TWIN where a twin exists.
5. **Record.** If all pass, the engine writes a tier-1 hypothesis with execution evidence and the status **tier-2 candidate**. The
   record holds the repro, the control, the raw forge outputs and all the hashes of prereg §5.
6. **Tier 2.** The hypothesis becomes tier 2 **only** when the independent evaluator (prereg §4), working blind to the answer key,
   re-runs the repro and the control at the frozen commit and confirms all of the following:
   - the steps above;
   - the asserted property is a property the protocol is meant to have, judged from the template statement and the protocol's own
     interface and documentation;
   - the evaluator's evaluation row is written by its own identity, and the self-evaluation trigger refuses an engine evaluating
     itself (CONFIRMED trigger, 0016).

Tier 3 (submission) stays owner-only and does not arise in the slice.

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

**Arms** (each run on the same sealed set, by the evaluator, from the frozen commits):

| arm | engines | commit |
|---|---|---|
| `B` baseline | structural + Slither + APEX shadow + Weirdness + stage-4 template reproduction on their leads, as at the baseline | `88031fc` |
| `E_e`, solo, for e ∈ {structural, slither, apex, weirdness} | engine e alone, plus stage-4 template reproduction on e's leads | F |
| `X`, execution alone | invariant engine with templates and shared-model invariants only; **no** hypothesis-derived invariants; linker off | F |
| `C`, combined | every engine, with both exchange directions of §4 | F |

**Units.** The unit is a **seed**, an entry of the sealed answer key. The unit for false positives is a **tier-2 claim**.
Hypotheses are identified by lead key (scheme 2). Links between engines are recorded as `hypothesis_derivations` rows.

**The recorded sets** (per sealed set, per category, and cross-contract versus not):

| set | definition |
|---|---|
| `L_e`, localised by code-reading engine e independently | seeds for which arm `E_e` produced a tier-1 hypothesis that **localises** the seed (prereg §3.2, rule L) |
| `T_e`, reproduced from engine e independently | seeds matched at tier 2 in arm `E_e`, via template reproduction of e's leads |
| `T_X`, found by execution independently | seeds matched at tier 2 in arm `X` |
| `T_C`, found by the combined system | seeds matched at tier 2 in arm `C` |
| **`Δ`, the combination effect** | `T_C \ (T_X ∪ ⋃_e T_e)`: seeds that no single arm matched at tier 2 |
| `Δ_confirm` ⊆ Δ | a hypothesis from engine e became a tier-2 match only via execution: the matching record has a `targeted_by` or `replays` chain to e's hypothesis (for example a Slither or APEX hypothesis confirmed on bytecode) |
| `Δ_localise` ⊆ Δ | arm X's record for the seed was **partial** (the contracts were right, but not the function or mechanism; prereg §3.2) and arm C's record is a full match through a `localises` or `explains` link from engine e |
| `Δ_unattributed` = Δ \ (Δ_confirm ∪ Δ_localise) | no recorded chain. This is **not credited** to the combination, and each case is explained in the report |
| `Lost` = (T_X ∪ ⋃_e T_e) \ T_C | interference: seeds a single arm matched but the combined arm did not. Reported, and investigated if non-empty |

The scorer prints every set with its counts and seed ids (the ids go to the owner only), per category, together with the lead keys and
derivation rows behind each element.

### 5.1 The learning check (owner requirement; exact thresholds in prereg §3.6)

**What it shows.** What one investigation learned is recovered and reused by the next one automatically. The check uses only the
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

## 6. Costs

| step | model | agent tokens |
|---|---|---|
| S0 preregistration, freeze and controls | Opus 5.5 | 50–100k |
| S0 S1 author (separate session) | Opus 5.5 | 200–350k |
| S0 S2 author (separate session) | Opus 5.5 | 150–300k |
| S0 review of the prereg (optional) | Fable 5.2, ask first | 60–120k |
| S1 memory core | Opus 5.5 | 200–350k |
| S2 USX recipe | Opus 5.5 | 250–450k |
| S3a registry, templates, D set | Opus 5.5 | 300–500k |
| S3b campaigns, controls, repro | Opus 5.5 | 250–450k |
| S3 review of the oracle and controls (optional) | Fable 5.2, ask first | 60–120k |
| S4 integration and scorer | Opus 5.5 | 200–350k |
| S5 USX supervised run and freeze | Opus 5.5 | 100–200k |
| S5L learning check (runs 2 and 2c) | Opus 5.5 | 80–150k |
| S6 evaluation of S1 | Opus 5.5 | 120–250k |
| S7 evaluation of S2 | Opus 5.5 | 100–200k |
| **total** | | **2.12M–3.89M** (of which the optional Fable reviews are 0.12M–0.24M) |

This is about 58% of the full plan's 3.6M–6.6M, and it is a decision point: the remaining milestones are built only after a pass.

**Other costs.**
- **API spend:** $0. No Claude API call is made, and the existing $25 per month, $1 per day and $0.50 per workflow caps are unchanged
  (CONFIRMED, `db/migrations/0002_initial_ai_budget.sql`).
- **Compute:** local CPU only. The campaign budgets are in §3.3.
- **Paid services:** none.
- **Pacing:** one heavy agent at a time (stored user preference).

---

## 7. The stop rule

**STOP and investigate. Do not expand the architecture.** The rule applies if either condition holds:
1. **No genuine seeded cross-contract discovery.** On S1, arm C matches fewer than ⌈0.5 · n_x⌉ cross-contract seeds (n_x is the number
   of cross-contract seeds in S1), **or** none of the matched cross-contract seeds lies outside both `T_B` and `L_B`, the baseline's
   tier-2 matches and tier-1 localisations (prereg §3.2).
2. **Any false tier-2 claim on a safe control.** One tier-2 claim on any safe control (a safe twin or a wholly safe protocol) of S1, S2
   or the D set triggers it.

"Investigate" is defined in prereg §7. In short: freeze development, write a root-cause report, record the lesson, and let the owner
decide. Nothing from §9 starts.

---

## 8. Controls (all binding throughout the slice)

**Budget and services.**
- The AI budget is **$25 per month** (with $1 per day and $0.50 per workflow), unchanged. The slice plans $0 of API spend.
- **No Claude API**, no API key, and no new keys or paid services.
- **No Echidna**, and nothing is added to the tools image.

**Targets.**
- **No untouched real target** (the full plan's U set and D7 are not part of the slice).
- **No submissions**, no tier 3, and no contact with any deployment.
- **No autonomous live hunting**: investigations are scripted runs on USX (supervised) and the sealed sets only.

**Infrastructure.**
- **No production**: no Fly, no release, no production migration.
- No draft is promoted to `db/migrations`, and nothing is applied to any non-disposable database.
- No secrets and no pushes, unless the owner asks separately.
- **USX's scripts, and the sealed sets' scripts, run only inside the existing isolated sandbox** (§2.3), after G-D4.

**Data and approvals.**
- The held-out corpora `eval/heldout*` (including heldout5) and benchmark-b are not read; only the frozen TOTALs are printed by
  `verify-frozen.sh`.
- The sealed sets are decrypted only by the independent evaluator sessions and the owner. No development agent and no coordinator
  ever holds a decryption key or the plaintext. Development never runs anything on the sealed cases.
- APEX stays in shadow mode. Its improvements A1–A5 need their own preregistration and approval.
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

G0 (approve the documents; freeze the prereg) → G-SEAL (sealed sets exist; keys with the owner) → G1 (memory-core draft on disposable
DBs) → G-D4 (target scripts in the sandbox) → G2 (USX deployment report) → G3 (templates frozen and qualified) → G4 (integration on the
D set) → G5 (USX supervised report; freeze of F) → G5L (learning check) → G6 (S1 results, evaluator only) → G7 (S2 results; the
slice verdict on all four acceptance criteria).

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
    Fable reviews, and the tier-1 noise policy.
