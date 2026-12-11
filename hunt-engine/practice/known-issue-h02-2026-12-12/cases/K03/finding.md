# Same COM can vote repeatedly by moving between addresses, passing treasury withdrawals

**Severity:** High

## Summary

Voting weight is the voter's current COM balance. After voting, a holder transfers the COM to another address and votes again, multiplying their weight. An attacker can reach quorum and pass a proposal that sends treasury funds to themselves.

## Root cause

`castVote` uses the live balance and only records that this address voted:

```solidity
function castVote(uint256 id, uint8 support) external {
    Proposal storage p = proposals[id];
    require(block.timestamp < p.end, "closed");
    require(!hasVoted[id][msg.sender], "voted");
    uint256 weight = com.balanceOf(msg.sender); // no snapshot
    hasVoted[id][msg.sender] = true;
    p.votes[support] += weight;
}
```

## Attack path

1. The attacker buys 1,000,000 COM (1% of supply) and opens a proposal transferring 2,400,000 USDC from the treasury to an address they control.
2. They vote For, transfer the COM to a new address, vote again, and repeat 12 times, recording 12,000,000 votes.
3. Honest holders cast 3,000,000 Against; the proposal passes with quorum.
4. After the timelock the proposal executes and 2,400,000 USDC leaves the treasury.

## Impact

The treasury loses 2,400,000 USDC for the cost of 1% of supply plus gas, and the attacker keeps the COM. Any holder can scale their weight without limit; the guardian is not expected to monitor every vote.

## Proof of concept

`test_revoteAfterTransfer` loops vote and transfer over 12 addresses, asserts `forVotes == 12_000_000e18`, warps past the timelock and asserts the treasury USDC balance fell by 2,400,000e6.
