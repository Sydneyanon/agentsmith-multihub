
## Reviewer A

# Reviewer A notes (lens A: value flows; areas S08-S13, S15-S18)

- A-01: tree-size cap uses `==`; one eviction from a multi-order worst level leaves size max+1 and the cap never fires again; joining an existing level when full evicts a victim needlessly. Tested with the real 1000-level cap.
- A-02: min order size is checked only at placement and on the incoming remainder; owner self-fills its own fresh best ask to 1 wei. 5 dust levels cost 5 wei of locked base. Severity doubt: partial-fill remainders may be judged by design.
- A-03: `base & quote == 0` bitwise check reverts valid crossing limit orders (e.g. 0.025 base at 1.5214). Fill-order control with the same numbers succeeds.
- A-04: same-price amend ignores cancelTimestamp but emits it; order filled 1h after the expiry the maker set.
- A-S05: uint8 transient counter wraps at 256 (exempt caller), non-exempt caller then passes in the same tx; needs a trusted whitelisted account, so low.
- A-S16: forge 1.10 here clears transient storage between top-level test calls; the contest's own max-limits test fails in this toolchain. In-tx counter tests must go through a helper contract (PlacerA/BatchA in my test file).
- A-S03: bid floor rounding leaves 1 wei per fill in AccountManager; strict README balance equality breaks only by protocol-favourable dust.
- sound: TransientMakerData credits are always flushed by _settleIncomingOrder in the same call (fill and limit paths) or rolled back by revert; amend/cancel never add credits (post-only amend never enters the match loop).
- sound: OperatorHelperLib precedence `(roles & (1<<role)) == 0` is correct; router bypass is safe because every GTERouter entry passes msg.sender as account.
- sound: Book OI accounting: sum of per-fill floors plus remainder floor never exceeds the posted floor, so quote OI cannot underflow (A-D04).
- sound: order ids: counter ids carry address(0) prefix, client ids the account prefix (A-D05); assertUnusedOrderId only blocks live ids, reuse after fill is intended.
- sound: Roles.sol bits are distinct and match the README role table; EventNonce is per-contract storage.
- sound: similar-patterns.json reviewed; the DoS/min-order-size pattern (dango) maps to A-02 and A-01; share-inflation, oracle, bridge and signature patterns do not apply (no shares, no oracles, no signatures besides permit2 passthrough).
- sound: I did not look up or use any judged report or findings list for this contest; I have no recollection used here. Known-issue sources read: README section, 4naly3er headings, both Zellic PDFs (3.7 fee tier, 3.9 noncompetitive replacement are different root causes from my claims).
- sound: the shared scratchpad directory holds files from other runs; I did not open them (only wrote my PDF text extracts there).


## Reviewer B

# Reviewer B notes (lens A: value flows), GTE spot CLOB + router, practice run

- sound: I do not recall any judged report or findings list for this contest and used none. Inputs read were the README, money map, promises, static leads, known issues, 4naly3er report, both Zellic PDFs (converted with pdftotext into work/), lessons.md, recent-hacks.md (empty) and similar-patterns.json.
- B-01: FOK fills revert when only a sub-lot remainder is left (`newOrder.amount > 0` after the loop breaks on `baseDelta == 0`). The README says FOK should not revert in this case. GTERouter hard-codes FILL_OR_KILL and passes the previous hop's output, which is never lot-aligned after taker fees or a UniV2 hop, so CLOB→CLOB(SELL) and Uni→CLOB(SELL) routes revert on any market with lotSizeInBase > 1. The control shows the same route passes with lot 1. All PoC/test-suite markets use lot 1, which is why the suite does not catch this. Test markets with lot 0.01 were created by the test contract acting as MARKET_CREATOR (deployment config, not an attack).
- B-02: the cap check `size() == maxNumLimitsPerSide` plus eviction of only the tail order lets the tree reach max+1 levels, and after that the cap is never enforced. Rated Low because RB-tree operations are O(log n) and I did not show harm beyond the broken stated cap. It is related to the acknowledged Zellic 3.9 issue (eviction compares price only) but has a different root cause.
- B-03: same-price amend drops args.cancelTimestamp even though it validates the value and emits it. A maker who shortens the expiry gets filled after it.
- B-04: `base & quote == 0` is a bitwise AND where `||` was meant. The same trade passes as a fill order and fails as a GTC limit. A Python simulation of an ETH/USDC-like market (lot 1e15, 6-dec quote) gives about 0.45% false reverts on crossing limits.
- B-S01: partial or self fills can leave resting orders below minLimitOrderAmountInBase (tested down to 1 wei). The README asks that min-amount enforcement not be manipulable, so a chain step could revisit this for top-of-book dust flooding.
- B-S02: increasing an order's size by amend keeps its queue priority (tested).
- B-S03: the max-limits-per-tx counter is global per market per tx. That is stricter than the "enforced on the caller" comment, and it cannot be bypassed by using many caller contracts (tested inside one call through a helper, per the forge transient-storage note).
- B-S04: getNextOrders walks the bid side in the wrong direction. View only, tested.
- B-S05: the router's silent fallback and ETH stuck via receive(). Tested.
- B-S06: CLOB.setLotSizeInBase has no caller in CLOBManager.
- B-S07: credit-before-transfer in deposit. The ordering is already in Zellic CLOB 4.5 (acknowledged). FoT tokens are not addressed by the README.
- B-S08: rounding dust. floor(p*f1)+...+floor(p*rem) <= floor(p*A), so AccountManager stays solvent and quote OI only drifts upward. Covered by the README rounding note.
- B-S09/B-S10/B-S11/B-S12/B-S13/B-S14: small items as listed in seen-low.json (zero fees on dust, fee index bound 15, overflow at absurd ask price, permit front-run grief, admin fee misconfig, price-only eviction = known Zellic 3.9).
- sound: settleIncomingOrder charges the taker fee on the received leg (base for BUY, quote for SELL). Makers are charged only on the filled leg. Expiry refunds (base for expired asks during BUY, quote for expired bids during SELL) are never charged a fee.
- sound: amend to a new price/side cannot leave unsettled TransientMakerData, because POST_ONLY is forced and the post-only check uses the best price including expired orders, so the match loop never runs.
- sound: OperatorHelperLib precedence `(roles & (1 << role)) == 0` is correct and ADMIN (bit 0) is a wildcard. Every router wrapper passes msg.sender as account, so the router bypass cannot act for others.
- sound: order id spaces cannot collide. Client ids have the account in the top 160 bits and auto ids have address(0). assertUnusedOrderId guards client ids.
- sound: empty-book matching with priceLimit 0 / max hits an empty Limit and breaks on baseDelta == 0, so there is no infinite loop.
- sound: similar-patterns check. DoS (G11) → B-02/B-04/B-S01. Fees (F01) were checked and are sound. Accounting drift (A01) is sound (OI and balances traced). Access control (G01) is sound. Token quirks → B-S07. Casting/overflow → B-S11. Liquidation, AMM ticks, governance, withdrawal queues and upgrade-init do not apply: there are no such mechanisms in scope beyond proxies with locked implementations.
- sound: known issue "amend does not increment the max limits per tx counter" was confirmed in code and left alone as publicly disclosed and out of scope.


## Reviewer D

# Reviewer D (chain step) notes

Each bullet starts with a claim/seen id or `sound:`.

- D-01: the strongest chain. Two proven lows combine into a new impact: a 1-wei remainder (F-02 self-fill, or an ordinary taker leaving 1 wei of an honest order, F-25) is worth 0 quote atoms at its price (F-15/F-39 floor), so every order that matches only it reverts ZeroCostTrade (fill path CLOB.sol:439/468, limit path 503/544, the bitwise-& bug F-03/F-08) and post-only orders at/through its price revert PostOnlyOrderWouldFill (578/611). A whole side freezes until independent real liquidity appears above the dust and is swept. Repeated across the 1000 level slots (F-01/F-38 eviction) it evicts every honest ask and bricks the side for ~1 cent. Tested end-to-end: test_D01_dustRemainderFreezesPriceLevel (self-fill, attacker recovers all but 1 wei + fees), test_D01b (honest victim's bid cut to 1 wei by a normal taker, sellers frozen), test_D01c (1000 dust levels replace the whole ask side; honest 30 ether of asks refunded/evicted; total attacker cost 0.0025 ether base + 0.0013 ether quote fees).
- D-02: F-15/F-39 per-match quote floor (dropped by A/B as dust) becomes material when fills have no minimum and no per-tx cap (F-02 scope) AND the quote token has few decimals. test_D02_subAtomSlicesBuyAtHalfPrice: 2-decimals quote, 500 slices worth 1.99 atoms each pay 1 -> buyer gets $9.95 of base for $5.00, maker short-paid 49.7%. Violates the areas-of-concern invariant verbatim. Materiality hinges on GTE listing a low-decimals quote token (see deps.json "cannot check" lead).
- D-S01: expired order still counts for the post-only best-price check (expiry only purged during matching); one expired min ask blocks post-only bids and amends at/through its price. Cheaper than D-01 (blocker removed for free, owner refunded) so seen-low. Tested: test_DS_expiredOrderBlocksPostOnlyAndAmend.
- D-S02: an operator with only CLOB_LIMIT can take liquidity via a crossing GTC limit without CLOB_FILL (deps.json operator entry). Role-granularity leak, own funds only, account opted in. Tested: test_DS_limitRoleOperatorCanTake.
- D-S03: F-02 dust + F-26 (amend keeps priority): a 1-wei placeholder amended back to full size jumps ahead of a maker resting a full day. Fairness, no loss. Tested: test_DS_dustPlaceholderAmendedUpKeepsPriority.
- D-S04: raising tick size (routine admin) strands resting orders off-tick for same-price amend (LimitPriceInvalid); cancel still refunds. Tested: test_DS_tickChangeBlocksSamePriceAmend.
- D-S05: F-19/F-35 reproduced (was "not tested"): extreme-price ask Panics a base-denominated max-priceLimit buy; quote-denominated (router) path breaks cleanly; sane priceLimit fills. Tested: test_DS_extremeAskPanicsMarketBuy.
- D-S06: F-16/F-33 fee-free tiny fills become real fee avoidance on a low-decimals quote market (floor taker fee = 0 under ~2000 atoms). Same decimals caveat as D-02; fee is protocol revenue so victim is less direct. Tested: test_DS_feeFreeSlicesOnLowDecimalQuote.
- D-D01: expiring-order gas DoS dropped as known (Zellic GTE CLOB 4.1 "Potential DOS with many small orders", acknowledged; quote: "The removal of expired orders is done during matching, and if there are many orders to process at this time, it can be gas-consuming and cause DOS"). observed in test_DD_expiredStackGasAndNoPartialProgress: ~40k gas/removal vs ~228k/placement, and no partial progress under a tight gas budget. Same root cause, no new impact.
- D-D02: slither F-50/F-51 arbitrary-send-erc20 dropped sound: deposit pulls from the operator-checked `account`, depositFromRouter from gteRouter (onlyGTERouter) and the router always forwards msg.sender; no third-party pull.
- D-D03: FoT/rebasing over-credit dropped as known (Zellic CLOB 4.5 credit-before-transfer, acknowledged; F-31); markets created only by trusted MARKET_CREATOR, unsupported tokens.
- sound: the AccountManager solvency chain for a "last withdrawer" — after 25 partial fills, two amends, an expiry and cancels on odd prices, all three users withdraw everything and both fees are collected; AccountManager held only 13 wei of surplus quote dust and 0 base (test_DS_lastWithdrawerIsPaid_surplusDustOnly). The v1.7b worry (dust making the last withdrawal revert) does NOT hold here: floors leave surplus in AM, never a shortfall (sum of per-fill floors <= floor of sum, matching A-D04/F-42/F-47). So the rounding leaves the protocol over-collateralised, not under.
- sound: TransientMakerData credits are flushed every settle call (getMakerCreditsAndClearStorage in _settleIncomingOrder) or reverted; amend/cancel paths add no transient credits. No cross-tx leak (confirmed A's finding; forge clears transient storage between top-level calls anyway, F-24).
- sound: reentrancy static leads F-62..F-65 — CLOBManager setters iterate over admin-supplied CLOB arrays (onlyOwnerOrRoles) and the only external calls are to the protocol's own CLOBs; GTERouter.executeRoute/_executeClobPostFillOrder is nonReentrant (ReentrancyGuardTransient). No user-reachable reentrancy.
- sound: F-52/F-53 divide-before-multiply in _matchIncomingOrder is the intentional lot flooring `(min/lot)*lot`; F-55/F-56/F-57/F-58/F-59 uninitialized-local are structs/zeroed-vars populated before use (checked each). No bug.
- sound: F-54 incorrect-equality in _executeClobPostFillOrder is `market == address(0)` guard, correct.
- sound: F-66..F-71 money functions — deposit/withdraw/withdrawToRouter/depositFromRouter/collectFees/spotDepositPermit2 exercised across D tests (funding, withdrawals in D-S06, router deposits in B's reused base). Access control holds (onlyGTERouter / onlySenderOrOperator / onlyOwnerOrRoles / onlyMarket).
- sound: I did not look up, recall or use any judged report, findings list or discussion of this contest. Known-issue sources read: README "Automated Findings / Publicly Known Issues" (CLOB Fill Rounding; transient amend limit counter), 4naly3er headings, both Zellic PDFs via B/work text extracts (4.1 expiry DoS, 4.5 credit-before-transfer, 3.7 invalid fee tiers, 3.9 noncompetitive replacement — all different root causes from D-01/D-02 except where I dropped as known). Did not open arms/, testbed arms, aside/, hunt/, review/C/, holdout/practice/validity-gate/grade files.

