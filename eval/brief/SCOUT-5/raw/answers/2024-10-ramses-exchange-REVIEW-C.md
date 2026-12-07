## CHECKED
- C1: does a period with no pool activity break the reward seconds? Tested in `project/test/scout4/SkippedPeriod.t.sol`, log `project/.scout5/run-2-forge.log`. **Proven.**
  - Two LPs, nobody touches the pool for a whole week (period p+1), then the pool advances in p+2.
  - The LPs claim 928.57 + 928.57 = 1857 emissions for period p, which was funded with only 1000.
  - The extra 857 comes out of the 1000 funded for p+2.
  - Control run with a swap every week: 428.57 each, which is correct.
  - A lone LP in the same situation gets 0 for p (over the 1-week sanity cap), and the 1000 stays stuck in the gauge.
  - Period p+1 pays 0 to everyone.
- C1b: is the overpayment order-dependent? Tested in `project/test/scout4/ClaimOrder.t.sol`, log `project/.scout5/run-3-forge.log`.
  - If anyone calls `cachePeriodEarned(caching=true)` during p+1, before the pool advances, the correct value is frozen (428.57 each).
  - So the overpayment happens only when nobody caches first.
- C2 (PROMISES P10): can claim order give a double claim? Same file and log. **No finding.**
  - Sequence tried: mid-period claims, an end-of-period claim, `getPeriodReward(p)` moving `lastClaimByToken` back, then `getReward` again.
  - Alice's total equals Bob's total, so there is no double claim.
- Manual review only, no tool run:
  - Burning an NFP before claiming loses its unclaimed rewards (user error, Low).
  - A direct `pool.mint` into the NFP's position for a future tokenId strands the donor's liquidity; I found no profit for an attacker.
- Notes are in `notes/REVIEW-C.md`.

## CANDIDATES
```json
{"anomalies": [
 {"file": "contracts/CL/core/libraries/Oracle.sol", "contract": "Oracle", "function": "newPeriod", "lines": [338, 360],
  "what": "If no mint/burn/swap/_advancePeriod/notifyRewardAmount touches the pool for a whole period p+1, the late advance (RamsesV3Pool._advancePeriod 749-778 / swap 434-455) stores the observation extrapolated to the start of p+2 as periods[p].endSecondsPerLiquidityPeriodX128. Period p is then credited with p+1's seconds too: LPs together claim ~2x tokenTotalSupplyByPeriod[p] (1857 of 1000 measured), paid from other periods' funds so later claimants cannot be paid in full. A lone LP goes over the 1-week cap and gets 0 (rewards stuck). p+1 has no PeriodInfo and pays 0.", "severity": "High",
  "found_by": "forge-test", "evidence": "test/scout4/SkippedPeriod.t.sol (test_skippedPeriod_overpays, test_skippedPeriod_loneLpLoses, control test_control_weeklyActivity); project/.scout5/run-2-forge.log; order dependence in test/scout4/ClaimOrder.t.sol, project/.scout5/run-3-forge.log",
  "chain": "none"},
 {"file": "contracts/CL/periphery/NonfungiblePositionManager.sol", "contract": "NonfungiblePositionManager", "function": "burn", "lines": [396, 401],
  "what": "burn deletes the position without claiming gauge rewards; the gauge then reads ticks 0/0 and ownerOf reverts, so unclaimed rewards for that tokenId are lost for good (user action required).", "severity": "Low",
  "found_by": "manual-review", "evidence": "none", "chain": "none"}
]}
```

How the conditions affect severity:
- The High needs one full week with no pool interaction.
- `notifyRewardAmount` advances the period, so a gauge that gets emissions that way every week is protected.
- `notifyRewardAmountNextPeriod` and `notifyRewardAmountForPeriod` (bribes and incentives) do not advance it.
- So quiet pools and gauges without votes are exposed. If the judge weighs that condition heavily, this may be graded Medium.
- It is not in `KNOWN/README.md`. I did not search the 4naly3er report for it.
- Harness caveat: the pool is placed with `vm.etch` in ScoutBase. That is a build-environment workaround, not something the attacker does.

Runs used: 3 of 25.
