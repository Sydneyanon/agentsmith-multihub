# `CollateralTracker.settleMint` charges only 90% of the commission when a builder code is set, so PLPs lose their share

**Asset / component:** `CollateralTracker.sol` (`settleMint`, and the same block in `settleBurn`)
**Severity claimed:** Medium. Every trade that carries a builder code leaks 10% of its commission from the PLPs to the trader; the amount per trade is bounded, which fits the Code4rena Medium wording for a function of the protocol that can "leak value".
**Impact category:** Loss of yield to liquidity providers

## Summary
Without a builder code the whole commission (`sharesToBurn`) is burned from the trader, which raises the share price for PLPs. With a builder code the trader instead transfers `protocolSplit` (6,500) plus `builderSplit` (2,500) out of 10,000 parts of `sharesToBurn`, and the remaining 1,000 parts are neither burned nor transferred, so the trader keeps them and PLPs receive nothing.

## Vulnerability details
`contracts/CollateralTracker.sol:1557-1572` (mint path; `settleBurn` repeats it at `1635-1651`):

```solidity
uint256 sharesToBurn = Math.mulDivRoundingUp(commissionFee, _totalSupply, _totalAssets);
if (riskParameters.feeRecipient() == 0) {
    _burn(optionOwner, sharesToBurn);                         // 100% goes to PLPs
    emit CommissionPaid(optionOwner, address(0), commissionFee, 0);
} else {
    unchecked {
        _transferFrom(optionOwner, address(riskEngine()),
            (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS);   // 6,500 / 10,000
        _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())),
            (sharesToBurn * riskParameters.builderSplit()) / DECIMALS);    // 2,500 / 10,000
        // <- the remaining 1,000 / 10,000 of sharesToBurn is never burned or moved
```

The constants are `PROTOCOL_SPLIT = 6_500` and `BUILDER_SPLIT = 2_500` (`contracts/RiskEngine.sol:120,124`) against `DECIMALS = 10_000` in the tracker (`contracts/CollateralTracker.sol:108`). The README describes commission handling as "splitting fees between the protocol, builders (if a builder code is present), and PLPs", but in the builder branch the PLPs' part is never taken.

## Impact
PLPs of the tracker lose 10% of the commission on every mint (and burn) that carries a builder code, and the trader keeps it. In the test, the same 10 ether short on token0 costs the trader 10,000,000,000,000,000,000,000 shares without a code, all burned; with a code it costs 9,000,000,000,000,000,000,000 shares (6,500,000,000,000,000,000,000 to the RiskEngine plus 2,500,000,000,000,000,000,000 to the builder wallet) and 0 are burned. The difference, 1,000,000,000,000,000,000,000 shares, is 1,000,000,000,000,000 token0 wei taken from PLPs per mint: 10^22 - 9 x 10^21 = 10^21 shares, one tenth of the full commission.

Precondition: the builder wallet address must fit in 128 bits, because `RiskEngine.getRiskParameters` downcasts it with a checked `toUint128` (`contracts/RiskEngine.sol:871`). Today that means a code mined so that the top 32 address bits are zero (the test uses one); once that cast is fixed, every builder code hits this path. Any trader can pick such a code: `dispatch` takes `builderCode` from the caller, and no trusted role is involved.

## Proof of concept
The test uses the real `PoolManager`, `SemiFungiblePositionManager` (V4), `RiskEngine` with the README's constructor arguments (`10_000_000, 10_000_000, address(0), address(0)`) and a factory-deployed `PanopticPool` with its `CollateralTracker`s. The pool tokens are mock tokens: `ERC20S`, the contest repository's own test ERC20 (`test/foundry/testUtils/ERC20S.sol`), stands in for a standard ERC20 and is funded with its public `mint`; the tracker pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`). Liquidity goes through the repository's `V4RouterSimple` helper into the real `PoolManager`. The commission logic under test runs unmodified. The builder code is a CREATE2 salt mined offline against the README factory address `address(0)`; the test first checks the risk engine returns the expected wallet.

1. `lp` deposits 1,000 ether and `alice` 100 ether of each token.
2. `alice` mints a 10 ether short with `builderCode = 0`; the shares she pays and the supply burned are recorded.
3. State is reverted; `alice` mints the same short with the mined code; her payment, the RiskEngine's and builder's balances and the supply change are recorded.

```solidity
function test_builderCodeSkipsPlpCommissionShare() public {
    (RiskParameters rp, ) = pp.getRiskParameters(CODE);
    assertEq(address(uint160(rp.feeRecipient())), WALLET, "mined wallet matches risk engine");
    assertEq(uint256(rp.protocolSplit()) + rp.builderSplit(), 9_000, "splits sum to 90%");
    // ... mint with code 0, snapshot revert, mint with CODE ...
    assertEq(paidNoCode, burnedNoCode, "no-code: everything paid is burned");
    assertEq(paidCode, toProtocol + toBuilder, "code: paid == protocol + builder");
    assertEq(supplyBefore, ct0.totalSupply(), "code: nothing burned for PLPs");
    assertApproxEqRel(paidCode, (paidNoCode * 9) / 10, 0.001e18);
    uint256 plpShouldGet = paidNoCode - (paidNoCode * 6_500) / 10_000 - (paidNoCode * 2_500) / 10_000;
    uint256 plpLoss = (paidNoCode - paidCode) - (supplyBefore - ct0.totalSupply());
    assertEq(plpLoss, plpShouldGet, "PLPs lose exactly 10% of the commission shares; the trader keeps them");
    assertEq(plpLoss * 10, paidNoCode, "loss == 1/10 of the full commission");
}
```

Command:
```
forge test --match-path 'test/foundry/BuilderCommissionSplit.t.sol' --match-test 'test_builderCodeSkipsPlpCommissionShare' -vv
```

Output:
```
Ran 1 test for test/foundry/BuilderCommissionSplit.t.sol:BuilderCommissionSplit
[PASS] test_builderCodeSkipsPlpCommissionShare() (gas: 1250203)
Logs:
  shares paid, no builder code      10000000000000000000000
  shares burned (to PLPs), no code  10000000000000000000000
  shares paid, builder code         9000000000000000000000
    -> risk engine (protocol)       6500000000000000000000
    -> builder wallet               2500000000000000000000
    -> burned (PLPs)                0
  PLP loss per mint, shares         1000000000000000000000
  PLP loss per mint, token0 wei     1000000000000000

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 5.36ms (2.34ms CPU time)
```

## Recommended fix
Burn the remainder for PLPs in both `settleMint` and `settleBurn` (untested):

```diff
                 unchecked {
+                    uint256 toProtocol = (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS;
+                    uint256 toBuilder = (sharesToBurn * riskParameters.builderSplit()) / DECIMALS;
-                    _transferFrom(optionOwner, address(riskEngine()), (sharesToBurn * riskParameters.protocolSplit()) / DECIMALS);
-                    _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())), (sharesToBurn * riskParameters.builderSplit()) / DECIMALS);
+                    _transferFrom(optionOwner, address(riskEngine()), toProtocol);
+                    _transferFrom(optionOwner, address(uint160(riskParameters.feeRecipient())), toBuilder);
+                    _burn(optionOwner, sharesToBurn - toProtocol - toBuilder);
```

## References
- `contracts/CollateralTracker.sol:108`, `1557-1579`, `1635-1658`
- `contracts/RiskEngine.sol:120`, `124`, `871`
