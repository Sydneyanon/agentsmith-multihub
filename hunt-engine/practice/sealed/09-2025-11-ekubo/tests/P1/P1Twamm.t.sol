// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 1: TWAMM / Orders seen items on reviewer A's real-contract setup (ABase, read-only import).

import {ABase} from "../A/ABase.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {OrderConfig, createOrderConfig} from "../../../src/types/orderConfig.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {TWAMMLib} from "../../../src/libraries/TWAMMLib.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";

contract P1TwammTest is ABase {
    using CoreLib for *;
    using TWAMMLib for *;

    function _saved() internal view returns (uint128 s0, uint128 s1) {
        (s0, s1) = ICore(payable(address(core))).savedBalances(address(twamm), address(token0), address(token1), bytes32(0));
    }

    // A-S05: two OrderKeys that differ only in ignored config bits are distinct orders for the same economic order.
    function test_AS05_nonCanonicalOrderConfigAccepted() public {
        uint64 end = uint64(block.timestamp) + 65536;
        OrderKey memory ka = _orderKey(true, 0, end);
        OrderConfig cb = OrderConfig.wrap(OrderConfig.unwrap(ka.config) | bytes32(uint256(0x02) << 184) | bytes32(uint256(1) << 140));
        OrderKey memory kb = OrderKey(address(token0), address(token1), cb);
        assertTrue(cb.isToken1() && cb.fee() == FEE && cb.endTime() == end);

        vm.startPrank(alice);
        (uint256 idA, uint112 rA) = orders.mintAndIncreaseSellAmount(ka, 1e18, type(uint112).max);
        (uint256 idB, uint112 rB) = orders.mintAndIncreaseSellAmount(kb, 1e18, type(uint112).max);
        vm.stopPrank();
        assertEq(rA, rB);
        assertTrue(keccak256(abi.encode(ka)) != keccak256(abi.encode(kb)), "different order ids");

        vm.warp(block.timestamp + 1024);
        (,,, uint128 pA) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idA, ka);
        (,,, uint128 pB) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idB, kb);
        assertEq(pA, pB, "both keys execute as the same economic order");
        emit log_named_uint("proceeds each", pA);
    }

    // A-S06: adding to an order rebases unclaimed proceeds with a floor -> purchased amount drops by 1 wei.
    function test_AS06_rebaseOnIncreaseLosesOneWei() public {
        uint64 end = uint64(block.timestamp) + 65536;
        OrderKey memory ok = _orderKey(false, 0, end);
        vm.prank(bob);
        (uint256 id,) = orders.mintAndIncreaseSellAmount(ok, 1e18, type(uint112).max);
        vm.warp(block.timestamp + 32768);
        (,,, uint128 before) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        assertGt(before, 0);
        vm.prank(bob);
        orders.increaseSellAmount(id, ok, 3e17 + 7, type(uint112).max);
        (,,, uint128 afterInc) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        emit log_named_uint("purchased before increase", before);
        emit log_named_uint("purchased after increase ", afterInc);
        assertEq(afterInc, before - 1, "1 wei of proceeds lost by the rebase");
    }

    // B-S04: fees from a TWAMM order decrease on a pool with zero liquidity are accumulated to nobody.
    function test_BS04_feesOnZeroLiquidityPoolBurned() public {
        PoolKey memory pk2 = PoolKey(address(token0), address(token1), createFullRangePoolConfig(FEE, address(twamm)));
        // ABase's pool already uses FEE; use a second fee tier with no liquidity
        uint64 fee2 = uint64((uint256(1) << 64) / 50); // 2%
        pk2.config = createFullRangePoolConfig(fee2, address(twamm));
        core.initializePool(pk2, 0);

        uint64 start = uint64(block.timestamp) + 256;
        OrderKey memory ok = OrderKey(address(token0), address(token1), createOrderConfig(fee2, false, start, start + 256));
        uint256 a0 = token0.balanceOf(alice);
        vm.startPrank(alice);
        (uint256 id, uint112 rate) = orders.mintAndIncreaseSellAmount(ok, 1e18, type(uint112).max);
        uint112 refund = orders.decreaseSaleRate(id, ok, rate);
        vm.stopPrank();
        uint256 paidFee = a0 - token0.balanceOf(alice);
        emit log_named_uint("fee paid by alice on cancel", paidFee);
        assertGt(paidFee, 1e16);
        assertEq(ICore(payable(address(core))).poolState(pk2.toPoolId()).liquidity(), 0);

        // an LP who adds liquidity later receives none of it
        vm.prank(lp);
        (uint256 pid,,,) = positions.mintAndDeposit(pk2, MIN_TICK, MAX_TICK, 1e18, 1e18, 0);
        (,,, uint128 f0, uint128 f1) = positions.getPositionFeesAndLiquidity(pid, pk2, MIN_TICK, MAX_TICK);
        assertEq(f0, 0);
        assertEq(f1, 0);
        refund;
    }

    // B-S08: the uint112 cast in increaseSellAmount cannot truncate: computeSaleRate reverts first.
    function test_BS08_saleRateTruncationNotReachable() public {
        uint64 end = uint64(block.timestamp) + 256;
        OrderKey memory ok = _orderKey(false, 0, end);
        token0.mint(alice, 1 << 101);
        vm.prank(alice);
        vm.expectRevert(bytes4(0x83c87460)); // SaleRateOverflow()
        orders.mintAndIncreaseSellAmount(ok, uint112(1 << 100), type(uint112).max);
    }
}
