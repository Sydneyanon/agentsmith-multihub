# usx-investigation-1: every available engine, together, on USX (Sherlock 273)

> **Label.** Real public content of `scroll-tech/usx-contracts` at `9e972566deb59b4d2c499015c2557c5e5f236e3c` and of its pinned
> submodules, served to the UNCHANGED acquisition code by the local GitHub stand-in (`gitFixtureFromClone`). **D2 was verified against
> the local stand-in serving a real clone, not GitHub itself.** Passive only: no RPC, no fork, no contact with the deployed contracts.
> Nothing is submitted or published. Disposable local database; the drafts 0009, 0010 and `w0-weirdness-identity` were applied to that
> database only, and it was dropped afterwards.

- **Run:** `4f2682e6-2f15-4144-9760-63fae4c76d6f` (final, run 3), created through `createRepositoryResearchRunIn` with
  `structuralAnalysis`, `slitherScan`, `dependencies` and `apexShadow`, and with the official scope (programme `sherlock:273`, the 20
  paths, the scope-page sha256 `1cdc8353…`). The APEX stage went through the real eligibility path: no local-development flag was set.
- **Process:** the real API process, plus the option-D remote worker with a run-scoped token (no database credential). After the run, the
  template reproduction round and the two Weirdness steps ran in direct mode on the verified tools image.
- **Command:** `scripts/local-research-demo.ts --slither-scan --apex-shadow --dependencies --dep … --reproduce --weirdness`.
  The 21 `--dep` clones are listed in `dependencies.json`.
- **Records:** `records.json` (everything read back through the HTTP API), `dependencies.json`, `hypotheses.json`, `evidence.json`,
  `dossier.json`/`dossier.md`, `apex-shadow.json`, `weirdness.json`, `reproduction.json` and `reproduction-raw/` (forge stdout and the
  generated harnesses).
- **Earlier runs:** runs 1 and 2 were the same command before the blockers below were fixed. Their differences are stated where they matter.

## 1. Acquisition and dependencies (C3)

**Parent.** 59 blobs, tree `6735846d…`, sealed; 43 Solidity files.

**Submodules.** Each one was cloned at exactly the gitlink commit of its parent's pinned tree (`git fetch --depth 1 <url> <sha>`), only
from public github.com repositories, never at a branch head. 21 clones served 24 pinned paths, because two paths repeat a repository
and commit. The unchanged resolver (`agentsmith-dependency-resolver/1`, digest `6b660f59…`) recorded the following.

| depth | path | repository@commit | status |
|---|---|---|---|
| 1 | lib/LayerZero-v2 | layerzero-labs/LayerZero-v2@3801b992 | acquired (1472 files) |
| 1 | lib/devtools | layerzero-labs/devtools@8b1a9948 | acquired (2661 files) |
| 1 | lib/forge-std | foundry-rs/forge-std@8bbcf6e3 | acquired |
| 1 | lib/openzeppelin-contracts | OpenZeppelin/openzeppelin-contracts@c64a1edb | acquired |
| 1 | lib/openzeppelin-contracts-upgradeable | OpenZeppelin/openzeppelin-contracts-upgradeable@e725abdd | acquired |
| 1 | lib/openzeppelin-contracts-v4 | OpenZeppelin/openzeppelin-contracts@dc44c9f1 | acquired |
| 1 | lib/openzeppelin-foundry-upgrades | OpenZeppelin/openzeppelin-foundry-upgrades@cbce1e00 | acquired |
| 1 | lib/solidity-bytes-utils | GNSPS/solidity-bytes-utils@fc502455 | acquired |
| 2 | 16 nested paths (forge-std ×5, ds-test, bats ×3, erc4626-tests ×3, halmos ×2, openzeppelin-contracts@c64a1edb under -upgradeable) | | acquired |
| 2 | lib/solidity-bytes-utils/lib/forge-std | foundry-rs/forge-std@ae570fec | **refused: `dependency_limit_reached`** (limit 24) |
| 3 | 5 paths (ds-test ×2, erc4626-tests, forge-std, halmos) | | **refused: `nested_depth_exceeded`** (limit 2) |

- **Remappings.** All 9 remappings in `remappings.txt` are usable, each pointing at an acquired dependency. This includes
  `@openzeppelin/contracts/`, which resolves to the NESTED `lib/openzeppelin-contracts-upgradeable/lib/openzeppelin-contracts/contracts/`.
- **Packages.** The 7 npm packages (`viem`, `axios`, …) are `unavailable`. They are unpinned and never fetched, and no Solidity file needs them.
- **Imports.** The dossier counts 175 imports: 80 in the snapshot, 85 from dependencies, 10 unresolved. All 10 unresolved imports are
  `forge-std/{Test,Script}.sol` in `test/` and `script/`, which are out of scope. Foundry remaps `forge-std/` implicitly to
  `lib/forge-std/src/`, and USX does not declare that remapping. **No in-scope file has an unresolved import.**
- **Nothing else was refused.** No host was disallowed and no file was refused.

## 2. In-scope coverage per engine (the 20 official files)

| engine (substrate) | coverage of the 20 in-scope files | abstentions by cause |
|---|---|---|
| Structural analysis: shared model, specialists (parser) | 20/20 parsed (43/43 files, no parse problem) | the protocol model (1.9 MB) and the shared model exceed the 1 MiB blob limit and are **not stored**; the dossier cannot list not-modelled constructs (`unsupported_features: not_recorded`) |
| Slither 0.11.3, real, sandboxed (Slither IR) | **20/20 compiled** with solc 0.8.30 (via the remappings and dependency sources) | 14 out-of-scope files did not compile: 10 `test/` and 4 `script/` files. All fail on the undeclared `forge-std/` import. For 3 of them, solc 0.8.30 failed first, then the fallback 0.8.28 was refused by the 0.8.30 pragmas of the files they import |
| APEX shadow (parser) | **2/20 files explored** (2/15 deployable contracts: the two facets); statements reached 6/93; entry points completed 0/9 | 7 contracts `abstained_at_deployment` (AssetManager, BridgedToken, StakedUSX, TreasuryDiamond, USX on `_disableInitializers`; ERC20Relayer on `_grantRole`; MockAssetManager on `IERC20(...)`; see erratum E1): `_disableInitializers` / `_grantRole` are inherited from OZ, which APEX does not read. 5 OFT contracts and TreasuryStorage: `no_entry_points`; the OFT contracts' whole surface is inherited from LayerZero OFT. Both facets: every entry point abstained on `_getStorage().x` (**diamond storage**). The shared model read was `unavailable` (not stored) |
| Weirdness v0, EXPERIMENTAL (parser) | the rules ran over the whole re-derived model (considered W1 59, W2 882, W3 7, W5a 12) | in runs 1 and 2 it would have abstained on the whole run (model not stored + dependency manifest): fixed. 0 questions on in-scope files |
| Execution validators (parser, same family as structural and Weirdness) | 15/15 in-scope leads challenged | 6 `no-independent-validator`; 9 `inconclusive` ("not modelled": inherited OZ modifiers, external calls) |
| Foundry template reproducer (EVM execution) | 1 in-scope lead fitted a template class (AssetManager.deposit). **0/20 in-scope files executed** | `unsupported_by_model` ("the constructor takes parameters"). 14 in-scope leads have a class with no preregistered template: **no independent validator for this class/shape** |

## 3. Per-engine scorecard

Every Slither lead and every structural and Weirdness lead now has a C2 lead key (agentsmith-lead-key/2).

- **Unique** means that no other engine raised the same lead key or the same contract.function.
- **Survived** means that an evaluator of a DIFFERENT substrate returned `supports`.
- **Noise** was judged by reading the cited code (below).
- The 0016 view labels evaluations by family name. This table groups them by underlying substrate instead: structural, the
  validators, Weirdness and APEX's interpreter all share the parser substrate.

| engine | found (in scope / total) | unique | survived independent challenge | reproduced (tier 2) | noise | abstained |
|---|---|---|---|---|---|---|
| Structural (parser) | 0 / 8 hypotheses | 8/8 | 0. Its 2 `supports` came from the parser validator (same substrate, **not counted**); Foundry, a different substrate, returned `weakens` (`consequence_not_demonstrated`) on both | 0 | 8/8: test `setUp`s, deploy scripts and an unguarded mock `pause` in `test/mocks` | — |
| Slither (Slither IR) | 15 / 45 hypotheses, plus 398 informational detections | 45/45 | 0. The parser validators returned 9 `inconclusive` and 6 `no-independent-validator`; Foundry abstained on 5 (`unsupported_by_model`) | 0 | 15/15 in scope judged noise or informational (below) | 14 out-of-scope files not compiled |
| APEX shadow (parser; measurement only) | 0 candidates, 0 would-be hypotheses; 14 overlaps (touch only, never support) | — | — | — | — | 13 abstentions (8 deployment, 5 diamond storage) |
| Weirdness v0, EXPERIMENTAL, scored separately (parser) | 0 / 5 questions | 5/5 | 0. The same-substrate validators returned 5 `inconclusive`; Foundry abstained on all 5 (out-of-scope test files do not compile; one constructor takes parameters) | 0 | 5/5: four are Foundry **test functions**; one is `PrivateGatewayScroll.initialize`, guarded by OZ's `initializer`, which the parser cannot see | — |
| Validators (parser; challenge only) | 15 in-scope leads challenged | — | — | — | — | 15/15 gave no verdict (inconclusive or no validator) |
| Foundry templates (EVM; challenge only) | 8 attempted (1 in scope) | — | 2 `weakens` (MockUSX.pause/unpause, out of scope) | 0 | — | 5 `unsupported_by_model`, 1 not compiled (a script) |

**How the 15 in-scope Slither leads were judged.** I read the cited code; this is not an execution.
- **zero-address checks (4):** `missing-zero-check` on the `AssetManager` and `ERC20Relayer` constructors (immutables). True as text, but
  informational.
- **reentrancy (8):**
  - 3 `reentrancy-events`/`-no-eth` in the facets and `ERC20Relayer.bridge`. The external calls go to the protocol's own `USX`, the
    configured asset manager or the Scroll gateway, behind role checks. Benign.
  - 5 on `src/mocks/MockAssetManager.sol`. This is an in-scope file of mock code, but USDC-only, with no callback surface.
- **`arbitrary-send-erc20` on `AssetManager.deposit`:** the function is `onlyTreasury`, and `from` is the configured treasury. By design.
- **`uninitialized-local` `_left` in `StakedUSX._pendingRewards`:** the default 0 is intended.
- **`incorrect-equality` `assets == 0 || shares == 0` in `StakedUSX._deposit`:** a zero-amount guard.

None of these reaches tier 2.

## 4. Combination effect, overlaps and disagreements

- **What the combination covers beyond the best single engine (Slither):** on the in-scope files, **nothing**. The in-scope union is
  exactly Slither's 15 leads. Structural and Weirdness add 13 hypotheses, all out of scope and all noise. APEX adds measurements: what
  it could not model, and 14 same-file and same-function "touches".
- **Overlaps:** zero. No lead key and no contract.function was raised by two engines. With nothing raised twice, the combination
  produced no corroboration of any kind, same-substrate or cross-substrate.
- **Disagreements, as they are:**
  - **MockUSX.pause/unpause** (out of scope): the parser validator says `supports` (an unprivileged caller reaches `_paused = true`).
    Foundry says `weakens` (`mech: true`, no privilege or state consequence demonstrated). They agree that the function is unguarded; they
    disagree on whether that is an access-control issue. Pausing a mock is not a privilege takeover, so Foundry's reading is the correct one.
  - On the 15 in-scope Slither leads the parser validators gave no verdict. That is an abstention, not a disagreement.
- **Before the fixes (runs 1 and 2):** the 45 Slither leads had no lead keys at all, so overlap could not even be computed, and
  reproduction saw only the structural leads.

## 5. Tiers

| tier | count |
|---|---|
| 1. hypothesis | 58 (15 in scope: all from Slither) |
| 2. reproduced technical issue (independent execution against the compiled contract, with a control) | **0** |
| 3. bounty-ready candidate | **0** (only the owner can approve one; nothing qualifies) |

No tier-2 item exists, so there was nothing to flag to the coordinator and no submission was drafted.

## 6. Blockers fixed (at the root, with regression tests)

1. **solc 0.8.30 was not pinned.** 19 of the 20 in-scope files pin it exactly, so Slither would have abstained on the target.
   - Fix: added it to `deploy/tools/tools.lock.json`, with the published solc-bin `list.json` sha256 `f3e987dc…c428f7`, and to the tools
     doc. The image was rebuilt and verified.
   - Side effects: caret 0.8 pragmas now select 0.8.30. The first rebuild refused with `NOT REPRODUCIBLE` (venv `dc5c805d…`, cause not
     found); a second clean build reproduced `cf7bfa80…`. Both are recorded in `docs/architecture/c4-tools-image.md`.
2. **The stand-in served one commit per repository.** USX pins openzeppelin-contracts at 2 commits and forge-std at 7.
   - Fix: `loopback-github.ts` now serves every added commit.
3. **The shared model was too large to store (1.9 MB against a 1 MiB blob limit).** Four consequences:
   - (a) Weirdness abstained on any run with a dependency manifest.
   - (b) The dossier claimed that "dependency acquisition was not requested".
   - (c) The API derived **no lead keys** for Slither leads.
   - (d) Template reproduction saw no Slither anchors.

   Fix: `readOrRederiveSharedModelOfRun` (pipeline.ts) re-derives the model from the run's sealed sources and its recorded dependency
   manifest (digest re-checked), and uses it only if BOTH recorded hashes match. It is used by Weirdness and by the API's Slither lead
   keys, and the dossier resolves imports against the manifest.
4. **The template reproducer compiled the anchor file without dependencies or remappings.** Every USX target failed to compile.
   - Fix: `compileTarget` now takes the run's compile context: the dependency Solidity files and the usable remappings. The
     preregistered files are unchanged.

Tooling (not an engine change): `scripts/local-research-demo.ts` gained the `--dependencies`/`--dep` options, the production APEX target
with its official scope, and the USX template-reproduction selection (by lead class only).

**Known and not fixed (out of the run's critical path):**
- The APEX worker child still reads the shared model as `unavailable`.
- Direct-mode `slither_scan` still reads it by blob only.
- The reproducer's abstention code `old_solidity_not_compiled` is used for any compile failure. It is a misnomer here, but it is
  recorded in earlier runs, so it was left.
- The template author refuses constructors with parameters, and initializer-based deployment is not modelled.

## 7. Honest verdict

**What this collection can do on real, audited, modern code.** It can:
- acquire a real Foundry project with 24 pinned dependencies, deterministically and with provenance;
- compile every in-scope file with the right pinned compiler;
- run real Slither in the sandbox;
- label scope correctly;
- keep the three tiers apart.

It produced 58 hypotheses and **zero** reproduced issues. Every in-scope lead is Slither boilerplate (zero-checks, event reentrancy,
by-design `transferFrom`) that a human dismisses in minutes.

**Where it is blind:**
- **Inherited behaviour:** OZ upgradeable initializers, `AccessControl` roles and `ERC4626`. APEX and the parser validators do not
  read dependency code, so they abstain or say "not modelled" on every guard.
- **Diamond storage:** `_getStorage().x` blocks every facet entry point in APEX.
- **LayerZero/OFT:** the 5 OFT contracts have no own state-changing surface for any engine to analyse; their behaviour is inherited.
- **Cross-contract accounting:** USX ↔ StakedUSX ↔ TreasuryDiamond ↔ AssetManager. No engine models multi-contract deployment, so the
  economically interesting code (reward distribution, share pricing, treasury flows) was never executed.
- **Templates:** the three preregistered templates fit nothing in scope (no-argument constructors and no-argument anchors only).

**Which engine is earning its place:**
- **Slither:** the only engine with any in-scope output. Its in-scope output was all noise here, but it gives honest coverage (20/20
  compiled).
- **C3:** the dependency stage is what made Slither's coverage possible.
- **APEX:** it is earning its place as a *measurement* of the blind spots (2/15 contracts), not as a finder.
- **Weirdness v0:** it stays where its quality gate put it. Its 5 questions are all on test code or on an OZ-guarded initializer.
- **The parser validators:** they cannot judge code that depends on inherited modifiers.
- **Structural:** on audited production code it contributes nothing in scope. That is correct (no FP in scope), but it is not discovery.

## 8. What this run needed from durable memory that did not exist (input for the next milestone)

1. **Content-addressed storage for models over 1 MiB** (chunked blobs). Without it every consumer must re-derive the model, and the
   APEX child cannot read it at all.
2. **A per-target compile profile**, recorded with the snapshot: `via_ir`, optimizer runs, and Foundry's implicit remappings
   (`forge-std/`). Slither and the reproducer compiled without via-IR, so the bytecode is not the deployed build profile.
3. **A per-target deployment recipe**: proxies, initializer arguments, role grants and the diamond's facet/selector table. Without it
   APEX and the templates abstain at deployment.
4. **A known-issues and prior-audit memory** for the programme (Sherlock 273's excluded and known issues, prior audit reports). Tier 3
   requires "not known or excluded", and nothing stores that.
5. **A durable human triage verdict per lead key**. The noise judgments in §3 exist only in this README; the next run on the same commit
   would show the same 15 leads as `unreviewed`.
6. **A memory of the dependency sources.** The 21 clones were fetched by hand, and the resolver's limits (24 dependencies, depth 2) cut
   6 paths that compilation did not need. There is no record of which dependency paths compilation actually uses, which would let the
   limits be spent on them.

## 9. Verification

- `npm run verify` with `TEST_DATABASE_URL` → **exit 0**. All six steps passed: lockfile, typecheck, tests, build, integration, and
  integration as the restricted role (51 files, 500 tests, 1 skipped).
- `bash eval/verify-frozen.sh` → exit 0.
- The six structural TOTALs, unchanged: dev 17/0/0/14, heldout 18/0/0/29, heldout2 31/8/6/51, heldout3 21/1/10/47, heldout4 20/1/18/40,
  benchmark-b 0/0/8/8. Only the totals were printed; the held-out corpora were not read.
- The tools, reproduction and Weirdness tests with `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image` → exit 0 (57 passed, 1 skipped). `scripts/tools-image.sh verify` → verified, with 0 secret-scan hits.

## Errata

- **E1 (2026-11-29, `vertical-slice-prereg`).** §2 originally said "8 contracts `abstained_at_deployment`". The true figure is **7**.
  The APEX shadow record (`apex-shadow.json`, `record.payload.result.contracts`) lists 15 deployable contracts: 2 `explored`, 7
  `abstained_at_deployment`, 6 `no_entry_points` (2 + 7 + 6 = 15; the step's `counts.abstentions` = 13 = 7 + 6). The record was right;
  the README sentence was wrong. Cause: the figure was written by hand, not read from the record, and was never re-checked against it
  (it is present unchanged since `963ca73`). It equals 15 − 2 − 5, i.e. subtracting only the five OFT contracts and omitting
  TreasuryStorage from the `no_entry_points` group (the most likely slip; how the number was produced is not recorded). The same
  sentence also attributed TreasuryStorage's `no_entry_points` to LayerZero inheritance; the record gives only "no state-changing entry
  points" for it. No other number in this README depends on the figure.
