> **Read first.** This dossier is of real public repository content (scroll-tech/usx-contracts) at commit 9e972566deb59b4d2c499015c2557c5e5f236e3c, served by a local GitHub stand-in because the session proxy blocks api.github.com; the D2 GitHub-tree verification therefore verified against the stand-in, not GitHub itself. Where the text below says "API-VERIFIED against GitHub", the API's GitHub client was pointed at that local stand-in.

# Research dossier: scroll-tech/usx-contracts @ 9e972566deb59b4d2c499015c2557c5e5f236e3c

Snapshot d1c52199-3272-43ff-a2d5-159811ec69bb: 67 files, manifest `03e45e4196d51da853db0d839b631ec92b44476530cc9bbdfb0e5818e2593dee`, database verification ok=true. Content hash `a0bcda8d0e5f450c6970f7d8546c2f5137b1dfe3788e2f825df3c3698284c37f`.

**Provenance.** Snapshot content: API-VERIFIED against GitHub (commit 9e972566deb59b4d2c499015c2557c5e5f236e3c, tree 6735846db4798e916c77148de55a1ecb400be566, 58 files matched, 0 content skips unverified, at 2026-11-29T01:02:46.831Z); analysis: api derived; challenge: api derived; external tool output: worker reported.

Analyzer: structural-solidity/2 (specialists 1 + storage-reference writes, execution validators 1); build commit not recorded.

**Analysis coverage: PARTIAL** — 43 Solidity files, 54 contracts, 488 functions analysed. This is NOT a complete investigation of the snapshot.
- Sources: 43 discovered, 43 analysed.
- Imports: 175 statements; 80 in the snapshot, 85 in acquired dependencies, **10 unresolved**: `script/DeployHelper.s.sol:4` "forge-std/Script.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `script/DeployPrivateGateway.s.sol:4` "forge-std/Script.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `script/DeployScroll.s.sol:4` "forge-std/Script.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `script/RunDeployment.s.sol:4` "forge-std/Script.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/LocalDeployTestSetup.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/USX.t.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/asset-manager/AssetManager.t.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/cloak/PrivateGatewayCloak.t.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/cloak/PrivateGatewayScroll.t.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it); `test/cloak/USXRebalancer.t.sol:4` "forge-std/Test.sol" (the import is not a file of the analysed snapshot and no remapping or dependency provides it).
- Dependencies: 24 resolved, **13 unresolved** (dependency_limit_reached 1, nested_depth_exceeded 5, package_unpinned 7): `lib/LayerZero-v2/lib/forge-std/lib/ds-test` [git_submodule, nested_depth_exceeded, not imported by an analysed source]; `lib/openzeppelin-contracts-upgradeable/lib/openzeppelin-contracts/lib/erc4626-tests` [git_submodule, nested_depth_exceeded, not imported by an analysed source]; `lib/openzeppelin-contracts-upgradeable/lib/openzeppelin-contracts/lib/forge-std` [git_submodule, nested_depth_exceeded, not imported by an analysed source]; `lib/openzeppelin-contracts-upgradeable/lib/openzeppelin-contracts/lib/halmos-cheatcodes` [git_submodule, nested_depth_exceeded, not imported by an analysed source]; `lib/openzeppelin-contracts-v4/lib/forge-std/lib/ds-test` [git_submodule, nested_depth_exceeded, not imported by an analysed source]; `lib/solidity-bytes-utils/lib/forge-std` [git_submodule, dependency_limit_reached, not imported by an analysed source]; `@types/node` [package, package_unpinned, not imported by an analysed source]; `axios` [package, package_unpinned, not imported by an analysed source]; `commander` [package, package_unpinned, not imported by an analysed source]; `dotenv` [package, package_unpinned, not imported by an analysed source]; `ts-node` [package, package_unpinned, not imported by an analysed source]; `typescript` [package, package_unpinned, not imported by an analysed source]; `viem` [package, package_unpinned, not imported by an analysed source].
- Not modelled by the structural analysis: not recorded.
- PARTIAL because: model_not_readable (1), unresolved_import (10), dependency_unresolved (13).
External tool: **slither@0.11.3** completed (solc 0.8.30): 45 leads, 398 informational detections counted, not stored.

Status counts (derived by the database view): unreviewed=56, weakened_by_static_check=2.

Assessments: open=56, weakened=2. Refuted leads are listed with their counterexample, never dropped; nothing is confirmed without a human outcome.

**Bounty scope:** sherlock:273: 20 files in scope (evidence https://audits.sherlock.xyz/bug-bounties/273 (recorded: docs/research-runs/usx-scope-evidence.md), sha256 `1cdc83533cb8e55f89b57ae3d643cc8b16e1bdd5ea7d6b64492cbf83c19170b3`). Leads: 15 in scope, 43 OUT OF SCOPE (not eligible bounty findings).

## Leads

### 1. AssetManagerTest.setUp - initializer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** AssetManagerTest.setUp sets the authority variable admin (test/asset-manager/AssetManager.t.sol:26) with no caller check and no one-time guard, so any account can call it (again) and take control.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (primary) `test/asset-manager/AssetManager.t.sol:26-26`: `admin = makeAddr("admin");`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-initializer@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-initializer inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-initializer abstained: re-initialisation by an unprivileged caller after a legitimate initialisation: not modelled: unresolved call makeAddr. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** Confirm the function is callable after deployment; Check whether a proxy or deployment script initialises atomically
**Alternative explanations.** Initialisation may be performed atomically in the deployment transaction, outside the analysed files
Human review: none recorded.

### 2. DeployHelper.initialize - initializer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** DeployHelper.initialize sets the state variable usx (script/DeployHelper.s.sol:23) with no caller check and no one-time guard, so any account can call it (again) and take control.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (primary) `script/DeployHelper.s.sol:23-23`: `usx = USX(_usx);`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-initializer@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-initializer inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-initializer abstained: re-initialisation by an unprivileged caller after a legitimate initialisation: not modelled: interface cast USX. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** Confirm the function is callable after deployment; Check whether a proxy or deployment script initialises atomically
**Alternative explanations.** Initialisation may be performed atomically in the deployment transaction, outside the analysed files
Human review: none recorded.

### 3. DeployScroll.run - access-control: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** DeployScroll.run writes the authority variable governance (script/DeployScroll.s.sol:51) and no caller-authorisation check dominates that statement.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (context) `script/DeployScroll.s.sol:116-116`: `function run() external {`
- evidence (supporting) `script/DeployScroll.s.sol:117-117`: `setUp();`
- evidence (primary) `script/DeployScroll.s.sol:51-51`: `governance = vm.envAddress("GOVERNANCE_ADDRESS");`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-access-control inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. old_solidity_not_compiled: no pinned solc the pragma allows compiled script/DeployScroll.s.sol. Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: external call vm.envAddress. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: old_solidity_not_compiled: no pinned solc the pragma allows compiled script/DeployScroll.s.sol. Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** Confirm the function is externally reachable in the deployed configuration; Check for an access control outside the analysed files (proxy admin, inherited unanalysed modifier)
**Alternative explanations.** The function may be intentionally permissionless; Authorisation may be enforced by a base contract that was not analysed
Human review: none recorded.

### 4. DeployScroll.setUp - initializer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** DeployScroll.setUp sets the state variable deployer (script/DeployScroll.s.sol:49) with no caller check and no one-time guard, so any account can call it (again) and take control.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (primary) `script/DeployScroll.s.sol:49-49`: `deployer = vm.envAddress("GOVERNANCE_ADDRESS");`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-initializer@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-initializer inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-initializer abstained: re-initialisation by an unprivileged caller after a legitimate initialisation: not modelled: external call vm.envAddress. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** Confirm the function is callable after deployment; Check whether a proxy or deployment script initialises atomically
**Alternative explanations.** Initialisation may be performed atomically in the deployment transaction, outside the analysed files
Human review: none recorded.

### 5. MockUSX.pause - access-control: WEAKENED (status: weakened_by_static_check) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** MockUSX.pause changes the state variable _paused (privileged-looking function name "pause") (test/mocks/MockUSXInfra.sol:34) and no caller-authorisation check dominates that statement.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (context) `test/mocks/MockUSXInfra.sol:33-33`: `function pause() external override {`
- evidence (primary) `test/mocks/MockUSXInfra.sol:34-34`: `_paused = true;`

**Supporting evidence.**
- execution-challenge-access-control@1 (agentsmith-solidity-parser; the SAME analysis family as the generator): **supports** citing `test/mocks/MockUSXInfra.sol:34-34`. unprivileged-caller execution (reachability of the sensitive statement): an unprivileged caller runs pause to completion and reaches test/mocks/MockUSXInfra.sol:34: the flagged statement executed. Trace: note: this shows REACHABILITY by an unprivileged caller; whether the statement is a privileged action is the specialist's classification, not something execution can prove | deployment: privileged address is a third party; constructor run by it | attacker calls pause(...) -> completes without reverting.

**Contradicting evidence.**
- foundry-forge@1.5.1+oracle-da56c71fc8c3 (evm-execution; another analysis family than the generator): **weakens** citing `test/mocks/MockUSXInfra.sol:34-34`. Preregistered T-AC-ROLE@1 (O-PRIV-B@1) did NOT fire in two identical pinned runs; reason consequence_not_demonstrated. An oracle that does not fire is at most "weakens" (never contradicts). Observations: deployed=true, setupOk=true, mech=true, state=false, priv=false, noopPriv=false, cprivAnchor=true, cprivProbe=false, profit=false.

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **supports**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **weakens**

**Corroboration.** 0 from another family, 1 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-access-control supports (api verified), foundry-forge weakens (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **weakens**. Preregistered T-AC-ROLE@1 (O-PRIV-B@1) did NOT fire in two identical pinned runs; reason consequence_not_demonstrated. An oracle that does not fire is at most "weakens" (never contradicts). Observations: deployed=true, setupOk=true, mech=true, state=false, priv=false, noopPriv=false, cprivAnchor=true, cprivProbe=false, profit=false.

**Assessment.** Weakened: a validator executed the claimed path and did not observe the claimed effect, but nothing executed contradicts it. The lead stays open.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- The validator shares the generator's analysis family (agentsmith-solidity-parser): a misreading by that substrate would affect both.
- No review is recorded.

**Required checks.** Confirm the function is externally reachable in the deployed configuration; Check for an access control outside the analysed files (proxy admin, inherited unanalysed modifier)
**Alternative explanations.** The function may be intentionally permissionless; Authorisation may be enforced by a base contract that was not analysed
Human review: none recorded.

### 6. MockUSX.unpause - access-control: WEAKENED (status: weakened_by_static_check) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** MockUSX.unpause changes the state variable _paused (privileged-looking function name "unpause") (test/mocks/MockUSXInfra.sol:38) and no caller-authorisation check dominates that statement.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (context) `test/mocks/MockUSXInfra.sol:37-37`: `function unpause() external override {`
- evidence (primary) `test/mocks/MockUSXInfra.sol:38-38`: `_paused = false;`

**Supporting evidence.**
- execution-challenge-access-control@1 (agentsmith-solidity-parser; the SAME analysis family as the generator): **supports** citing `test/mocks/MockUSXInfra.sol:38-38`. unprivileged-caller execution (reachability of the sensitive statement): an unprivileged caller runs unpause to completion and reaches test/mocks/MockUSXInfra.sol:38: the flagged statement executed. Trace: note: this shows REACHABILITY by an unprivileged caller; whether the statement is a privileged action is the specialist's classification, not something execution can prove | deployment: privileged address is a third party; constructor run by it | attacker calls unpause(...) -> completes without reverting.

**Contradicting evidence.**
- foundry-forge@1.5.1+oracle-da56c71fc8c3 (evm-execution; another analysis family than the generator): **weakens** citing `test/mocks/MockUSXInfra.sol:38-38`. Preregistered T-AC-ROLE@1 (O-PRIV-B@1) did NOT fire in two identical pinned runs; reason consequence_not_demonstrated. An oracle that does not fire is at most "weakens" (never contradicts). Observations: deployed=true, setupOk=true, mech=true, state=false, priv=false, noopPriv=false, cprivAnchor=true, cprivProbe=false, profit=false.

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **supports**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **weakens**

**Corroboration.** 0 from another family, 1 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-access-control supports (api verified), foundry-forge weakens (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **weakens**. Preregistered T-AC-ROLE@1 (O-PRIV-B@1) did NOT fire in two identical pinned runs; reason consequence_not_demonstrated. An oracle that does not fire is at most "weakens" (never contradicts). Observations: deployed=true, setupOk=true, mech=true, state=false, priv=false, noopPriv=false, cprivAnchor=true, cprivProbe=false, profit=false.

**Assessment.** Weakened: a validator executed the claimed path and did not observe the claimed effect, but nothing executed contradicts it. The lead stays open.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- The validator shares the generator's analysis family (agentsmith-solidity-parser): a misreading by that substrate would affect both.
- No review is recorded.

**Required checks.** Confirm the function is externally reachable in the deployed configuration; Check for an access control outside the analysed files (proxy admin, inherited unanalysed modifier)
**Alternative explanations.** The function may be intentionally permissionless; Authorisation may be enforced by a base contract that was not analysed
Human review: none recorded.

### 7. PrivateGatewayCloakTest.setUp - initializer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** PrivateGatewayCloakTest.setUp sets the state variable usdc (test/cloak/PrivateGatewayCloak.t.sol:27) with no caller check and no one-time guard, so any account can call it (again) and take control.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayCloak.t.sol:27-27`: `usdc = new MockUSDC();`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-initializer@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-initializer inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-initializer abstained: re-initialisation by an unprivileged caller after a legitimate initialisation: not modelled: expression new. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** Confirm the function is callable after deployment; Check whether a proxy or deployment script initialises atomically
**Alternative explanations.** Initialisation may be performed atomically in the deployment transaction, outside the analysed files
Human review: none recorded.

### 8. PrivateGatewayScrollTest.setUp - initializer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** PrivateGatewayScrollTest.setUp sets the state variable usdc (test/cloak/PrivateGatewayScroll.t.sol:35) with no caller check and no one-time guard, so any account can call it (again) and take control.

**Hypothesis.** **Generated by** solidity-structural-specialists@1 (deterministic_rule; analysis family agentsmith-solidity-parser, method structural-pattern-rules). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayScroll.t.sol:35-35`: `usdc = new MockUSDC();`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-initializer@1: analysis family agentsmith-solidity-parser, method bounded-execution; the SAME analysis family as the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim api derived; evaluations: execution-challenge-initializer inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-initializer abstained: re-initialisation by an unprivileged caller after a legitimate initialisation: not modelled: expression new. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** Confirm the function is callable after deployment; Check whether a proxy or deployment script initialises atomically
**Alternative explanations.** Initialisation may be performed atomically in the deployment transaction, outside the analysed files
Human review: none recorded.

### 9.  - weirdness-w1: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** QUESTION (Weirdness W1, high): Why does PrivateGatewayScroll.initialize(address,uint256,uint256,uint256) (src/cloak/PrivateGatewayScroll.sol:213) lack a caller restriction (a modifier or a check on msg.sender), when 3 of 3 comparable function(s) in PrivateGatewayScroll have it (PrivateGatewayScroll.updateFeePercentage(uint256), PrivateGatewayScroll.updateMaxFeeAmount(uint256), PrivateGatewayScroll.updateMinUSDCAmount(uint256)), writing the same state (feePercentage, maxFeeAmount, minUSDCAmount)?

**Hypothesis.** **Generated by** weirdness-rules@0 (deterministic_rule; analysis family not recorded). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:213-213`: `function initialize(`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; unknown analysis family; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (direct worker).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: modifier initializer is not defined in the analysed files. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent challenge as access-control; a reason for the difference (intended design, other guard, other path)
**Alternative explanations.** the difference is intended; the guard or bound lives elsewhere (caller, modifier, other contract); the comparison set is not truly comparable
Human review: none recorded.

### 10.  - weirdness-w1: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** QUESTION (Weirdness W1, low): Why does PrivateGatewayCloakTest.test_confirmDeposit_happy_path_sets_flag_and_emits_event() (test/cloak/PrivateGatewayCloak.t.sol:87) lack a caller restriction (a modifier or a check on msg.sender), when 7 of 9 comparable function(s) in PrivateGatewayCloakTest have it (PrivateGatewayCloakTest.test_rebalance_happy_path_withdraws_usdc_to_rebalancer(), PrivateGatewayCloakTest.test_rebalance_reverts_when_rebalancer_not_set(), PrivateGatewayCloakTest.test_updateRebalancer_only_admin_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_happy_path_calls_l2_gateway_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_already_withdrawn(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_caller_not_withdrawer(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_deposit_not_confirmed()), writing the same state (_xDomainMessageSender, confirmedDeposits)?

**Hypothesis.** **Generated by** weirdness-rules@0 (deterministic_rule; analysis family not recorded). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayCloak.t.sol:87-87`: `function test_confirmDeposit_happy_path_sets_flag_and_emits_event() public {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; unknown analysis family; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (direct worker).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: external call messenger.setXDomainMessageSender. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent challenge as access-control; a reason for the difference (intended design, other guard, other path)
**Alternative explanations.** the difference is intended; the guard or bound lives elsewhere (caller, modifier, other contract); the comparison set is not truly comparable
Human review: none recorded.

### 11.  - weirdness-w1: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** QUESTION (Weirdness W1, low): Why does PrivateGatewayCloakTest.test_confirmDeposit_reverts_when_caller_not_messenger() (test/cloak/PrivateGatewayCloak.t.sol:65) lack a caller restriction (a modifier or a check on msg.sender), when 7 of 9 comparable function(s) in PrivateGatewayCloakTest have it (PrivateGatewayCloakTest.test_rebalance_happy_path_withdraws_usdc_to_rebalancer(), PrivateGatewayCloakTest.test_rebalance_reverts_when_rebalancer_not_set(), PrivateGatewayCloakTest.test_updateRebalancer_only_admin_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_happy_path_calls_l2_gateway_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_already_withdrawn(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_caller_not_withdrawer(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_deposit_not_confirmed()), writing the same state (confirmedDeposits)?

**Hypothesis.** **Generated by** weirdness-rules@0 (deterministic_rule; analysis family not recorded). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayCloak.t.sol:65-65`: `function test_confirmDeposit_reverts_when_caller_not_messenger() public {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; unknown analysis family; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (direct worker).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: external call vm.expectRevert. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent challenge as access-control; a reason for the difference (intended design, other guard, other path)
**Alternative explanations.** the difference is intended; the guard or bound lives elsewhere (caller, modifier, other contract); the comparison set is not truly comparable
Human review: none recorded.

### 12.  - weirdness-w1: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** QUESTION (Weirdness W1, low): Why does PrivateGatewayCloakTest.test_confirmDeposit_reverts_when_xdomain_sender_not_counterpart() (test/cloak/PrivateGatewayCloak.t.sol:70) lack a caller restriction (a modifier or a check on msg.sender), when 7 of 9 comparable function(s) in PrivateGatewayCloakTest have it (PrivateGatewayCloakTest.test_rebalance_happy_path_withdraws_usdc_to_rebalancer(), PrivateGatewayCloakTest.test_rebalance_reverts_when_rebalancer_not_set(), PrivateGatewayCloakTest.test_updateRebalancer_only_admin_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_happy_path_calls_l2_gateway_and_emits_event(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_already_withdrawn(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_caller_not_withdrawer(), PrivateGatewayCloakTest.test_withdrawUSX_reverts_when_deposit_not_confirmed()), writing the same state (_xDomainMessageSender, confirmedDeposits)?

**Hypothesis.** **Generated by** weirdness-rules@0 (deterministic_rule; analysis family not recorded). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayCloak.t.sol:70-70`: `function test_confirmDeposit_reverts_when_xdomain_sender_not_counterpart()`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; unknown analysis family; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (direct worker).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: external call messenger.setXDomainMessageSender. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent challenge as access-control; a reason for the difference (intended design, other guard, other path)
**Alternative explanations.** the difference is intended; the guard or bound lives elsewhere (caller, modifier, other contract); the comparison set is not truly comparable
Human review: none recorded.

### 13.  - weirdness-w1: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** QUESTION (Weirdness W1, low): Why does PrivateGatewayScrollTest.test_transferUSDC_reverts_when_no_encryption_key_registered() (test/cloak/PrivateGatewayScroll.t.sol:375) lack a caller restriction (a modifier or a check on msg.sender), when 19 of 19 comparable function(s) in PrivateGatewayScrollTest have it (PrivateGatewayScrollTest.test_getEncryptionKey_reverts_when_unknown_or_deprecated(), PrivateGatewayScrollTest.test_getSupportedTokens_and_swapRouters_after_updates(), PrivateGatewayScrollTest.test_only_admin_can_update_parameters_and_withdrawTokens(), PrivateGatewayScrollTest.test_only_key_manager_can_register_encryption_key(), PrivateGatewayScrollTest.test_registerNewEncryptionKey_and_getters(), PrivateGatewayScrollTest.test_registerNewEncryptionKey_reverts_on_invalid_length(), PrivateGatewayScrollTest.test_transferToken_eth_happy_path_swaps_and_bridges(), PrivateGatewayScrollTest.test_transferToken_eth_reverts_when_msgValue_mismatch(), PrivateGatewayScrollTest.test_transferToken_noneth_happy_path_swaps_and_bridges(), PrivateGatewayScrollTest.test_transferToken_reverts_when_router_not_supported(), PrivateGatewayScrollTest.test_transferToken_reverts_when_swap_fails(), PrivateGatewayScrollTest.test_transferToken_reverts_when_token_not_supported(), PrivateGatewayScrollTest.test_transferUSDC_fee_capped_by_maxFeeAmount(), PrivateGatewayScrollTest.test_transferUSDC_happy_path_deposits_and_sends_message(), PrivateGatewayScrollTest.test_transferUSDC_reverts_when_amount_below_min(), PrivateGatewayScrollTest.test_transferUSDC_reverts_when_key_not_latest(), PrivateGatewayScrollTest.test_updateFeePercentage_bounds_and_event(), PrivateGatewayScrollTest.test_updateMaxFeeAmount_emits_event(), PrivateGatewayScrollTest.test_updateMinUSDCAmount_emits_event()), writing the same state (nonce)?

**Hypothesis.** **Generated by** weirdness-rules@0 (deterministic_rule; analysis family not recorded). Cited code:
- evidence (primary) `test/cloak/PrivateGatewayScroll.t.sol:375-375`: `function test_transferUSDC_reverts_when_no_encryption_key_registered()`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; unknown analysis family; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (direct worker).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): not modelled: unresolved call deal. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent challenge as access-control; a reason for the difference (intended design, other guard, other path)
**Alternative explanations.** the difference is intended; the guard or bound lives elsewhere (caller, modifier, other contract); the comparison set is not truly comparable
Human review: none recorded.

### 14. AssetManager.deposit - slither-arbitrary-send-erc20: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither arbitrary-send-erc20 (High impact, High confidence) in AssetManager.deposit: AssetManager.deposit(uint256) (src/asset-manager/AssetManager.sol#140-154) uses arbitrary from in transferFrom: IERC20(USDC).safeTransferFrom(treasury,address(this),_usdcAmount) (src/asset-manager/AssetManager.sol#141)

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/asset-manager/AssetManager.sol:140-154`: `function deposit(uint256 _usdcAmount) external onlyTreasury {
        IERC20(USDC).safeTransferFrom(treasury, address(this), _usdcAmount);
 `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-access-control@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-access-control inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-access-control abstained: unprivileged-caller execution (reachability of the sensitive statement): the sensitive statement is not reachable even by the privileged deployer in the model (revert at line 77), so the model cannot judge it. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 15. PrivateGatewayCloak.rebalance - slither-incorrect-equality: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither incorrect-equality (Medium impact, High confidence) in PrivateGatewayCloak.rebalance: PrivateGatewayCloak.rebalance() (src/cloak/PrivateGatewayCloak.sol#252-265) uses a dangerous strict equality:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayCloak.sol:252-265`: `function rebalance() external onlyRole(REBALANCE_ROLE) {
        uint256 usdcBalance = IERC20(USDC).balanceOf(address(this));
        if (us`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for strict-equality leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 16. StakedUSX._deposit - slither-incorrect-equality: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither incorrect-equality (Medium impact, High confidence) in StakedUSX._deposit: StakedUSX._deposit(address,address,uint256,uint256) (src/StakedUSX.sol#315-325) uses a dangerous strict equality:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/StakedUSX.sol:315-325`: `function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal nonReentrant override {
        if (assets == 0`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for strict-equality leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 17. IL1ERC20GatewayValidium.depositERC20 - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in IL1ERC20GatewayValidium.depositERC20: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/IL1ERC20GatewayValidium.sol:24-30`: `function depositERC20(
        address _token,
        bytes memory _to,
        uint256 _amount,
        uint256 _gasLimit,
        uint256`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 18. IL2ERC20GatewayValidium.withdrawERC20 - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in IL2ERC20GatewayValidium.withdrawERC20: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/IL2ERC20GatewayValidium.sol:24-29`: `function withdrawERC20(
        address token,
        address to,
        uint256 amount,
        uint256 gasLimit
    ) external payable;`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 19. IScrollMessengerValidium.sendMessage - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in IScrollMessengerValidium.sendMessage: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/IScrollMessengerValidium.sol:23-28`: `function sendMessage(
        address target,
        uint256 value,
        bytes calldata message,
        uint256 gasLimit
    ) external`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 20. MockSwapRouter.swapToUSDC - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in MockSwapRouter.swapToUSDC: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:143-155`: `function swapToUSDC(
        uint256 amountIn,
        address tokenIn,
        address usdc
    ) external payable {
        // For ERC20 s`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 21. MockSwapRouterReverting.swapToUSDC - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in MockSwapRouterReverting.swapToUSDC: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:159-165`: `function swapToUSDC(
        uint256,
        address,
        address
    ) external payable {
        revert("swap failed");
    }`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 22. MockUSXSwapRouter.swapToUSX - slither-locked-ether: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither locked-ether (Medium impact, High confidence) in MockUSXSwapRouter.swapToUSX: Contract locking ether found:

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockUSXInfra.sol:71-79`: `function swapToUSX(
        uint256 amountIn,
        address usdc,
        address usx,
        uint256 rate
    ) external payable {
     `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for locked-ether leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 23. AssetManager - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in AssetManager: AssetManager.constructor(address,address)._USDC (src/asset-manager/AssetManager.sol#84) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/asset-manager/AssetManager.sol:84-84`: `constructor(address _USDC, address _treasury) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 24. AssetManager - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in AssetManager: AssetManager.constructor(address,address)._treasury (src/asset-manager/AssetManager.sol#84) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/asset-manager/AssetManager.sol:84-84`: `constructor(address _USDC, address _treasury) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 25. ERC20Relayer - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in ERC20Relayer: ERC20Relayer.constructor(address,address,address)._gateway (src/misc/ERC20Relayer.sol#70) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/misc/ERC20Relayer.sol:70-70`: `constructor(address _gateway, address _token, address _recipient) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 26. ERC20Relayer - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in ERC20Relayer: ERC20Relayer.constructor(address,address,address)._token (src/misc/ERC20Relayer.sol#70) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/misc/ERC20Relayer.sol:70-70`: `constructor(address _gateway, address _token, address _recipient) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 27. MockL1ERC20GatewayValidium - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in MockL1ERC20GatewayValidium: MockL1ERC20GatewayValidium.constructor(address)._messenger (test/mocks/MockScrollValidiumInfra.sol#67) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:67-67`: `constructor(address _messenger) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 28. MockL1ERC20GatewayValidium - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in MockL1ERC20GatewayValidium: MockL1ERC20GatewayValidium.setMessenger(address)._messenger (test/mocks/MockScrollValidiumInfra.sol#71) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:71-71`: `function setMessenger(address _messenger) external {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 29. MockL2ERC20GatewayValidium - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in MockL2ERC20GatewayValidium: MockL2ERC20GatewayValidium.constructor(address)._messenger (test/mocks/MockScrollValidiumInfra.sol#113) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:113-113`: `constructor(address _messenger) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 30. MockL2ERC20GatewayValidium - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in MockL2ERC20GatewayValidium: MockL2ERC20GatewayValidium.setMessenger(address)._messenger (test/mocks/MockScrollValidiumInfra.sol#117) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:117-117`: `function setMessenger(address _messenger) external {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 31. MockScrollMessengerValidium - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in MockScrollMessengerValidium: MockScrollMessengerValidium.setXDomainMessageSender(address).sender (test/mocks/MockScrollValidiumInfra.sol#25) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:25-25`: `function setXDomainMessageSender(address sender) external {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 32. PrivateGatewayCloak - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayCloak: PrivateGatewayCloak.constructor(address,address,address,address)._USDC (src/cloak/PrivateGatewayCloak.sol#138) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayCloak.sol:138-138`: `address _USDC,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 33. PrivateGatewayCloak - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayCloak: PrivateGatewayCloak.constructor(address,address,address,address)._USX (src/cloak/PrivateGatewayCloak.sol#139) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayCloak.sol:139-139`: `address _USX,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 34. PrivateGatewayCloak - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayCloak: PrivateGatewayCloak.constructor(address,address,address,address)._counterpart (src/cloak/PrivateGatewayCloak.sol#141) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayCloak.sol:141-141`: `address _counterpart`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 35. PrivateGatewayCloak - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayCloak: PrivateGatewayCloak.constructor(address,address,address,address)._erc20Gateway (src/cloak/PrivateGatewayCloak.sol#140) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayCloak.sol:140-140`: `address _erc20Gateway,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 36. PrivateGatewayScroll - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayScroll: PrivateGatewayScroll.constructor(address,address,address,address)._USDC (src/cloak/PrivateGatewayScroll.sol#197) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:197-197`: `address _USDC,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 37. PrivateGatewayScroll - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayScroll: PrivateGatewayScroll.constructor(address,address,address,address)._USX (src/cloak/PrivateGatewayScroll.sol#198) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:198-198`: `address _USX,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 38. PrivateGatewayScroll - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayScroll: PrivateGatewayScroll.constructor(address,address,address,address)._counterpart (src/cloak/PrivateGatewayScroll.sol#200) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:200-200`: `address _counterpart`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 39. PrivateGatewayScroll - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in PrivateGatewayScroll: PrivateGatewayScroll.constructor(address,address,address,address)._erc20Gateway (src/cloak/PrivateGatewayScroll.sol#199) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:199-199`: `address _erc20Gateway,`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 40. USXRebalancer - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in USXRebalancer: USXRebalancer.constructor(address,address,address)._USDC (src/cloak/USXRebalancer.sol#115) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/USXRebalancer.sol:115-115`: `constructor(address _USDC, address _USX, address _erc20Gateway) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 41. USXRebalancer - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in USXRebalancer: USXRebalancer.constructor(address,address,address)._USX (src/cloak/USXRebalancer.sol#115) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/USXRebalancer.sol:115-115`: `constructor(address _USDC, address _USX, address _erc20Gateway) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 42. USXRebalancer - slither-missing-zero-check: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither missing-zero-check (Low impact, Medium confidence) in USXRebalancer: USXRebalancer.constructor(address,address,address)._erc20Gateway (src/cloak/USXRebalancer.sol#115) lacks a zero-check on :

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/USXRebalancer.sol:115-115`: `constructor(address _USDC, address _USX, address _erc20Gateway) {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for missing-zero-check leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 43. MockAssetManager.deposit - slither-reentrancy-benign: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-benign (Low impact, Medium confidence) in MockAssetManager.deposit: Reentrancy in MockAssetManager.deposit(uint256) (src/mocks/MockAssetManager.sol#29-45):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/mocks/MockAssetManager.sol:29-45`: `function deposit(uint256 _usdcAmount) external {
        // Allow zero amount deposits (no-op)
        if (_usdcAmount == 0) {
            r`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call USDC.transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 44. MockAssetManager.withdraw - slither-reentrancy-benign: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-benign (Low impact, Medium confidence) in MockAssetManager.withdraw: Reentrancy in MockAssetManager.withdraw(uint256) (src/mocks/MockAssetManager.sol#49-67):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/mocks/MockAssetManager.sol:49-67`: `function withdraw(uint256 _usdcAmount) external {
        require(_usdcAmount <= currentBalance, "Insufficient balance");

        // Allow `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call USDC.transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 45. MockL1ERC20GatewayValidium.depositERC20 - slither-reentrancy-benign: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither reentrancy-benign (Low impact, Medium confidence) in MockL1ERC20GatewayValidium.depositERC20: Reentrancy in MockL1ERC20GatewayValidium.depositERC20(address,bytes,uint256,uint256,uint256) (test/mocks/MockScrollValidiumInfra.sol#75-95):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:75-95`: `function depositERC20(
        address _token,
        bytes memory _to,
        uint256 _amount,
        uint256 _gasLimit,
        uint256`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call IERC20(_token).transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 46. MockL2ERC20GatewayValidium.withdrawERC20 - slither-reentrancy-benign: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither reentrancy-benign (Low impact, Medium confidence) in MockL2ERC20GatewayValidium.withdrawERC20: Reentrancy in MockL2ERC20GatewayValidium.withdrawERC20(address,address,uint256,uint256) (test/mocks/MockScrollValidiumInfra.sol#121-139):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:121-139`: `function withdrawERC20(
        address token,
        address to,
        uint256 amount,
        uint256 gasLimit
    ) external payable {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call IERC20(token).transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 47. PrivateGatewayScroll._transferUSDC - slither-reentrancy-benign: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither reentrancy-benign (Low impact, Medium confidence) in PrivateGatewayScroll._transferUSDC: Reentrancy in PrivateGatewayScroll._transferUSDC(uint256,PrivateGatewayScroll.EncryptedReceiver,PrivateGatewayScroll.EncryptedReceiver) (src/cloak/PrivateGatewayScroll.sol#503-560):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/cloak/PrivateGatewayScroll.sol:503-560`: `function _transferUSDC(
        uint256 amount,
        EncryptedReceiver memory usxReceiver,
        EncryptedReceiver memory usdcReceiver
`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: the entry function's parameters could not be modelled The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 48. AssetManagerAllocatorFacet.setAssetManager - slither-reentrancy-events: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-events (Low impact, Medium confidence) in AssetManagerAllocatorFacet.setAssetManager: Reentrancy in AssetManagerAllocatorFacet.setAssetManager(address) (src/facets/AssetManagerAllocatorFacet.sol#34-54):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/facets/AssetManagerAllocatorFacet.sol:34-54`: `function setAssetManager(address _assetManager) external onlyGovernance {
        if (_assetManager == address(0)) revert ZeroAddress();
   `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (member _getStorage().governance); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 49. ERC20Relayer.bridge - slither-reentrancy-events: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-events (Low impact, Medium confidence) in ERC20Relayer.bridge: Reentrancy in ERC20Relayer.bridge() (src/misc/ERC20Relayer.sol#85-96):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/misc/ERC20Relayer.sol:85-96`: `function bridge() external onlyRole(BRIDGE_ROLE) {
        uint256 amount = IERC20(TOKEN).balanceOf(address(this));
        IERC20(TOKEN).fo`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (modifier onlyRole is not defined in the analysed files); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 50. MockAssetManager.deposit - slither-reentrancy-events: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-events (Low impact, Medium confidence) in MockAssetManager.deposit: Reentrancy in MockAssetManager.deposit(uint256) (src/mocks/MockAssetManager.sol#29-45):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/mocks/MockAssetManager.sol:29-45`: `function deposit(uint256 _usdcAmount) external {
        // Allow zero amount deposits (no-op)
        if (_usdcAmount == 0) {
            r`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call USDC.transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 51. MockAssetManager.withdraw - slither-reentrancy-events: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-events (Low impact, Medium confidence) in MockAssetManager.withdraw: Reentrancy in MockAssetManager.withdraw(uint256) (src/mocks/MockAssetManager.sol#49-67):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/mocks/MockAssetManager.sol:49-67`: `function withdraw(uint256 _usdcAmount) external {
        require(_usdcAmount <= currentBalance, "Insufficient balance");

        // Allow `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call USDC.transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 52. MockAssetManager.withdraw - slither-reentrancy-no-eth: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-no-eth (Medium impact, Medium confidence) in MockAssetManager.withdraw: Reentrancy in MockAssetManager.withdraw(uint256) (src/mocks/MockAssetManager.sol#49-67):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/mocks/MockAssetManager.sol:49-67`: `function withdraw(uint256 _usdcAmount) external {
        require(_usdcAmount <= currentBalance, "Insufficient balance");

        // Allow `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (external call USDC.transferFrom); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 53. RewardDistributorFacet._distributeRewards - slither-reentrancy-no-eth: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither reentrancy-no-eth (Medium impact, Medium confidence) in RewardDistributorFacet._distributeRewards: Reentrancy in RewardDistributorFacet._distributeRewards(uint256) (src/facets/RewardDistributorFacet.sol#107-139):

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/facets/RewardDistributorFacet.sol:107-139`: `function _distributeRewards(uint256 rewards) internal {
        TreasuryStorage.TreasuryStorageStruct storage $ = _getStorage();

        //`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- reentrancy-execution-validator@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: reentrancy-execution-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- reentrancy-execution-validator abstained: The validator abstained: some scenarios could not be modelled (statement asm); the rest found no exploit The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 54. MockL1ERC20GatewayValidium.depositERC20 - slither-unchecked-transfer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither unchecked-transfer (High impact, Medium confidence) in MockL1ERC20GatewayValidium.depositERC20: MockL1ERC20GatewayValidium.depositERC20(address,bytes,uint256,uint256,uint256) (test/mocks/MockScrollValidiumInfra.sol#75-95) ignores return value by IERC20(_token).transferFrom(msg.sender,address(this),_amount) (test/mocks/MockScrollValidiumInfra.sol#83)

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:75-95`: `function depositERC20(
        address _token,
        bytes memory _to,
        uint256 _amount,
        uint256 _gasLimit,
        uint256`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-unchecked-call@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-unchecked-call inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-unchecked-call abstained: failing low-level call: does the function still complete and advance state or retain ether?: not modelled: external call IERC20(_token).transferFrom. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 55. MockL2ERC20GatewayValidium.withdrawERC20 - slither-unchecked-transfer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither unchecked-transfer (High impact, Medium confidence) in MockL2ERC20GatewayValidium.withdrawERC20: MockL2ERC20GatewayValidium.withdrawERC20(address,address,uint256,uint256) (test/mocks/MockScrollValidiumInfra.sol#121-139) ignores return value by IERC20(token).transferFrom(msg.sender,address(this),amount) (test/mocks/MockScrollValidiumInfra.sol#128)

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:121-139`: `function withdrawERC20(
        address token,
        address to,
        uint256 amount,
        uint256 gasLimit
    ) external payable {`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-unchecked-call@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-unchecked-call inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-unchecked-call abstained: failing low-level call: does the function still complete and advance state or retain ether?: not modelled: external call IERC20(token).transferFrom. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: unsupported_by_model: the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup. Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 56.  - slither-unchecked-transfer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither unchecked-transfer (High impact, Medium confidence) in MockSwapRouter.swapToUSDC (2 instances): MockSwapRouter.swapToUSDC(uint256,address,address) (test/mocks/MockScrollValidiumInfra.sol#143-155) ignores return value by IERC20(usdc).transfer(msg.sender,amountIn) (test/mocks/MockScrollValidiumInfra.sol#154)

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockScrollValidiumInfra.sol:143-155`: `function swapToUSDC(
        uint256 amountIn,
        address tokenIn,
        address usdc
    ) external payable {
        // For ERC20 s`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-unchecked-call@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-unchecked-call inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. unsupported_by_model: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only). Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-unchecked-call abstained: failing low-level call: does the function still complete and advance state or retain ether?: not modelled: external call IERC20(tokenIn).transferFrom. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: unsupported_by_model: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only). Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 57.  - slither-unchecked-transfer: OPEN (undecided) (status: unreviewed) — OUT OF BOUNTY SCOPE: not an eligible finding
**Claim.** Slither unchecked-transfer (High impact, Medium confidence) in MockUSXSwapRouter.swapToUSX (2 instances): MockUSXSwapRouter.swapToUSX(uint256,address,address,uint256) (test/mocks/MockUSXInfra.sol#71-79) ignores return value by IERC20(usdc).transferFrom(msg.sender,address(this),amountIn) (test/mocks/MockUSXInfra.sol#77)

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `test/mocks/MockUSXInfra.sol:71-79`: `function swapToUSX(
        uint256 amountIn,
        address usdc,
        address usx,
        uint256 rate
    ) external payable {
     `

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- execution-challenge-unchecked-call@1: analysis family agentsmith-solidity-parser, method bounded-execution; another analysis family than the generator; latest outcome **inconclusive**
- foundry-forge@1.5.1+oracle-da56c71fc8c3: analysis family evm-execution, method compiled-test-execution; another analysis family than the generator; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: execution-challenge-unchecked-call inconclusive (api verified), foundry-forge inconclusive (worker reported).

**Reproduction.** foundry-forge@1.5.1+oracle-da56c71fc8c3: **inconclusive**. unsupported_by_model: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only). Nothing was executed.

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- The execution validators run a bounded model of one contract (privileged addresses are a third party, sampled arguments, no external code); their results hold in that modelled world only.
- execution-challenge-unchecked-call abstained: failing low-level call: does the function still complete and advance state or retain ether?: not modelled: external call IERC20(usdc).transferFrom. The lead stays open; this is NOT evidence that the issue is absent.
- foundry-forge abstained: unsupported_by_model: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only). Nothing was executed. The lead stays open; this is NOT evidence that the issue is absent.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

### 58. StakedUSX - slither-uninitialized-local: OPEN (undecided) (status: unreviewed) — in bounty scope
**Claim.** Slither uninitialized-local (Medium impact, Medium confidence) in StakedUSX: StakedUSX._pendingRewards(StakedUSX.RewardData)._left (src/StakedUSX.sol#374) is a local variable never initialized

**Hypothesis.** **Generated by** slither@0.11.3 (deterministic_rule; analysis family slither-ir, method static-detectors). Cited code:
- evidence (primary) `src/StakedUSX.sol:374-374`: `uint256 _left;`

**Supporting evidence.** none

**Contradicting evidence.** none

**Validators.**
- no-independent-validator@1: analysis family none, method abstention; abstention; latest outcome **inconclusive**

**Corroboration.** 0 from another family, 0 from the same family. Agreement between a producer and a validator is corroboration (same family: the same substrate, errors correlate; another family: an independent substrate), never proof.

**Provenance.** Claim worker reported; evaluations: no-independent-validator inconclusive (api verified).

**Reproduction.** none

**Assessment.** Open: no validator decided this lead. That is NOT evidence that the issue is absent.

**Uncertainty and limitations.**
- no-independent-validator abstained: No independent validator exists yet for uninitialized-state leads; this lead has only been produced by slither@0.11.3 and has not been challenged. The lead stays open; this is NOT evidence that the issue is absent.
- No executed reproduction (compiled test on the EVM) is recorded.
- No review is recorded.

**Required checks.** independent validation by an evaluator other than Slither
**Alternative explanations.** detector false positive; behaviour intended and guarded elsewhere
Human review: none recorded.

## Investigations (shared lead identity)

58 hypotheses are 57 investigations: 1 lead(s) were reported by more than one hypothesis and are counted ONCE. Each engine's claim and evidence stays separate; agreement between generators is independent generation, not validation.

### MockAssetManager.deposit - reentrancy (lead key `884bf0c4370dcddd…`): OPEN
- **slither@0.11.3** (slither-ir), hypothesis `485ffda0-0029-424b-9e13-1fdead2d9157`: cites `src/mocks/MockAssetManager.sol:29-45`; evaluations: reentrancy-execution-validator@1 **inconclusive** (cross-family to its generator; cross-family to the investigation)
- **slither@0.11.3** (slither-ir), hypothesis `5eed6736-abb6-4177-b710-01bf295e02fd`: cites `src/mocks/MockAssetManager.sol:29-45`; evaluations: reentrancy-execution-validator@1 **inconclusive** (cross-family to its generator; cross-family to the investigation)
Corroboration at the investigation level: 0 from another family than every generator, 0 sharing a family with a generator.

## Architecture (protocol model P1-P3)

Not available: the recorded protocol model ef7575d331cf7f5277d42bc47196cad040414e58032464f4dd2411cf7f3de700 was not stored (too large for one blob).

## Shared protocol model

Not available: the shared protocol model 1c8725b7fcd238fa08062052a8cbde8236950f82edecd406b6958c3f5ec41290 was not stored (larger than one blob).

## Limitations
- Leads generated by solidity-structural-specialists come from deterministic rules over source text. Leads generated by slither@0.11.3 come from Slither compiling the snapshot with solc 0.8.30 on the worker (pinned, offline); nothing was run against a chain or tested with a fuzzer.
- Reentrancy, access-control, initializer, delegatecall, selfdestruct and unchecked-call leads are challenged by bounded execution of a modelled contract (a different method from the specialists); tx.origin leads have no independent method and stay unchallenged.
- No human review is recorded for any item. Status values come from the database view and say so.
- The analysis is intra-repository: calls into code outside the snapshot, inline assembly and unresolved modifiers are not analysed (they are listed as assumptions where they affect a lead).
- Slither leads are claims by an external tool, not evidence. Each is challenged by AgentSmith's own validators where its class has one; other classes are recorded as "no independent validator". 398 informational detections were counted, not stored; 7 mapped detections could not be anchored to the snapshot and were not stored.
- Bounty scope (sherlock:273, evidence https://audits.sherlock.xyz/bug-bounties/273 (recorded: docs/research-runs/usx-scope-evidence.md), sha256 1cdc83533cb8…): 20 files are in scope. The whole repository was analysed so that interactions are visible, but only leads whose primary location is in scope can be eligible bounty findings; every other lead is labelled OUT OF SCOPE.
