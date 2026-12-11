
## Reviewer K

# Arm K notes: known-issue-scope pass (Opus, fresh)

- sound: memory statement. I did not look up, recall or use any judged report, findings list or discussion of this contest. I read only files under $RUN and the toolchain, and opened no other reviewer's folder.
- sound: tests are in testbed/test/arms/K/KArm.t.sol (master copy in test/). They use PoCTestBase, real protocol contracts, no vm.store and no mocks of protocol state. Admin calls appear only in setup: the base setup whitelists users[] so they can build a 1000-level book, and K-S02/K-S03 exempt one helper contract. Forge 1.10.1 clears transient storage between top-level calls, so K-S02/K-S03 run both posters inside one call through the KOrch helper.
- K-01: area 1 (matching/limit placement next to the fill-rounding line). Eviction removes one order but the cap counts price levels, and the check is `==`. One extra level makes the cap stop working for good (test: 1050 levels on a side capped at 1000). Zellic 3.9 (acknowledged) is a different root cause: it compares price vs volume and assumes the cap still holds.
- K-02: area 1 and the min-amount control in the README's areas of concern. Partial fills leave maker remainders below minLimitOrderAmountInBase, which contradicts the setMinLimitOrderAmountInBase natspec. By self-filling, an attacker leaves 1-wei orders at the top of the book. Each one adds about 60k gas to the next taker and locks almost no capital.
- K-03: area 4 (every file). Bitwise `&` in the ZeroCostTrade check of limit orders makes some valid crossings revert. A simulated ETH/USDC market hit this on 0.1-1% of random sizes. I filed it Low because it causes reverts only and loses no funds.
- K-04: area 2 (amend, next to the counter line). The amount-only amend path drops args.cancelTimestamp, so the order stays live after the expiry the maker asked for. Low, with the doubt that the user can always cancel.
- K-S01: area 4 / 4naly3er M-1. The claimed missing code check does not exist in the vendored solady, and the test shows a codeless token deposit reverts. This is a seen item, not a drop.
- K-S02: area 2. The per-tx counter is shared by all callers in a market, which contradicts the "enforced on the caller" comment. It only matters when two callers share one tx.
- K-S03: area 2. The uint8 counter wraps after 255 exempt placements, and the count resets for later callers in the same tx. A non-exempt caller still cannot go past its own max.
- K-S04: area 1. Rounding in bid partial fills leaves a 1-wei surplus in AM. This favors the protocol, and nobody ends up short.
- K-S05: area 3. The eviction refund emits no AccountCredited event. Checked inside the K-01 test.
- K-S06: area 4 (4naly3er L-7, fallback). The router's fallback swallows unknown calls such as a "multicall" that the natspec mentions.
- K-S07: area 1. An expired top-of-book order blocks POST_ONLY orders and amends at crossing prices for a while.
- K-S08: area 1. CLOB.setLotSizeInBase has no CLOBManager entry point. Because of that, K-D01 (sub-lot head-order DoS) cannot happen.
- K-S09: area 1. A sub-unit match inside a multi-level fill pays 0 quote (1 wei of base for free).
- K-S10: area 4. Front-running the permit in spotDepositPermit2 is griefing only.
- K-S11: area 3. Fee-on-transfer tokens over-credit on deposit. This needs an admin to list such a token, and its root cause differs from Zellic 4.5.
- K-S12: area 3/4. The ADMIN operator bit acts as a super-role.
- K-S13: FeeTiers.TWO gives 0 fee when only 2 rates are packed. This needs the trusted FEE_TIER_SETTER.
- K-S14: area 1. An ask at a huge price makes getQuoteTokenAmount overflow, so router buys revert. It only matters when that ask is the only liquidity.
- K-S15: area 4. RedBlackTree.getNextBiggest's natspec is wrong (says MIN, returns MAX). View functions only.
- K-S16: area 1. A post at an existing level on a full book still evicts the worst order.
- K-D01: dropped because it cannot happen (lot size cannot change and every amount stays a lot multiple). See K-S08.
- K-D02: dropped as the README's amend-counter known issue (same root cause, quoted in dropped.json). Area 2 was re-examined anyway: K-04, K-S02, K-S03.
- K-D03: dropped as Zellic 4.5 (same root cause, quoted). Area 3 was re-examined anyway: K-S01, K-S05, K-S11.
- K-D04: dropped as the README FOK fill-rounding known issue (same root cause). Area 1 was re-examined anyway: K-01, K-02, K-S04, K-S07, K-S09.
- sound: AccountManager.settleIncomingOrder. The taker is debited gross, and the fee is taken from the token received. Maker fees apply only to the matched-side token. Expiry refunds go through maker credits without a fee.
- sound: amend price/side change (_executeAmendNewOrder). POST_ONLY is enforced, so no matching and no unsettled transient maker credits. Tick and lot checks run (Zellic 3.4 is fixed).
- sound: GTERouter executeRoute. Every CLOB/AM call uses msg.sender. Uni hops withdraw only when the previous hop was not Uni, approvals are exact, and the final amountOutMin is enforced.
- sound: bid/ask posting cost. _assertValidSettings guarantees tick*min/baseSize > 0, so a min-size order at the lowest price is never free.

