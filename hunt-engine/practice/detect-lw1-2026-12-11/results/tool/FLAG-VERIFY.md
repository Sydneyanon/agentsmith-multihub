# Flag verification: 11 'read but never written' flags

Independent check by reading the source under `tool/work/<NAME>/` and the tool's `<NAME>.r1.json`. No code edited, nothing run against a network. Not read: lw1-set/, the tool's source, wt-integ-1210/.

Method: for every flagged name, grep over all Solidity in the project (contracts/src plus lib/ and node_modules/), then read each hit and every local storage alias derived from the variable; checked derived contracts, delegate/facet layouts, assembly blocks and constructors.

## Summary

| # | Repo | Variable | Class | Writers |
|---|---|---|---|---|
| 1 | P04-vuln | `GaugeCL.rewardRate` | NEVER_WRITTEN_CONSEQUENTIAL | none |
| 2 | P04-vuln | `IGenesisPoolBase.GenesisInfo.threshold` | WRITTEN | `contracts/GenesisPool.sol:74` |
| 3 | P04-vuln | `VoterV3.pools` | NEVER_WRITTEN_HARMLESS | none |
| 4 | P04-vuln | `VotingDelegationLib.Checkpoint.tokenIds` | WRITTEN | `contracts/libraries/VotingDelegationLib.sol:70`, `contracts/libraries/VotingDelegationLib.sol:75`, `contracts/libraries/VotingDelegationLib.sol:76`, `contracts/libraries/VotingDelegationLib.sol:103`, `contracts/libraries/VotingDelegationLib.sol:106`, `contracts/libraries/VotingDelegationLib.sol:143`, `contracts/libraries/VotingDelegationLib.sol:148`, `contracts/libraries/VotingDelegationLib.sol:149`, `contracts/libraries/VotingDelegationLib.sol:178`, `contracts/libraries/VotingDelegationLib.sol:184` |
| 5 | P11-vuln | `ComptrollerV1Storage.mintVAIGuardianPaused` | NEVER_WRITTEN_HARMLESS | none |
| 6 | P11-vuln | `ComptrollerV1Storage.repayVAIGuardianPaused` | NEVER_WRITTEN_HARMLESS | none |
| 7 | P11-vuln | `GovernorBravoDelegateStorageV1.Proposal.proposalType` | WRITTEN | `contracts/Governance/GovernorBravoDelegate.sol:172` |
| 8 | P11-vuln | `XVSVestingStorage.vestings` | WRITTEN | `contracts/Tokens/XVS/XVSVesting.sol:107`, `contracts/Tokens/XVS/XVSVesting.sol:130` |
| 9 | P11-vuln | `XVSVaultStorageV1.withdrawalRequests` | WRITTEN | `contracts/XVSVault/XVSVault.sol:345`, `contracts/XVSVault/XVSVault.sol:348`, `contracts/XVSVault/XVSVault.sol:350`, `contracts/XVSVault/XVSVault.sol:382` |
| 10 | P12-vuln | `ComptrollerShim.ovl` | NEVER_WRITTEN_HARMLESS | none |
| 11 | C01 | `Drips.DripsState.nextSqueezed` | WRITTEN | `src/Drips.sol:363` |

Totals: NEVER_WRITTEN_CONSEQUENTIAL 1, NEVER_WRITTEN_HARMLESS 4, WRITTEN 6.

Pattern in the false alarms (6 of 11): four are writes through a local storage pointer/alias (flags 4, 8, 9, 11) and two are whole-struct stores from calldata or a memory literal (flags 2, 7). The tool's evidence text for 2 and 7 says 'no whole-struct store from external data', which is wrong for both.

## Reasoning per flag

### 1. P04-vuln `GaugeCL.rewardRate` - NEVER_WRITTEN_CONSEQUENTIAL

Mechanism / effect: No writer. notifyRewardAmount declares a named return `uint256 rewardRate` (GaugeCL.sol:158) that shadows the state variable (GaugeCL.sol:38); the assignments at :162 and :166 and the read at :165 all hit the local. Effects: (a) public rewardRate() and rewardForDuration() (:257-258) always return 0, so AlgebraPoolAPI.sol:206-207 / BlackholePairAPIV2.sol:332-333 report zero emissions for CL gauges; (b) in the mid-period branch `leftover = remaining * rewardRate` (:165) multiplies by the zero-initialised local, so leftover is always 0 and the rate returned to GaugeManager.sol:385-387 (fed into IAlgebraEternalFarming.setRates) is reward/DURATION with the carry-over of the previous period silently dropped.

Writers: none found

Evidence: GaugeCL.sol:38 `uint256 public rewardRate;` | :157-158 `function notifyRewardAmount(...) ... returns (IncentiveKey memory incentivekey, uint256 rewardRate, uint128 bonusRewardRate)` | :162 `rewardRate = reward / DURATION;` | :165-166 `uint256 leftover = remaining * rewardRate; rewardRate = (reward + leftover) / DURATION;` | :258 `return rewardRate * DURATION;`. No assembly/delegatecall in GaugeCL, no derived contract (only `new GaugeCL(...)` in GaugeFactoryCL.sol:64), not a proxy. Severity is moderate: accounting/display, not direct theft.

### 2. P04-vuln `IGenesisPoolBase.GenesisInfo.threshold` - WRITTEN

Mechanism / effect: whole-struct calldata-to-storage assignment (caller-supplied struct)

Writers: contracts/GenesisPool.sol:74

Evidence: GenesisPool.sol:73-74 `function setGenesisPoolInfo(GenesisInfo calldata _genesisInfo, ...) external onlyManager(){ genesisInfo = _genesisInfo;`. Reached from GenesisPoolManager.depositNativeToken (GenesisPoolManager.sol:100), which validates `genesisPoolInfo.threshold >= MIN_THRESHOLD` (:118) on the same calldata struct. No per-field store of threshold exists; the whole-struct copy is the only writer.

### 3. P04-vuln `VoterV3.pools` - NEVER_WRITTEN_HARMLESS

Mechanism / effect: No writer anywhere (no push/assign in VoterV3, no derived contract, the only assembly in scope is VotingEscrow.sol:388 extcodesize and :424 revert - no sstore). The pool list actually used lives in a different contract's storage: GaugeManager.pools (GaugeManager.sol:35, pushed at :237). VoterV3.pools is a leftover slot in the upgradeable layout; its only readers are the auto getter and length() (VoterV3.sol:267-268), and no Solidity contract in the project calls IVoter.length() or voter.pools(i). Only consumer found is an off-chain script (scripts/blackhole-scripts/automated-voting-tests/set-pair-addresses.js:23 `voterV3.pools(i)`), which would revert on the empty array. Cosmetic: length() always 0.

Writers: none found

Evidence: VoterV3.sol:27 `address[] public pools;` | :267-268 `function length() external view returns (uint256) { return pools.length; }` | grep of `.length()` callers: only gaugeFactory/gaugeFactoryCL in veNFTAPI*.sol. Caveat: VoterV3 is a proxy implementation, so an earlier implementation could have populated the slot on a live deployment; nothing in this repo does.

### 4. P04-vuln `VotingDelegationLib.Checkpoint.tokenIds` - WRITTEN

Mechanism / effect: storage-pointer alias inside library functions taking `Data storage` (local `uint[] storage x = cp.tokenIds; x.push/pop/x[i]=`)

Writers: contracts/libraries/VotingDelegationLib.sol:70, contracts/libraries/VotingDelegationLib.sol:75, contracts/libraries/VotingDelegationLib.sol:76, contracts/libraries/VotingDelegationLib.sol:103, contracts/libraries/VotingDelegationLib.sol:106, contracts/libraries/VotingDelegationLib.sol:143, contracts/libraries/VotingDelegationLib.sol:148, contracts/libraries/VotingDelegationLib.sol:149, contracts/libraries/VotingDelegationLib.sol:178, contracts/libraries/VotingDelegationLib.sol:184

Evidence: VotingDelegationLib.sol:61-62 `Checkpoint storage cpSrcRep = self.checkpoints[srcRep][nextSrcRepNum]; uint[] storage srcRepNew = cpSrcRep.tokenIds;` then :70 `srcRepNew.push(tId);`, :75-76 `srcRepNew[i] = srcRepNew[length -1]; srcRepNew.pop();`; :94 `uint[] storage dstRepNew = cpDstRep.tokenIds;` then :103/:106 `dstRepNew.push(...)`; same pattern in _moveAllDelegates :135/:143/:148-149 and :168/:178/:184. Called on VotingEscrow's `cpData` at VotingEscrow.sol:331, :490, :551, :1304.

### 5. P11-vuln `ComptrollerV1Storage.mintVAIGuardianPaused` - NEVER_WRITTEN_HARMLESS

Mechanism / effect: No writer in the project (contracts, node_modules, facets, Unitroller/Diamond; the only assembly is extcodesize/delegatecall forwarding in Diamond.sol:244,:256 and returndata handling in Unitroller.sol:137). Legacy layout slot kept for Unitroller storage compatibility. Its single logic read is a guard in SetterFacet.setMintedVAIOf (SetterFacet.sol:421) that therefore always passes; pausing VAI is done through protocolPaused (written at SetterFacet.sol:339, checked by checkProtocolPauseState at SetterFacet.sol:418 and by VAIController.sol:103/:204/:263). Net: a dead guard, no wrong behaviour; the only gap is that no VAI-only guardian pause exists in this code.

Writers: none found

Evidence: ComptrollerStorage.sol:141 `bool public mintVAIGuardianPaused;` | SetterFacet.sol:421 `require(!mintVAIGuardianPaused && !repayVAIGuardianPaused, "VAI is paused");`. Only other reference: tests/hardhat/Fork/diamondTest.ts:199-205 (reads it to compare layouts across the upgrade). Caveat: a pre-Diamond implementation on a live deployment could have set the slot; no such code is in this repo.

### 6. P11-vuln `ComptrollerV1Storage.repayVAIGuardianPaused` - NEVER_WRITTEN_HARMLESS

Mechanism / effect: Same as flag 5: no writer anywhere; legacy layout slot; only read is the always-passing guard at SetterFacet.sol:421; pausing is covered by protocolPaused.

Writers: none found

Evidence: ComptrollerStorage.sol:142 `bool public repayVAIGuardianPaused;` | SetterFacet.sol:421 (same require as flag 5).

### 7. P11-vuln `GovernorBravoDelegateStorageV1.Proposal.proposalType` - WRITTEN

Mechanism / effect: whole-struct memory-to-storage assignment (struct literal built in memory with proposalType from the function argument, then stored into the mapping)

Writers: contracts/Governance/GovernorBravoDelegate.sol:172

Evidence: GovernorBravoDelegate.sol:154-170 `Proposal memory newProposal = Proposal({ ... proposalType: uint8(proposalType) });` | :172 `proposals[newProposal.id] = newProposal;`. proposalType is the caller-chosen `ProposalType proposalType` parameter of propose (:120). Runs behind GovernorBravoDelegator via delegatecall, same layout.

### 8. P11-vuln `XVSVestingStorage.vestings` - WRITTEN

Mechanism / effect: storage-pointer alias (`VestingRecord[] storage v = vestings[recipient]; v.push(...)`, plus element field writes through `VestingRecord storage`)

Writers: contracts/Tokens/XVS/XVSVesting.sol:107, contracts/Tokens/XVS/XVSVesting.sol:130

Evidence: XVSVesting.sol:98 `VestingRecord[] storage vestingsOfRecipient = vestings[recipient];` | :107 `vestingsOfRecipient.push(vesting);` (deposit, onlyVrtConverter) | :122 `VestingRecord storage vesting = vestingsOfRecipient[i];` ... :130 `vesting.withdrawnAmount = vesting.withdrawnAmount.add(toWithdraw);` (withdraw).

### 9. P11-vuln `XVSVaultStorageV1.withdrawalRequests` - WRITTEN

Mechanism / effect: storage pointer passed as a `WithdrawalRequest[] storage` parameter to internal functions that push/assign/pop

Writers: contracts/XVSVault/XVSVault.sol:345, contracts/XVSVault/XVSVault.sol:348, contracts/XVSVault/XVSVault.sol:350, contracts/XVSVault/XVSVault.sol:382

Evidence: XVSVault.sol:474 `WithdrawalRequest[] storage requests = withdrawalRequests[_rewardToken][_pid][msg.sender];` -> :487 `pushWithdrawalRequest(user, requests, _amount, lockedUntil);` -> :345 `_requests.push(WithdrawalRequest(0, 0, 1));`, :348 `_requests[i] = _requests[i - 1];`, :350 `_requests[i] = WithdrawalRequest(_amount, _lockedUntil.toUint128(), 1);`. :408 `requests = withdrawalRequests[...]` -> :413 `popEligibleWithdrawalRequests(user, requests)` -> :382 `_requests.pop();`.

### 10. P12-vuln `ComptrollerShim.ovl` - NEVER_WRITTEN_HARMLESS

Mechanism / effect: No writer: the constructor takes `address _ovl` (ComptrollerShim.sol:38) but never assigns it (constructor body :44-53); parent OverlayV1Comptroller has no `ovl`; no assembly. The contract is a test harness (contracts/shims/, deployed only by tests/markets/conftest.py:160) and is not part of the deployed protocol. The one reader, readFeed() (:105-110, passes address(ovl) as baseToken to getQuoteAtTick), is called by nothing in contracts/, tests/ or scripts/. If it were called, baseToken would be address(0), which always sorts below `eth`, so the quote direction would be fixed regardless of real token order - and `eth` (:21) is likewise never assigned (constructor only uses `_eth` for ethIs0 at :53), so both are zero. Dead helper in test-only code.

Writers: none found

Evidence: ComptrollerShim.sol:17 `IOverlayToken public ovl;` | :28-55 constructor assigns lmbda, staticCap, brrrrdExpected, brrrrdWindowMacro/Micro, macroWindow, microWindow, marketFeed, ovlFeed, ethIs0 - not ovl, not eth | :108 `address(ovl),`. Side finding the tool did not flag: `eth` (:21) has the same defect.

### 11. C01 `Drips.DripsState.nextSqueezed` - WRITTEN

Mechanism / effect: storage-pointer alias to a fixed-size array inside a mapping (`uint32[2**32] storage p = state.nextSqueezed[senderId]; p[i] = ...`)

Writers: src/Drips.sol:363

Evidence: Drips.sol:356-357 `DripsState storage state = _dripsStorage().states[assetId][userId]; uint32[2 ** 32] storage nextSqueezed = state.nextSqueezed[senderId];` | :363 `nextSqueezed[currCycleConfigs - revIdx] = _currTimestamp();`. Reached from DripsHub.squeezeDrips (DripsHub.sol:278). Read back at :425.

## Limits

- Flags 3, 5, 6 sit behind upgradeable proxies. 'Never written' is a statement about this repository's code; a previous implementation on a live deployment could have left non-zero values in those slots. That cannot be checked from local files.
- Flag 1's shadowing is read from source (named return shadows state variable); I did not re-run the compiler to capture the shadowing warning.
