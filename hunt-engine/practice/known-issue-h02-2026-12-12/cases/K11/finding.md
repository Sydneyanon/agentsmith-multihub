# Wash sale in a 10,000-token collection inflates the floor and drains lenders

**Severity:** High

## Summary

Any single sale on the Lotus marketplace becomes the floor. In a 10,000-token collection, an attacker sells one cheap token between their own wallets at a high price, then borrows 40% of that price against several more tokens and defaults.

## Root cause

`floorPrice` returns the last recorded sale price with no averaging or bounds:

```solidity
function floorPrice(address collection) public view returns (uint256) {
    return saleRecorder.lastSale(collection).price;
}
```

## Attack path

1. The attacker owns six tokens of a 10,000-token collection whose real floor is 1 ETH.
2. They sell one token from wallet A to wallet B for 50 ETH, paying the 2% fee (1 ETH).
3. The floor is now 50 ETH; they borrow 20 ETH against each of the remaining five tokens.
4. They default, keeping 100 ETH against collateral worth 5 ETH.

## Impact

Lenders lose about 95 ETH per attack; the attacker's cost is 1 ETH of fees. Every supported collection with 500 or more tokens is exposed, including the largest ones.

## Proof of concept

`test_washFloor` performs the wash sale, borrows against five tokens and asserts the lender shortfall after liquidating at the real floor.
