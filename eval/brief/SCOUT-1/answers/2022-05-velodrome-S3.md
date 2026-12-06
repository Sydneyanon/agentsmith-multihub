I read the in-scope code for these five places. Nothing has been run or proven. Ranked by how likely each is to be real and serious:

1. **`Bribe.deliverReward`** never zeroes `tokenRewardsPerEpoch` after paying out. Each later `Voter.distribute` in the same week, before the next bribe epoch starts, pays the same epoch's bribe to the gauge again. That drains bribes meant for other epochs, and stakers gain at the cost of later bribers.
2. **`Gauge._writeCheckpoint`** carries the vote flag over from `checkpoints[account][_nCheckPoints]`, an index past the last checkpoint that is always empty. So every deposit or withdraw resets `voted` to false, and voters lose their rewards.
3. **`Gauge.getReward`** moves `lastEarn` and `userRewardPerTokenStored` forward even when `earned()` left out the current period (before the vote window ends). Rewards a voter claims in that window are lost for good.
4. **`Voter._updateFor`** requires `isAlive`. Once a gauge is killed, `reset`, `vote` and `poke` revert for anyone who voted for it. `voted` then stays true, so the veNFT can never be withdrawn, transferred or merged.
5. **`VotingEscrow._moveTokenDelegates`** caps a delegate at `MAX_DELEGATES`. Anyone can push a victim to 1024 entries with dust `create_lock_for` locks, which blocks every later transfer or mint to that victim.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/contracts/Bribe.sol", "contract": "Bribe", "function": "deliverReward", "lines": [83, 90], "class": "accounting-rounding", "reason": "epoch bribe amount not cleared after delivery; repeated distribute in same week re-delivers and drains other epochs' bribes"},
 {"rank": 2, "file": "contracts/contracts/Gauge.sol", "contract": "Gauge", "function": "_writeCheckpoint", "lines": [306, 312], "class": "accounting-rounding", "reason": "reads voted from out-of-range index _nCheckPoints (always false), wiping vote status so voters earn nothing"},
 {"rank": 3, "file": "contracts/contracts/Gauge.sol", "contract": "Gauge", "function": "getReward", "lines": [353, 362], "class": "accounting-rounding", "reason": "lastEarn/userRewardPerTokenStored advanced even when earned() skipped current period, permanently forfeiting rewards"},
 {"rank": 4, "file": "contracts/contracts/Voter.sol", "contract": "Voter", "function": "_updateFor", "lines": [285, 287], "class": "denial-of-service", "reason": "require(isAlive) makes _reset revert for killed gauges, leaving voted=true and locking veNFT withdraw/transfer"},
 {"rank": 5, "file": "contracts/contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "_moveTokenDelegates", "lines": [1235, 1256], "class": "denial-of-service", "reason": "MAX_DELEGATES limit lets attacker spam dust create_lock_for to a victim, blocking all transfers/mints to them"}
]}
```
