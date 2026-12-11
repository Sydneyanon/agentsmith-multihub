# changeBeneficiary resets the claimed amount, allowing vested tokens to be claimed twice

**Severity:** High

## Summary

`changeBeneficiary` copies the grant's total and start time to the new address but not `claimed`. The new beneficiary immediately claims everything vested so far again, taking tokens that belong to other grantees from the shared escrow.

## Root cause

The `claimed` field is not carried over:

```solidity
function changeBeneficiary(address newWallet) external {
    Grant memory g = grants[msg.sender];
    require(g.total > 0 && grants[newWallet].total == 0, "bad");
    grants[newWallet] = Grant({total: g.total, start: g.start, claimed: 0});
    delete grants[msg.sender];
}
```

## Attack path

1. A grantee with 3,600,000 GRV reaches month 24 and claims the 2,400,000 GRV vested.
2. They call `changeBeneficiary(W2)`; the grant at W2 has `claimed = 0`.
3. W2 claims 2,400,000 GRV again; repeating with W3, W4, ... drains the escrow.

## Impact

Each rotation takes the full vested amount again from the shared escrow, 2,400,000 GRV per call in this example, until the escrow is empty and other grantees cannot claim.

## Proof of concept

`test_rotateAndReclaim` rotates three times and asserts the escrow balance fell by 9,600,000 GRV for a grant of 3,600,000.
