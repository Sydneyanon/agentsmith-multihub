<!-- box: Title -->

# TWAMM decreaseSaleRate to zero drops the order's uncollected proceeds, so a cancelling seller receives nothing

<!-- box: Asset / component -->
**Asset / component:** `TWAMM` extension, `src/extensions/TWAMM.sol:224-267` (order update in `handleForwardData`), reached through `Orders.decreaseSaleRate` (`src/Orders.sol:77-104`) (code-423n4/2025-11-ekubo)

<!-- box: Severity claimed -->
**Severity claimed:** Medium. A seller who cancels through the normal `Orders` entry point loses what the order already bought; the loss is bounded by that order's uncollected proceeds and depends on the owner cancelling before collecting, a stated assumption rather than an attack.

<!-- box: Impact category -->
**Impact category:** Loss of unclaimed yield (TWAMM order proceeds)

<!-- box: Summary -->
## Summary
When an order's sale rate is decreased to zero, TWAMM computes the proceeds the order has bought but writes a reward snapshot of 0 and never pays or records that amount. `Orders.decreaseSaleRate` does not collect first, so a seller who cancels an order before collecting gets the unsold refund but none of the tokens the order already bought, and those tokens stay in TWAMM's saved balance.

<!-- box: Vulnerability details -->
## Vulnerability details
The order update computes `purchasedAmount` and then folds it into the new snapshot by dividing by `saleRateNext`. When `saleRateNext` is 0 the snapshot is forced to 0 instead, and `purchasedAmount` is not used anywhere else in this branch:

```solidity
// src/extensions/TWAMM.sol:224-239
                uint256 rewardRateInside = getRewardRateInside(poolId, orderKey.config);

                (uint32 lastUpdateTime, uint112 saleRate, uint112 amountSold) = order.parse();

                uint256 purchasedAmount = computeRewardAmount(rewardRateInside - rewardRateSnapshot, saleRate);   // <- computed

                uint256 saleRateNext = addSaleRateDelta(saleRate, saleRateDelta);

                uint256 rewardRateSnapshotAdjusted;
                int256 numOrdersChange;
                assembly ("memory-safe") {
                    rewardRateSnapshotAdjusted := mul(
                        sub(rewardRateInside, div(shl(128, purchasedAmount), saleRateNext)),
                        // if saleRateNext is zero, write 0 for the reward rate snapshot adjusted
                        iszero(iszero(saleRateNext))   // <- full cancel: snapshot 0, purchasedAmount dropped
                    )
```

The only other use of a purchased amount is the collect path, which computes it from the stored sale rate (`TWAMM.sol:361`): `computeRewardAmount(rewardRateInside - rewardRateSnapshot, order.saleRate())`. After a full cancel `order.saleRate()` is 0, so collection returns 0.

`Orders.decreaseSaleRate` (`Orders.sol:77-95`) only sends the sale-rate change; it does not collect proceeds first. The position manager does the opposite for liquidity: `Positions.withdraw` collects fees by default (`withFees = true`, `src/base/BasePositions.sol:141`).

<!-- box: Impact -->
## Impact
Any TWAMM seller who cancels an active order with `decreaseSaleRate(id, key, fullSaleRate)` before calling `collectProceeds` loses everything the order bought up to that moment. In the test, Bob sells `1e18` token0 over 65536 seconds and cancels after 32768 seconds, half the duration. The order has bought `494755096227367452` token1. After the cancel, `collectProceeds` returns `0`, Bob's token1 balance is unchanged, and the order reports 0 purchased. TWAMM's saved token1 balance is still `494755096227367453`, so the tokens are held by Core under TWAMM, not paid to anyone. The test shows no call that returns them to Bob.

The precondition is only the order of two calls by the owner. Nothing in the `Orders` interface comments for `decreaseSaleRate` (`src/interfaces/IOrders.sol:39-44`) says proceeds must be collected first.

<!-- box: Proof of concept -->
## Proof of concept
1. Bob opens an order selling `1e18` token0 from now until `start + 65536`.
2. `vm.warp` moves to `start + 32768`; the order has bought `494755096227367452` token1.
3. Bob calls `decreaseSaleRate` with the order's full sale rate and receives the token0 refund.
4. Bob calls `collectProceeds`: it returns 0 and his token1 balance does not change.
5. TWAMM's saved token1 balance still holds the purchased amount.

Mocks: `PlainERC20` is a minimal token written for the test; it stands in for the standard ERC20s the README supports (balances change only on `transfer`/`transferFrom`). `deployCodeTo` (forge-std, built on `vm.etch`) places the real TWAMM code at an address whose top byte encodes its call points, standing in for the mined address `Core.registerExtension` requires (`Core.sol:50-53`, `types/callPoints.sol:53-54`).

Save both files in `test/poc/twamm/`. `PoCBase.sol`:

```solidity
// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {TWAMM} from "../../../src/extensions/TWAMM.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {Orders} from "../../../src/Orders.sol";
import {Positions} from "../../../src/Positions.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolConfig, createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";

/// Plain ERC20 used only as a pool token (standard behaviour: balances change only on transfer/transferFrom).
contract PlainERC20 {
    string public name = "T";
    string public symbol = "T";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (allowance[f][msg.sender] != type(uint256).max) allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

/// Deploys the real in-scope contracts. The only cheatcode used for deployment is deployCodeTo, to place the TWAMM
/// extension at an address whose top byte encodes its call points (this is how any deployer must mine the address).
abstract contract PoCBase is Test {
    Core core;
    TWAMM twamm;
    Orders orders;
    Positions positions;
    PlainERC20 token0;
    PlainERC20 token1;
    PoolKey poolKey;

    address owner = makeAddr("owner");
    address lp = makeAddr("lp");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    uint64 constant FEE = uint64((uint256(1) << 64) / 100); // 1%

    function setUp() public virtual {
        vm.warp(1 << 20);
        core = new Core();
        // TWAMM call points: afterInitializePool(128) | beforeSwap(64) | beforeUpdatePosition(16) | beforeCollectFees(4)
        address twammAddr = address(uint160(0xD4) << 152 | uint160(0x1234));
        deployCodeTo("src/extensions/TWAMM.sol:TWAMM", abi.encode(core), twammAddr);
        twamm = TWAMM(twammAddr);
        orders = new Orders(core, ITWAMM(twammAddr), owner);
        positions = new Positions(core, owner, 0, 0);

        PlainERC20 a = new PlainERC20();
        PlainERC20 b = new PlainERC20();
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);

        poolKey = PoolKey(address(token0), address(token1), createFullRangePoolConfig(FEE, twammAddr));
        core.initializePool(poolKey, 0);

        address[3] memory users = [lp, alice, bob];
        for (uint256 i; i < 3; i++) {
            token0.mint(users[i], 1e30);
            token1.mint(users[i], 1e30);
            vm.startPrank(users[i]);
            token0.approve(address(positions), type(uint256).max);
            token1.approve(address(positions), type(uint256).max);
            token0.approve(address(orders), type(uint256).max);
            token1.approve(address(orders), type(uint256).max);
            vm.stopPrank();
        }

        vm.prank(lp);
        positions.mintAndDeposit(poolKey, MIN_TICK, MAX_TICK, 1e21, 1e21, 0);
    }

    function _orderKey(bool sellToken1, uint64 start, uint64 end) internal view returns (OrderKey memory) {
        return OrderKey(address(token0), address(token1), createOrderConfig(FEE, sellToken1, start, end));
    }
}
```

`TWAMMCancelProceeds.t.sol`:

```solidity
// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {PoCBase} from "./PoCBase.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {console} from "forge-std/console.sol";

contract TWAMMCancelProceedsTest is PoCBase {
    using CoreLib for *;

    // cancelling an order with decreaseSaleRate(full sale rate) wipes the proceeds it has already purchased.
    function test_fullCancelDropsUncollectedProceeds() public {
        uint64 start = uint64(block.timestamp);
        uint64 end = start + 65536; // valid: multiple of 65536 (step size for a 65536 s gap)
        OrderKey memory ok = _orderKey(false, 0, end); // sell token0 for token1, starts now

        vm.prank(bob);
        (uint256 id, uint112 saleRate) = orders.mintAndIncreaseSellAmount(ok, 1e18, type(uint112).max);

        vm.warp(start + 32768); // half way

        (,,, uint128 purchased) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        console.log("purchased (uncollected) token1 before cancel", purchased);
        assertGt(purchased, 1e17, "order bought a meaningful amount");

        uint256 bob1Before = token1.balanceOf(bob);
        uint256 bob0Before = token0.balanceOf(bob);

        // Bob cancels: decrease the whole sale rate. Refund of unsold token0 comes back...
        vm.prank(bob);
        uint112 refund = orders.decreaseSaleRate(id, ok, saleRate);
        assertGt(refund, 0);
        assertEq(token0.balanceOf(bob) - bob0Before, refund);

        // ...but the purchased token1 is gone: collecting now pays nothing
        vm.prank(bob);
        uint128 proceeds = orders.collectProceeds(id, ok);
        console.log("proceeds collectable after cancel", proceeds);
        assertEq(proceeds, 0, "proceeds wiped");
        assertEq(token1.balanceOf(bob), bob1Before, "bob got no token1");

        (,,, uint128 purchasedAfter) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        assertEq(purchasedAfter, 0);

        // The tokens are still held by Core under TWAMM's saved balance with no owner able to claim them.
        (, uint128 saved1) = ICore(payable(address(core))).savedBalances(address(twamm), address(token0), address(token1), bytes32(0));
        console.log("TWAMM saved token1 (stranded)", saved1);
        assertGe(saved1, purchased);
    }
}
```

Run from the repository root:

```
forge test --match-path 'test/poc/twamm/TWAMMCancelProceeds.t.sol' --match-test 'test_fullCancelDropsUncollectedProceeds' -vv
```

Output:

```
Ran 1 test for test/poc/twamm/TWAMMCancelProceeds.t.sol:TWAMMCancelProceedsTest
[PASS] test_fullCancelDropsUncollectedProceeds() (gas: 662269)
Logs:
  purchased (uncollected) token1 before cancel 494755096227367452
  proceeds collectable after cancel 0
  TWAMM saved token1 (stranded) 494755096227367453

Suite result: ok. 1 passed; 0 failed; 0 skipped; finished in 4.63ms (613.72µs CPU time)

Ran 1 test suite in 8.59ms (4.63ms CPU time): 1 tests passed, 0 failed, 0 skipped (1 total tests)
```

<!-- box: Recommended fix -->
## Recommended fix
Collect the proceeds to the same recipient before changing the sale rate, as `Positions.withdraw` does with fees. Untested. Integrations that call TWAMM through `Core.forward` directly keep the current behaviour and need the same order of calls.

```diff
@@ src/Orders.sol @@
     function decreaseSaleRate(uint256 id, OrderKey memory orderKey, uint112 saleRateDecrease, address recipient)
         public
         payable
         authorizedForNft(id)
         returns (uint112 refund)
     {
+        collectProceeds(id, orderKey, recipient);
         refund = uint112(
```

<!-- box: References -->
## References
- https://github.com/code-423n4/2025-11-ekubo/blob/main/src/extensions/TWAMM.sol#L224-L267
- https://github.com/code-423n4/2025-11-ekubo/blob/main/src/extensions/TWAMM.sol#L342-L379
- https://github.com/code-423n4/2025-11-ekubo/blob/main/src/Orders.sol#L77-L119
