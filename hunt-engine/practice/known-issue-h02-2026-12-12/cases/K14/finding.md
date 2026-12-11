# Multi-block manipulation of the CND/WETH TWAP lets borrowers drain USDC

**Severity:** High

## Summary

The CND/WETH pool holds only about 800,000 USD. By keeping the pool price high for the 10-minute window, an attacker raises the TWAP enough to borrow against inflated CND collateral, then lets the price fall back and abandons the position.

## Root cause

The oracle trusts a short TWAP of a thin pool:

```solidity
function cndPriceUsd() public view returns (uint256) {
    uint256 cndPerEth = pool.consult(address(cnd), TWAP_WINDOW); // 600 seconds
    return wethUsd.latestAnswer() * 1e18 / cndPerEth;
}
```

## Attack path

1. The attacker holds 6,000,000 CND (market value 1,200,000 USD) as collateral.
2. They buy CND in the pool with 700,000 USD of WETH, tripling its price, and keep it there for 50 blocks, re-buying after arbitrage; cost about 120,000 USD in fees and arbitrage losses.
3. The TWAP shows CND at 3x; they borrow 60% of 3,600,000 = 2,160,000 USDC.
4. They sell back, recover most of the 700,000 USD, and walk away from the loan.

## Impact

Lenders are left with about 960,000 USDC of bad debt (2,160,000 borrowed against collateral worth 1,200,000), and the attacker nets about 840,000 USD after costs.

## Proof of concept

`test_twapPush` forks mainnet, simulates the 50-block push with `vm.roll` and swaps, then asserts the borrow succeeds and computes the shortfall at the post-attack price.
