# `realizeRestakerInterest()` floors accrued interest and resets the clock, so frequent calls cut restaker yield

### Summary
`realizeRestakerInterest()` is permissionless. Each call floors the restaker interest accrued since the last call and then sets `lastRealizationTime` to now, so the rounded-off remainder is never paid. Calling it every block on a small debt removes a large share of the restakers' yield, and the agent's debt grows by the same smaller amount.

### Root Cause
In [`ViewLogic.sol:156-160`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/ViewLogic.sol#L156-L160) the accrued amount is rounded down:

```solidity
        uint256 totalDebt = IERC20(reserve.debtToken).balanceOf(_agent);
        uint256 rate = IOracle($.oracle).restakerRate(_agent);
        uint256 elapsedTime = block.timestamp - reserve.lastRealizationTime[_agent];

        accruedInterest = totalDebt * rate * elapsedTime / (1e27 * SECONDS_IN_YEAR);   // <- floor
```

and [`BorrowLogic.sol:207-216`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/BorrowLogic.sol#L207-L216) restarts the clock on every call, whatever was paid:

```solidity
        (realizedInterest, unrealizedInterest) = maxRestakerRealization($, _agent, _asset);
        reserve.lastRealizationTime[_agent] = block.timestamp;   // <- remainder discarded

        if (realizedInterest == 0 && unrealizedInterest == 0) return 0;
        ...
        IDebtToken(reserve.debtToken).mint(_agent, realizedInterest + unrealizedInterest);
```

[`Lender.sol:82-84`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/Lender.sol#L82-L84) exposes it to any caller.

### Internal Pre-conditions
1. An agent has a small debt in a 6-decimal asset (test: 100 USDC, the `minBorrow` of the test deployment, and 1,000 USDC).

### External Pre-conditions
None.

### Attack Path
1. The agent borrows 100 USDC.
2. Any account (the agent gains from it) calls `lender.realizeRestakerInterest(agent, usdc)` every 12 seconds, 300 times (one hour).
3. The test compares the USDC sent to the restakers' network middleware with one single call after the same hour, and asserts the poked total is lower and the gap is above 0.01% of the single-call amount.

Worked example with the test deployment's constants (agent rate `0.05e27 + 0.0001e27` = `0.0501e27`, [`TestDeployer.sol:169-171`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/test/deploy/TestDeployer.sol#L169-L171); `SECONDS_IN_YEAR = 31536000`, [`ViewLogic.sol:22`](https://github.com/sherlock-audit/2025-07-cap/blob/2bd34fa369d36af8ecc377090d3292ea74ccc669/cap-contracts/contracts/lendingPool/libraries/ViewLogic.sol#L22)), holding the debt at its starting value:
- per 12 s call: 100e6 × 0.0501 × 12 / 31,536,000 = 1.906, floored to 1; 300 calls pay 300 units.
- one call after 3,600 s: 100e6 × 0.0501 × 3,600 / 31,536,000 = 571.9, floored to 571 units.
- restakers lose (571 − 300) / 571 = 47% of the hour's yield. At 1,000 USDC: 19.06 → 19 per call, 5,700 vs 5,719, a 0.33% loss.

### Impact
Restakers backing the agent receive less interest than the rate they were promised, and the agent's debt grows by the same smaller amount (`mint(_agent, realizedInterest + unrealizedInterest)`), so the agent keeps the difference. The test asserts a loss above 0.01% of restaker yield at 100 USDC and a loss at 1,000 USDC. The share lost shrinks as the debt grows, and the caller pays gas on every call. The contest README rates "Any yield or fees losses >0.01%" as Medium.

### PoC
Put `A_Lender.t.sol` (and `StrictMockNetworkMiddleware.sol`, which it imports) in `cap-contracts/test/review/A/`. The repo's `MockNetworkMiddleware` keeps the USDC it receives (its `distributeRewards` is a no-op), so its balance measures what the restakers would be sent.

```solidity
function _restakerInterestWithPoking(uint256 debt, uint256 steps, uint256 stepSec, bool poke)
    internal returns (uint256 total)
{
    uint256 snap = vm.snapshotState();
    vm.prank(agent);
    lender.borrow(address(usdc), debt, agent);
    uint256 balBefore = usdc.balanceOf(address(mw));
    for (uint256 i; i < steps; i++) {
        vm.warp(block.timestamp + stepSec);
        if (poke) lender.realizeRestakerInterest(agent, address(usdc));
    }
    if (!poke) lender.realizeRestakerInterest(agent, address(usdc));
    total = usdc.balanceOf(address(mw)) - balBefore;
    vm.revertToState(snap);
}

function test_A03_restakerInterest_pokingLosesYield() public {
    uint256 debt = 100e6; // minBorrow
    uint256 once = _restakerInterestWithPoking(debt, 300, 12, false);
    uint256 poked = _restakerInterestWithPoking(debt, 300, 12, true);
    console.log("restaker interest once / poked every block (100 USDC, 1h):", once, poked);
    assertLt(poked, once);
    assertGt((once - poked) * 10000, once); // loss > 0.01% of yield
    uint256 once2 = _restakerInterestWithPoking(1000e6, 300, 12, false);
    uint256 poked2 = _restakerInterestWithPoking(1000e6, 300, 12, true);
    console.log("restaker interest once / poked every block (1000 USDC, 1h):", once2, poked2);
    assertLt(poked2, once2);
}
```

Run (from `cap-contracts/`): `forge test --offline --match-path 'test/review/A/*.t.sol' -vv`

Result: `test_A03_restakerInterest_pokingLosesYield` passes; `-vv` prints the two logged pairs.

### Mitigation
Carry the remainder instead of discarding it (untested sketch: needs one new storage field, and `maxRestakerRealization` must return `scaled` to the caller):
```diff
-        accruedInterest = totalDebt * rate * elapsedTime / (1e27 * SECONDS_IN_YEAR);
+        uint256 scaled = totalDebt * rate * elapsedTime + reserve.restakerRemainder[_agent];
+        accruedInterest = scaled / (1e27 * SECONDS_IN_YEAR);
```
```diff
         reserve.lastRealizationTime[_agent] = block.timestamp;
+        reserve.restakerRemainder[_agent] = scaled % (1e27 * SECONDS_IN_YEAR);
```
