1. Configurator's `onlyRole` and `checkRole` modifiers call `GovernanceTimelock.checkOnlyRole` and `checkRole`, which only return a bool. Nothing requires that bool to be true, so the check never blocks anyone. Any address can call every DAO, TIMELOCK or ADMIN setter, for example to point the rewards pool or mining contract at itself, change ratios or fees, or add token miners.
2. `ProtocolRewardsPool.getReward`: when the pool holds fewer eUSD shares than the reward, it sends `reward - balance` instead of `balance`. Claims then revert or pay out the wrong split, so rewards get stuck.
3. `LybraRETHVault.getAssetPrice` calls `getExchangeRatio()`, which rETH does not have (rETH has `getExchangeRate`). Every price read reverts, so minting, withdrawing with debt, liquidation and redemption all stop working.
4. `EUSDMiningIncentives.isOtherEarningsClaimable` divides by `stakedOf`, which is zero once a user has repaid, so their `getReward` reverts. It also uses spot LP balances, which an attacker can push around to buy out other users' rewards.
5. `LybraGovernance` sets a voting delay of 1 block and a voting period of 3 blocks. Proposals can pass before holders can react.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/lybra/configuration/LybraConfigurator.sol", "contract": "Configurator", "function": "onlyRole", "lines": [85, 93], "class": "access-control-init", "reason": "Role check results are ignored (no require), so anyone can call every privileged setter"},
 {"rank": 2, "file": "contracts/lybra/miner/ProtocolRewardsPool.sol", "contract": "ProtocolRewardsPool", "function": "getReward", "lines": [195, 197], "class": "accounting-rounding", "reason": "eUSDShare is set to reward - balance instead of balance when the pool is short, giving wrong payouts or reverts"},
 {"rank": 3, "file": "contracts/lybra/pools/LybraRETHVault.sol", "contract": "LybraRETHVault", "function": "getAssetPrice", "lines": [46, 48], "class": "oracle-price-manipulation", "reason": "Calls getExchangeRatio, which rETH does not have, so every price read reverts and the vault stops working"},
 {"rank": 4, "file": "contracts/lybra/miner/EUSDMiningIncentives.sol", "contract": "EUSDMiningIncentives", "function": "isOtherEarningsClaimable", "lines": [188, 190], "class": "denial-of-service", "reason": "Division by zero stakedOf locks rewards; spot LP value can be manipulated to buy out others' rewards"},
 {"rank": 5, "file": "contracts/lybra/governance/LybraGovernance.sol", "contract": "LybraGovernance", "function": "votingPeriod", "lines": [143, 149], "class": "governance", "reason": "Voting period of 3 blocks and delay of 1 block let proposals pass before holders can vote"}
]}
```
