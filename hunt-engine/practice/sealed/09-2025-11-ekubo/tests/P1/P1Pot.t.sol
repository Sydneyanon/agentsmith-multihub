// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 1: shared TWAMM pot items (C-S01, C-S02, C-S03) and A-S02, on reviewer C's setup (CBase, read-only import).

import {CBase} from "../C/CBase.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {IOrders} from "../../../src/interfaces/IOrders.sol";
import {IRevenueBuybacks} from "../../../src/interfaces/IRevenueBuybacks.sol";
import {RevenueBuybacks} from "../../../src/RevenueBuybacks.sol";
import {RevenueBuybacksLib} from "../../../src/libraries/RevenueBuybacksLib.sol";
import {BuybacksState} from "../../../src/types/buybacksState.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";

contract P1PotTest is CBase {
    using CoreLib for ICore;
    address victim = makeAddr("victim");
    address lp = makeAddr("lp");
    address attacker = makeAddr("attacker");
    address healer = makeAddr("healer");
    address rbOwner = makeAddr("rbOwner");

    function saved0() internal view returns (uint128 s0) {
        (s0,) = ICore(payable(address(core))).savedBalances(address(twamm), token0, token1, bytes32(0));
    }

    function _setup() internal returns (PoolKey memory pk, uint64 T) {
        pk = twammPoolKey();
        fund(lp, 1e30); fund(victim, 1e30); fund(attacker, 1e30); fund(healer, 1e30);
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        T = uint64(1 << 20);
    }

    // C-01 griefer sequence (same numbers as test_C01_crossUserProceedsBrick)
    function _grief(uint64 T) internal {
        uint64 end = T + 4096;
        uint112 amt = uint112(4 * 1e18 + 2);
        uint256 N = 20;
        uint256[] memory ids = new uint256[](N);
        uint112[] memory rates = new uint112[](N);
        OrderKey memory oka = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T, end)});
        for (uint256 i; i < N; i++) {
            vm.prank(attacker);
            (ids[i], rates[i]) = orders.mintAndIncreaseSellAmount(oka, amt, type(uint112).max);
        }
        vm.warp(T + 1024);
        for (uint256 i; i < N; i++) {
            vm.prank(attacker);
            try orders.decreaseSaleRate(ids[i], oka, rates[i]) {} catch {
                vm.prank(attacker);
                orders.decreaseSaleRate(ids[i], oka, rates[i] - 1);
            }
        }
    }

    function _rb() internal returns (RevenueBuybacks rb) {
        // BUY_TOKEN = token0, revenue token = token1 (same side as C-01's victim)
        rb = new RevenueBuybacks(rbOwner, IOrders(address(orders)), token0);
        vm.prank(rbOwner);
        rb.configure(token1, 65536, 1, FEE_30BPS);
        rb.approveMax(token1);
        MockERC20(token1).mint(address(rb), 1e18);
    }

    // C-S01: the protocol's buyback order is stranded by the same griefing sequence.
    function test_CS01_revenueBuybackProceedsBricked() public {
        (, uint64 T) = _setup();
        RevenueBuybacks rb = _rb();
        (uint64 endTime,) = rb.roll(token1);
        emit log_named_uint("buyback order end", endTime);

        _grief(T);

        OrderKey memory okRb = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, true, 0, endTime)});
        (,,, uint128 owed) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(rb.NFT_ID(), okRb);
        uint128 pot = saved0();
        emit log_named_uint("buyback owed token0", owed);
        emit log_named_uint("pot token0", pot);
        assertLt(pot, owed, "pot short of buyback proceeds");

        vm.expectRevert(bytes4(0x1293d6fa)); // SavedBalanceOverflow()
        rb.collect(token1, FEE_30BPS, endTime);
        assertGt(owed, 1e16);
    }

    // C-S02: the shortfall is a fixed number of wei; it persists after the victim's order ends and is healed by
    // any later token0 sale deposit that exceeds it.
    function test_CS02_deficitFixedAndHealedByInflow() public {
        (, uint64 T) = _setup();
        OrderKey memory okv = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, true, T, T + 65536)});
        vm.prank(victim);
        (uint256 idv,) = orders.mintAndIncreaseSellAmount(okv, uint112(1e18), type(uint112).max);
        _grief(T);

        vm.warp(T + 65536 + 1); // victim's order fully elapsed
        (,,, uint128 owed) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idv, okv);
        uint128 pot = saved0();
        emit log_named_uint("deficit after order end (wei)", owed - pot);
        assertLt(pot, owed);
        vm.prank(victim);
        vm.expectRevert(bytes4(0x1293d6fa));
        orders.collectProceeds(idv, okv);

        // an unrelated token0 seller deposits; the pot is now large enough and the victim can collect
        uint64 now_ = uint64(block.timestamp);
        uint64 hEnd = ((now_ / 4096) + 2) * 4096;
        OrderKey memory okh = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, 0, hEnd)});
        vm.prank(healer);
        orders.mintAndIncreaseSellAmount(okh, uint112(1e15), type(uint112).max);
        vm.prank(victim);
        uint128 got = orders.collectProceeds(idv, okv);
        assertEq(got, owed, "healed by fresh token0 inflow");
    }

    // C-S03: with no griefer, floored reward rates leave a positive pot surplus after every order is collected.
    function test_CS03_flooredRewardsLeavePotSurplus() public {
        (, uint64 T) = _setup();
        OrderKey memory okv = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, true, T, T + 65536)});
        vm.prank(victim);
        (uint256 idv,) = orders.mintAndIncreaseSellAmount(okv, uint112(1e18 + 12345), type(uint112).max);
        vm.prank(healer);
        (uint256 idh,) = orders.mintAndIncreaseSellAmount(okv, uint112(7e17 + 333), type(uint112).max);
        for (uint256 i = 1; i <= 16; i++) {
            vm.warp(T + i * 4099);
            orders.executeVirtualOrdersAndGetCurrentOrderInfo(idv, okv);
        }
        vm.warp(T + 65536 + 1);
        vm.prank(victim);
        orders.collectProceeds(idv, okv);
        vm.prank(healer);
        orders.collectProceeds(idh, okv);
        uint128 surplus = saved0();
        emit log_named_uint("token0 left in pot after all proceeds collected (wei)", surplus);
        assertGt(surplus, 0);
    }

    // A-S02: RevenueBuybacksLib.state natspec is copied from OracleLib; the function itself returns the buyback state.
    function test_AS02_revenueBuybacksLibStateIsCorrect() public {
        RevenueBuybacks rb = _rb();
        BuybacksState s = RevenueBuybacksLib.state(IRevenueBuybacks(address(rb)), token1);
        assertEq(s.targetOrderDuration(), 65536);
        assertEq(s.minOrderDuration(), 1);
        assertEq(s.fee(), FEE_30BPS);
    }
}
