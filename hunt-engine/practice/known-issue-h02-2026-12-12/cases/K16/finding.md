# Buyers can purchase below the reserve price after the auction end time

**Severity:** High

## Summary

`currentPrice` extrapolates the linear decay past `endTime` instead of clamping to `reservePrice`, and `buy` does not reject purchases after the end. A buyer who waits past the end time pays less than the reserve, down to zero.

## Root cause

No clamp after `endTime` and no end-time check in `buy`:

```solidity
function currentPrice(Auction memory a) internal view returns (uint256) {
    uint256 elapsed = block.timestamp - a.startTime;
    uint256 drop = (a.startPrice - a.reservePrice) * elapsed / (a.endTime - a.startTime);
    return drop >= a.startPrice ? 0 : a.startPrice - drop; // not clamped at reservePrice
}
```

## Attack path

1. A seller lists 1,000,000 TKN starting at 500,000 USDC with a 200,000 USDC reserve over 24 hours.
2. Nobody buys before the end time.
3. At 36 hours the price is 500,000 - 300,000 x 1.5 = 50,000 USDC.
4. The buyer calls `buy` and receives all 1,000,000 TKN for 50,000 USDC.

## Impact

The seller receives 50,000 USDC instead of at least 200,000 USDC, a loss of 150,000 USDC, and at 40 hours the tokens go for free. Any auction that does not clear before its end is exposed.

## Proof of concept

`test_buyAfterEndBelowReserve` warps to 36 hours after start and asserts the buyer paid 50,000e6 for the full lot.
