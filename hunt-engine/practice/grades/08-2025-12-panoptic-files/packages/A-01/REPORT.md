# `RiskEngine.getRiskParameters` casts the 160-bit builder wallet to `uint128`, so every `dispatch` with a builder code reverts

**Asset / component:** `RiskEngine.sol` (`getRiskParameters`, `_computeBuilderWallet`), reached from `PanopticPool.dispatch`
**Severity claimed:** Medium. No funds are at risk; the builder commission split that the README lists as a protocol feature cannot be used at all, which fits the Code4rena Medium wording "the function of the protocol or its availability could be impacted".
**Impact category:** Broken function / denial of service of a documented feature

## Summary
`getRiskParameters` turns the builder wallet address into a `uint128` with the checked `Math.toUint128`, which reverts whenever the address does not fit in 128 bits. A CREATE2 address is 160 bits of a hash, so for practically every builder code the cast reverts, and `PanopticPool.dispatch` reverts with `CastingError` whenever a caller passes a non-zero `builderCode`.

## Vulnerability details
The wallet is the low 160 bits of a CREATE2 hash (`contracts/RiskEngine.sol:253-263`):

```solidity
function _computeBuilderWallet(uint256 builderCode) internal view returns (address wallet) {
    if (builderCode == 0) return address(0);
    bytes32 salt = bytes32(builderCode);
    bytes32 h = keccak256(
        abi.encodePacked(bytes1(0xff), BUILDER_FACTORY, salt, BUILDER_INIT_CODE_HASH)
    );
    wallet = address(uint160(uint256(h)));
}
```

`getRiskParameters` then downcasts it (`contracts/RiskEngine.sol:869-871`):

```solidity
uint8 safeMode = isSafeMode(currentTick, oraclePack);

uint128 feeRecipient = uint256(uint160(_computeBuilderWallet(builderCode))).toUint128(); // <- reverts if any of the top 32 address bits is set
```

and the cast is checked (`contracts/libraries/Math.sol:440-441`):

```solidity
function toUint128(uint256 toDowncast) internal pure returns (uint128 downcastedInt) {
    if ((downcastedInt = uint128(toDowncast)) != toDowncast) revert Errors.CastingError();
```

The packed `RiskParameters` word only has room for 128 bits of recipient (`contracts/types/RiskParameters.sol:23`: `feeRecipient 128bits`). The cast succeeds only when the top 160 - 128 = 32 bits of the hash-derived address are all zero. `dispatch` runs this on every call with the caller's code (`contracts/PanopticPool.sol:593`: `(riskParameters, startTick) = getRiskParameters(builderCode);`), so the revert happens before any position logic. The cast does not depend on which factory address the engine was built with.

## Impact
- Any user or integrator (front end, vault, router) that passes a non-zero `builderCode` to `dispatch` gets a revert. The test shows this for all 20 codes from 1 to 20.
- Builders never receive the `BUILDER_SPLIT` share of commission that `CollateralTracker` pays to `address(uint160(riskParameters.feeRecipient()))` (`contracts/CollateralTracker.sol:1568-1571` and `1647-1650`), because no call that would set a non-zero recipient can complete.
- The public view `PanopticPool.getRiskParameters(builderCode)` also reverts for a non-zero code; the test checks code 7.
- No funds are lost: the caller's transaction fails, and calls with `builderCode = 0` are not affected.

## Proof of concept
The test builds a real Uniswap V4 `PoolManager`, the real `SemiFungiblePositionManager` (V4), a `RiskEngine` with the README's constructor arguments (`10_000_000, 10_000_000, address(0), address(0)`), and a `PanopticPool` with its two `CollateralTracker`s deployed by the real `PanopticFactoryV4`. The two pool tokens are mock tokens: `ERC20S`, the contest repository's own test ERC20 (`test/foundry/testUtils/ERC20S.sol`), stands in for a standard ERC20 and is funded with its public `mint`; the vault pulls it with `SafeTransferLib.safeTransferFrom` (`contracts/CollateralTracker.sol:569`), the same call a real token would see. Liquidity is added through `V4RouterSimple`, also the repository's own test helper, which calls the real `PoolManager`. Neither helper is on the path that reverts: the revert is inside `RiskEngine`.

Steps the test takes:
1. `lp` deposits 1,000 ether and `alice` deposits 100 ether of each token.
2. For each `code` from 1 to 20, `alice` calls `dispatch` to mint one short leg of size 1 ether, and the call reverts with `CastingError`.
3. `getRiskParameters(7)` on the pool reverts with `CastingError`.

```solidity
function test_dispatchRevertsForEveryBuilderCode() public {
    TokenId id = _leg(_newId(), 0, 0, 0, 100, 2, 0);

    for (uint256 code = 1; code <= 20; ++code) {
        TokenId[] memory list = _one(id);
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = 1 ether;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(90_000)];
        vm.prank(alice);
        vm.expectRevert(Errors.CastingError.selector);
        pp.dispatch(list, list, sizes, lim, false, code);
    }
    vm.expectRevert(Errors.CastingError.selector);
    pp.getRiskParameters(7);
}
```

The same file has a smoke test that mints and burns the same leg through `dispatch` with `builderCode = 0`; it was not part of the replay below.

Command:
```
forge test --match-path 'test/foundry/BuilderCodeDispatch.t.sol' --match-test 'test_dispatchRevertsForEveryBuilderCode' -vv
```

Output (the test logs nothing beyond the pass line; the impact is carried by the `expectRevert` checks):
```
Ran 1 test for test/foundry/BuilderCodeDispatch.t.sol:BuilderCodeDispatch
[PASS] test_dispatchRevertsForEveryBuilderCode() (gas: 1032052)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 8.10ms (1.15ms CPU time)

Ran 1 test suite in 10.83ms (8.10ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```

## Recommended fix
The address does not fit in the 128-bit slot, so pack the builder code instead (it is a `uint48` in `BuilderFactory.deployBuilder`, `contracts/RiskEngine.sol:2371-2373`) and resolve the wallet where the commission is paid. Untested sketch:

```diff
--- a/contracts/RiskEngine.sol
+++ b/contracts/RiskEngine.sol
@@ getRiskParameters
-        uint128 feeRecipient = uint256(uint160(_computeBuilderWallet(builderCode))).toUint128();
+        // store the code; the wallet is recomputed when the commission is paid
+        uint128 feeRecipient = builderCode.toUint128();
--- a/contracts/interfaces/IRiskEngine.sol
+++ b/contracts/interfaces/IRiskEngine.sol
-    function getFeeRecipient(uint256 builderCode) external pure returns (uint128 feeRecipient);
+    function getFeeRecipient(uint256 builderCode) external view returns (address feeRecipient);
--- a/contracts/CollateralTracker.sol
+++ b/contracts/CollateralTracker.sol
@@ (lines 1570, 1575, 1649, 1654)
-                        address(uint160(riskParameters.feeRecipient())),
+                        riskEngine().getFeeRecipient(riskParameters.feeRecipient()),
```

## References
- `contracts/RiskEngine.sol:253-263`, `869-884`, `2371-2373`
- `contracts/libraries/Math.sol:440-441`
- `contracts/types/RiskParameters.sol:23`, `166-173`
- `contracts/PanopticPool.sol:593`, `1808-1812`
- `contracts/CollateralTracker.sol:1558-1578`, `1637-1656`
