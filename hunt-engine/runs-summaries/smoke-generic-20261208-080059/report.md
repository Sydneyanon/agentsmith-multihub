# hunt-engine report

- Target: `/home/box/hunt-engine/targets/2024-10-ramses-exchange` @ `1ba89267cc7c010f13c4d405476090641d18b146`
- Run: `/home/box/hunt-engine/runs/smoke-generic-20261208-080059`  (generated 2026-12-08T08:56:24+11:00)
- Protocol types: amm, rewards
- Promises from: /home/box/hunt-library/promises.json
- Harness: **generic** (2 properties: property_actor_no_free_profit, property_supply_NonfungiblePositionManager)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 77.5 |
| stage1 | 80.3 |
| stage2-harness | 86.3 |
| stage2 | 1602.2 |
| stage3 | 815.1 |
| stage4 | 0.0 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 0 | 469.1 | 0 | 0 |  |
| stage2 | medusa | short | 0 | 481.5 | 0 | 0 | {"calls": null} |
| stage2 | echidna | short | 0 | 373.8 | 0 | 0 |  |
| stage2 | foundry-invariant | long | 0 | 601.0 | 0 | 0 |  |
| stage2 | medusa | long | 0 | 613.1 | 0 | 0 | {"calls": null} |
| stage2 | echidna | long | 1 | 570.1 | 0 | 0 |  |
| stage2 | ityfuzz | invariant | timeout | 507.6 | 0 | 0 | {"note": "re-parsed: objectives always 0, no vulnerability files; earlier 2 \"breaks\" were forge compile-warning source lines that printed invariant_property_* (false positives)"} |
| stage3 | forge-symbolic |  | timeout | 203.2 | 0 | 0 | {"passed": 0} |
| stage3 | halmos |  | timeout | 203.4 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 0 | 377.9 | 0 | 0 | {"verified": 11, "unknown": 0} |
| stage3 | certora |  | 0 | 133.7 | 0 | 0 | {"mode": "generic-sanity"} |
| stage3 | forge-mutate |  | timeout | 302.9 | 0 | 0 | {"counts": {"killed": 0, "survived": 0, "invalid": 6, "skipped": 0, "timed_out": 0, "score_pct": null}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 16.2 | 555 | - | |
| stage1 | aderyn | static | ok | 4.3 | 1001 | - | |
| stage1 | wake | static | ok | 36.6 | 360 | - | |
| stage1 | moneymap | static | ok | 15.5 | 23 | - | |

## Invariant breaks (0)

None.
## Static leads (top 40 of 122 unique in-scope, 102 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 1 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:420 | reentrancy-balance: Reentrancy in RamsesV3Pool.swap(address,bool,int256,uint160,bytes) (contracts/CL/core/RamsesV3Pool.sol#420-681): |
| 2 | 25 | High | slither | contracts/CL/core/RamsesV3Pool.sol:267 | reentrancy-balance: Reentrancy in RamsesV3Pool.mint(address,uint256,int24,int24,uint128,bytes) (contracts/CL/core/RamsesV3Pool.sol#267-298): |
| 3 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contract |
| 4 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contract |
| 5 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | reentrancy-no-eth: Reentrancy in NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/Nonfu |
| 6 | 18 | Medium | slither | contracts/CL/core/RamsesV3Pool.sol:495 | uninitialized-local: RamsesV3Pool.swap(address,bool,int256,uint160,bytes).step (contracts/CL/core/RamsesV3Pool.sol#495) is a local variable  |
| 7 | 18 | Medium | slither | contracts/CL/gauge/FeeCollector.sol:118 | uninitialized-local: FeeCollector.collectProtocolFees(IRamsesV3Pool).amount1Treasury (contracts/CL/gauge/FeeCollector.sol#118) is a local va |
| 8 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:264 | unused-return: NonfungiblePositionManager.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams) (contracts/CL/periphery/Non |
| 9 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:338 | unused-return: GaugeV3.getPeriodReward(uint256,address[],uint256,address) (contracts/CL/gauge/GaugeV3.sol#338-382) ignores return value by ( |
| 10 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:130 | unused-return: NonfungiblePositionManager.mint(INonfungiblePositionManager.MintParams) (contracts/CL/periphery/NonfungiblePositionManager.so |
| 11 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:327 | unused-return: NonfungiblePositionManager.collect(INonfungiblePositionManager.CollectParams) (contracts/CL/periphery/NonfungiblePositionMana |
| 12 | 18 | Medium | slither | contracts/CL/gauge/GaugeV3.sol:456 | unused-return: GaugeV3.getRewardForOwner(uint256,address[]) (contracts/CL/gauge/GaugeV3.sol#456-479) ignores return value by (None,None,None |
| 13 | 18 | Medium | slither | contracts/CL/periphery/NonfungiblePositionManager.sol:196 | unused-return: NonfungiblePositionManager.increaseLiquidity(INonfungiblePositionManager.IncreaseLiquidityParams) (contracts/CL/periphery/Non |
| 14 | 15 | High | aderyn | contracts/CL/core/libraries/Tick.sol:140 | delete-nested-mapping: Deletion from a nested mapping |
| 15 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy-state-change: Reentrancy: State change after external call |
| 16 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:144 | reentrancy-state-change: Reentrancy: State change after external call |
| 17 | 15 | High | aderyn | contracts/CL/core/RamsesV3Factory.sol:159 | reentrancy-state-change: Reentrancy: State change after external call |
| 18 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:65 | reentrancy-state-change: Reentrancy: State change after external call |
| 19 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy-state-change: Reentrancy: State change after external call |
| 20 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:89 | reentrancy-state-change: Reentrancy: State change after external call |
| 21 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:90 | reentrancy-state-change: Reentrancy: State change after external call |
| 22 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:155 | reentrancy-state-change: Reentrancy: State change after external call |
| 23 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:157 | reentrancy-state-change: Reentrancy: State change after external call |
| 24 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:173 | reentrancy-state-change: Reentrancy: State change after external call |
| 25 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:191 | reentrancy-state-change: Reentrancy: State change after external call |
| 26 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 27 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:346 | reentrancy-state-change: Reentrancy: State change after external call |
| 28 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:349 | reentrancy-state-change: Reentrancy: State change after external call |
| 29 | 15 | High | aderyn | contracts/CL/gauge/GaugeV3.sol:356 | reentrancy-state-change: Reentrancy: State change after external call |
| 30 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:162 | reentrancy-state-change: Reentrancy: State change after external call |
| 31 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:234 | reentrancy-state-change: Reentrancy: State change after external call |
| 32 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:282 | reentrancy-state-change: Reentrancy: State change after external call |
| 33 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:293 | reentrancy-state-change: Reentrancy: State change after external call |
| 34 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:344 | reentrancy-state-change: Reentrancy: State change after external call |
| 35 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:345 | reentrancy-state-change: Reentrancy: State change after external call |
| 36 | 15 | High | aderyn | contracts/CL/periphery/NonfungiblePositionManager.sol:377 | reentrancy-state-change: Reentrancy: State change after external call |
| 37 | 15 | High | aderyn | contracts/CL/core/RamsesV3Pool.sol:544 | unsafe-casting: Unsafe Casting of integers |
| 38 | 15 | High | wake | contracts/CL/core/RamsesV3Factory.sol:91 | reentrancy: Possible reentrancy in `RamsesV3Factory.createPool(address,address,int24,uint160)` |
| 39 | 15 | High | wake | contracts/CL/core/RamsesV3Pool.sol:698 | reentrancy: Possible reentrancy in `RamsesV3Pool.flash(address,uint256,uint256,bytes)` |
| 40 | 15 | High | wake | contracts/CL/gauge/FeeCollector.sol:107 | reentrancy: Possible reentrancy in `FeeCollector.collectProtocolFees(contract IRamsesV3Pool)` |

## Money map

See `stage1/money-map.md` (23 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues, 4naly3er-report.md; 43 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

