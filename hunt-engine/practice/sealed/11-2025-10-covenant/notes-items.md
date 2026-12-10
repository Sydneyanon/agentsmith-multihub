
## Reviewer A

# Reviewer A notes (lens A: value flows; areas S03, S09-S25)

- A-01: aToken share inflation in an empty/new market. 1 wei aToken + zero-aToken "donation" mints raise per-wei value to ~0.97 WETH in one tx (small-market no-cap regime); a 0.5 WETH victim mint gets 0 aTokens and loses 99.97%; attacker +0.4998 WETH. Test InflationA.test_A01_aTokenInflation_victimDepositStolen (+ control). Medium (slippage param + empty-market precondition).
- A-S01: computeLiquidity 512-bit compare is wrong, but q < beta^2 always holds so it is unreachable (also V12 Low, Pashov L-12 "Resolved").
- A-S02: Aave percentMul/percentDiv round half-up on fees (<1 wei per action, within README tolerance).
- A-S03: SafeMetadata reverts on malformed long name/symbol returns; _decodeString unused.
- A-S04: interest per update capped at one debtDuration (documented in code).
- A-S05: Taylor exp under-accrual, documented.
- A-S06: README says governance can only pause/caps; owner can change live protocol fee (trusted admin, so not claimed).
- A-S07: '0Y' duration label for 360-364 day durations (also V12 QA).
- A-S08: workout comment says "positive" rates; the code applies negative funding.
- A-S09: aToken-only holders above limHigh must wait; redeem cap rate-limits exits.
- A-S10: aToken denominator floor (max(aDex,1)) gives dust-level dilution in near-undercollateralized markets.
- A-S11: ETWAP Taylor approximation means an exact 2x mint after a steady state reverts.
- A-D01: dropped. The uint8 literal-shift theory was disproved by a probe.
- A-D02: dropped. "Stranded base" came from the harness redeeming exactly at the 25% cap boundary; exits succeed with 20% steps.
- A-D03: dropped. No circular arbitrage found (fee 0, 1500 random market configs).
- sound: Uint512.sqrt512 is floor-correct on 10000 random 512-bit inputs; SaturatingMath matches OZ mulDiv/mulShr or saturates.
- sound: rounding direction in computeSwap is protocol-favourable on all four paths (exactIn/out x DEBT/LEVERAGE). Checked against SqrtPriceMath callers.
- sound: Covenant base balance == baseSupply + protocolFeeGrowth over 48x60 random calls (InvariantA), including undercollateralized states after price drops.
- sound: the undercollateralized path sends all base to zTokens pro rata, and aTokens are blocked. Exits remain possible.
- sound: scaled-liquidity branch (divScaleFactorX96) scales BASE and DEBT identically, so price is unchanged by the rescale.
- sound: multicall msg.value reuse is bounded by the strict balance equality check.
- sound: no K07 gaps. SynthToken lexMint/lexBurn are onlyLexCore and LEX actions are onlyCovenantCore; library externals are view/pure.
- sound: similar-patterns check. Oracle staleness is in the Euler adapter (holds). Decimals are normalised via scaleDecimals. Fee paths are consistent. No DoS loops in my areas. Reentrancy is out of my areas (lock per market). Bridges and governance patterns do not apply.
- sound: memory statement. I have no recollection of this contest's judged findings and used none. I read the V12 list and the Pashov PDF only as known-issue sources.
- sound: tooling note. Plain `forge test` in testbed fails because the symlinked src resolves outside allowed paths and creates duplicate source units. I ran with `FOUNDRY_ALLOW_PATHS='["<RUN>/workspace"]' forge test --remappings "src/=<RUN>/workspace/src/" --match-path 'test/review/A/*' -vv` (see replay.log header).


## Reviewer B

# Reviewer B notes (lens A: value flows; areas S01 S02 S04 S05 S06 S07 S08 S26)

- B-01: optional Pyth update per action -> swap at stored price, push newer signed price, swap back, all in one tx. 50 WETH round trip, +1% move, 0.3% fee per leg: attacker +0.0338 WETH, existing holder's exit -0.0338 WETH (exact transfer). Doubt: README "Oracle Misbehaviours" accepts lags. Pyth is a mock that follows IPyth natspec (store newer only, fee per update).
- B-02: setDefaultNoCapLimit natspec says quote token, initMarket reads tokenNoCapLimit[baseToken]; also noCapLimit=255 does not lift the >2^96 mint cap as documented. Low/QA.
- B-S01: nested multicall with value always reverts; inner call clears _isMulticall for the outer batch. Self-inflicted only.
- B-S02: collectProtocolFee blocked while paused (lock). Owner-only.
- B-S03: previews use 15 min Pyth staleness, live uses maxStaleness. By design (natspec).
- B-S04: interest accrual capped at one debtDuration per update; idle 60 days gives 0.50% instead of 0.92%. Documented in code, so out of scope.
- B-S05: force-sent ETH stuck in Covenant (no receive/sweep).
- B-S06: CrossAdapter update path does not validate the pair; harmless.
- B-S07: Chainlink adapter has no min/max/sequencer checks; README trusts oracles. Real-feed clamp facts cannot be checked offline.
- B-S08: permissionless createMarket snapshots defaults; can be front-run before governance sets fee/overrides. V12 lists unrestricted creation.
- B-S09: LexConfig.adaptive unused.
- B-S10: fee change needs a fresh oracle.
- B-S11: LEX quote* take any baseTokenSupply (view).
- B-S12: redeem checks amountOut but not amountOut+fees against baseSupply; checked arithmetic covers it.
- B-S13: PythOracle/CrossAdapter demand exact fee, unlike real Pyth, which accepts overpayment.
- sound: silo between markets that share a base token. Balance == sum(baseSupply+protocolFeeGrowth) held through mint/swap/redeem/fees/price drop, and was 0 after the last redeemers and fee collection (SoundB.test_sound_siloAndLastRedeemer).
- sound: last redeemer of a market exits with everything left and baseSupply goes to 0. Fees on (10% yield, 1% tvl, 0.3% swap) and no revert.
- sound: K07 sweep. lexMint/lexBurn, LEX mint/redeem/swap/updateState/initMarket/setMarketProtocolFee, setMarketPause/setMarketPauseAddress all reject an outsider.
- sound: marketParams are bound to the marketId by a hash check in every entry point, so a caller cannot route an id through another curator or LEX.
- sound: msg.value. Overpay outside multicall reverts and overpay inside multicall reverts. The LEX forwards all value to the oracle or reverts. The curator, Pyth and CrossAdapter forward exact amounts. ETH is conserved.
- sound: createMarket reentrancy (slither lead). initMarket only does staticcall metadata/oracle reads and deploys synths, so there is no reentry surface.
- sound: slither "msg-value-in-nonpayable" on BaseAdapter/CrossAdapter is a false positive, because updatePriceFeeds is payable.
- sound: `1 << noCapLimit` is a uint256 shift (checked in solc 0.8.30 bytecode). It is not truncated to uint8.
- sound: similar-patterns check. O01/O02 apply only as B-S07/B-S03, O03 as B-01, and A01 holds (silo test). D01: scaleDecimals is handled per market. G07: lock per market. Cross-chain (B01-B05, X-*), voting (V01-V03), liquidation (L05) do not apply: the code has no bridge, no voting, no liquidations. F01: fees taken on every path (swap/mint/redeem), with fee-free full/undercollateralized redeems documented in code. T01: covered by B-01. recent-hacks list is empty.
- sound: I do not recall this contest's judged findings and did not look them up. Nothing here comes from memory of results.


## Reviewer C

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


## Reviewer D

# Reviewer D notes (chain-step reviewer: connect facts into end-to-end chains)

- D-01: chain F-22 (permissionless empty market) + F-37 (small-market no-cap regime is a real uint256 shift) + F-01/F-36 (donation-mint aToken inflation) + F-13 (floored aDex share denominator). End impact: first honest depositor's mint returns 0 aTokens and ~100% of its base accrues to the attacker's 1-wei aToken. Proven: DInflation.test_D01_inflation_victimMintStolen (victim -0.4998 WETH, attacker +0.4998 WETH; control loses only fees). Re-rated HIGH by end-impact vs A-01's Medium; same root cause as proven F-01/A-01 (see claim eligibility_note and flags F-01).
- D-S01: Chainlink adapter has no min/maxAnswer clamp or L2 sequencer check; cannot verify offline (deps-docs empty) -> recorded as a lead. README trusts curator oracles. (mirrors F-21/B-S07)
- D-S02: the base->leverage SWAP variant of the inflation is NOT exploitable; checkSwapOutputs reverts a 0-output base-in swap (E_InsufficientAmount). Theft confined to the mint path. Test: DInflation.test_D01_sound_baseInSwapRevertsNotStolen.
- D-S03: zToken holders fully exit an undercollateralized market (40% crash, fees on); residual baseSupply = 0 dust; invariant balance == baseSupply + feeGrowth holds. Test: DChains.test_D_sound_zHoldersExitUndercollateralizedWithFees.
- D-S04: the MIN_LIQRATIOX96 floor does not brick redemptions; dropping price 3000->1 never tripped it and updateState always succeeded.
- D-S05: prior-audit M-05 (early-market mint DoS via over-minting debt) is mitigated: the aToken->zToken swap that pushes LTV up now reverts E_LEX_ActionNotAllowedGivenLTVlimit, so the cheap vector is gone; undercollateralization only via a real ~25% price move.
- D-S06: PythOracle/CrossAdapter demand exact update fee (stricter than real Pyth); no ETH stranded (mirrors F-27/B-S13).
- D-S07: zToken (user) yield under-accrues for idle markets and is path-dependent, but documented in code and avoidable via permissionless updateState (mirrors F-07/F-18/F-08).
- D-S08: V12 'Small-Market Mint Cap Bypass' (the && in _checkMintCap) is intended per the in-code comment; it is the no-cap regime D-01 exploits, kept-and-tested (not dropped) per DROP-RULE v4.
- D-D01: dropped - market bricking via liqRatio floor / undercollateralization strands base. did-not-replay; observed updateState ok at price=1 and full zToken exits (no wrong behaviour) -> genuine drop, recorded sound D-S03/D-S04.
- D-D02: dropped - redeem-cap bypass via swap (prior M-04): fixed in current code (base-out swaps route through _calcRedeem which enforces _checkRedeemCap). known-issue(fixed)/sound.
- D-D03: dropped - ETWAP grief on redeem (prior M-03): fixed; symmetric ETWAP + same-block accrual skip + redeem cap on swap-to-base defeat the atomic flash-mint grief. known-issue(fixed)/sound.
- D-D04: dropped - circular arbitrage beyond README tolerance: not found (reviewer A fuzz); re-read rounding directions, all protocol-favourable except <=1 wei half-up (within tolerance). genuine drop.
- sound: prior-audit (Pashov, cited by README) High/Medium findings H-01, M-01..M-05 are all marked Resolved; D re-checked the three that touch still-present mechanisms (M-03 ETWAP, M-04 redeem-cap-via-swap, M-05 early-market DoS) and confirmed the fixes hold in the current code (see D-D02/D-D03/D-S05).
- sound: V12 found only Low/QA (no High/Critical). The QA items that looked exploitable (small-market mint-cap, off-by-one overflow guard, SynthToken unused baseAsset_) are either intended-by-comment, unreachable at realistic FDV (needs eTWAP ~ 2^255), or cosmetic. V12 items are kept-and-tested per DROP-RULE v4, not dropped; none yields a new High/Medium beyond A-01/B-01.
- sound: two markets sharing a base token stay siloed; balance of Covenant == SUM over markets of (baseSupply + protocolFeeGrowth). Test: DChains.test_D_sound_twoMarketSilo.
- sound: no new chain extracts value from EXISTING holders (only new depositors lose in D-01). Swaps are zero-sum minus fees under LTV limits; reviewer A's RoundTrip/ParamFuzz found no circular profit; D re-read the four rounding directions.
- sound: tooling. Plain `forge test` in testbed fails (symlinked src resolves outside allowed paths / duplicate source units). Ran with FOUNDRY_ALLOW_PATHS='["<RUN>/workspace"]' forge test --remappings 'src/=<RUN>/workspace/src/' --match-path 'test/review/D/*' -vv (see replay.log header). All 5 D tests pass.
- sound: memory. I have no recollection of this contest's judged findings/results and used none. I read only the README known issues, the V12 list, the 4naly3er placeholder (empty), and the Pashov PDF (extracted to my own scratch copy) as known-issue sources. I did not open aside/, hunt/ or review/C/ and ignored unrelated pre-existing files in the shared scratchpad.

