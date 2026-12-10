// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {FBase} from "./FBase.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {createConcentratedPoolConfig} from "../../../src/types/poolConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {IFlashAccountant} from "../../../src/interfaces/IFlashAccountant.sol";
import {console2} from "forge-std/console2.sol";

contract FSeenTest is FBase {
    using CoreLib for ICore;

    address u1 = makeAddr("u1");
    address u2 = makeAddr("u2");
    address lp = makeAddr("lp");

    function _twammPoolWithLiquidity() internal returns (PoolKey memory pk) {
        pk = twammPoolKey();
        fund(lp, 1e30);
        fund(u1, 1e30);
        fund(u2, 1e30);
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
    }

    // F-04: per-order ceil rounding of payments/refunds vs floor rounding of the aggregate executed amount
    // leaves TWAMM's saved balance 1 wei short; the LAST order to cancel reverts.
    function test_F04_lastCancelRevertsOnRoundingShortfall() public {
        PoolKey memory pk = _twammPoolWithLiquidity();
        uint64 T = uint64(1 << 20);
        OrderKey memory ok =
            OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T, T + 4096)});

        // amount = 4k+2 -> saleRate = amount * 2**20; sold after 1024 s = k + 0.5 per order
        uint112 amount = uint112(4 * 1e18 + 2);
        vm.prank(u1);
        (uint256 id1, uint112 r1) = orders.mintAndIncreaseSellAmount(ok, amount, type(uint112).max);
        vm.prank(u2);
        (uint256 id2, uint112 r2) = orders.mintAndIncreaseSellAmount(ok, amount, type(uint112).max);

        vm.warp(T + 1024);

        vm.prank(u1);
        orders.decreaseSaleRate(id1, ok, r1);

        (uint128 saved0,) = ICore(payable(address(core))).savedBalances(address(twamm), token0, token1, bytes32(0));
        console2.log("TWAMM saved token0 before last cancel:", saved0);

        // the last order cannot be fully cancelled
        vm.prank(u2);
        vm.expectRevert(bytes4(0x1293d6fa)); // SavedBalanceOverflow()
        orders.decreaseSaleRate(id2, ok, r2);

        // workaround: leave 1 unit of sale rate running
        vm.prank(u2);
        orders.decreaseSaleRate(id2, ok, r2 - 1);
    }

    // seen: TWAMM amountSold grows before the order has started when the order is modified pre-start
    function test_seen_amountSoldBeforeStart() public {
        _twammPoolWithLiquidity();
        uint64 T = uint64(1 << 20);
        OrderKey memory ok = OrderKey({
            token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T + 4096, T + 8192)
        });
        vm.prank(u1);
        (uint256 id,) = orders.mintAndIncreaseSellAmount(ok, 1e18, type(uint112).max);
        vm.warp(T + 1000);
        vm.prank(u1);
        orders.increaseSellAmount(id, ok, 1e18, type(uint112).max);
        (, uint256 amountSold,,) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        console2.log("amountSold reported before start:", amountSold);
        assertGt(amountSold, 0);
    }

    // seen: MEVCapture.handleForwardData accepts a pool key of a pool that does not use MEVCapture;
    // the extra fee is charged to the swapper and saved under MEVCapture where accumulateAsFees can never
    // release it (accumulateAsFees requires the locker to be the pool's extension).
    function test_seen_mevForwardForeignPoolFeeStuck() public {
        fund(u1, 1e30);
        fund(lp, 1e30);
        PoolKey memory pk =
            PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))});
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, -100000, 100000, 1e24, 1e24, 0);
        // go through Core.forward(MEVCapture) with a foreign pool key, as any locker can
        ForwardSwapper fs = new ForwardSwapper(core, address(mev));
        MockLike(token0).mint(address(fs), 1e22);
        fs.go(pk, 1e21);
        (, uint128 s1) = ICore(payable(address(core))).savedBalances(address(mev), token0, token1, PoolId.unwrap(pk.toPoolId()));
        console2.log("extra fee stuck under MEVCapture:", s1);
        assertGt(s1, 0);
        vm.warp((1 << 20) + 100);
        vm.expectRevert();
        mev.accumulatePoolFees(pk);
    }
}

interface MockLike {
    function mint(address, uint256) external;
    function transfer(address, uint256) external returns (bool);
}

import {Core} from "../../../src/Core.sol";
import {BaseLocker} from "../../../src/base/BaseLocker.sol";
import {FlashAccountantLib} from "../../../src/libraries/FlashAccountantLib.sol";
import {SwapParameters, createSwapParameters} from "../../../src/types/swapParameters.sol";
import {PoolBalanceUpdate} from "../../../src/types/poolBalanceUpdate.sol";
import {PoolState} from "../../../src/types/poolState.sol";
import {MIN_SQRT_RATIO} from "../../../src/types/sqrtRatio.sol";

contract ForwardSwapper is BaseLocker {
    using FlashAccountantLib for *;

    address immutable MEV;

    constructor(Core c, address mev) BaseLocker(IFlashAccountant(payable(address(c)))) {
        MEV = mev;
    }

    function go(PoolKey memory pk, int128 amount) external {
        lock(abi.encode(pk, amount));
    }

    function handleLockData(uint256, bytes memory data) internal override returns (bytes memory) {
        (PoolKey memory pk, int128 amount) = abi.decode(data, (PoolKey, int128));
        SwapParameters p = createSwapParameters(MIN_SQRT_RATIO, amount, false, 0);
        (PoolBalanceUpdate bu,) = abi.decode(ACCOUNTANT.forward(MEV, abi.encode(pk, p)), (PoolBalanceUpdate, PoolState));
        ACCOUNTANT.pay(pk.token0, uint128(bu.delta0()));
        if (bu.delta1() < 0) ACCOUNTANT.withdraw(pk.token1, address(this), uint128(-bu.delta1()));
        return "";
    }
}
