# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2025-11-brix-money-hunt` @ `79e36aeda1b0091fa3ecd96f398517b31603f5d2`
- Run: `/home/box/hunt-engine/runs/blind-brix-20261208-144622`  (generated 2026-12-08T15:34:15+11:00)
- Protocol types: vault, staking
- Promises from: /home/box/hunt-library/promises.json
- Harness: **ai** (12 properties: property_blacklist_frozen, property_claim_once, property_custody_matches_assets, property_disabled_mode_frozen, property_fast_redeem_split, property_issued_le_backing, property_matured_cooldown_withdrawable, property_share_price_monotonic, property_staking_no_free_profit, property_staking_solvent, property_supply_le_issued, property_whitelist_mode_respected)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 7.7 |
| stage1 | 28.6 |
| stage2-harness | 11.4 |
| stage2 | 1442.5 |
| stage3 | 243.5 |
| new-stages | 944.1 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 414.8 | 2 | 2 | {"calls": 8726700} |
| stage2 | medusa | short | 7 | 421.9 | 4 | 2 | {"calls": null} |
| stage2 | echidna | short | 1 | 447.8 | 2 | 2 |  |
| stage2 | foundry-invariant | long | 1 | 544.0 | 2 | 2 | {"calls": 10761000} |
| stage2 | medusa | long | 7 | 559.6 | 4 | 2 | {"calls": null} |
| stage2 | echidna | long | 1 | 651.3 | 2 | 2 |  |
| stage2 | ityfuzz | invariant | timeout | 232.1 | 0 | 0 |  |
| stage3 | forge-symbolic |  | 1 | 7.2 | 19 | 19 | {"passed": 0} |
| stage3 | halmos |  | 1 | 72.9 | 0 | 0 | {"passed": 17, "timeouts": 0} |
| stage3 | echidna-verify | verify | 1 | 18.0 | 0 | 0 | {"verified": 0, "unknown": 0} |
| stage3 | certora |  | 0 | 71.5 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | 1 | 98.1 | 0 | 0 | {"counts": {"skipped": 1}} |
| stage1 | slither | static | ok | 6.6 | 39 | - | |
| stage1 | aderyn | static | ok | 3.2 | 221 | - | |
| stage1 | wake | static | ok | 9.4 | 33 | - | |
| stage1 | moneymap | static | ok | 6.5 | 96 | - | |

## Invariant breaks (21)

### #1 [PROVEN] Invariant broken: property_share_price_monotonic (promise A05: The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.)  (score 200)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long), medusa(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_04_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_08_echidna.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_09_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_12_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_13_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_16_echidna.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_share_price_monotonic] invariant_property_share_price_monotonic
	[Sequence] (original: 83, shrunk: 3)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=rewarder_transferInRewards(uint256) args=[10903418660360751 [1.09e16]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[3600]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=admin_setVesting(uint256) args=[43980 [4.398e4]]


```

### #2 [PROVEN] Invariant broken: property_whitelist_mode_respected (promise README: )  (score 185)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long), medusa(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_02_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_03_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_07_echidna.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_10_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_11_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_14_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_15_echidna.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_whitelist_mode_respected] invariant_property_whitelist_mode_respected
	[Sequence] (original: 18, shrunk: 2)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=admin_setTransferState(uint8) args=[1]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=issuer_mint(uint256) args=[0]

CryticToFoundry invariants: 2/12 invariants broken
[PASS] invariant_property_blacklist_frozen
[PASS] invariant_property_claim_once
[PASS] invariant_property_custody_matches_assets
[PASS] invariant_property_disabled_mode_frozen
[PASS] invariant_property_fast_redeem_split
[PASS] invariant_property_issued_le_backing
[PASS] invariant_property_matured_cooldown_withdrawable

```

### #3 [PROVEN] Invariant broken: admin_burnExcess  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #4 [PROVEN] Invariant broken: admin_processYield  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #5 [PROVEN] Invariant broken: admin_stakeRedistribute  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #6 [PROVEN] Invariant broken: composer_cooldownShares  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #7 [PROVEN] Invariant broken: composer_fastRedeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #8 [PROVEN] Invariant broken: composer_unstake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #9 [PROVEN] Invariant broken: issuer_mint  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #10 [PROVEN] Invariant broken: issuer_redeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #11 [PROVEN] Invariant broken: rewarder_transferInRewards  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #12 [PROVEN] Invariant broken: stake_cooldownAssets  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #13 [PROVEN] Invariant broken: stake_cooldownShares  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #14 [PROVEN] Invariant broken: stake_deposit  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #15 [PROVEN] Invariant broken: stake_fastRedeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #16 [PROVEN] Invariant broken: stake_fastWithdraw  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #17 [PROVEN] Invariant broken: stake_mint  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #18 [PROVEN] Invariant broken: stake_redeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #19 [PROVEN] Invariant broken: stake_unstake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #20 [PROVEN] Invariant broken: stake_withdraw  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #21 [PROVEN] Invariant broken: vault_rebalance  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```


## New detection stages (enabled: shadow_ledger, order_swap, fork_diff, untested_money, time_adversary)

| stage | leads | ran ok / tools | seconds | note |
|---|---|---|---|---|
| fork_diff | 4 | null | None |  |
| order_swap | 0 | true | 199.7 |  |
| shadow_ledger | 0 | {"foundry": {"rc": 0, "seconds": 374.2, "fuzz_seconds_budget": 350, "ran_ok": true, "runs_calls_reverts": [129297, 19394550, 2989467], "breaks": []}, "medusa":  | None |  |
| time_adversary | 7 | true | 11.3 |  |
| untested_money | 14 | null | 804.0 |  |

| rank | score | stage | money map | promises | lead |
|---|---|---|---|---|---|
| 24 | 19.3 | fork_diff | yes |  | [fork_diff] StakediTryCooldown.cooldownAssets: 2 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (modified) |
| 25 | 19.3 | fork_diff | yes |  | [fork_diff] StakediTryCooldown.cooldownShares: 2 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (modified) |
| 26 | 17.8 | untested_money | yes |  | [untested_money] FastAccessVault.rebalanceFunds: 4/4 money-line mutants survive the property suite |
| 27 | 17.6 | untested_money | yes |  | [untested_money] iTryIssuer.mintFor: 3/3 money-line mutants survive the property suite |
| 28 | 17.6 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownAssets: 3/3 money-line mutants survive the property suite |
| 29 | 17.6 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownShares: 3/3 money-line mutants survive the property suite |
| 30 | 17.4 | untested_money | yes |  | [untested_money] iTryIssuer.redeemFor: 4/5 money-line mutants survive the property suite |
| 31 | 17.4 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastRedeem: 2/2 money-line mutants survive the property suite |
| 32 | 17.4 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastRedeemThroughComposer: 2/2 money-line mutants survive the property suite |
| 33 | 17.2 | untested_money | yes |  | [untested_money] FastAccessVault.processTransfer: 1/1 money-line mutants survive the property suite |
| 34 | 17.2 | untested_money | yes |  | [untested_money] iTryIssuer.burnExcessITry: 1/1 money-line mutants survive the property suite |
| 35 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownSharesByComposer: 1/1 money-line mutants survive the property suite |
| 36 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastWithdraw: 1/1 money-line mutants survive the property suite |
| 37 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownAssetsByComposer: 1/1 money-line mutants survive the property suite |
| 38 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastWithdrawThroughComposer: 1/1 money-line mutants survive the property suite |
| 39 | 17.1 | fork_diff | yes |  | [fork_diff] StakediTryCrosschain.fastRedeemThroughComposer: 1 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (new (no upstream counterpart)) |
| 40 | 16.8 | fork_diff | yes |  | [fork_diff] StakediTryFastRedeem.fastRedeem: 1 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (new (no upstream counterpart)) |
| 41 | 16.7 | untested_money | yes |  | [untested_money] iTryIssuer.processAccumulatedYield: 2/3 money-line mutants survive the property suite |
| 46 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_boundary_P0: property_whitelist_mode_respected broken at phase 'boundary-1s' |
| 47 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_boundary_P1: property_whitelist_mode_respected broken at phase 'boundary-1s' |
| 48 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_longGap_P0: property_whitelist_mode_respected broken at phase 'after-long-gap' |
| 49 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_longGap_P1: property_whitelist_mode_respected broken at phase 'after-long-gap' |
| 50 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_skipPeriods_P0: property_whitelist_mode_respected broken at phase 'before-skip' |
| 51 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_skipPeriods_P1: property_whitelist_mode_respected broken at phase 'before-skip' |
| 52 | 15.0 | time_adversary | no | R,E,A,D,M,E | [time_adversary] testFuzz_twiceInBlock: property_whitelist_mode_respected broken at phase 'twice-same-block' |

## Static leads (top 40 of 183 unique in-scope, 0 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 22 | 25 | High | slither | src/token/iTRY/iTry.sol:129 | arbitrary-send-eth: iTry.rescueTokens(address,uint256,address) (src/token/iTRY/iTry.sol#129-147) sends eth to arbitrary user |
| 23 | 25 | High | slither | src/token/wiTRY/iTrySilo.sol:28 | unchecked-transfer: iTrySilo.withdraw(address,uint256) (src/token/wiTRY/iTrySilo.sol#28-30) ignores return value by iTry.transfer(to,amount) |
| 42 | 15 | High | aderyn | src/token/wiTRY/StakediTryCooldown.sol:115 | unsafe-casting: Unsafe Casting of integers |
| 43 | 15 | High | aderyn | src/token/wiTRY/StakediTryCrosschain.sol:178 | unsafe-casting: Unsafe Casting of integers |
| 44 | 15 | High | aderyn | src/token/wiTRY/crosschain/UnstakeMessenger.sol:180 | unsafe-casting: Unsafe Casting of integers |
| 45 | 15 | High | wake | src/token/wiTRY/iTrySilo.sol:29 | unchecked-return-value: Unchecked return value |
| 53 | 12 | Low | slither | src/protocol/iTryIssuer.sol:318 | reentrancy-benign: Reentrancy in iTryIssuer.redeemFor(address,uint256,uint256) (src/protocol/iTryIssuer.sol#318-370): |
| 54 | 12 | Low | slither | src/protocol/FastAccessVault.sol:165 | reentrancy-events: Reentrancy in FastAccessVault.rebalanceFunds() (src/protocol/FastAccessVault.sol#165-181): |
| 55 | 12 | Low | slither | src/protocol/FastAccessVault.sol:144 | reentrancy-events: Reentrancy in FastAccessVault.processTransfer(address,uint256) (src/protocol/FastAccessVault.sol#144-158): |
| 56 | 12 | Low | slither | src/protocol/iTryIssuer.sol:398 | reentrancy-events: Reentrancy in iTryIssuer.processAccumulatedYield() (src/protocol/iTryIssuer.sol#398-420): |
| 57 | 12 | Low | slither | src/protocol/YieldForwarder.sol:97 | reentrancy-events: Reentrancy in YieldForwarder.processNewYield(uint256) (src/protocol/YieldForwarder.sol#97-107): |
| 58 | 12 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:142 | timestamp: StakediTryCrosschain.fastWithdrawThroughComposer(uint256,address,address) (src/token/wiTRY/StakediTryCrosschain.sol#142-159) uses |
| 59 | 12 | Low | slither | src/token/wiTRY/StakediTryFastRedeem.sol:76 | timestamp: StakediTryFastRedeem.fastWithdraw(uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#76-90) uses timestamp for co |
| 60 | 12 | Low | slither | src/token/wiTRY/StakediTryCooldown.sol:80 | timestamp: StakediTryV2.unstake(address) (src/token/wiTRY/StakediTryCooldown.sol#80-92) uses timestamp for comparisons |
| 61 | 12 | Low | slither | src/token/wiTRY/StakediTryCooldown.sol:96 | timestamp: StakediTryV2.cooldownAssets(uint256) (src/token/wiTRY/StakediTryCooldown.sol#96-105) uses timestamp for comparisons |
| 62 | 12 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:54 | timestamp: StakediTryCrosschain.cooldownAssetsByComposer(uint256,address) (src/token/wiTRY/StakediTryCrosschain.sol#54-66) uses timestamp fo |
| 63 | 8 | Medium | slither | src/token/wiTRY/StakediTryFastRedeem.sol:138 | incorrect-equality: StakediTryFastRedeem._redeemWithFee(uint256,uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#138-156)  |
| 64 | 8 | Medium | slither | src/token/wiTRY/StakediTry.sol:53 | incorrect-equality: StakediTry.notZero(uint256) (src/token/wiTRY/StakediTry.sol#53-56) uses a dangerous strict equality: |
| 65 | 8 | Medium | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:155 | uninitialized-local: wiTryVaultComposer._refund(address,bytes,uint256,address).refundSendParam (src/token/wiTRY/crosschain/wiTryVaultCompose |
| 66 | 8 | Medium | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:150 | unused-return: wiTryVaultComposer._refund(address,bytes,uint256,address) (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#150-162) ignores |
| 67 | 8 | Medium | wake | src/protocol/FastAccessVault.sol:154 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 68 | 8 | Medium | wake | src/protocol/FastAccessVault.sol:176 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 69 | 8 | Medium | wake | src/protocol/YieldForwarder.sol:102 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 70 | 8 | Medium | wake | src/protocol/iTryIssuer.sol:607 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 71 | 8 | Medium | wake | src/protocol/iTryIssuer.sol:613 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 72 | 8 | Medium | wake | src/token/wiTRY/iTrySilo.sol:29 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 73 | 2 | Low | slither | src/token/wiTRY/crosschain/wiTryOFT.sol:60 | missing-zero-check: wiTryOFT.setBlackLister(address)._blackLister (src/token/wiTRY/crosschain/wiTryOFT.sol#60) lacks a zero-check on : |
| 74 | 2 | Low | slither | src/token/wiTRY/iTrySilo.sol:18 | missing-zero-check: iTrySilo.constructor(address,address)._stakingVault (src/token/wiTRY/iTrySilo.sol#18) lacks a zero-check on : |
| 75 | 2 | Low | slither | src/token/iTRY/crosschain/iTryTokenOFT.sol:51 | missing-zero-check: iTryTokenOFT.constructor(address,address)._lzEndpoint (src/token/iTRY/crosschain/iTryTokenOFT.sol#51) lacks a zero-check |
| 76 | 2 | Low | slither | src/token/iTRY/crosschain/iTryTokenOFT.sol:60 | missing-zero-check: iTryTokenOFT.setMinter(address)._newMinter (src/token/iTRY/crosschain/iTryTokenOFT.sol#60) lacks a zero-check on : |
| 77 | 2 | Low | slither | src/protocol/iTryIssuer.sol:604 | reentrancy-events: Reentrancy in iTryIssuer._transferIntoVault(address,uint256,uint256) (src/protocol/iTryIssuer.sol#604-618): |
| 78 | 2 | Low | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:91 | reentrancy-events: Reentrancy in wiTryVaultComposer._initiateCooldown(bytes32,uint256) (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#91 |
| 79 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:199 | timestamp: StakediTry.getUnvestedAmount() (src/token/wiTRY/StakediTry.sol#199-211) uses timestamp for comparisons |
| 80 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:280 | timestamp: StakediTry._updateVestingAmount(uint256) (src/token/wiTRY/StakediTry.sol#280-285) uses timestamp for comparisons |
| 81 | 2 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:77 | timestamp: StakediTryCrosschain.unstakeThroughComposer(address) (src/token/wiTRY/StakediTryCrosschain.sol#77-101) uses timestamp for compari |
| 82 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:95 | timestamp: StakediTry.setVestingPeriod(uint256) (src/token/wiTRY/StakediTry.sol#95-107) uses timestamp for comparisons |
| 83 | 2 | Low | slither | src/token/wiTRY/StakediTryFastRedeem.sol:138 | timestamp: StakediTryFastRedeem._redeemWithFee(uint256,uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#138-156) uses time |
| 84 | 2 | Low | aderyn | src/protocol/FastAccessVault.sol:33 | centralization-risk: Centralization Risk |
| 85 | 2 | Low | aderyn | src/protocol/FastAccessVault.sol:188 | centralization-risk: Centralization Risk |
| 86 | 2 | Low | aderyn | src/protocol/FastAccessVault.sol:197 | centralization-risk: Centralization Risk |

## Money map

See `stage1/money-map.md` (96 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues, 4naly3er-report.md; 0 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

