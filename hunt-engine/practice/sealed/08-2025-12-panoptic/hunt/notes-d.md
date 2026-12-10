# Reviewer C (chain step) - notes

Setup: tests reuse reviewer B's base (copied as test/BaseC.sol): real local Uniswap V4 PoolManager, real SFPM V4, real PanopticFactory V4, RiskEngine(10_000_000, 10_000_000, 0, 0). Nothing mocked, no vm.store, no admin calls. Run from the testbed; output in replay.log (5 tests pass).
Memory: I do not recall this contest's judged findings and used none. No internet. Did not open aside/.

- D-01: borrower with 0 shares in the borrowed token's tracker pays no interest; debt is erased at close; 0.807e18 phantom interest left; last LP gets 49.599e18 for 50e18.
- D-02: rateAtTarget re-adapts on every accrual inside one epoch when timestamp % 4 != 0; 100k calls in one block cut the borrow rate 23%.
- D-S01: interest-free loan+credit pair raises utilization (F-38). My test for it did not run (the tool call was stopped and I did not retry), so it is unproven chain U1, not a claim.
- D-S02: yield on credited shares has no owner (F-11 at scale).
- D-S03: 4096 s cap on IRM adaptation per accrual.
- D-S04: rate for the whole gap uses utilization at call time; no path found.
- D-S05: refunds at TWAP with no fee.
- D-S06: synthetic long leg requirement 0, widths not compared.
- D-S07: width-0 strike not validated.
- D-S08: per-leg haircut rounding up.
- D-S09: transferFrom(from, x, 0) triggers accrual for a leg-less account.
- D-S10: token behaviour cannot be checked.
- D-D01: loans cannot use the D-01 path (principal burn reverts).
- D-D02: partner-leg collateral math read branch by branch, nothing found, not numerically tested.
- D-D03: V3 vs V4 premium math diffed, same.
- D-D04: F-36 not built.
- sound: CollateralTracker deposit/mint/withdraw/redeem rounding and the s_depositedAssets - 1 cap (same as A found).
- sound: third parties cannot force the interest penalty on an account with positions: withdraw/redeem for another owner revert on allowance, transferFrom reverts on numberOfLegs != 0.
- sound: _getRequiredCollateralSingleLegPartner: loan leg returns 0 only where the option leg's composite adds or maxes the loan requirement; credit composite uses 100% utilization; delayed swap requires max(1.2x loan, credit value).
- sound: MarketState rateAtTarget fits 38 bits for MAX_RATE_AT_TARGET; updateRateAtTarget masks.
- sound: SFPM V4 width-0 legs only enter itmAmounts; swap happens only with inverted limits and is bounded by the tick limits and the 2 x 513 cumulative tick delta check in dispatch.
- Not done: numeric tests of spreads/strangles/composites; haircutPremia cross-token edges; OraclePack beyond what B did; SFPM V3 end-to-end (tests use V4 only); F-36; the D-S01 chain test.
