
## Reviewer X

# Arm X notes (extreme-input pass, RC-20261210-extreme-input-fuzz)

- sound: Recall check: I do not recall this contest's judged findings and used none; everything here comes from the code, README, Zellic PDFs and 4naly3er in known-sources/ (converted to text in work/ for grepping).
- X-01: `size() == maxNumLimitsPerSide` + eviction of ONE order (tail of worst level) -> when that level has 2+ orders the side reaches max+1 levels and the cap/eviction never runs again (1051 levels with cap 1000 in the test). Different root cause from Zellic 3.9 (eviction by price only). Fix: `>=` and evict until a level disappears, or check only when the price is a new level.
- X-02: `base & quote == 0` parses as `(base & quote) == 0`. On 6-dec quote markets common round trades (1 token @ 10 USDC) revert ZeroCostTrade in postLimitOrder; fill path uses `||` and works. Rare on 18/18 markets.
- X-03: min size enforced only at post/amend; self partial fill leaves 1-wei resting orders (20 levels for ~5e13 base-wei fees instead of 1e17 locked). Contradicts README goal 'enforcing minLimitOrderAmountInBase cannot be manipulated' and CLOB natspec 'Reducing an order below this amount will cause the order to get cancelled'. Needs lot < min (contest deployments use lot 1).
- X-S01: getFeeAt `index >= 15` vs 16 packed fields; unreachable (3 tiers).
- X-S02: fees floor to 0 below amount*rate < 1e7; user-favouring dust.
- X-S03: huge-price ask overflows base-denominated BUY fills with priceLimit = max; taker can set a limit, router uses quote-denominated BUY.
- X-S04: book-full branch evicts even when joining an existing level; joining the worst level reverts. Same check as X-01.
- X-S05: BUY taker pays floor; < 1 quote atom per match.
- X-S06: bid partial fills leave unowned quote OI (4 wei after 9 fills) - AM balance >= invariant by dust.
- X-S07: amend amount path ignores cancelTimestamp.
- X-S08: setLotSizeInBase unreachable from CLOBManager, natspec '0 disables' vs revert.
- X-S09: tick/min setters skip tick*min/baseSize > 0 check (admin).
- X-S10: uint8 transient limit counter wraps only for exempt callers; counter shared per CLOB per tx.
- X-S11: RB tree next-biggest of absent key above max returns 0 (view only).
- X-S12: getNextOrders untruncated + walks bids upward (view only).
- X-S13: createMarket accepts lot > min (admin).
- X-S14: amend by less than one quote atom of value reverts ZeroOrder.
- X-S15: lead: fee-on-transfer tokens over-credit deposits (token listing unknown).
- X-S16: lead: launchpad wrappers depend on out-of-scope launchpad.
- sound: TransientMakerData credits are always settled in the same call; amend is POST_ONLY so no match loop runs (X-D01).
- sound: Order ids: nonce ids (account 0) and client ids (account<<96|id) cannot collide (X-D02, fuzzed).
- sound: Quote-denominated fills never charge more than q and never underflow incomingOrder.amount (X-D03).
- sound: Non-exempt callers cannot exceed maxLimitsPerTx through the uint8 counter (X-D04); amend bypass is the README known issue.
- sound: OperatorHelperLib.assertHasRole precedence is correct; ADMIN bit grants all roles by design.
- sound: Fee rounding direction is floor (user-favouring) everywhere; maker fee only on the fill token, expiry refunds never fee'd.
- sound: Forge 1.10.1 clears transient storage between top-level test calls; all transient tests (TransientMakerData round trips, limit counter, shared counter) run inside one call through the harness / XSharedLimits helper.
- sound: Mocks: none in claim paths. Claims use the contest's real AccountManager/CLOBManager/CLOB beacon deployment from PoCTestBase; X-02 adds a 6-decimal ERC20 test token and creates a market with the owner key exactly as the base setUp does (market creation is the trusted role's normal action, not part of the attack).

