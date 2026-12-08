# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2024-10-ramses-exchange` @ `1ba89267cc7c010f13c4d405476090641d18b146`
- Run: `/home/box/hunt-engine/runs/smoke-ai-20261208-084642`  (generated 2026-12-08T09:45:35+11:00)
- Protocol types: amm, rewards
- Promises from: /home/box/hunt-library/promises.json
- Harness: **ai** (3 properties: property_claimed_le_funded, property_owed_le_funded, property_seconds_le_period)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 78.2 |
| stage1 | 78.5 |
| stage2-harness | 28.5 |
| stage2 | 2102.4 |
| stage3 | 771.8 |
| stage4 | 167.2 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 792.3 | 3 | 2 | {"calls": 22080124} |
| stage2 | medusa | short | 6 | 1.0 | 0 | 0 | {"calls": null} |
| stage2 | echidna | short | 1 | 325.4 | 0 | 0 |  |
| stage2 | foundry-invariant | long | 1 | 1230.1 | 3 | 2 | {"calls": 32167448} |
| stage2 | medusa | long | 6 | 0.2 | 0 | 0 | {"calls": null} |
| stage2 | echidna | long | 1 | 120.6 | 0 | 0 |  |
| stage2 | ityfuzz | invariant | 101 | 80.0 | 0 | 0 |  |
| stage3 | forge-symbolic |  | timeout | 521.0 | 0 | 0 | {"passed": 0} |
| stage3 | halmos |  | 1 | 103.9 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 1 | 126.9 | 0 | 0 | {"verified": 0, "unknown": 0} |
| stage3 | certora |  | 0 | 169.4 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | 137 | 80.7 | 0 | 0 | {"counts": {"skipped": 0}} |
| stage1 | slither | static | ok | 16.2 | 555 | - | |
| stage1 | aderyn | static | ok | 4.5 | 1001 | - | |
| stage1 | wake | static | ok | 35.6 | 360 | - | |
| stage1 | moneymap | static | ok | 14.5 | 23 | - | |

## Invariant breaks (3)

### #1 [PROVEN] Invariant broken: property_owed_le_funded (promise R-CLAIM-LE-FUND: Total rewards claimed never exceed total rewards funded (per token, per period))  (score 200)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_02_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_foundry.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_owed_le_funded] invariant_property_owed_le_funded
	[Sequence] (original: 50, shrunk: 10)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[3196798 [3.196e6]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, -2001, 0, 1657377 [1.657e6]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 100, 17077 [1.707e4], 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notifyNextPeriod(uint256,uint256) args=[0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 99]
		sender=0x1804c8
```

### #2 [PROVEN] Invariant broken: property_seconds_le_period (promise R-TIME-LE-PERIOD: Time-weighted reward accounting never credits more time to positions in a period than the period actually lasted)  (score 200)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_03_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_foundry.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_seconds_le_period] invariant_property_seconds_le_period
	[Sequence] (original: 123, shrunk: 6)
		sender=0x67CabA944F158E764817B83Fc43594370Ca9CF62 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[604799 [6.047e5]]
		sender=0x86410ba7d49d86258e74B791C65EC696d7A01f9B addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 98829025878592937978652 [9.882e22]]
		sender=0x000000000000000000000000000000000000dEaD addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 2, 5224354432134168344448619531 [5.224e27]]
		sender=0x7D4500933aa0cCBdfde7075eFFb0117B6297C7e0 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 3, 78387187713692377801310 [7.838e22]]
		sender=0x98BCd9c9190579D8A0Fa85B368F11F6b2059cE17 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6
```

### #3 [LEAD] Invariant broken: property_claimed_le_funded (promise R-CLAIM-LE-FUND: Total rewards claimed never exceed total rewards funded (per token, per period))  (score 100)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **Success** (Failure = reproduced)
- repro: `test/recon/Repro_04_foundry.sol` -> forge status **Success** (Failure = reproduced)

```
[FAIL: property_claimed_le_funded] invariant_property_claimed_le_funded
	[Sequence] (original: 93, shrunk: 20)
		sender=0x0000000000000000000000000000000000003730 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notifyNextPeriod(uint256,uint256) args=[0, 0]
		sender=0xeeF73A72228F8B82D7141B6270c7739cE119aFb5 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[802431 [8.024e5]]
		sender=0xef366C53dd79F50b592816aDc12E9302A9f2B36C addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notifyNextPeriod(uint256,uint256) args=[0, 0]
		sender=0xDE4a1Fd7fd9535fC953eD2bE602DaAa41767312A addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[49372028588210774251964987194272072482022572747582675964588202046228816461823 [4.937e76]]
		sender=0x04F718ddA54450AD66e036822Db39A2577821cbA addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notifyNextPeriod(uint256,uint256) ar
```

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

