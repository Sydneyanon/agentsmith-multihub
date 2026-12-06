I found five places worth reading closely. I only read the code and ran nothing, so none of these is proven.

1. **`OptimisticLedgerLib.settleAccount`**: when an account goes negative, the stored shortfall is added to itself twice (`shortfall = self.shortfall + deficit`, then `self.shortfall += shortfall`). Each new deficit roughly doubles the recorded shortfall, so whoever recapitalises the product pays far more than the real insolvency.
2. **`Product.closeAll`**: it sets `liquidation = true` and nothing ever sets it back to false. A liquidated account can never open or close a position again, and its `maintenance()` stays at 0 for good.
3. **`VersionedAccumulatorLib.accumulateFunding`**: takers are charged funding minus the fee, not the full amount. The fee is still taken out of the ledger total by `settleProduct`, but no user ever paid it, so the shortfall grows and makers or the treasury are drained.
4. **`Factory.initialize`**: anyone can call it. Whoever calls it first becomes owner of controller 0, the protocol owner, along with pauser, fees and collateral.
5. **`Incentivizer.end`**: the program owner can call it again after a program has completed and push `versionComplete` later. Rewards then exceed `available`, `available.sub` underflows, and `syncAccount` reverts, which blocks every position action on the product.

```json
{"suspects": [
 {"rank": 1, "file": "protocol/contracts/collateral/types/OptimisticLedger.sol", "contract": "OptimisticLedgerLib", "function": "settleAccount", "lines": [63, 74], "class": "accounting-rounding", "reason": "existing shortfall is added twice (shortfall = self.shortfall + deficit, then self.shortfall += shortfall), inflating the recorded insolvency"},
 {"rank": 2, "file": "protocol/contracts/product/Product.sol", "contract": "Product", "function": "closeAll", "lines": [240, 249], "class": "denial-of-service", "reason": "liquidation flag set but never cleared anywhere; liquidated account is locked forever and its maintenance is permanently 0"},
 {"rank": 3, "file": "protocol/contracts/product/types/accumulator/VersionedAccumulator.sol", "contract": "VersionedAccumulatorLib", "function": "accumulateFunding", "lines": [109, 115], "class": "accounting-rounding", "reason": "taker debited fundingIncludingFee instead of full funding while the fee is still removed from the ledger total, creating unbacked fees"},
 {"rank": 4, "file": "protocol/contracts/factory/Factory.sol", "contract": "Factory", "function": "initialize", "lines": [59, 77], "class": "access-control-init", "reason": "unprotected initialize: first caller becomes controller 0 owner (protocol owner) and pauser"},
 {"rank": 5, "file": "protocol/contracts/incentivizer/Incentivizer.sol", "contract": "Incentivizer", "function": "end", "lines": [100, 106], "class": "denial-of-service", "reason": "end callable after completion moves versionComplete later; over-accrued rewards underflow available.sub and brick product syncAccount"}
]}
```
