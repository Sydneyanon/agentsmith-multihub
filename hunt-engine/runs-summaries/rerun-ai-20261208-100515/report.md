# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2024-10-ramses-exchange` @ `1ba89267cc7c010f13c4d405476090641d18b146`
- Run: `/home/box/hunt-engine/runs/rerun-ai-20261208-100515`  (generated 2026-12-08T10:47:29+11:00)
- Protocol types: amm, rewards
- Promises from: /home/box/hunt-library/promises.json
- Harness: **ai** (3 properties: property_claimed_le_funded, property_owed_le_funded, property_seconds_le_period)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 68.3 |
| stage1 | 73.3 |
| stage2-harness | 49.9 |
| stage2 | 1637.3 |
| stage3 | 622.7 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 590.7 | 3 | 3 | {"calls": 14326489} |
| stage2 | medusa | short | 7 | 491.5 | 4 | 2 | {"calls": null} |
| stage2 | echidna | short | 1 | 192.3 | 0 | 0 |  |
| stage2 | foundry-invariant | long | 1 | 846.5 | 3 | 3 | {"calls": 7656193} |
| stage2 | medusa | long | 7 | 631.4 | 4 | 2 | {"calls": null} |
| stage2 | echidna | long | 1 | 192.4 | 0 | 0 |  |
| stage2 | ityfuzz | invariant | 0 | 200.1 | 0 | 0 |  |
| stage3 | forge-symbolic |  | timeout | 237.0 | 0 | 0 | {"passed": 0} |
| stage3 | halmos |  | 1 | 105.4 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 1 | 106.6 | 0 | 0 | {"verified": 0, "unknown": 0} |
| stage3 | certora |  | 0 | 152.9 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | timeout | 232.4 | 0 | 0 | {"counts": {"skipped": 0}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 15.5 | 555 | - | |
| stage1 | aderyn | static | ok | 4.4 | 1001 | - | |
| stage1 | wake | static | ok | 33.5 | 360 | - | |
| stage1 | moneymap | static | ok | 13.8 | 23 | - | |

## Invariant breaks (3)

### #1 [PROVEN] Invariant broken: property_claimed_le_funded (promise R-CLAIM-LE-FUND: Total rewards claimed never exceed total rewards funded (per token, per period))  (score 200)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_08_foundry.sol` -> forge status **Success** (Failure = reproduced)

```
[FAIL: property_claimed_le_funded] invariant_property_claimed_le_funded
	[Sequence] (original: 75, shrunk: 20)
		sender=0xDE4a1Fd7fd9535fC953eD2bE602DaAa41767312A addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 0]
		sender=0x9C795f901b3B037fD4c1DBCF00e722a2aaa4deeD addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 5]
		sender=0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 19, 112696353981329530232292373946741831689 [1.126e38]]
		sender=0x67CabA944F158E764817B83Fc43594370Ca9CF62 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[15737114132733216668362004613729974098931768837592925801894 [1.573e58]]
		sender=0xD6BbDE9174b1CdAa358d2Cf4D57D1a9F7178FBfF addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 callda
```

### #2 [PROVEN] Invariant broken: property_owed_le_funded (promise R-CLAIM-LE-FUND: Total rewards claimed never exceed total rewards funded (per token, per period))  (score 200)
- found by: foundry-invariant(short), medusa(short), foundry-invariant(long), medusa(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_02_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_09_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_12_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_13_medusa.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_owed_le_funded] invariant_property_owed_le_funded
	[Sequence] (original: 72, shrunk: 10)
		sender=0x9C795f901b3B037fD4c1DBCF00e722a2aaa4deeD addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_swap(bool,uint256) args=[false, 0]
		sender=0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 17, 338894227678813444659290804436188887318 [3.388e38]]
		sender=0x67CabA944F158E764817B83Fc43594370Ca9CF62 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[15737114132733216668362004613729974098931768837592925801894 [1.573e58]]
		sender=0xd04B5d9fa9e23b795A1e68ad010f703faA7F3718 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=gauge_notify(uint256,uint256) args=[22, 340146287995602323631171512101879684304 [3.401e38]]
		sender=0x0000000000000000000100000000000000000000 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297
```

### #3 [PROVEN] Invariant broken: property_seconds_le_period (promise R-TIME-LE-PERIOD: Time-weighted reward accounting never credits more time to positions in a period than the period actually lasted)  (score 200)
- found by: foundry-invariant(short), medusa(short), foundry-invariant(long), medusa(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_03_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_04_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_07_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_10_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_11_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_14_medusa.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_seconds_le_period] invariant_property_seconds_le_period
	[Sequence] (original: 109, shrunk: 7)
		sender=0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_mint(uint256,int256,uint256,uint128) args=[0, 0, 0, 219518849206349206347154 [2.195e23]]
		sender=0x67CabA944F158E764817B83Fc43594370Ca9CF62 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[799964192385757508965250850485836855898910519058956119718 [7.999e56]]
		sender=0xbAAd52e61c4eceDf248E6213627C452878E6Cb56 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_warp(uint256) args=[1615259706643291830616267717577713144797248848687829235946977337 [1.615e63]]
		sender=0xc84524D62BE4BB17E565dbe2dF34725a26872291 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pool_burn(uint256,uint128) args=[68927134888976591364352437975413714156611039632452992126063371163455731879060 [6.892e76], 27]
		sender=0x2a3A028F37A85F3901d21B254a17D20A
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

