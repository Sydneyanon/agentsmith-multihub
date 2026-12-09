# hunt-engine report

- Target: `/home/user/agentsmith-multihub/hunt-engine/targets/practice-2026-04-monetrix` @ `172ca0e6bfd0f14f1fabc1d0bfd122944e1259b6`
- Run: `/home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750`  (generated 2026-12-09T03:47:24+00:00)
- Protocol types: vault, staking
- Promises from: /home/user/agentsmith-multihub/hunt-engine/../hunt-library/promises.json
- Harness: **generic** (3 properties: property_actor_no_free_profit, property_supply_USDM, property_supply_sUSDM)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 11.1 |
| stage1 | 5.4 |
| stage2-harness | 141.2 |
| stage2 | 716.1 |
| stage3 | 177.8 |
| stage4 | 0.0 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 0 | 214.6 | 0 | 0 |  |
| stage2 | medusa | short | 0 | 210.3 | 0 | 0 | {"calls": null} |
| stage2 | echidna | short | timeout | 330.2 | 0 | 0 |  |
| stage2 | foundry-invariant | long | 0 | 243.6 | 0 | 0 |  |
| stage2 | medusa | long | 0 | 256.9 | 0 | 0 | {"calls": null} |
| stage2 | echidna | long | timeout | 383.0 | 0 | 0 |  |
| stage2 | ityfuzz | invariant | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool ityfuzz"} |
| stage3 | forge-symbolic |  | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool forge-symbolic"} |
| stage3 | halmos |  | 1 | 149.3 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | timeout | 176.7 | 0 | 0 | {"verified": 27, "unknown": 0} |
| stage3 | certora |  | skipped | None | 0 | 0 | {"reason": "open-source CertoraProver not built locally (install/certora.sh); cloud mode needs a paid/registered CERTORAKEY - not used"} |
| stage3 | forge-mutate |  | 2 | 0.0 | 0 | 0 | {"counts": {}} |
| stage1 | slither | static | ok | 2.6 | 32 | - | |
| stage1 | aderyn | static | not installed (see install-logs/aderyn.log) | None |  | - | |
| stage1 | wake | static | missing | None |  | - | |
| stage1 | moneymap | static | ok | 2.6 | 25 | - | |

## Invariant breaks (0)

None.

## New detection stages (enabled: none)

Not run in this mode.
## Static leads (top 40 of 28 unique in-scope, 0 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 1 | 25 | High | slither | src/tokens/sUSDMEscrow.sol:33 | arbitrary-send-erc20: sUSDMEscrow.deposit(uint256) (src/tokens/sUSDMEscrow.sol#33-35) uses arbitrary from in transferFrom: usdm.safeTransfer |
| 2 | 25 | High | slither | src/core/MonetrixVault.sol:377 | reentrancy-balance: Reentrancy in MonetrixVault.distributeYield() (src/core/MonetrixVault.sol#377-415): |
| 3 | 18 | Medium | slither | src/core/MonetrixVault.sol:364 | unused-return: MonetrixVault.settle(uint256) (src/core/MonetrixVault.sol#364-375) ignores return value by IMonetrixAccountant(accountant).se |
| 4 | 12 | Low | slither | src/tokens/sUSDM.sol:160 | reentrancy-benign: Reentrancy in sUSDM.cooldownShares(uint256) (src/tokens/sUSDM.sol#160-186): |
| 5 | 12 | Low | slither | src/tokens/sUSDM.sol:191 | reentrancy-benign: Reentrancy in sUSDM.cooldownAssets(uint256) (src/tokens/sUSDM.sol#191-217): |
| 6 | 12 | Low | slither | src/core/MonetrixVault.sol:183 | reentrancy-benign: Reentrancy in MonetrixVault.requestRedeem(uint256) (src/core/MonetrixVault.sol#183-196): |
| 7 | 12 | Low | slither | src/core/MonetrixVault.sol:314 | reentrancy-events: Reentrancy in MonetrixVault.withdrawFromHLP(uint64) (src/core/MonetrixVault.sol#314-328): |
| 8 | 12 | Low | slither | src/core/MonetrixVault.sol:474 | reentrancy-events: Reentrancy in MonetrixVault.emergencyBridgePrincipalFromL1(uint256) (src/core/MonetrixVault.sol#474-479): |
| 9 | 12 | Low | slither | src/core/MonetrixVault.sol:237 | reentrancy-events: Reentrancy in MonetrixVault.bridgePrincipalFromL1(uint256) (src/core/MonetrixVault.sol#237-245): |
| 10 | 12 | Low | slither | src/core/MonetrixVault.sol:247 | reentrancy-events: Reentrancy in MonetrixVault.bridgeYieldFromL1(uint256) (src/core/MonetrixVault.sol#247-252): |
| 11 | 12 | Low | slither | src/core/MonetrixAccountant.sol:200 | timestamp: MonetrixAccountant.settleDailyPnL(uint256) (src/core/MonetrixAccountant.sol#200-227) uses timestamp for comparisons |
| 12 | 12 | Low | slither | src/core/MonetrixVault.sol:314 | timestamp: MonetrixVault.withdrawFromHLP(uint64) (src/core/MonetrixVault.sol#314-328) uses timestamp for comparisons |
| 13 | 12 | Low | slither | src/core/MonetrixVault.sol:198 | timestamp: MonetrixVault.claimRedeem(uint256) (src/core/MonetrixVault.sol#198-213) uses timestamp for comparisons |
| 14 | 8 | Medium | slither | src/core/MonetrixAccountant.sol:138 | unused-return: MonetrixAccountant._readL1Backing(address,MonetrixAccountant.SuppliedAsset[]) (src/core/MonetrixAccountant.sol#138-172) ignor |
| 15 | 2 | Low | slither | src/core/MonetrixAccountant.sol:138 | calls-loop: MonetrixAccountant._readL1Backing(address,MonetrixAccountant.SuppliedAsset[]) (src/core/MonetrixAccountant.sol#138-172) has exte |
| 16 | 2 | Low | slither | src/core/MonetrixVault.sol:469 | reentrancy-events: Reentrancy in MonetrixVault.emergencyRawAction(bytes) (src/core/MonetrixVault.sol#469-472): |
| 17 | 2 | Low | slither | src/core/MonetrixVault.sol:278 | reentrancy-events: Reentrancy in MonetrixVault.closeHedge(ActionEncoder.CloseParams) (src/core/MonetrixVault.sol#278-285): |
| 18 | 2 | Low | slither | src/core/MonetrixVault.sol:301 | reentrancy-events: Reentrancy in MonetrixVault.depositToHLP(uint64) (src/core/MonetrixVault.sol#301-307): |
| 19 | 2 | Low | slither | src/core/MonetrixVault.sol:349 | reentrancy-events: Reentrancy in MonetrixVault.withdrawFromBlp(uint64,uint64) (src/core/MonetrixVault.sol#349-352): |
| 20 | 2 | Low | slither | src/core/MonetrixVault.sol:333 | reentrancy-events: Reentrancy in MonetrixVault.supplyToBlp(uint64,uint64) (src/core/MonetrixVault.sol#333-346): |
| 21 | 2 | Low | slither | src/core/MonetrixVault.sol:256 | reentrancy-events: Reentrancy in MonetrixVault.executeHedge(uint256,ActionEncoder.HedgeParams) (src/core/MonetrixVault.sol#256-276): |
| 22 | 2 | Low | slither | src/core/MonetrixVault.sol:287 | reentrancy-events: Reentrancy in MonetrixVault.repairHedge(uint256,ActionEncoder.RepairParams) (src/core/MonetrixVault.sol#287-297): |
| 23 | 2 | Low | slither | src/core/MonetrixVault.sol:223 | reentrancy-events: Reentrancy in MonetrixVault.keeperBridge(MonetrixVault.BridgeTarget) (src/core/MonetrixVault.sol#223-235): |
| 24 | 2 | Low | slither | src/core/MonetrixVault.sol:431 | reentrancy-events: Reentrancy in MonetrixVault.reclaimFromRedeemEscrow(uint256) (src/core/MonetrixVault.sol#431-435): |
| 25 | 2 | Low | slither | src/core/MonetrixVault.sol:600 | timestamp: MonetrixVault.canKeeperBridge() (src/core/MonetrixVault.sol#600-604) uses timestamp for comparisons |
| 26 | 2 | Low | slither | src/core/MonetrixVault.sol:223 | timestamp: MonetrixVault.keeperBridge(MonetrixVault.BridgeTarget) (src/core/MonetrixVault.sol#223-235) uses timestamp for comparisons |
| 27 | 2 | Low | slither | src/core/MonetrixAccountant.sol:311 | timestamp: MonetrixAccountant.initializeSettlement() (src/core/MonetrixAccountant.sol#311-316) uses timestamp for comparisons |
| 28 | 2 | Low | slither | src/tokens/sUSDM.sol:219 | timestamp: sUSDM.claimUnstake(uint256) (src/tokens/sUSDM.sol#219-230) uses timestamp for comparisons |

## Money map

See `stage1/money-map.md` (29 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: README.md#known-issues; 0 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

- harness leaves 20/20 top promises unbound and undeclared: A06, X02, L09, L01, S03, G11, G01, G04, G08, A01, X01, T01, D01, G09, X05, T03, O04, O01, A05, R06
- harness leaves 20/20 top promises unbound and undeclared: A06, X02, L09, L01, S03, G11, G01, G04, G08, A01, X01, T01, D01, G09, X05, T03, O04, O01, A05, R06
- AI review: 39 claims, 39 with a replayed proof, 39 proven but not bound to a property: A-C01, A-C02, A-C03, A-C04, A-C05, A-C06, A-C07, A-C08, A-C09, A-C10, A-C11, A-C12, A-C13, A-C14, A-C15, A-C16, A-C17, A-C18, A-C19, A-C20, A-C21, C-01, C-02, C-03, C-04, C-05, D-01, D-02, D-03, D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11, D-12, D-13
