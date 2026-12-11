# First depositor steals later deposits through donation-based share inflation

**Severity:** High

## Summary

`convertToShares` divides by `totalAssets()`, which is read from the vault's token balance. The first depositor mints 1 wei of shares, donates a large amount of the asset directly to the vault, and makes the next deposit round down to zero shares; they then redeem their single share for both amounts.

## Root cause

Shares are computed from the live token balance, with no virtual offset or minimum first deposit:

```solidity
function totalAssets() public view returns (uint256) {
    return asset.balanceOf(address(this)) + strategy.balance();
}

function convertToShares(uint256 assets) public view returns (uint256) {
    uint256 supply = totalSupply();
    return supply == 0 ? assets : assets * supply / totalAssets(); // rounds down
}
```

## Attack path

1. A new USDC vault is created. The attacker deposits 1 wei and receives 1 share.
2. They transfer 50,000 USDC directly to the vault; `totalAssets` becomes 50,000 USDC + 1 wei.
3. A victim deposits 49,000 USDC; `49,000e6 * 1 / (50,000e6 + 1)` rounds to 0 shares, yet the deposit succeeds.
4. The attacker redeems their 1 share for 99,000 USDC.

## Impact

The victim loses the full 49,000 USDC. Any deposit smaller than the donation is captured, and every newly created vault is exposed until it has meaningful supply. The attacker can front-run the first large deposit seen in the mempool.

## Proof of concept

`test_inflationAttack` creates a vault, runs the steps above and asserts the victim holds 0 shares and the attacker's USDC balance increased by 49,000e6.
