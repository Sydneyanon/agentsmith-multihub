# Reviewer A notes (lens A: value flows; areas S41-S67, math/library code)

Integrity: I did not search for, recall or use any judged report, findings list or discussion of this contest. Nothing outside $RUN and the toolchain was read. Tests use the real in-scope contracts; the only non-protocol code is a plain ERC20 (`AToken`) used as pool token, and `deployCodeTo` to place extensions at call-point-encoded addresses and one token at a vanity address (models a real token with >= 4 leading zero bytes). No vm.store, no admin keys.

- A-06: (High) order with startTime == block.timestamp: snapshot 0, poolRewardRatesBefore[start] never written, later paid the pool's whole historical reward rate. Test steals 44.28e18 of victim's 44.35e18 accrued proceeds for 5.4e15 cost; victim collect then reverts. Needs a block timestamp that is a multiple of 256 (not on Ethereum mainnet, see A-S14).
- A-01: (Medium) full decreaseSaleRate wipes accrued, uncollected proceeds; tokens stranded in TWAMM saved balance. Control test shows collect-first gets them.
- A-04: (Medium) Oracle Counts slot (token) == snapshot slot (B<<32|k) of a token B < 2^128; one expandCapacity call changes B's TWAP (avg tick 693147 -> 1039720).
- A-02: (Medium) BasePositions.deposit pays 1.2266e18 against maxAmount1 = 1e18 because TWAMM beforeUpdatePosition moves the price inside the lock. Doubt: liquidity is fair at the new price; harm is the broken documented cap.
- A-05: (Low) refunds round up per order, execution rounds the aggregate down; last full cancel reverts (SavedBalanceOverflow) by 1 wei. Amplified variant (opposite side's proceeds) is in dropped.json, untested.
- A-03: (Low) amountSold grows for an order modified twice before its start (view value only).
- A-S01: ExposedStorageLib does not check target code / returndatasize; all callers use immutable protocol contracts.
- A-S02: RevenueBuybacksLib function natspec copied from OracleLib.
- A-S03: Core.prev/nextInitializedTick views accept tickSpacing 0.
- A-S04: reverse Oracle collision (counts of any token = snapshot of token>>32) is too costly to reach.
- A-S05: OrderConfig has ignored bits / multi-valued isToken1 byte; distinct orderIds for the same order, no gain.
- A-S06: TWAMM proceeds rebase floors by <= 1 wei per update.
- A-S07: Core fee rebase floors by <= 1 wei; full-withdrawal fee wipe is V12-listed and BasePositions collects first.
- A-S08: maxLiquidity divide-by-zero unreachable.
- A-S09: SafeCast to int128 in liquidityDeltaToAmountDelta needs > 2^127 units.
- A-S10: dead code (FlashAccountantLib.pay, isPriceIncreasing, unused errors).
- A-S11: scratch-memory writes past free pointer / revert copies in memory-safe blocks (Riley known behaviour).
- A-S12: amountSold silent uint112 truncation.
- A-S13: OracleLib native token earliest snapshot 0 by design.
- A-S14: A-06 is not reachable on Ethereum mainnet (timestamps are 3 mod 4).
- sound: exp2 constants all equal 2^(2^-k) * 2^128 within 2 wei (python Decimal check over the 64 constants).
- sound: SqrtRatio compact format is monotonic in raw uint96; toSqrtRatio rounds up/down as asked (fuzz testFuzz_toSqrtRatioRounding); toFixed shifts 2/34/66/98 match regions.
- sound: amount0/amount1 delta round-up differs from round-down by at most 1 (fuzz testFuzz_deltaRoundingDirection); maxLiquidity floors so deposit amounts never exceed the given amounts at an unchanged price.
- sound: amountBeforeFee(x) - computeFee(amountBeforeFee(x)) >= x (fuzz); hitLimit exact-in cannot make amountRemaining negative; exact-out limit comparisons on compact ratios keep the sign.
- sound: nextSqrtRatioFromAmount0/1 round toward the start price for input and away for output; overflow guards return type(uint96).max which is above any valid limit.
- sound: addLiquidityDelta reverts on under/overflow (fuzz testFuzz_addLiquidityDelta).
- sound: tickBitmap offset 89421695 keeps all ticks positive for spacing 1..MAX; word/index -> tick results stay within int32 at the max spacing.
- sound: time.sol step sizes give at most 91 valid future times; a time valid at placement stays valid later (step shrinks), so searchForNextInitializedTime never skips an initialized time and the sale-rate bound MAX_ABS_VALUE_SALE_RATE_DELTA * 91 <= uint112 holds; nextValidTime fuzzed.
- sound: bitmap leSetBit/geSetBit handle index 255 and empty masks (clz(0)=256 -> 0).
- sound: CoreStorageLayout / TWAMMStorageLayout offsets cannot overlap each other or keccak-derived slots (offset differences ~2^254; order state uses hash + offset so arbitrary pool keys cannot reach it).
- sound: ExtensionCallPointsLib bit positions (152..159) match byteToCallPoints and toUint8; skip logic compares low 160 bits of Locker.
- sound: FlashAccountantLib encodings (startPayments/completePayments token lists, 56-byte withdraw entries, 20-byte updateDebt, forward) match FlashAccountant decoding.
- sound: CoreLib/IncentivesLib/RevenueBuybacksLib/TWAMMLib read exactly the slots their contracts write (deps.json), except OracleLib's no-overlap assumption (A-04).
- sound: computeSqrtSaleRatio returns sqrt(ratio) in X128 in all three branches; exponent constant 12392656037 = floor(log2(e) * 2^33) matches 2*sqrt(r0 r1)/2^32 * t / L in base 2 X64.
- sound: claimKey leaf (96 bytes) cannot collide with 64-byte merkle nodes; buybacksState masks every field.
- sound: similar-patterns checked the 12 patterns; applicable ones were rounding (A-05), stale reads before external hooks (A-02), reward index on rate change (A-01, A-06), storage slot overlap (A-04). Not applicable: initializer guards, staleness/heartbeat oracles, loops over user arrays (search loops are bounded by skipAhead / 2^32 horizon), fee parity across paths (fees checked sound).
