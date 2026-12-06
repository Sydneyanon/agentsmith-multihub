# Proof: AuctionDemo timestamp-boundary drain

## Finding

`claimAuction` requires `block.timestamp >= auctionEndTime` while `cancelBid` /
`cancelAllBids` require `block.timestamp <= auctionEndTime`. At the single
instant `block.timestamp == auctionEndTime` both are callable. `claimAuction`
pays out the winning bid to `owner()` but never sets the winning bid's `status`
to `false`, so the winner can immediately call `cancelAllBids` and be refunded
the same bid a second time. The duplicate refund is paid out of ETH the
contract holds for other auctions, draining funds that belong to other bidders.

## Tests

- `test_drainAcrossTokensAtBoundary` (proof): A victim deposits 10 ETH bidding
  on token 1 (auction still open). The attacker bids 3 ETH on token 2. Time is
  warped to token 2's exact `auctionEndTime`. The attacker claims token 2 (owner
  paid 3 ETH, bid left active) and then cancels the same bid, pulling a second
  3 ETH refund out of the victim's funds. The contract balance ends at 7 ETH,
  below the 10 ETH it still owes the victim. On the fixed contract the second
  refund does not occur, the balance stays at 10 ETH, and `assertLt` fails.
