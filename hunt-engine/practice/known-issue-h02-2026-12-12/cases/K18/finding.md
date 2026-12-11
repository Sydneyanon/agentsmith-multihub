# Dispute bond refunded twice after withdrawal drains the bond pool

**Severity:** High

## Summary

A disputer can withdraw their dispute to get the bond back and then be refunded the same bond again by `resolveDispute`, because resolution does not check whether the dispute was withdrawn. Repeating this drains the bond pool that backs other disputers.

## Root cause

`resolveDispute` refunds every recorded disputer when the assessment is overturned, ignoring `withdrawn`:

```solidity
function withdrawDispute(uint256 claimId) external {
    Dispute storage d = disputes[claimId][msg.sender];
    require(d.bond > 0 && !d.withdrawn, "none");
    d.withdrawn = true;
    usdc.transfer(msg.sender, d.bond);
}

function resolveDispute(uint256 claimId, Outcome o) external onlyArbiter {
    address[] storage list = disputers[claimId];
    for (uint256 i; i < list.length; i++) {
        Dispute storage d = disputes[claimId][list[i]];
        if (o == Outcome.Overturned) usdc.transfer(list[i], d.bond); // withdrawn not checked
    }
}
```

## Attack path

1. A claim's 72-hour review period ends with an assessment that is plainly wrong, so it will be overturned.
2. During the 48-hour appeal window the attacker opens a dispute with the doubled 20,000 USDC bond.
3. The attacker immediately calls `withdrawDispute` and receives 20,000 USDC back; their address stays in `disputers[claimId]`.
4. The arbiter overturns the assessment; `resolveDispute` sends the attacker another 20,000 USDC from the bond pool.
5. The attacker repeats this on every wrongly assessed claim, from several addresses.

## Impact

Each round nets 20,000 USDC taken from bonds posted by other disputers; at projected volume the bond pool holds about 600,000 USDC. Once it is drained, honest disputers' refunds revert. The attack uses appeal-window disputes, whose doubled bond doubles the profit per round.

## Proof of concept

`test_doubleRefundAppeal` in `test/DisputeModule.t.sol` seeds the pool with 200,000 USDC of other bonds, runs the steps above for one claim and asserts the attacker's balance rose by 20,000 USDC while the pool fell by the same amount.
