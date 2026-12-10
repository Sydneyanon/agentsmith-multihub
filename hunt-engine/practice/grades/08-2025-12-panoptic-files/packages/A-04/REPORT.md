# `BuilderWallet.init` has no caller check or one-time guard, so anyone can take builder fees

**Asset / component:** `BuilderWallet` in `contracts/RiskEngine.sol` (`init`, `sweep`), deployed by `BuilderFactory.deployBuilder`
**Severity claimed:** Medium. Any account can take every token a builder wallet holds; the amount at risk is the builder's accumulated commission, and today commission only reaches a wallet under the condition stated in Impact. This fits the Code4rena Medium wording: assets at risk "with a hypothetical attack path with stated assumptions".
**Impact category:** Theft of unclaimed fees

## Summary
`BuilderWallet.init` sets `builderAdmin` for whoever calls it, at any time and any number of times. `sweep` trusts `builderAdmin`, so an attacker calls `init(attacker)` and then `sweep(token, attacker)` for each token the wallet holds, and the real builder can no longer sweep.

## Vulnerability details
`contracts/RiskEngine.sol:2307-2325`:

```solidity
contract BuilderWallet {
    address public immutable FACTORY;
    address public builderAdmin;

    constructor(address factory) {
        FACTORY = factory;
    }

    function init(address _builderAdmin) external {
        builderAdmin = _builderAdmin;          // <- no msg.sender == FACTORY check, no "already set" check
    }

    function sweep(address token, address to) external {
        if (msg.sender != builderAdmin) revert Errors.NotBuilder();
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal == 0) return;
        bool ok = IERC20(token).transfer(to, bal);
```

The factory calls `init` right after CREATE2 (`contracts/RiskEngine.sol:2385`, `BuilderWallet(wallet).init(builderAdmin);`), and the contract stores `FACTORY` but never uses it to restrict `init`. The factory itself is `onlyOwner`, and the README names the Guardian as "The owner of BuilderFactory and can deploy new builderWallets"; `init` on the deployed wallet has no such restriction.

## Impact
The builder whose wallet holds commission loses all of it to any caller. `CollateralTracker` pays the builder's share of commission as tracker shares to the wallet address (`contracts/CollateralTracker.sol:1568-1571`), and the wallet can also hold any ERC20. In the test the wallet holds 5 ether of token0 tracker shares and 3 ether of token1; the attacker, who has no role, ends with exactly those balances, the wallet's tracker-share balance is 0, and the builder's own `sweep` reverts.

Condition: the wallet must hold tokens. Commission reaches a wallet only when `dispatch` runs with that builder code, and `RiskEngine.getRiskParameters` downcasts the wallet address with a checked `toUint128` (`contracts/RiskEngine.sol:871`), so today that works only for wallets whose address fits in 128 bits; once that cast is fixed, every deployed builder wallet is exposed. Tokens sent to a wallet directly are exposed now. The builder can call `init` back, but the attacker can front-run it, and anything swept is already gone.

## Proof of concept
The test deploys the real `BuilderFactory` with an owner, deploys a wallet for code 42, and confirms the wallet address matches `predictBuilderWallet(42)` and `builderAdmin` is the builder. The rest of the stack is real (`PoolManager`, `SemiFungiblePositionManager` V4, `RiskEngine`, factory-deployed `PanopticPool` and `CollateralTracker`s). The pool tokens are mock tokens: `ERC20S`, the contest repository's own test ERC20 (`test/foundry/testUtils/ERC20S.sol`), stands in for a standard ERC20 and is funded with its public `mint`. The wallet is funded by a plain transfer of 5 ether of tracker shares from an LP and a `mint` of 3 ether token1, standing in for commission paid by `CollateralTracker` (`contracts/CollateralTracker.sol:1568-1571`, a `_transferFrom` of shares to the wallet); `sweep` behaves the same however the balance arrived.

1. The factory owner deploys the wallet for code 42 with `builderAdmin = builder`.
2. The wallet receives 5 ether of token0 tracker shares and 3 ether of token1.
3. `attacker` calls `init(attacker)`, `sweep(ct0, attacker)` and `sweep(token1, attacker)`.
4. The builder's `sweep` reverts.

```solidity
vm.startPrank(attacker);
wallet.init(attacker);
wallet.sweep(address(ct0), attacker);
wallet.sweep(t1, attacker);
vm.stopPrank();

assertEq(wallet.builderAdmin(), attacker);
assertEq(ct0.balanceOf(attacker), shares, "attacker took the builder's commission shares");
assertEq(ERC20S(t1).balanceOf(attacker), 3 ether);
assertEq(ct0.balanceOf(address(wallet)), 0);

vm.prank(builder);
vm.expectRevert();
wallet.sweep(address(ct0), builder);
```

Command:
```
forge test --match-path 'test/foundry/BuilderWalletTakeover.t.sol' --match-test 'test_anyoneCanReinitBuilderWalletAndSweep' -vv
```

Output (the test logs nothing beyond the pass line; the impact is in the assertions above):
```
Ran 1 test for test/foundry/BuilderWalletTakeover.t.sol:BuilderWalletTakeover
[PASS] test_anyoneCanReinitBuilderWalletAndSweep() (gas: 1353771)
Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 3.46ms (311.96µs CPU time)
```

## Recommended fix
Untested:

```diff
     function init(address _builderAdmin) external {
+        if (msg.sender != FACTORY || builderAdmin != address(0)) revert Errors.NotBuilder();
         builderAdmin = _builderAdmin;
     }
```

## References
- `contracts/RiskEngine.sol:2307-2325`, `2371-2385`, `871`
- `contracts/CollateralTracker.sol:1568-1571`
