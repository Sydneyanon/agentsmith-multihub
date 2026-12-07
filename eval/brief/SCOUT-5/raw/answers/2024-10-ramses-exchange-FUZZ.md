## CHECKED
- **H-SKIP: a week with no pool calls inflates the previous week's seconds (P8).** forge-test `test/scout4/PeriodSkip.t.sol`, log `project/.scout5/run-1-forge.log`: **BREAK**. Two equal LPs each got 6.5 days of seconds for period p and claimed 928.57 each, 1857 against p's 1000 funding. The extra 857 came out of a separate 1000 pre-funded for p+3. The control run, with a swap during p+1, paid 428.57 each, which is correct. A lone LP was credited 13 days, the sanity cap zeroed it, and it got 0. The fuzzers found the same break with no guidance: forge-invariant `Invariants.t.sol` (InvariantsIdleTest) failed `invariant_periodSecondsBounded` and `invariant_periodClaimsBounded` (runs 2, 3, 8), and medusa `MedusaHarness.property_secondsBounded` failed in run 12 (`project/.scout5/run-12-medusa.log`).
- **H-BURN: a fully exited position's reward for the week becomes unclaimable (P9/P10).** forge-invariant `Invariants.t.sol` InvariantsSentinelTest `invariant_periodSecondsExact` failed in run 3: one week summed to 460k seconds where 518k were expected. The replay in `Replay.t.sol` (run 6) shows `positionPeriodSecondsInRange` panicking with 0x11 (int160 overflow). Directed proofs in `BurnedPosition.t.sol` (run 15, `project/.scout5/run-15-forge.log`) all pass:
  - Direct position: an LP in range for 2 days who exits and claims after the price has left the range upward gets 0. Claiming right after the exit, while still in range, pays 142.86.
  - NFP position: `earned()` reads 178.56 right after a full `decreaseLiquidity`, drops to 0 once the price moves above the range, and the claim after the week pays 0.
- **Invariants that held.** NoIdle (48×150 calls) and Sentinel (64×200 calls, NFP mints working after a harness fix) passed in run 8 (`project/.scout5/run-8-forge.log`):
  - P1: pool balance ≥ Σ tokensOwed + protocolFees.
  - P3: NFP liquidity equals the pool position's liquidity, using NFP functions only.
  - P5: unprivileged actors cannot change `fee` or `feeProtocol`.
  - P8: per-period claims ≤ funding when no week is idle.
  - P9: with a permanent full-range LP, positions' seconds sum exactly to the period length. Periods where a position reverts (H-BURN) are skipped.
  - P10: permissionless outside `cachePeriodEarned(caching=true)` never let claims exceed funding.
  - Medusa run 12 also held `property_solvent`, `property_claimsLeNotified` and `property_secondsNeverRevert` within its 300 seconds.
- **Reward debt maths and checkpoint lookup.** Halmos `HalmosChecks.t.sol`, run 14 (`project/.scout5/run-14-halmos.log`): `check_debtNoInflation` TIMED OUT after 175 paths because the solver cannot handle the nonlinear `mulDiv`. The other two checks had no verdict when I wrote this, and that run may still be going. A concrete-fuzz backup, `DebtFuzz.t.sol` run 17, passed 3/3 at 20,000 runs each: `secondsDebtX96` rounding never credits more than liquidity × time, and `getCheckpoint` is correct for 1 to 4 checkpoints. Run 16's failure was my harness passing liquidity above the int128 maximum, which the pool rejects; I fixed the bound.
- **Echidna could not run (run 13).** It refuses contracts that use unlinked external libraries (`Position`, `Oracle`, `ProtocolActions`). That is a tool limit, not a result.
- Two harness bugs were fixed along the way. A `vm.prank` was consumed by a `pool.tickSpacing()` call, so every NFP mint reverted in runs 2 and 3. Liquidity bounds were too wide in the debt fuzz. The run log, with per-run conclusions, is in `notes/FUZZ-LOG.md`.

## CANDIDATES
```json
{"anomalies": [
 {"file": "contracts/CL/core/libraries/Position.sol", "contract": "Position", "function": "positionPeriodSecondsInRange", "lines": [245, 255],
  "what": "Steps: LP first touches a position in the week (mint, or NFP collect, which pokes) while the price is outside its range on one side; the price moves into range; the LP fully exits, so Tick.clear resets the ticks' period outside values to startTick defaults; the price ends the week outside the range on the other side. int160(inside) - start then overflows (E is about 0.79*2^159 because Oracle.initialize starts the clock at time 0), positionPeriodSecondsInRange reverts, and GaugeV3.cachePeriodEarned returns 0. The LP's earned rewards for that week (178.56 in the NFP test) cannot be claimed and stay stuck in the gauge. Works for direct and NFP positions.",
  "severity": "Medium", "found_by": "forge-invariant",
  "evidence": "test/scout4/Invariants.t.sol (InvariantsSentinelTest, project/.scout5/run-3-forge.log); test/scout4/Replay.t.sol (project/.scout5/run-6-forge.log); test/scout4/BurnedPosition.t.sol (project/.scout5/run-15-forge.log)",
  "chain": "Tick.clear (Tick.sol:138-141) deletes only the current period's outside value; GaugeV3.cachePeriodEarned (GaugeV3.sol:297-307) silently returns 0 on revert"},
 {"file": "contracts/CL/core/RamsesV3Pool.sol", "contract": "RamsesV3Pool", "function": "_advancePeriod / swap (inline period rollover)", "lines": [749, 778],
  "what": "If no swap, mint, burn or notify touches the pool for a whole calendar week, the next rollover calls Oracle.newPeriod with the current period and stores the seconds-per-liquidity up to the start of the current week as the old period's end value. Every in-range position is then credited the idle weeks for period p. Measured with two LPs: claims of 1857 against 1000 funded, draining rewards funded for other periods; a lone LP is credited more than a week and the cap zeroes it. periods[p+1] is never written, so rewards pre-funded for the idle week earn 0 seconds (inferred from code, not separately asserted).",
  "severity": "Medium", "found_by": "forge-invariant",
  "evidence": "test/scout4/PeriodSkip.t.sol (project/.scout5/run-1-forge.log); test/scout4/Invariants.t.sol InvariantsIdleTest (project/.scout5/run-8-forge.log); test/scout4/MedusaHarness.sol (project/.scout5/run-12-medusa.log)",
  "chain": "Oracle.newPeriod (Oracle.sol:338-360) extrapolates to period*WEEK-1 of the current period; swap rollover at RamsesV3Pool.sol:432-455 has the same issue; the cap at Position.sol:273 zeroes a lone LP"}
]}
```
