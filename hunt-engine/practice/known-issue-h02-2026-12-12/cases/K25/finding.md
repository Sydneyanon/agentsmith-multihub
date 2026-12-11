# Delegated votes are not moved on transfer, letting the same tokens vote multiple times

**Severity:** High

## Summary

`delegate` adds the holder's balance to the delegate's votes, but `_transfer` never moves delegated votes. A holder delegates, transfers the tokens to a second wallet, and delegates again; the old delegate keeps the votes and the new one gains them.

## Root cause

`_transfer` updates balances only; vote checkpoints are changed only inside `delegate`:

```solidity
function delegate(address to) external {
    address old = delegates[msg.sender];
    if (old != address(0)) _moveVotes(old, address(0), delegatedAmount[msg.sender]);
    delegates[msg.sender] = to;
    delegatedAmount[msg.sender] = balanceOf(msg.sender);
    _moveVotes(address(0), to, balanceOf(msg.sender));
}
// _transfer(): balances only, no _moveVotes
```

## Attack path

1. The attacker holds 500,000 BALLOT (0.5% of supply) and delegates to their own delegate address D.
2. They transfer the tokens to wallet W2, which delegates to D again; D now has 1,000,000 votes.
3. Repeated six times, D holds 3,000,000 votes (3% quorum) from 500,000 tokens.
4. D votes for a proposal granting 900,000 USDC to the attacker's project.

## Impact

An attacker with 0.5% of supply can reach quorum and outvote honest holders, directing grant funds (900,000 USDC in this example) to themselves. Only the council veto stands in the way, and it must notice within 24 hours.

## Proof of concept

`test_transferRedelegate` performs the loop and asserts `getVotes(D) == 3_000_000e18` while `totalSupply` is unchanged.
