# Redeemers can skip low-ratio vaults and force redemptions on healthy vaults

**Severity:** Medium

## Summary

The `firstVault` hint is not checked against the sorted list's head. Redeemers start wherever they like, so well-collateralised vaults are redeemed against and bear the 3% redemption discount, while risky vaults keep their positions.

## Root cause

The hint is validated only against the minimum ratio:

```solidity
function redeem(uint256 amount, address firstVault) external {
    require(collateralRatio(firstVault) >= MCR, "bad hint"); // not checked to be the lowest
    address v = firstVault;
    while (amount > 0 && v != address(0)) {
        amount -= _redeemFrom(v, amount);
        v = sorted.next(v);
    }
}
```

## Attack path

1. The lowest-ratio vaults sit at 112%; a target vault holds 1,500 ETH against 1,000,000 OSD of debt (300% at 2,000 USD per ETH).
2. A redeemer (for example a competitor of the target, or anyone wishing to buy ETH below market) passes the 300% vault as the hint.
3. 1,000,000 OSD is redeemed entirely against the 300% vault; the redeemer receives 515 ETH (500 ETH plus the 3% discount).

## Impact

The target vault owner loses 15 ETH (30,000 USD), the discount that should have been borne by the riskiest vaults, plus their ETH exposure on 500 ETH. Anyone can repeat this against any healthy vault, while vaults near 110% stay open and the system's insolvency risk grows.

## Proof of concept

`test_skipHint` creates vaults at 112% and 300%, redeems with the 300% hint and asserts the 112% vault is untouched.
