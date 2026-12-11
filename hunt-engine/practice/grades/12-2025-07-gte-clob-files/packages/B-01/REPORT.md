<!-- box: Title -->

# `postFillOrder` FILL_OR_KILL reverts on sub-lot dust, breaking `GTERouter` routes into CLOB sells

<!-- box: Asset / component -->
**Asset / component:** `CLOB.sol` (`_processFillAskOrder`, `_processFillBidOrder`, `_matchIncomingOrder`) and `GTERouter.sol` (`_executeClobPostFillOrder`), repository code-423n4/2025-07-gte-clob at the scope commit.

<!-- box: Severity claimed -->
**Severity claimed:** Medium. No funds are lost, but router routes that end in a CLOB sell revert on lot-sized markets, which fits Code4rena's Medium row: "the function of the protocol or its availability could be impacted".

<!-- box: Impact category -->
**Impact category:** Function of the protocol or its availability impacted

<!-- box: Summary -->
## Summary
A base-denominated FILL_OR_KILL fill that is not a lot multiple leaves its sub-lot remainder in `newOrder.amount`, and the FOK check reverts on it even when the book has ample depth, although the README says FOK should not revert for the rounded-off amount. Because `GTERouter` always sends FILL_OR_KILL with the previous hop's raw output, routes with a CLOB sell after a CLOB buy or UniV2 hop revert on such markets.

<!-- box: Vulnerability details -->
## Vulnerability details
`_matchIncomingOrder` floors each fill to whole lots, and the match loop stops once less than one lot remains ([CLOB.sol:815-821](contracts/clob/CLOB.sol#L815-L821), [CLOB.sol:795-797](contracts/clob/CLOB.sol#L795-L797)):

```solidity
uint256 lotSize = ds.settings().lotSizeInBase;

if (amountIsBase) {
    // denominated in base
    matchData.baseDelta = (matchedBase.min(takerOrder.amount) / lotSize) * lotSize;   // <- remainder below one lot is never matched
    matchData.quoteDelta = ds.getQuoteTokenAmount(matchedPrice, matchData.baseDelta);
    matchData.matchedAmount = matchData.baseDelta;
...
if (currMatch.baseDelta == 0) break;

incomingOrder.amount -= currMatch.matchedAmount;
```

The FOK check then treats that leftover dust as an unfilled order ([CLOB.sol:466-469](contracts/clob/CLOB.sol#L466-L469); the bid side has the same line at [CLOB.sol:440](contracts/clob/CLOB.sol#L440)):

```solidity
(uint256 quoteReceived, uint256 baseSent) = _matchIncomingAsk(ds, newOrder, args.amountIsBase);

if (quoteReceived == 0 || baseSent == 0) revert ZeroCostTrade();
if (args.fillOrderType == FillOrderType.FILL_OR_KILL && newOrder.amount > 0) revert FOKOrderNotFilled(); // <-
```

The router hard-codes FILL_OR_KILL with a base amount equal to the previous hop's output ([GTERouter.sol:308-311](contracts/router/GTERouter.sol#L308-L311)): a CLOB buy's base net of taker fee ([GTERouter.sol:317-319](contracts/router/GTERouter.sol#L317-L319)) or a UniV2 wei output ([GTERouter.sol:348](contracts/router/GTERouter.sol#L348)), neither rounded to lots.

```solidity
fillArgs.amountIsBase = fillArgs.side == Side.SELL;

fillArgs.amount = route.prevAmountOut;                       // <- raw previous output
fillArgs.fillOrderType = ICLOB.FillOrderType.FILL_OR_KILL;   // <- always FOK
```

<!-- box: Impact -->
## Impact
A user routing through `GTERouter.executeRoute` into a CLOB sell on a market with `lotSizeInBase` above 1 has the whole transaction revert with `FOKOrderNotFilled`. The tests show it on markets with a lot size of 0.01:

1. A direct FOK sell of 1.005 base against a 10-base bid reverts. The same order sent as IMMEDIATE_OR_CANCEL fills exactly 1 base, so the only part FOK refuses is 1.005 - 1 = 0.005, half a lot.
2. A route of 10 F, bought into E on one market and sold into G on another, each with 100 E of depth at price 1, reverts with `FOKOrderNotFilled` and leaves the user with 0 G. The same route on markets with a lot size of 1 succeeds and returns more than 9.99 G.
3. A route of 1.234567 D swapped into E on UniV2 and then sold into G reverts with `FOKOrderNotFilled`. The UniV2 output is 1.234567 * 1.5 = 1.8518505 E, which is not a multiple of 0.01.

No funds are lost: the revert unwinds the call. The README's "CLOB Fill Rounding" note says this case is handled and invites issues showing unintended consequences; the router breakage is one, and lot size is an ordinary `createMarket` setting.

<!-- box: Proof of concept -->
## Proof of concept
The tests use the repository's `PoCTestBase` and `RouterTestBase`. The UniV2 case uses the repository's `MockUniV2Router` in place of the real Uniswap V2 router; it returns 1.5 times the input instead of a constant-product price. The real router also returns an unrounded wei amount, passed on unchanged at [GTERouter.sol:348](contracts/router/GTERouter.sol#L348), so the mock sets the number but not the revert. The CLOB-only cases use no mock.

Place both files in `test/c4-poc/`; the replay below ran them from a scratch folder under `test/`, which `--match-contract` ignores.

```solidity
// test/c4-poc/FokSubLotRemainder.t.sol (core part; full file attached)
function test_fokSellRevertsWhenOnlySubLotDustIsUnfilled() external {
    // market with lotSizeInBase = 0.01 ether; maker bids 10 base at price 1
    ICLOB.PostFillOrderArgs memory a = ICLOB.PostFillOrderArgs({
        amount: 1.005 ether,
        priceLimit: 0,
        side: Side.SELL,
        amountIsBase: true,
        fillOrderType: ICLOB.FillOrderType.FILL_OR_KILL
    });
    vm.prank(taker);
    vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
    lotClob.postFillOrder(taker, a);

    a.fillOrderType = ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL;
    vm.prank(taker);
    ICLOB.PostFillOrderResult memory r = lotClob.postFillOrder(taker, a);
    assertEq(uint256(-r.baseTokenAmountTraded), 1 ether, "IOC fills all but the sub-lot dust");
}
```

```solidity
// test/c4-poc/RouterFokLotSize.t.sol (core part; full file attached)
// _scenario(lot): markets E/F and E/G with that lot size, 100 E of depth at price 1 on each,
// jb deposits 10 F and calls executeRoute(F -> E -> G) with two CLOB_FILL hops.
function test_routeClobBuyThenClobSellRevertsOnFeeDust() external {
    (bool ok, bytes memory err, uint256 out) = _scenario(0.01 ether);
    assertFalse(ok, "route reverts");
    assertEq(bytes4(err), CLOB.FOKOrderNotFilled.selector, "second hop FOK fails on the sub-lot fee remainder");
    assertEq(out, 0);
}

function test_controlSameRouteSucceedsWithLotSizeOne() external {
    (bool ok,, uint256 out) = _scenario(1);
    assertTrue(ok, "same route succeeds when lot size is 1");
    assertGt(out, 9.99 ether);
}

function test_routeUniV2ThenClobSellReverts() external {
    // E/G market with lot 0.01 and a 100 E bid; jb deposits 1.234567 D;
    // hop 1: UNI_V2_SWAP D -> E, hop 2: CLOB_FILL E -> G
    vm.expectRevert(CLOB.FOKOrderNotFilled.selector);
    router.executeRoute(address(tokenD), amountIn, 0, block.timestamp + 1, hops);
}
```

Command:

```
forge test --match-contract 'FokSubLotRemainder|RouterFokLotSize' -vv
```

Output:

```
No files changed, compilation skipped

Ran 1 test for test/review/W/FokSubLotRemainder.t.sol:FokSubLotRemainder
[PASS] test_fokSellRevertsWhenOnlySubLotDustIsUnfilled() (gas: 2811691)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 6.07ms (946.83µs CPU time)

Ran 3 tests for test/review/W/RouterFokLotSize.t.sol:RouterFokLotSize
[PASS] test_controlSameRouteSucceedsWithLotSizeOne() (gas: 4778572)
[PASS] test_routeClobBuyThenClobSellRevertsOnFeeDust() (gas: 4689049)
[PASS] test_routeUniV2ThenClobSellReverts() (gas: 3012597)
Suite result: ok. 3 passed; 0 failed; 0 skipped; finished in 6.43ms (3.00ms CPU time)

Ran 2 test suites in 7.41ms (12.49ms CPU time): 4 tests passed, 0 failed, 0 skipped (4 total tests)
```

<!-- box: Recommended fix -->
## Recommended fix
Let a base-denominated FOK fill pass when less than one lot is left, as the README describes. Untested.

```diff
@@ _processFillBidOrder
-        if (args.fillOrderType == FillOrderType.FILL_OR_KILL && newOrder.amount > 0) revert FOKOrderNotFilled();
+        if (
+            args.fillOrderType == FillOrderType.FILL_OR_KILL && newOrder.amount > 0
+                && (!args.amountIsBase || newOrder.amount >= ds.settings().lotSizeInBase)
+        ) revert FOKOrderNotFilled();
@@ _processFillAskOrder
-        if (args.fillOrderType == FillOrderType.FILL_OR_KILL && newOrder.amount > 0) revert FOKOrderNotFilled();
+        if (
+            args.fillOrderType == FillOrderType.FILL_OR_KILL && newOrder.amount > 0
+                && (!args.amountIsBase || newOrder.amount >= ds.settings().lotSizeInBase)
+        ) revert FOKOrderNotFilled();
```

<!-- box: References -->
## References
- [CLOB.sol:440](contracts/clob/CLOB.sol#L440), [CLOB.sol:466-469](contracts/clob/CLOB.sol#L466-L469): FOK checks.
- [CLOB.sol:795-797](contracts/clob/CLOB.sol#L795-L797), [CLOB.sol:815-821](contracts/clob/CLOB.sol#L815-L821): lot rounding in matching.
- [GTERouter.sol:308-319](contracts/router/GTERouter.sol#L308-L319), [GTERouter.sol:348](contracts/router/GTERouter.sol#L348): router hop amounts and FOK.
- Contest README, section "CLOB Fill Rounding".
