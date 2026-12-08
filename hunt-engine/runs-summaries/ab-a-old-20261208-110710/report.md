# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2024-10-ramses-exchange` @ `1ba89267cc7c010f13c4d405476090641d18b146`
- Run: `/home/box/hunt-engine/runs/ab-a-old-20261208-110710`  (generated 2026-12-08T12:08:33+11:00)
- Protocol types: amm, rewards
- Promises from: /home/box/hunt-library/promises.json
- Harness: **ai** (6 properties: property_claim_once, property_claims_le_funding, property_fee_split_consistent, property_period_rewards_le_funded, property_pool_solvent, property_time_credit_le_elapsed)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 64.3 |
| stage1 | 76.1 |
| stage2-harness | 50.4 |
| stage2 | 2485.3 |
| stage3 | 810.3 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 599.3 | 3 | 3 | {"calls": 1180300} |
| stage2 | medusa | short | 7 | 582.5 | 6 | 3 | {"calls": null} |
| stage2 | echidna | short | 1 | 900.0 | 3 | 3 |  |
| stage2 | foundry-invariant | long | 1 | 931.8 | 3 | 3 | {"calls": 452000} |
| stage2 | medusa | long | 7 | 665.2 | 2 | 1 | {"calls": null} |
| stage2 | echidna | long | 1 | 1339.7 | 2 | 2 |  |
| stage2 | ityfuzz | invariant | 0 | 232.4 | 0 | 0 |  |
| stage3 | forge-symbolic |  | timeout | 65.0 | 0 | 0 | {"passed": 0} |
| stage3 | halmos |  | timeout | 65.0 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 0 | 414.3 | 0 | 0 | {"verified": 2, "unknown": 0} |
| stage3 | certora |  | 0 | 195.1 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | timeout | 197.5 | 0 | 0 | {"counts": {"skipped": 0}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 14.7 | 555 | - | |
| stage1 | aderyn | static | ok | 4.5 | 1001 | - | |
| stage1 | wake | static | ok | 35.8 | 360 | - | |
| stage1 | moneymap | static | ok | 14.2 | 23 | - | |

## Invariant breaks (3)

### #1 [PROVEN] Invariant broken: property_fee_split_consistent (promise G08: Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.)  (score 190)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long), medusa(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_04_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_07_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_12_echidna.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_13_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_16_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_17_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_19_echidna.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_fee_split_consistent] invariant_property_fee_split_consistent
	[Sequence] (original: 80, shrunk: 5)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 143553386363 [1.435e11]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 4096]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_flash(uint256,uint256) args=[33644059941590735 [3.364e16], 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=admin_setPoolFeeProtocol(uint8) args=[0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 333333334 [3.333e8]]


```

### #2 [PROVEN] Invariant broken: property_period_rewards_le_funded (promise R05: The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish.)  (score 180)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_02_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_08_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_11_echidna.sol` -> forge status **Success** (Failure = reproduced)
- repro: `test/recon/Repro_14_foundry.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_period_rewards_le_funded] invariant_property_period_rewards_le_funded
	[Sequence] (original: 118, shrunk: 8)
		sender=0x000000000000000000000000000000000000122F addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[369432 [3.694e5]]
		sender=0x03A6a84cD762D9707A21605b548aaaB891562aAb addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[4154751 [4.154e6]]
		sender=0x0000000000000000000000000000000000003238 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 470968533071288948421582 [4.709e23]]
		sender=0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 2, 244684038773912013291908 [2.446e23]]
		sender=0x67CabA944F158E764817B83Fc43594370Ca9CF62 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notify(ui
```

### #3 [PROVEN] Invariant broken: property_time_credit_le_elapsed (promise R04: Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share.)  (score 180)
- found by: foundry-invariant(short), medusa(short), echidna(short), foundry-invariant(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_03_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_09_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_10_echidna.sol` -> forge status **Success** (Failure = reproduced)
- repro: `test/recon/Repro_15_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_18_echidna.sol` -> forge status **Success** (Failure = reproduced)

```
[FAIL: property_time_credit_le_elapsed] invariant_property_time_credit_le_elapsed
	[Sequence] (original: 118, shrunk: 7)
		sender=0x000000000000000000000000000000000000122F addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[369432 [3.694e5]]
		sender=0x03A6a84cD762D9707A21605b548aaaB891562aAb addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[4154751 [4.154e6]]
		sender=0x0000000000000000000000000000000000003238 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 470968533071288948421582 [4.709e23]]
		sender=0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 2, 244684038773912013291908 [2.446e23]]
		sender=0xe87bc9f70b5A9115D7c6925AadbDb63Cd9196b6d addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) 
```


## New detection stages (enabled: none)

Not run in this mode.
## Static leads (top 40 of 122 unique in-scope, 102 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 4 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:420 | reentrancy-balance: Reentrancy in RamsesV3Pool.swap(address,bool,int256,uint160,bytes) (contracts/CL/core/RamsesV3Pool.sol#420-681): |
| 5 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:267 | reentrancy-balance: Reentrancy in RamsesV3Pool.mint(address,uint256,int24,int24,uint128,bytes) (contracts/CL/core/RamsesV3Pool.sol#267-298): |
| 6 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contract |
| 7 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contract |
| 8 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/Nonfu |
| 9 | 18 | Medium | slither | contracts/CL/core/RamsesV3Pool.sol:495 | uninitialized-local: RamsesV3Pool.swap(address,bool,int256,uint160,bytes).step (contracts/CL/core/RamsesV3Pool.sol#495) is a local variable  |
| 10 | 18 | Medium | slither | contracts/CL/gauge/FeeCollector.sol:118 | uninitialized-local: FeeCollector.collectProtocolFees(IRamsesV3Pool).amount1Treasury (contracts/CL/gauge/FeeCollector.sol#118) is a local va |
| 11 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | unused-return: NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contracts/CL/periphery/Non |
| 12 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:338 | unused-return: GaugeV3.getPeriodReward(uint256,address[],uint256,address) (contracts/CL/gauge/GaugeV3.sol#338-382) ignores return value by ( |
| 13 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:130 | unused-return: NonfungiblePositionManager.mint(INonfungiblePositionManager.MintParams) (contracts/CL/periphery/NonfungiblePositionManager.so |
| 14 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | unused-return: NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/NonfungiblePositionMana |
| 15 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:456 | unused-return: GaugeV3.getRewardForOwner(uint256,address[]) (contracts/CL/gauge/GaugeV3.sol#456-479) ignores return value by (None,None,None |
| 16 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | unused-return: NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contracts/CL/periphery/Non |
| 17 | 15 | High | aderyn | contracts/CL/core/libraries/Tick.sol:140 | delete-nested-mapping: Deletion from a nested mapping |
| 18 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy-state-change: Reentrancy: State change after external call |
| 19 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:144 | reentrancy-state-change: Reentrancy: State change after external call |
| 20 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:159 | reentrancy-state-change: Reentrancy: State change after external call |
| 21 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:65 | reentrancy-state-change: Reentrancy: State change after external call |
| 22 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy-state-change: Reentrancy: State change after external call |
| 23 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:89 | reentrancy-state-change: Reentrancy: State change after external call |
| 24 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:90 | reentrancy-state-change: Reentrancy: State change after external call |
| 25 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:155 | reentrancy-state-change: Reentrancy: State change after external call |
| 26 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:157 | reentrancy-state-change: Reentrancy: State change after external call |
| 27 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:173 | reentrancy-state-change: Reentrancy: State change after external call |
| 28 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:191 | reentrancy-state-change: Reentrancy: State change after external call |
| 29 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 30 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:346 | reentrancy-state-change: Reentrancy: State change after external call |
| 31 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:349 | reentrancy-state-change: Reentrancy: State change after external call |
| 32 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:356 | reentrancy-state-change: Reentrancy: State change after external call |
| 33 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:162 | reentrancy-state-change: Reentrancy: State change after external call |
| 34 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:234 | reentrancy-state-change: Reentrancy: State change after external call |
| 35 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:282 | reentrancy-state-change: Reentrancy: State change after external call |
| 36 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:293 | reentrancy-state-change: Reentrancy: State change after external call |
| 37 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:344 | reentrancy-state-change: Reentrancy: State change after external call |
| 38 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 39 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:377 | reentrancy-state-change: Reentrancy: State change after external call |
| 40 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:544 | unsafe-casting: Unsafe Casting of integers |
| 41 | 15 | High | wake | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy: Possible reentrancy in `RamsesV3Factory.createPool(address,address,int24,uint160)` |
| 42 | 15 | High | wake | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy: Possible reentrancy in `RamsesV3Pool.flash(address,uint256,uint256,bytes)` |
| 43 | 15 | High | wake | contracts/CL/gauge/FeeCollector.sol:107 | reentrancy: Possible reentrancy in `FeeCollector.collectProtocolFees(contract IRamsesV3Pool)` |

## Money map

See `stage1/money-map.md` (23 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues, 4naly3er-report.md; 43 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

