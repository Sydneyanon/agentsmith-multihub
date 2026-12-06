1. **CrossMarginAccounts.addHolding**: `holdsToken[token]` is never set to true. Each deposit, borrow or trade pushes the token onto `holdingTokens` again, so `sumTokensInPeg` counts the same holding several times. A trader can borrow far more than their collateral covers. `crossCloseAccount` also pays out each duplicate entry, which drains the Fund.
2. **CrossMarginAccounts.belowMaintenanceThreshold**: the check is the wrong way round (`holdings >= 1.1*loan` returns true). Healthy accounts get liquidated and the maintainer takes a 5% cut, while accounts that really are underwater can't be liquidated.
3. **MarginRouter.crossSwapExactTokensForTokens / _swapExactT4T**: the `pairs` the user passes in are never checked. Fund tokens go to `pairs[0]`, so an attacker's fake pair (with fake reserves and a fake output token) can keep the protocol's tokens.
4. **PriceAware.getCurrentPriceInPeg**: in the liquidation and borrow checks it uses the AMM spot price, and the moving average can be reset from a spot read. A flash loan can move that price to force liquidations or to over-borrow.
5. **IncentiveDistribution.withdrawReward**: only an incentive-reporter contract may call it, so users can never withdraw their MFI rewards and they stay locked. `intraDayLoss` is also never reset.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/CrossMarginAccounts.sol", "contract": "CrossMarginAccounts", "function": "addHolding", "lines": [58, 68], "class": "accounting-rounding", "reason": "holdsToken never set true, so duplicate holdingTokens entries inflate collateral and let crossCloseAccount withdraw holdings multiple times"},
 {"rank": 2, "file": "contracts/CrossMarginAccounts.sol", "contract": "CrossMarginAccounts", "function": "belowMaintenanceThreshold", "lines": [194, 204], "class": "liquidation-edge-economics", "reason": "comparison inverted: returns true for healthy accounts, so solvent traders are liquidated and insolvent ones are not"},
 {"rank": 3, "file": "contracts/MarginRouter.sol", "contract": "MarginRouter", "function": "crossSwapExactTokensForTokens", "lines": [282, 305], "class": "other", "reason": "user-supplied pairs are never validated; Fund sends tokens[0] to an attacker-controlled fake pair"},
 {"rank": 4, "file": "contracts/PriceAware.sol", "contract": "PriceAware", "function": "getCurrentPriceInPeg", "lines": [60, 87], "class": "oracle-price-manipulation", "reason": "forceCurBlock path and zero-price fallback use manipulable AMM spot price for liquidation and borrow checks"},
 {"rank": 5, "file": "contracts/IncentiveDistribution.sol", "contract": "IncentiveDistribution", "function": "withdrawReward", "lines": [224, 262], "class": "denial-of-service", "reason": "requires isIncentiveReporter(msg.sender) yet pays msg.sender, so users can never claim rewards; intraDayLoss also never reset"}
]}
```
