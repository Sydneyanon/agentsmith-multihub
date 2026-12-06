These are my top five suspects, ranked. All three in-scope files were read in full and nothing was run, so none of them has been confirmed by a test.

1. **`Auction.settleAuction`**: the bonder takes any amount of basket tokens through `outputWeights`. The only check is against `newRatio = auctionMultiplier*ibRatio - blocks/decrement`, which the bonder can make tiny by bonding late. The bonder walks away with almost the whole basket, and the holders lose it.
2. **`Basket.handleFees`**: `fee = supply*feePct/(BASE-feePct)` is not the right formula. Once `feePct >= BASE` (a long gap or a high fee), mint and burn revert, so funds are locked. Below that, it dilutes holders.
3. **`Basket.publishNewIndex`**: while an auction runs with no bond yet, the publisher can kill it and swap the pending weights without the timelock starting again. They can also front-run bonders, so the rebalance lands on weights holders never saw.
4. **`Auction.withdrawBounty`**: the settling bonder can claim any active bounty ID, including bounties funded for later or unrelated rebalances. That takes other users' bounty funds.
5. **`Basket.changeLicenseFee`**: there is no upper bound on the fee. After the 1-day timelock the publisher can set a huge fee and mint most of the supply to themselves, or brick mint and burn.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/contracts/Auction.sol", "contract": "Auction", "function": "settleAuction", "lines": [90, 105], "class": "liquidation-edge-economics", "reason": "bonder withdraws arbitrary basket tokens; only check uses newRatio that shrinks with late bonding, enabling basket drain"},
 {"rank": 2, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "handleFees", "lines": [128, 139], "class": "accounting-rounding", "reason": "fee formula supply*feePct/(BASE-feePct) is wrong and reverts when feePct>=BASE, locking mint/burn and diluting holders"},
 {"rank": 3, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "publishNewIndex", "lines": [189, 203], "class": "governance", "reason": "during an unbonded auction publisher kills it and swaps pending weights without restarting timelock; can front-run bonders"},
 {"rank": 4, "file": "contracts/contracts/Auction.sol", "contract": "Auction", "function": "withdrawBounty", "lines": [147, 158], "class": "other", "reason": "settling bonder can claim any active bounty, including bounties meant for other/future rebalances"},
 {"rank": 5, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "changeLicenseFee", "lines": [167, 175], "class": "governance", "reason": "no upper bound on licenseFee lets publisher mint most supply to self or brick mint/burn via handleFees"}
]}
```
