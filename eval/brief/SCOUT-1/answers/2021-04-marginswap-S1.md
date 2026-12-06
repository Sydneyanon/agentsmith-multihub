1. **`CrossMarginAccounts.addHolding`**: `holdsToken` is never set to true, so the same token is pushed into `holdingTokens` again on every deposit or trade. `sumTokensInPeg` then counts each holding several times. A trader looks over-collateralised and can borrow and withdraw lenders' funds.
2. **`belowMaintenanceThreshold`**: the check is inverted (`>=`). Healthy accounts can be liquidated and their 5% cut taken, while accounts that are under water cannot be liquidated.
3. **`UniswapStyleLib.getAmountIn`**: the denominator is `(reserveOut - amountOut) - 997` where it should be `* 997`. The input comes out about 1000 times too large, so `authorizedSwapT4ExactT` and `crossSwapTokensForExactTokens` send far too much protocol money to the pair, and the pair keeps it.
4. **`crossSwapExactTokensForTokens`**: `pairs` and `tokens` are never checked. An attacker can pass a fake pair that receives the tokens and re-enters, or a path that dumps borrowed money into their own pool, and inflate their balance.
5. **`calcLiquidationAmounts`**: stake-attack records are paid out but never deleted. If the authorised liquidator calls again with the same accounts, the attacker cut, the penalty and the returns are paid repeatedly out of the Fund.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/CrossMarginAccounts.sol", "contract": "CrossMarginAccounts", "function": "addHolding", "lines": [58, 68], "class": "accounting-rounding", "reason": "holdsToken never set; holdingTokens duplicates make holdings count several times, so traders over-borrow"},
 {"rank": 2, "file": "contracts/CrossMarginAccounts.sol", "contract": "CrossMarginAccounts", "function": "belowMaintenanceThreshold", "lines": [194, 204], "class": "liquidation-edge-economics", "reason": "Inverted comparison lets healthy accounts be liquidated and blocks liquidation of under-water ones"},
 {"rank": 3, "file": "contracts/UniswapStyleLib.sol", "contract": "UniswapStyleLib", "function": "getAmountIn", "lines": [61, 63], "class": "accounting-rounding", "reason": "Denominator subtracts 997 instead of multiplying, so the input is about 1000x too large and protocol money is lost on exact-out swaps"},
 {"rank": 4, "file": "contracts/MarginRouter.sol", "contract": "MarginRouter", "function": "crossSwapExactTokensForTokens", "lines": [282, 305], "class": "reentrancy", "reason": "User-supplied pairs and tokens are not checked; a fake pair can re-enter or take borrowed money sent from the Fund"},
 {"rank": 5, "file": "contracts/CrossMarginLiquidation.sol", "contract": "CrossMarginLiquidation", "function": "calcLiquidationAmounts", "lines": [131, 135], "class": "liquidation-edge-economics", "reason": "Stake-attack records are paid but not deleted, so repeated calls pay attacker cuts, penalties and returns again"}
]}
```
