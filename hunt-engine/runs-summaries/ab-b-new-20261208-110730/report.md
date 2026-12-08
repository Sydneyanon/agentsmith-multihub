# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2024-10-ramses-exchange` @ `1ba89267cc7c010f13c4d405476090641d18b146`
- Run: `/home/box/hunt-engine/runs/ab-b-new-20261208-110730`  (generated 2026-12-08T12:07:38+11:00)
- Protocol types: amm, rewards
- Promises from: /home/box/hunt-library/promises.json
- Harness: **ai** (6 properties: property_claim_once, property_claims_le_funding, property_fee_split_consistent, property_period_rewards_le_funded, property_pool_solvent, property_time_credit_le_elapsed)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 64.5 |
| stage1 | 78.1 |
| stage2-harness | 57.9 |
| stage2 | 2263.6 |
| stage3 | 590.8 |
| new-stages | 235.7 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 427.5 | 1 | 0 | {"calls": 429800} |
| stage2 | medusa | short | 7 | 359.8 | 6 | 0 | {"calls": null} |
| stage2 | echidna | short | 1 | 941.3 | 2 | 0 |  |
| stage2 | foundry-invariant | long | 1 | 605.9 | 3 | 0 | {"calls": 642000} |
| stage2 | medusa | long | 7 | 586.3 | 6 | 0 | {"calls": null} |
| stage2 | echidna | long | 1 | 1155.1 | 2 | 0 |  |
| stage2 | ityfuzz | invariant | 0 | 149.8 | 0 | 0 |  |
| stage3 | forge-symbolic |  | timeout | 65.0 | 0 | 0 | {"passed": 0} |
| stage3 | halmos |  | timeout | 65.0 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 0 | 189.8 | 0 | 0 | {"verified": 3, "unknown": 0} |
| stage3 | certora |  | 0 | 363.3 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | timeout | 35.3 | 0 | 0 | {"counts": {"killed": 0, "survived": 0, "invalid": 6, "skipped": 0, "timed_out": 0, "score_pct": null}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 16.0 | 555 | - | |
| stage1 | aderyn | static | ok | 4.2 | 1001 | - | |
| stage1 | wake | static | ok | 37.8 | 360 | - | |
| stage1 | moneymap | static | ok | 13.4 | 23 | - | |

## Invariant breaks (3)

### #1 [LEAD] Invariant broken: property_fee_split_consistent (promise G08: Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.)  (score 90)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long), medusa(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_02_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_05_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_09_echidna.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_10_foundry.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_13_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_16_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_20_echidna.sol` -> forge status **compile-error** (Failure = reproduced)

```
[FAIL: property_fee_split_consistent] invariant_property_fee_split_consistent
	[Sequence] (original: 74, shrunk: 6)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 137197657320 [1.371e11]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_syncFeeProtocol() args=[]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[true, 96]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_flash(uint256,uint256) args=[0, 8232612871695109 [8.232e15]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33
```

### #2 [LEAD] Invariant broken: property_time_credit_le_elapsed (promise R04: Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share.)  (score 80)
- found by: medusa(short), echidna(short), foundry-invariant(long), medusa(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_03_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_07_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_08_echidna.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_12_foundry.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_14_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_18_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_19_echidna.sol` -> forge status **compile-error** (Failure = reproduced)

```
[FAILED] Property Test: CryticTester.property_time_credit_le_elapsed()
Test for method "CryticTester.property_time_credit_le_elapsed()" failed after the following call sequence:
[Call Sequence]
1) CryticTester.hunt_warp(uint256)(32003207444995682443292696133290117739931651577280991239783557713689424869310) (block=70, time=648548, gas=12500000, gasprice=0, value=0, sender=0x30000)
2) CryticTester.hunt_warp(uint256)(3553886667439950194361832687208613243261212908577028277724881242879350367600) (block=71, time=1192149, gas=12500000, gasprice=0, value=0, sender=0x20000)
3) CryticTester.pool_mint(uint256,int256,uint256,uint128)(29174178733620682050079408332264929661802322054433382420430682411889030283614, 43033392159424609016475030815478336042160654644287396415098381120331125811, 226156424291633194186662080095093570025318009666530334081072044460880328653, 40612412507287045804159344575557856031) (block=71, time=1192149, gas=12500000, gasprice=0, value=0, sender=0x30000)
4) CryticTester.pool_mint(uint256,int256,uint256,uint128)(0, 36906608429466271305854601511462512144218540710460946560134062943738321239, 162655681519849193053019380732601491356074457823325868542715738660065082395, 26951860
```

### #3 [LEAD] Invariant broken: property_period_rewards_le_funded (promise R05: The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish.)  (score 80)
- found by: medusa(short), foundry-invariant(long), medusa(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_04_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_06_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_11_foundry.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_15_medusa.sol` -> forge status **compile-error** (Failure = reproduced)
- repro: `test/recon/Repro_17_medusa.sol` -> forge status **compile-error** (Failure = reproduced)

```
[FAILED] Property Test: CryticTester.property_period_rewards_le_funded()
Test for method "CryticTester.property_period_rewards_le_funded()" failed after the following call sequence:
[Call Sequence]
1) CryticTester.hunt_warp(uint256)(1971490435866688091727899844262172148384739305413496002879386567162668522143) (block=70, time=599013, gas=12500000, gasprice=0, value=0, sender=0x30000)
2) CryticTester.hunt_warp(uint256)(3618502788666131106986593281523281180115368285153395372621619926031513868415) (block=71, time=1155429, gas=12500000, gasprice=0, value=0, sender=0x30000)
3) CryticTester.pool_mint(uint256,int256,uint256,uint128)(441711766194596082395824375202455237937960718494453442523739771256821646, 1466318616512780272254151819326722430228032076063540633444051499656012848252, 31561310254269013158637782842443595939551062510692150652908275087132786688, 34160279360541523607539215236579874135) (block=71, time=1155429, gas=12500000, gasprice=0, value=0, sender=0x10000)
4) CryticTester.pool_mint(uint256,int256,uint256,uint128)(216708449985956328805190569550147076194625758483631139460233652890282700168, -249827146005273369607336641488301920, 2841872165173275626240297143805140749208212311096
```


## New detection stages (enabled: shadow_ledger, order_swap, fork_diff, untested_money, time_adversary)

| stage | leads | ran ok / tools | seconds | note |
|---|---|---|---|---|
| fork_diff | 5 | null | None |  |
| order_swap | 0 | true | 59.8 |  |
| shadow_ledger | 2 | {"foundry": {"rc": 1, "seconds": 100.3, "fuzz_seconds_budget": 45, "ran_ok": true, "runs_calls_reverts": [2904579, 2938008, 2], "breaks": ["property_shadow_owed | None |  |
| time_adversary | 0 | true | 75.4 |  |
| untested_money | 0 | null | 110.5 |  |

| rank | score | stage | money map | promises | lead |
|---|---|---|---|---|---|
| 4 | 55.0 | fork_diff | yes |  | [fork_diff] partial port: `feeProtocol` changed role in swap (pre/ -> post//pre*) but flash L713 still uses the upstream role |
| 5 | 55.0 | fork_diff | yes |  | [fork_diff] partial port: `feeProtocol` changed role in swap (pre/ -> post//pre*) but flash L718 still uses the upstream role |
| 6 | 33.6 | fork_diff | yes |  | [fork_diff] RamsesV3Pool.swap: 5 changed math line(s) vs v3-core/contracts/UniswapV3Pool.sol (modified) |
| 9 | 24.1 | fork_diff | yes |  | [fork_diff] RamsesV3Pool.flash: 4 changed math line(s) vs v3-core/contracts/UniswapV3Pool.sol (modified) |
| 10 | 21.0 | shadow_ledger | no |  | [shadow_ledger] real system disagrees with the docs-only reference model: property_shadow_owed_matches (foundry) |
| 11 | 21.0 | shadow_ledger | no |  | [shadow_ledger] real system disagrees with the docs-only reference model: property_shadow_period_total_le_funded (foundry) |
| 12 | 18.4 | fork_diff | yes |  | [fork_diff] NonfungiblePositionManager.mint: 1 changed math line(s) vs v3-periphery/contracts/NonfungiblePositionManager.sol (modified) |

## Static leads (top 40 of 122 unique in-scope, 102 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 7 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:420 | reentrancy-balance: Reentrancy in RamsesV3Pool.swap(address,bool,int256,uint160,bytes) (contracts/CL/core/RamsesV3Pool.sol#420-681): |
| 8 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:267 | reentrancy-balance: Reentrancy in RamsesV3Pool.mint(address,uint256,int24,int24,uint128,bytes) (contracts/CL/core/RamsesV3Pool.sol#267-298): |
| 13 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contract |
| 14 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contract |
| 15 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/Nonfu |
| 16 | 18 | Medium | slither | contracts/CL/core/RamsesV3Pool.sol:495 | uninitialized-local: RamsesV3Pool.swap(address,bool,int256,uint160,bytes).step (contracts/CL/core/RamsesV3Pool.sol#495) is a local variable  |
| 17 | 18 | Medium | slither | contracts/CL/gauge/FeeCollector.sol:118 | uninitialized-local: FeeCollector.collectProtocolFees(IRamsesV3Pool).amount1Treasury (contracts/CL/gauge/FeeCollector.sol#118) is a local va |
| 18 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | unused-return: NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contracts/CL/periphery/Non |
| 19 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:338 | unused-return: GaugeV3.getPeriodReward(uint256,address[],uint256,address) (contracts/CL/gauge/GaugeV3.sol#338-382) ignores return value by ( |
| 20 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:130 | unused-return: NonfungiblePositionManager.mint(INonfungiblePositionManager.MintParams) (contracts/CL/periphery/NonfungiblePositionManager.so |
| 21 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | unused-return: NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/NonfungiblePositionMana |
| 22 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:456 | unused-return: GaugeV3.getRewardForOwner(uint256,address[]) (contracts/CL/gauge/GaugeV3.sol#456-479) ignores return value by (None,None,None |
| 23 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | unused-return: NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contracts/CL/periphery/Non |
| 24 | 15 | High | aderyn | contracts/CL/core/libraries/Tick.sol:140 | delete-nested-mapping: Deletion from a nested mapping |
| 25 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy-state-change: Reentrancy: State change after external call |
| 26 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:144 | reentrancy-state-change: Reentrancy: State change after external call |
| 27 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:159 | reentrancy-state-change: Reentrancy: State change after external call |
| 28 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:65 | reentrancy-state-change: Reentrancy: State change after external call |
| 29 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy-state-change: Reentrancy: State change after external call |
| 30 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:89 | reentrancy-state-change: Reentrancy: State change after external call |
| 31 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:90 | reentrancy-state-change: Reentrancy: State change after external call |
| 32 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:155 | reentrancy-state-change: Reentrancy: State change after external call |
| 33 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:157 | reentrancy-state-change: Reentrancy: State change after external call |
| 34 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:173 | reentrancy-state-change: Reentrancy: State change after external call |
| 35 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:191 | reentrancy-state-change: Reentrancy: State change after external call |
| 36 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 37 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:346 | reentrancy-state-change: Reentrancy: State change after external call |
| 38 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:349 | reentrancy-state-change: Reentrancy: State change after external call |
| 39 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:356 | reentrancy-state-change: Reentrancy: State change after external call |
| 40 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:162 | reentrancy-state-change: Reentrancy: State change after external call |
| 41 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:234 | reentrancy-state-change: Reentrancy: State change after external call |
| 42 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:282 | reentrancy-state-change: Reentrancy: State change after external call |
| 43 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:293 | reentrancy-state-change: Reentrancy: State change after external call |
| 44 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:344 | reentrancy-state-change: Reentrancy: State change after external call |
| 45 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 46 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:377 | reentrancy-state-change: Reentrancy: State change after external call |
| 47 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:544 | unsafe-casting: Unsafe Casting of integers |
| 48 | 15 | High | wake | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy: Possible reentrancy in `RamsesV3Factory.createPool(address,address,int24,uint160)` |
| 49 | 15 | High | wake | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy: Possible reentrancy in `RamsesV3Pool.flash(address,uint256,uint256,bytes)` |
| 50 | 15 | High | wake | contracts/CL/gauge/FeeCollector.sol:107 | reentrancy: Possible reentrancy in `FeeCollector.collectProtocolFees(contract IRamsesV3Pool)` |

## Money map

See `stage1/money-map.md` (23 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues, 4naly3er-report.md; 43 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

