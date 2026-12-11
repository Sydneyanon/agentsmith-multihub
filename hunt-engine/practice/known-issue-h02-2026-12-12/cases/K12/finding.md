# Borrows below MIN_REPAY can never be liquidated and turn into large bad debt

**Severity:** Medium

## Summary

There is no minimum borrow, while `liquidate` refuses repayments under 100 USDC. Positions with debt below 100 USDC are therefore unliquidatable. On a cheap L2, a borrower can open thousands of such positions at maximum LTV and walk away after a price drop, leaving the loss to suppliers.

## Root cause

`liquidate` enforces a minimum repayment, but the debt of a sub-100 USDC position can never meet it:

```solidity
function liquidate(address borrower, uint256 repayAmount) external {
    require(repayAmount >= MIN_REPAY, "too small"); // 100e6
    require(repayAmount <= debtOf(borrower) * closeFactor / 1e18, "too large");
    require(healthFactor(borrower) < 1e18, "healthy");
    _liquidate(borrower, msg.sender, repayAmount);
}
```

## Attack path

1. The attacker creates 20,000 accounts and in each deposits 0.059 ETH (118.75 USDC at 2,000) and borrows 95 USDC at 80% LTV.
2. ETH falls 40% to 1,200; each position now has 71.25 USDC of collateral against 95 USDC of debt.
3. No liquidator can act: the full debt, let alone the close-factor share, is under `MIN_REPAY`.
4. The attacker keeps the 1,900,000 USDC borrowed and abandons the collateral.

## Impact

Suppliers absorb 23.75 USDC of bad debt per position, 475,000 USDC in total, and the positions keep accruing interest that is never repaid. Ordinary partial liquidations also leave sub-100 USDC remainders behind, so the bad debt grows on its own across the market.

## Proof of concept

`test_dustPositionsBadDebt` opens 200 such positions, drops the ETH price by 40%, shows every liquidation attempt reverting with `too small`, and asserts bad debt of 4,750 USDC; scaling to 20,000 accounts costs under 60 USD of gas on the target L2.
