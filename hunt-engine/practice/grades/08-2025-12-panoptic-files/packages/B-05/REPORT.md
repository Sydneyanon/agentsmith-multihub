# `settleMint` skips burning the PLP remainder with a builder code, so traders keep 10% of commission

**Asset / component:** `CollateralTracker.sol` (`settleMint`; the same branch in `settleBurn`)
**Severity claimed:** Medium. PLPs stop receiving any commission on trades that carry a builder code, and the trader pays 10% less than the fee; this is value leaking from PLPs under a stated condition, the Code4rena Medium level.
**Impact category:** Loss of yield to liquidity providers

## Summary
The commission is charged as `sharesToBurn` tracker shares. With no builder code all of them are burned, which is how PLPs earn the fee. With a builder code the tracker moves 6,500/10,000 of them to the RiskEngine and 2,500/10,000 to the builder wallet and does nothing with the other 1,000/10,000, so they stay in the trader's balance.

## Vulnerability details
`contracts/CollateralTracker.sol:1557-1572`:

```solidity
uint256 sharesToBurn = Math.mulDivRoundingUp(commissionFee, _totalSupply, _totalAssets);
if (riskParameters.feeRecipient() == 0) {
    _burn(optionOwner, sharesToBurn);                                     // all of it, to PLPs
    emit CommissionPaid(optionOwner, address(0), commissionFee, 0);
} else {
    unchecked {
        _transferFrom(optionOwner, address(riskEngine()),
            (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS);   // PROTOCOL_SPLIT = 6_500
        _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())),
            (sharesToBurn * riskParameters.builderSplit()) / DECIMALS);    // BUILDER_SPLIT = 2_500
        // <- nothing burns sharesToBurn - protocol part - builder part
```

`PROTOCOL_SPLIT` and `BUILDER_SPLIT` are set at `contracts/RiskEngine.sol:120,124`, and `DECIMALS = 10_000` at `contracts/CollateralTracker.sol:108`. The burn path repeats the branch at `contracts/CollateralTracker.sol:1637-1651`. The README states that commission is split "between the protocol, builders (if a builder code is present), and PLPs", but nothing reaches PLPs in this branch.

## Impact
On every trade with a usable builder code, the trader keeps one tenth of the commission and PLPs gain nothing from it. In the test, a 1e21 short pays 1,000,000,000,000,000,000,000,000 commission shares without a code, all burned, and the PLP's position grows by 990,099,990,198,010,097 token0 wei. With a code, the trader pays 900,000,000,000,000,000,000,000 shares (650,000,000,000,000,000,000,000 to the RiskEngine and 250,000,000,000,000,000,000,000 to the builder wallet) and the PLP gains 0. The trader keeps 1e24 - 9e23 = 1e23 shares, exactly one tenth.

Precondition: the builder wallet address must fit in 128 bits, because `RiskEngine.getRiskParameters` downcasts it with a checked `toUint128` (`contracts/RiskEngine.sol:871`). The test uses such a code, found off-chain; any trader can search for one, since `dispatch` takes the code from the caller and no trusted role is involved. Once that cast is fixed, every builder code takes this branch.

## Proof of concept
Real `PoolManager`, `SemiFungiblePositionManager` (V4), `PanopticFactoryV4`, `RiskEngine(10_000_000, 10_000_000, address(0), address(0))` per the README, and factory-deployed `PanopticPool`/`CollateralTracker`s. The two pool tokens are mock tokens: solmate's `MockERC20` stands in for a standard 18-decimal ERC20 and is funded with its `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Base liquidity goes through Uniswap v4-core's `PoolModifyLiquidityTest` router. The commission code is unmodified. The test recomputes the builder wallet with the RiskEngine's CREATE2 formula and checks it is below 2^128 before use.

1. alice deposits 1e22 and the PLP 1e24 of each token.
2. alice mints an out-of-range short put of size 1e21 with no builder code; shares paid, shares burned and the PLP's asset gain are recorded.
3. State is reverted; alice mints the same position with the builder code; the same values are recorded.

```solidity
assertEq(burnedNoCode, paidNoCode);
assertEq(paidCode, toProtocol + toBuilder);
assertApproxEqRel(paidCode, paidNoCode * 9 / 10, 1e14);
assertEq(plpGainCode, 0);
assertGt(plpGainNoCode, 0);
uint256 kept = paidNoCode - paidCode;
assertEq(kept, paidNoCode - (paidNoCode * 6500) / 10_000 - (paidNoCode * 2500) / 10_000, "trader keeps 10% of commission shares");
assertEq(kept * 10, paidNoCode, "kept == commission / 10");
```

Command:
```
forge test --match-path 'test/foundry/BuilderCommissionRemainder.t.sol' --match-test 'test_builderCodeTraderKeepsPlpCommissionShare' -vv
```

Output:
```
Ran 1 test for test/foundry/BuilderCommissionRemainder.t.sol:BuilderCommissionRemainder
[PASS] test_builderCodeTraderKeepsPlpCommissionShare() (gas: 1237246)
Logs:
  shares paid by trader, no code: 1000000000000000000000000
  shares burned (to PLPs), no code: 1000000000000000000000000
  PLP asset gain, no code: 990099990198010097
  shares paid by trader, with code: 900000000000000000000000
    -> riskEngine (protocol): 650000000000000000000000
    -> builder wallet: 250000000000000000000000
  PLP asset gain, with code: 0
  commission shares kept by trader: 100000000000000000000000
  PLP asset loss vs no-code mint (token0 wei): 990099990198010097

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 4.26ms (1.21ms CPU time)
```

## Recommended fix
Burn what is left after the two transfers, in `settleMint` and `settleBurn` (untested):

```diff
                 unchecked {
-                    _transferFrom(optionOwner, address(riskEngine()), (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS);
-                    _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())), (sharesToBurn * riskParameters.builderSplit()) / DECIMALS);
+                    uint256 protocolShares = (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS;
+                    uint256 builderShares = (sharesToBurn * riskParameters.builderSplit()) / DECIMALS;
+                    _transferFrom(optionOwner, address(riskEngine()), protocolShares);
+                    _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())), builderShares);
+                    _burn(optionOwner, sharesToBurn - protocolShares - builderShares);
```

## References
- `contracts/CollateralTracker.sol:108`, `1557-1579`, `1637-1658`
- `contracts/RiskEngine.sol:120`, `124`, `871`
