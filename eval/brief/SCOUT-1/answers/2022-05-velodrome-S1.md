1. Bribe.deliverReward never resets `tokenRewardsPerEpoch[token][epochStart]` to zero. Anyone can call the public `Voter.notifyRewardAmount` with dust so that `distribute` runs again in the same epoch. Each run sends the same epoch's bribe amount to the gauge again, draining bribes meant for other epochs.
2. Gauge._writeCheckpoint copies `voted` from `checkpoints[account][_nCheckPoints]`, a slot past the last checkpoint that is always false. After any deposit, withdraw or getReward the voter's flag resets, so they stop earning gauge rewards.
3. VotingEscrow delegate checkpoints never record a timestamp, so `getPastVotes` returns the current set of tokens. A user can vote, transfer the NFT and vote again in governance.
4. RedemptionReceiver.lzReceive can revert, for example when the cap is exceeded or the recipient cannot receive USDC. That blocks the LayerZero channel and stops all later redemptions.
5. Voter._updateFor requires `isAlive`. Once a gauge is killed, `_reset` reverts for every NFT that voted for it. The `voted` flag then stays true, which blocks withdraw, transfer and merge, so the locked VELO is stuck.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/contracts/Bribe.sol", "contract": "Bribe", "function": "deliverReward", "lines": [83, 90], "class": "accounting-rounding", "reason": "Epoch bribe amount is never zeroed, so repeated distribute/deliverBribes (triggered via public Voter.notifyRewardAmount dust) re-sends it and drains other epochs' bribes"},
 {"rank": 2, "file": "contracts/contracts/Gauge.sol", "contract": "Gauge", "function": "_writeCheckpoint", "lines": [306, 312], "class": "accounting-rounding", "reason": "prevVoteStatus read from checkpoints[account][_nCheckPoints] (uninitialised) so voted flag is lost on every new checkpoint and voters lose rewards"},
 {"rank": 3, "file": "contracts/contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "_moveTokenDelegates", "lines": [1214, 1257], "class": "governance", "reason": "Delegate checkpoints never set timestamp, so getPastVotes reflects current holdings and lets one NFT vote repeatedly after transfers"},
 {"rank": 4, "file": "contracts/contracts/redeem/RedemptionReceiver.sol", "contract": "RedemptionReceiver", "function": "lzReceive", "lines": [91, 104], "class": "cross-chain-bridge", "reason": "Any revert in lzReceive (cap exceeded, USDC transfer failure) blocks the LayerZero channel so later redemptions are stuck"},
 {"rank": 5, "file": "contracts/contracts/Voter.sol", "contract": "Voter", "function": "_updateFor", "lines": [285, 286], "class": "denial-of-service", "reason": "require(isAlive) makes _reset/vote revert for NFTs that voted for a killed gauge, so voted stays true and the veNFT cannot be withdrawn or transferred"}
]}
```
