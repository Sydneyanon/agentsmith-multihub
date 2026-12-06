I read only the three in-scope files and MAP.md, and ran nothing, so none of these five is proven.

1. **`Auction.settleAuction`:** `newRatio = a - b` comes from timing the bonder controls. The final check only covers tokens in the new index, and only against a ratio the bonder picks by when they bond. The bonder can take out more of the basket than the new index needs and push `ibRatio` to a value of their choosing, at holders' cost. If `b > a` the settle reverts and the bond is burned.
2. **`Basket.handleFees`:** dividing by `BASE - feePct` over-charges fees, and it underflows once `feePct >= BASE`. That happens after a long gap between calls or with a large `licenseFee`, and then every mint and burn reverts, locking funds.
3. **`Basket.publishNewIndex`:** after the timelock, the auction starts with the stored weights, not the arguments passed. The publisher can also kill an auction that has no bond yet and reset the weights, with no new timelock.
4. **`Factory.createBasket`:** anyone can create the basket for any proposal and take the first `BASE` shares at 1:1 weights. This lets them front-run the proposer.
5. **`Basket.pullUnderlying`:** the token amount owed rounds down, so a minter pays slightly less than the shares are worth, which dilutes holders.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/contracts/Auction.sol", "contract": "Auction", "function": "settleAuction", "lines": [86, 108], "class": "other", "reason": "Bonder chooses the output tokens and amounts, the new ratio depends on bond timing, and the check only covers the pending tokens, so the bonder can over-withdraw the basket or set ibRatio; a - b can underflow."},
 {"rank": 2, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "handleFees", "lines": [128, 138], "class": "accounting-rounding", "reason": "Fee formula divides by (BASE - feePct), so it over-mints and underflows when feePct >= BASE (long gap or high licenseFee), and then mint and burn revert."},
 {"rank": 3, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "publishNewIndex", "lines": [189, 203], "class": "governance", "reason": "After the timelock it starts the auction with stale pendingWeights, ignoring the arguments, and it can kill an unbonded auction and replace the weights without a new timelock."},
 {"rank": 4, "file": "contracts/contracts/Factory.sol", "contract": "Factory", "function": "createBasket", "lines": [93, 111], "class": "mev-frontrunning", "reason": "Anyone can instantiate anyone's proposal and become the initial minter, front-running the proposer."},
 {"rank": 5, "file": "contracts/contracts/Basket.sol", "contract": "Basket", "function": "pullUnderlying", "lines": [256, 261], "class": "accounting-rounding", "reason": "tokenAmount rounds down when minting, so minters underpay for the shares they get and existing holders are diluted."}
]}
```
