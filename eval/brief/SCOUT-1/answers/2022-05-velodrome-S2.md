1. **Gauge `_writeCheckpoint`:** the new checkpoint takes its vote flag from `checkpoints[account][_nCheckPoints]`, an empty slot, when it should read index `_nCheckPoints - 1`. Every deposit, withdraw or claim therefore resets `voted` to false, and `earned()` pays nothing for the periods that follow. Stakers lose their rewards.
2. **RewardsDistributor `_claim`:** `bias - dt*slope` goes negative once a lock has decayed. `uint(int256(neg))` turns that into a huge number, and `Math.max(...,0)` does not catch it. The result is an inflated payout that drains the rebase pool, or a revert.
3. **Bribe `deliverReward`:** it never clears `tokenRewardsPerEpoch`. Anyone can raise a gauge's `claimable` through the public `Voter.notifyRewardAmount` and call `distribute` again. Each extra call re-sends the bribe and takes funds that belong to other epochs.
4. **VotingEscrow `_moveTokenDelegates`:** on a second move in the same timestamp, the old and new checkpoint arrays are the same storage slot, so token IDs are pushed twice. `numCheckpoints` still goes up by one, leaving an empty checkpoint. Governance votes end up inflated or wiped.
5. **Voter `_reset`:** `_updateFor` requires the gauge to be alive. A veNFT that voted for a gauge later killed can't reset, so `voted` stays true and the lock can't be withdrawn, transferred or merged.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/contracts/Gauge.sol", "contract": "Gauge", "function": "_writeCheckpoint", "lines": [302, 313], "class": "accounting-rounding", "reason": "prevVoteStatus reads checkpoints[account][_nCheckPoints] (empty) instead of _nCheckPoints-1, resetting voted=false so earned() pays nothing"},
 {"rank": 2, "file": "contracts/contracts/RewardsDistributor.sol", "contract": "RewardsDistributor", "function": "_claim", "lines": [207, 211], "class": "accounting-rounding", "reason": "negative bias cast to uint before Math.max yields huge balance_of, inflating rebase claims or bricking claim"},
 {"rank": 3, "file": "contracts/contracts/Bribe.sol", "contract": "Bribe", "function": "deliverReward", "lines": [83, 90], "class": "accounting-rounding", "reason": "tokenRewardsPerEpoch never zeroed; repeated distribute/deliverBribes re-sends the bribe, draining other epochs' funds"},
 {"rank": 4, "file": "contracts/contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "_moveTokenDelegates", "lines": [1214, 1257], "class": "governance", "reason": "same-timestamp checkpoint makes old and new arrays alias, duplicating tokenIds and incrementing numCheckpoints to an empty checkpoint"},
 {"rank": 5, "file": "contracts/contracts/Voter.sol", "contract": "Voter", "function": "_reset", "lines": [103, 118], "class": "denial-of-service", "reason": "_updateFor requires isAlive, so voters of a killed gauge cannot reset; voted flag stays true and the veNFT lock is stuck"}
]}
```
