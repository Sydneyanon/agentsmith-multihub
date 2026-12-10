# Reviewer B notes (lenses B boundaries + C state over time)

Setup: all tests deploy through the real PanopticFactory (V4) on a real local Uniswap V4 PoolManager, real SFPM V4, real RiskEngine(10_000_000, 10_000_000, 0, 0) per README. Nothing mocked except: B-02 delivers the builder wallet's balance with a plain share transfer. B-05 uses a builder code mined off-chain with test/mine_builder_code.c (4 threads, ~20 min); formula checked by test_minerFormula. SFPM V4 built with (1e6, 1e6, 0) fill-cost args so enforced tick range is wide. I did not read reviewer A's folder or test/recon. I do not recall this contest's judged results and used none.

- B-04: _updateSettlementPostBurn short branch runs for keep-open self-settle (msg.sender == owner) but uses the burn formula for grossPremiumLast; another seller's withdrawable premium halves in the 2-seller test and she gets 3.6e18 less at close. Correct keep-open formula is (L*T + P*2^64)/T.
- B-05: builder-code commission only moves 90% of sharesToBurn; 10% stays with trader; PLPs get 0 (no burn).
- B-02: BuilderWallet.init unguarded; takeover + sweep.
- B-01: toUint128 on builder wallet address reverts dispatch for ordinary codes.
- B-03: twapEMA tuple order (V12 duplicate, kept per v4 rule).
- B-06: in-range long force-exercisable vs natspec "must contain at least one out-of-range long leg".
- B-S01: rounding dust: netBorrows/s_assetsInAMM +1 wei per leg per cycle (tested).
- B-S02..B-S13: see seen-low.json (events, interface mismatch, credits `=`, MarketState masking, unlockPool event, stuck ETH, multicall msg.value, exerciseCost doc shape, locked builder shares, dispatchFrom oracle not stored, zero burn commission, transfer with dust netBorrows).
- sound: SFPM V3 callbacks validated through factory.getPool and only reachable from pools SFPM itself called (pool calls msg.sender).
- sound: SFPM V4 unlockCallback and CollateralTracker.unlockCallback check msg.sender == PoolManager; CT delegate/revoke/refund/settleLiquidation/settleMint/settleBurn are onlyPanopticPool; PanopticPool lock/unlockSafeMode onlyRiskEngine.
- sound: dispatch checks tokenId.poolId (includes vegoid + tickSpacing) and SFPM re-checks poolId against key; position list validated by additive LtHash + duplicate check + leg counter (V12 off-by-one claim disproven by test_D_hasNoDuplicate_detects_first_last).
- sound: safe mode override of positionBalanceArray[0] utilization is enough because utilization is the max over positions.
- sound: oracle residual rebasing cannot wrap 12 bits since each observation is clamped to 149 ticks from lastTick (8*149 < 2048); EMA timeDelta capping cascades correctly.
- sound: RiskParameters field widths fit the constants (13/22/26/7 bits).
- sound: liquidation requires insolvency at spot, twap, latest and current tick and |current - twap| <= 513; force exercise/settle require solvency at all four and re-check the account after.
- sound: withdraw(with positions) burns first then calls validateCollateralWithdrawable on the owner with BP_DECREASE_BUFFER.
- sound (similar-patterns): reward-index-before-balance pattern -> premium accumulators snapshot at mint (s_options) and settle; the one place that breaks is B-04. Governance/voting, signatures/permits/replay, chain re-org patterns do not apply (no signatures, no voting; transient-storage use is per-tx). Denial-of-service via unbounded loops: loops bounded by MAX_OPEN_LEGS (known gas issue in README). Liquidation/bad-debt pattern: health formula is the same RiskEngine.isAccountSolvent in mint, withdraw and liquidation (different tick sets by design).
- Not done (budget): RiskEngine partner-leg collateral math (_computeSpread/_computeStrangle/composites) beyond reading the dispatcher; V3 SFPM premium math (_getPremiaDeltas) vs V4; haircutPremia numeric edge cases; IRM math.
