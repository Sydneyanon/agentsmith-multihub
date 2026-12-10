# Reviewer C notes (chain step)

Setup: tests in testbed/test/review/C (master copies in ai-tasks/review/C/test). BaseC.sol is a copy of B's BaseB (real Uniswap V4 PoolManager, real SFPM V4, PanopticFactory V4, RiskEngine(1e7,1e7,0,0) per README). Nothing mocked except ERC20s (solmate MockERC20). No vm.store and no admin calls. Every actor is an ordinary user: swapper, sellers, buyers, liquidator. I do not recall this contest's judged results and used none. I read only files inside the run folder.

- C-01: after a protocol-loss liquidation (one-swap gap to tick 9889, ~3 h of oracle catch-up, then a liquidation with a negative bonus), the ct0 share price falls 1.4%. Two identical 1e21 longs closed in the same block: the first pays 0 and the last pays 2.78e19 token0. Swapping the order swaps who pays. The control with no protocol loss charges ~0 to both. A small last long (1e21 notional, 1.47e20 collateral) behind a 2e22 early long is billed 2.75e20 and cannot close (NotEnoughTokens). Links F-44 (ordinary trigger), F-36, F-11.
- C-S01: IRM elapsed time is now - epoch*4, so each same-block call re-adapts by 0..3 s. 1000 calls cost 43.4M gas to move rateAtTarget by 0.41%. Low, because it is uneconomic.
- C-S02: the delayed swap requires 1.2*loan, not max(loan - credit, 1) as the natspec says (tested). This is conservative and only hurts user capital efficiency.
- C-S03: the credited-share residue (A-S01) and the shortfall (C-01) are the same unowned bucket. The residue direction stays low.
- sound: risk partners must be mutual (TokenId.validate:507-511), so a third leg cannot borrow a spread partner and escape its requirement through the `index < partnerIndex ? spread : 0` branch.
- sound: calendar-spread bound /80000 vs true gap ~Delta_w*ts/160000 (range +-w*ts/2 around the strike). Still conservative despite the comment saying /40000.
- sound: spread (asset == tokenType) uses contracts*(notional diff)/max notional, and the result is min(split, spread). Synthetic stock charges the short leg only, and the strangle uses negative utilization to halve SCR. I read these and found nothing exploitable within budget.
- sound: IRM curve/_newRateAtTarget mirror Morpho AdaptiveCurveIrm (bounded MIN/MAX rate at target, trapezoid avg). The deviations are the 4096 s elapsed cap (a design choice) and C-S01.
- sound: haircutPremia only claws back long premium actually paid, prorated per leg with round-up. The C01 liquidation ran through it with zero premium. I did not test numeric edges with premium (budget). Listed under not done.
- sound: slither incorrect-return (F-56..F-59) is a false positive. The only assembly return is in PanopticMath.hasNoDuplicateTokenIds, an external library function with its own frame.
- sound: slither uninitialized-state (F-60/F-61) is a false positive. Both mappings are written in SFPM.initializeAMMPool:392,400.
- sound: slither arbitrary-send-erc20 (F-45..F-52) are false positives. The `from` is always PanopticPool, the callback payer, the liquidator, or `account` inside the PoolManager-only callback.
- sound: slither incorrect-exp / divide-before-multiply in Math (F-53..F-84) is standard full-precision mulDiv code.
- Not done (budget): V3 vs V4 SFPM premium math diff; haircutPremia numeric edges with premium paid; the force-exercise-blocked-by-C-01 chain (listed in unproven_chains).
