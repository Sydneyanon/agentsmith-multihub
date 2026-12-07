# REVIEW-C (multi-step / cross-contract)

## C1 Skipped period double counts rewards (PROVEN, forge run 2)
Root cause: `Oracle.newPeriod` (Oracle.sol:338-360) extrapolates the observation to `period*WEEK-1` of the NEW period.
`_advancePeriod` (RamsesV3Pool.sol:749-778) and the inline swap advance (:434-455) store that value as
`periods[_lastPeriod].endSecondsPerLiquidityPeriodX128`. If no pool call happens during a whole period p+1, the late
advance (in p+2) jumps lastPeriod p -> p+2 and period p's end value includes all of p+1. Period p+1 gets no PeriodInfo
(startTick 0, lastTick 0, end 0) and its seconds come out as 0.
- `test/scout4/SkippedPeriod.t.sol`, log `project/.scout5/run-2-forge.log`:
  - control (weekly swaps): alice 428.57 + bob 428.57 of 1000 (correct, 6/7).
  - skipped p+1: alice 928.57 + bob 928.57 = 1857 claimed for period p funded with 1000; the excess comes out of the
    1000 funded for p+2 (gauge left with 142.86). Later claimants of p+2 cannot be paid in full (revert on transfer).
  - lone LP: 13 days of seconds > 1-week sanity cap -> 0 paid, 1000 stuck.
- Order dependence (`ClaimOrder.t.sol`, run 3): if anyone calls `cachePeriodEarned(caching=true)` during p+1 before
  the pool advances, the correct value is frozen (428.57 each). So the overpayment happens when nobody caches first.
- Conditions: one full week without mint/burn/swap/_advancePeriod/notifyRewardAmount on the pool. notifyRewardAmount
  advances; notifyRewardAmountNextPeriod / ForPeriod (bribes / incentives) do not. Quiet pools and gauges without
  votes fit.

## C2 Claim order / double claim (no finding, run 3)
Mid-period claims, end-of-period claims, getPeriodReward moving lastClaimByToken back, then getReward again: alice
total == bob total (single claim). periodClaimedAmount subtraction holds.

## Reviewed manually, no tool evidence
- NFP burn deletes the position; gauge then reads ticks 0/0 and ownerOf reverts: unclaimed rewards lost (user error, Low).
- pool.mint(recipient=nfp, index=future id) strands the donor's liquidity; no attacker profit found.
