# Flash loans repaid through deposit mint free shares and drain the vault

**Severity:** High

## Summary

During the flash-loan callback the borrower deposits the borrowed assets back into the vault. The balance check passes, so the loan counts as repaid, and the borrower also holds newly minted shares, which they redeem for the vault's assets.

## Root cause

Repayment is checked only through the vault's balance, and `deposit` has no reentrancy guard shared with `flashLoan`:

```solidity
function flashLoan(IERC3156FlashBorrower r, uint256 amount, bytes calldata data) external {
    uint256 before = asset.balanceOf(address(this));
    asset.transfer(address(r), amount);
    r.onFlashLoan(msg.sender, address(asset), amount, fee(amount), data);
    require(asset.balanceOf(address(this)) >= before + fee(amount), "not repaid");
}
```

## Attack path

1. The vault holds 8,000,000 USDC idle.
2. The attacker flash-borrows 8,000,000 USDC.
3. In the callback they call `deposit(8,000,000)` and transfer the 8,000 USDC fee; the balance check passes.
4. After the loan they redeem the shares for about 8,000,000 USDC.

## Impact

The attacker takes essentially all idle vault assets, 8,000,000 USDC here, for the cost of the fee; depositors are left with shares backed only by the strategy balance.

## Proof of concept

`test_repayViaDeposit` runs the steps with a borrower contract and asserts the attacker's USDC balance increased by 7,992,000e6.
