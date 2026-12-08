# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2025-11-brix-money-hunt` @ `79e36aeda1b0091fa3ecd96f398517b31603f5d2`
- Run: `/home/box/hunt-engine/runs/recheck-brix-20261208-161331`  (generated 2026-12-08T16:57:07+11:00)
- Protocol types: vault, staking
- Promises from: /home/box/hunt-library/promises.json
- Harness: **None** (14 properties: property_blacklist_frozen, property_claim_once, property_custody_matches_assets, property_disabled_mode_frozen, property_fast_redeem_split, property_issued_le_backing, property_lz_no_natural_revert, property_matured_cooldown_withdrawable, property_restricted_parity, property_share_price_monotonic, property_staking_no_free_profit, property_staking_solvent, property_supply_le_issued, property_whitelist_mode_respected)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 8.3 |
| stage1 | 29.7 |
| stage2-harness | 18.4 |
| stage2 | 1226.3 |
| stage3 | 328.4 |
| new-stages | 1003.0 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage3 | forge-symbolic |  | 1 | 12.7 | 27 | 27 | {"passed": 0} |
| stage3 | halmos |  | 1 | 84.5 | 0 | 0 | {"passed": 25, "timeouts": 0} |
| stage3 | echidna-verify | verify | 1 | 22.0 | 0 | 0 | {"verified": 0, "unknown": 0} |
| stage3 | certora |  | 0 | 64.3 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | timeout | 179.1 | 0 | 0 | {"counts": {}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 6.9 | 39 | - | |
| stage1 | aderyn | static | ok | 3.1 | 221 | - | |
| stage1 | wake | static | ok | 9.9 | 33 | - | |
| stage1 | moneymap | static | ok | 6.9 | 96 | - | |

## Invariant breaks (27)

### #1 [PROVEN] Invariant broken: admin_burnExcess  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #2 [PROVEN] Invariant broken: admin_processYield  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #3 [PROVEN] Invariant broken: admin_stakeRedistribute  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #4 [PROVEN] Invariant broken: composer_cooldownShares  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #5 [PROVEN] Invariant broken: composer_fastRedeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #6 [PROVEN] Invariant broken: composer_unstake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #7 [PROVEN] Invariant broken: issuer_mint  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #8 [PROVEN] Invariant broken: issuer_redeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #9 [PROVEN] Invariant broken: rewarder_transferInRewards  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #10 [PROVEN] Invariant broken: stake_cooldownAssets  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #11 [PROVEN] Invariant broken: stake_cooldownShares  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #12 [PROVEN] Invariant broken: stake_deposit  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #13 [PROVEN] Invariant broken: stake_fastRedeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #14 [PROVEN] Invariant broken: stake_fastWithdraw  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #15 [PROVEN] Invariant broken: stake_mint  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #16 [PROVEN] Invariant broken: stake_redeem  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #17 [PROVEN] Invariant broken: stake_unstake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #18 [PROVEN] Invariant broken: stake_withdraw  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #19 [PROVEN] Invariant broken: vault_rebalance  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #20 [PROVEN] Invariant broken: x_bridgeITryToHub  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #21 [PROVEN] Invariant broken: x_bridgeITryToSpoke  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #22 [PROVEN] Invariant broken: x_bridgeSharesToHub  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #23 [PROVEN] Invariant broken: x_bridgeSharesToSpoke  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #24 [PROVEN] Invariant broken: x_composerDepositAndSend  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #25 [PROVEN] Invariant broken: x_spokeShareCmd  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #26 [PROVEN] Invariant broken: x_spokeStake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```

### #27 [PROVEN] Invariant broken: x_spokeUnstake  (score 155)
- found by: forge-symbolic
- severity hint: needs triage

```
incomplete symbolic execution (Stuck): no successful symbolic paths
```


## New detection stages (enabled: shadow_ledger, order_swap, fork_diff, untested_money, time_adversary)

| stage | leads | ran ok / tools | seconds | note |
|---|---|---|---|---|
| fork_diff | 4 | null | None |  |
| order_swap | 0 | true | 212.3 |  |
| shadow_ledger | 0 | {"foundry": {"rc": 0, "seconds": 395.0, "fuzz_seconds_budget": 383, "ran_ok": true, "runs_calls_reverts": [227828, 34174200, 5163603], "breaks": []}, "medusa":  | None |  |
| time_adversary | 7 | true | 17.4 |  |
| untested_money | 13 | null | 385.8 |  |

| rank | score | stage | money map | promises | lead |
|---|---|---|---|---|---|
| 30 | 19.3 | fork_diff | yes |  | [fork_diff] StakediTryCooldown.cooldownAssets: 2 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (modified) |
| 31 | 19.3 | fork_diff | yes |  | [fork_diff] StakediTryCooldown.cooldownShares: 2 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (modified) |
| 33 | 17.2 | untested_money | yes |  | [untested_money] FastAccessVault.processTransfer: 1/1 money-line mutants survive the property suite |
| 34 | 17.2 | untested_money | yes |  | [untested_money] iTryIssuer.mintFor: 1/1 money-line mutants survive the property suite |
| 35 | 17.2 | untested_money | yes |  | [untested_money] iTryIssuer.burnExcessITry: 1/1 money-line mutants survive the property suite |
| 36 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastRedeem: 1/1 money-line mutants survive the property suite |
| 37 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownAssets: 1/1 money-line mutants survive the property suite |
| 38 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownSharesByComposer: 1/1 money-line mutants survive the property suite |
| 39 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastRedeemThroughComposer: 1/1 money-line mutants survive the property suite |
| 40 | 17.2 | untested_money | yes |  | [untested_money] FastAccessVault.rebalanceFunds: 1/1 money-line mutants survive the property suite |
| 41 | 17.2 | untested_money | yes |  | [untested_money] iTryIssuer.redeemFor: 1/1 money-line mutants survive the property suite |
| 42 | 17.2 | untested_money | yes |  | [untested_money] iTryIssuer.processAccumulatedYield: 1/1 money-line mutants survive the property suite |
| 43 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.fastWithdraw: 1/1 money-line mutants survive the property suite |
| 44 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownShares: 1/1 money-line mutants survive the property suite |
| 45 | 17.2 | untested_money | yes |  | [untested_money] StakediTryCrosschain.cooldownAssetsByComposer: 1/1 money-line mutants survive the property suite |
| 46 | 17.1 | fork_diff | yes |  | [fork_diff] StakediTryCrosschain.fastRedeemThroughComposer: 1 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (new (no upstream counterpart)) |
| 47 | 16.8 | fork_diff | yes |  | [fork_diff] StakediTryFastRedeem.fastRedeem: 1 changed math line(s) vs ethena-2023-10/contracts/StakedUSDeV2.sol (new (no upstream counterpart)) |
| 52 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_boundary_P0: property_lz_no_natural_revert broken at phase 'boundary-1s' |
| 53 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_boundary_P1: property_lz_no_natural_revert broken at phase 'boundary-1s' |
| 54 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_longGap_P0: property_lz_no_natural_revert broken at phase 'after-long-gap' |
| 55 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_longGap_P1: property_lz_no_natural_revert broken at phase 'after-long-gap' |
| 56 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_skipPeriods_P0: property_lz_no_natural_revert broken at phase 'before-skip' |
| 57 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_skipPeriods_P1: property_lz_no_natural_revert broken at phase 'before-skip' |
| 58 | 15.0 | time_adversary | no |  | [time_adversary] testFuzz_twiceInBlock: property_lz_no_natural_revert broken at phase 'twice-same-block' |

## Static leads (top 40 of 186 unique in-scope, 0 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 28 | 25 | High | slither | src/token/iTRY/iTry.sol:129 | arbitrary-send-eth: iTry.rescueTokens(address,uint256,address) (src/token/iTRY/iTry.sol#129-147) sends eth to arbitrary user |
| 29 | 25 | High | slither | src/token/wiTRY/iTrySilo.sol:28 | unchecked-transfer: iTrySilo.withdraw(address,uint256) (src/token/wiTRY/iTrySilo.sol#28-30) ignores return value by iTry.transfer(to,amount) |
| 32 | 18 | Medium | xchain | src/token/wiTRY/crosschain/UnstakeMessenger.sol:108 | XC-RETURN-TO-SENDER: UnstakeMessenger.unstake (src/token/wiTRY/crosschain/UnstakeMessenger.sol#108) cross-chain message hardcodes the user/r |
| 48 | 15 | High | aderyn | src/token/wiTRY/StakediTryCooldown.sol:115 | unsafe-casting: Unsafe Casting of integers |
| 49 | 15 | High | aderyn | src/token/wiTRY/StakediTryCrosschain.sol:178 | unsafe-casting: Unsafe Casting of integers |
| 50 | 15 | High | aderyn | src/token/wiTRY/crosschain/UnstakeMessenger.sol:180 | unsafe-casting: Unsafe Casting of integers |
| 51 | 15 | High | wake | src/token/wiTRY/iTrySilo.sol:29 | unchecked-return-value: Unchecked return value |
| 59 | 12 | Low | slither | src/protocol/iTryIssuer.sol:318 | reentrancy-benign: Reentrancy in iTryIssuer.redeemFor(address,uint256,uint256) (src/protocol/iTryIssuer.sol#318-370): |
| 60 | 12 | Low | slither | src/protocol/FastAccessVault.sol:165 | reentrancy-events: Reentrancy in FastAccessVault.rebalanceFunds() (src/protocol/FastAccessVault.sol#165-181): |
| 61 | 12 | Low | slither | src/protocol/FastAccessVault.sol:144 | reentrancy-events: Reentrancy in FastAccessVault.processTransfer(address,uint256) (src/protocol/FastAccessVault.sol#144-158): |
| 62 | 12 | Low | slither | src/protocol/iTryIssuer.sol:398 | reentrancy-events: Reentrancy in iTryIssuer.processAccumulatedYield() (src/protocol/iTryIssuer.sol#398-420): |
| 63 | 12 | Low | slither | src/protocol/YieldForwarder.sol:97 | reentrancy-events: Reentrancy in YieldForwarder.processNewYield(uint256) (src/protocol/YieldForwarder.sol#97-107): |
| 64 | 12 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:142 | timestamp: StakediTryCrosschain.fastWithdrawThroughComposer(uint256,address,address) (src/token/wiTRY/StakediTryCrosschain.sol#142-159) uses |
| 65 | 12 | Low | slither | src/token/wiTRY/StakediTryFastRedeem.sol:76 | timestamp: StakediTryFastRedeem.fastWithdraw(uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#76-90) uses timestamp for co |
| 66 | 12 | Low | slither | src/token/wiTRY/StakediTryCooldown.sol:80 | timestamp: StakediTryV2.unstake(address) (src/token/wiTRY/StakediTryCooldown.sol#80-92) uses timestamp for comparisons |
| 67 | 12 | Low | slither | src/token/wiTRY/StakediTryCooldown.sol:96 | timestamp: StakediTryV2.cooldownAssets(uint256) (src/token/wiTRY/StakediTryCooldown.sol#96-105) uses timestamp for comparisons |
| 68 | 12 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:54 | timestamp: StakediTryCrosschain.cooldownAssetsByComposer(uint256,address) (src/token/wiTRY/StakediTryCrosschain.sol#54-66) uses timestamp fo |
| 69 | 8 | Medium | slither | src/token/wiTRY/StakediTryFastRedeem.sol:138 | incorrect-equality: StakediTryFastRedeem._redeemWithFee(uint256,uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#138-156)  |
| 70 | 8 | Medium | slither | src/token/wiTRY/StakediTry.sol:53 | incorrect-equality: StakediTry.notZero(uint256) (src/token/wiTRY/StakediTry.sol#53-56) uses a dangerous strict equality: |
| 71 | 8 | Medium | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:155 | uninitialized-local: wiTryVaultComposer._refund(address,bytes,uint256,address).refundSendParam (src/token/wiTRY/crosschain/wiTryVaultCompose |
| 72 | 8 | Medium | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:150 | unused-return: wiTryVaultComposer._refund(address,bytes,uint256,address) (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#150-162) ignores |
| 73 | 8 | Medium | wake | src/protocol/FastAccessVault.sol:154 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 74 | 8 | Medium | wake | src/protocol/FastAccessVault.sol:176 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 75 | 8 | Medium | wake | src/protocol/YieldForwarder.sol:102 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 76 | 8 | Medium | wake | src/protocol/iTryIssuer.sol:607 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 77 | 8 | Medium | wake | src/protocol/iTryIssuer.sol:613 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 78 | 8 | Medium | wake | src/token/wiTRY/iTrySilo.sol:29 | unsafe-erc20-call: Unsafe variant of ERC-20 call |
| 79 | 8 | Medium | xchain | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:106 | XC-MINAMOUNT-EQ: wiTryVaultComposer._fastRedeem (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#106) _sendParam.minAmountLD = _sendParam. |
| 80 | 8 | Medium | xchain | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:244 | XC-MINAMOUNT-EQ: wiTryVaultComposer._handleUnstake (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#244) SendParam minAmountLD == amountLD |
| 81 | 2 | Low | slither | src/token/wiTRY/crosschain/wiTryOFT.sol:60 | missing-zero-check: wiTryOFT.setBlackLister(address)._blackLister (src/token/wiTRY/crosschain/wiTryOFT.sol#60) lacks a zero-check on : |
| 82 | 2 | Low | slither | src/token/wiTRY/iTrySilo.sol:18 | missing-zero-check: iTrySilo.constructor(address,address)._stakingVault (src/token/wiTRY/iTrySilo.sol#18) lacks a zero-check on : |
| 83 | 2 | Low | slither | src/token/iTRY/crosschain/iTryTokenOFT.sol:51 | missing-zero-check: iTryTokenOFT.constructor(address,address)._lzEndpoint (src/token/iTRY/crosschain/iTryTokenOFT.sol#51) lacks a zero-check |
| 84 | 2 | Low | slither | src/token/iTRY/crosschain/iTryTokenOFT.sol:60 | missing-zero-check: iTryTokenOFT.setMinter(address)._newMinter (src/token/iTRY/crosschain/iTryTokenOFT.sol#60) lacks a zero-check on : |
| 85 | 2 | Low | slither | src/protocol/iTryIssuer.sol:604 | reentrancy-events: Reentrancy in iTryIssuer._transferIntoVault(address,uint256,uint256) (src/protocol/iTryIssuer.sol#604-618): |
| 86 | 2 | Low | slither | src/token/wiTRY/crosschain/wiTryVaultComposer.sol:91 | reentrancy-events: Reentrancy in wiTryVaultComposer._initiateCooldown(bytes32,uint256) (src/token/wiTRY/crosschain/wiTryVaultComposer.sol#91 |
| 87 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:199 | timestamp: StakediTry.getUnvestedAmount() (src/token/wiTRY/StakediTry.sol#199-211) uses timestamp for comparisons |
| 88 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:280 | timestamp: StakediTry._updateVestingAmount(uint256) (src/token/wiTRY/StakediTry.sol#280-285) uses timestamp for comparisons |
| 89 | 2 | Low | slither | src/token/wiTRY/StakediTryCrosschain.sol:77 | timestamp: StakediTryCrosschain.unstakeThroughComposer(address) (src/token/wiTRY/StakediTryCrosschain.sol#77-101) uses timestamp for compari |
| 90 | 2 | Low | slither | src/token/wiTRY/StakediTry.sol:95 | timestamp: StakediTry.setVestingPeriod(uint256) (src/token/wiTRY/StakediTry.sol#95-107) uses timestamp for comparisons |
| 91 | 2 | Low | slither | src/token/wiTRY/StakediTryFastRedeem.sol:138 | timestamp: StakediTryFastRedeem._redeemWithFee(uint256,uint256,address,address) (src/token/wiTRY/StakediTryFastRedeem.sol#138-156) uses time |

## Money map

See `stage1/money-map.md` (96 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues, 4naly3er-report.md; 0 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

- stage2 crashed: [Errno 2] No such file or directory: '/home/box/hunt-engine/runs/recheck-brix-20261208-161331/workspace/out-halmos/build-info/dbc9a2915eb5cb30.json' (logs/stage2-exception.log)
