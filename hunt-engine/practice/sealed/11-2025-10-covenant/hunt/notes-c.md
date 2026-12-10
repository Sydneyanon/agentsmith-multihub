# Reviewer C notes (chain step 01c, lens C: state over time)

- C-01: chain F-01 (A-01) + time. Zero-aToken donation mints keep working above the no-cap regime once the ETWAP catches up (updateState every 30 min, ~3 h per doubling). After 16 rounds (~18 h) the single attacker aToken wei holds 86.6 WETH. A 40 WETH victim mint (minATokenAmountOut = 0) gets 0 aTokens: victim -39.987 WETH, attacker +39.987 WETH. Test InflationTimeC.test_F01_timeScaledInflation_capturesLargeDeposit PASS. Same root cause as A-01, so merge at dedupe. It is the evidence that A-01 is not bounded to ~1 WETH: High (Medium if the slippage argument wins).
- C-01: the victim loses at mint. The attacker can realise the gain only after the victim's zTokens leave, because a single wei cannot be redeemed partially under the cap and limHigh (U-04). BASE->LEVERAGE swaps are safe: zero output reverts in checkSwapOutputs.
- C-S01: stale ETWAP after a full exit. A 10% redeem by a new depositor reverted for 3 h 50 min (EtwapC). Control passes. Temporary.
- C-S02: dust of 1e12 wei WETH forced a 100 WETH holder into 22 redeems over 30 h (EtwapC). Recovered 99.997 WETH. Related to Pashov L-06 (Resolved).
- C-S03: with liquidity == 0 and zTokens present, every partial zToken redeem reverts with E_LEX_ActionNotAllowedGivenLTVlimit (before = Q96, next = edge B). The in-code comment says this redeem is possible. ZeroLiqC reached the state with a feed answer of 1 (worthless base). A holder of all zTokens takes the whole base. This is a remnant of Pashov L-10 (Resolved). Low.
- C-S05: the redeem cap is a shared budget, so a front-runner can make a pending redeem revert and then re-mint in the same block (SeenC). The front-runner pays fees. Griefing, Low.
- C-S06: base decimals > 77 make createMarket revert through 10**decimals (SeenC). Irregular token.
- C-S07: Chainlink clamp and sequencer facts cannot be checked offline (no deps-docs folder). Lead only.
- C-S08: the Pyth fee may change between quote and execution. Reverts only, no loss.
- C-D01: the TVL fee is charged for the paused period (SeenC: 5% of base after a 365-day pause). Dropped as known-issue: Pashov L-17 is Acknowledged and describes the same root cause.
- C-D03: stored-price interest steering. RateC: pushing the price up lowered the notional, and the pusher lost 0.0059 WETH.
- sound: last-in-line rounding on the full-redeem branch. amountOut = baseSupply - fee and Covenant subtracts amountOut + fee = local supply, so the last redeemer never reverts on rounding. B's SoundB test covers it and C-S02 confirms it: the final chunk went through the full branch.
- sound: zToken redeem when undercollateralized is proportional and order-independent (mulDiv floor). The last zToken holder gets the remainder because amountOut == baseSupply skips the cap.
- sound: the swap path BASE->LEVERAGE cannot be used for C-01-style theft (output 0 reverts). Synth->synth swaps cannot move base.
- sound: interest accrual uses min(elapsed, duration), and fee accrual is capped at base/8 per update, so a long idle period cannot underflow baseSupply.
- sound: multicall `_isMulticall` storage flag. Reentry during a batch can only spend the batch's own ETH on exact oracle fees. The final balance equality then reverts any misuse (deps entry).
- sound: memory statement. I do not recall this contest's judged findings or any discussion of them, and used none. Known-issue sources used: README, V12 list, Pashov PDF (converted to text in the scratchpad), 4naly3er (not needed).
- sound: tooling. Tests run from $RUN/testbed with FOUNDRY_ALLOW_PATHS and `--remappings "src/=$RUN/workspace/src/"`. The masters are in ai-tasks/review/C/test and the output is in replay.log. SeenC and RateC use the deprecated vm.snapshot/revertTo cheatcodes (warnings only).
