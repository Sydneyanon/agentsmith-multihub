# Front-running pending randomness with ticket purchases wins rounds carrying the rollover jackpot

**Severity:** High

## Summary

Tickets can be bought after the draw is requested. An attacker sees the VRF fulfilment in the mempool, computes how many tickets make `random % ticketCount` hit one of theirs, and buys them first, winning rounds whose prize includes the rollover jackpot.

## Root cause

`buyTickets` only checks that the round is not finalised, not that a draw is pending:

```solidity
function buyTickets(uint256 n) external {
    Round storage r = rounds[current];
    require(!r.finalised, "finalised"); // still open after requestDraw
    usdc.transferFrom(msg.sender, address(this), n * ticketPrice);
    ticketBook.mint(current, msg.sender, n);
}
```

## Attack path

1. A round closes with 50,000 tickets and a prize of 50,000 USDC plus a 250,000 USDC rollover jackpot; anyone calls `requestDraw`.
2. The attacker sees `fulfillRandomWords` with word `w` in the mempool.
3. They find the smallest `k` such that `w % (50,000 + k)` falls in the range of their new tickets (`k` is at most a few thousand).
4. They buy `k` tickets with higher priority, and the fulfilment then selects one of them.

## Impact

The attacker wins 300,000 USDC for at most a few thousand USD of tickets, taking the expected winnings of every honest player in the round, including the jackpot rolled over from earlier rounds.

## Proof of concept

`test_backrunDraw` replays a fulfilment, computes `k` off-chain in the test, buys `k` tickets before fulfilment and asserts that the winner is the attacker in 100 out of 100 random seeds.
