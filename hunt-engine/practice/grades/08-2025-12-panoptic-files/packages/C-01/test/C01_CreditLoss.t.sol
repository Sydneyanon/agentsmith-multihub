// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseC.sol";
import {Errors} from "@libraries/Errors.sol";

/// Chain F-36 + (price gap -> protocol-loss liquidation) : the last long closer pays the credited shares' share of protocol loss.
contract C01_CreditLoss is BaseC {
    address eve = address(0xE5E);
    address dave = address(0xDA5E);
    TokenId tShortB; // bob: short token0 leg far above price (stays OTM)
    TokenId tLong;   // carol / eve: long of the same chunk
    TokenId tAlice;  // alice: thinly collateralised short token0 leg just above price

    function setUp() public {
        _deploy();
        _fund(plp, 1e23);
        _fund(bob, 1e23);
        _fund(carol, 1e22);
        _fund(eve, 1e22);
        _fund(dave, 1e23);
        tShortB = _leg(_base(), 0, 0, 0, 10000, 10);
        tLong = _leg(_base(), 0, 1, 0, 10000, 10);
        tAlice = _leg(_base(), 0, 0, 0, 100, 10);
    }

    function _depositOnly0(address u, uint256 amt) internal {
        token0.mint(u, amt);
        vm.startPrank(u);
        token0.approve(address(ct0), type(uint256).max);
        ct0.deposit(amt, u);
        vm.stopPrank();
    }

    function _price(CollateralTracker ct) internal view returns (uint256) {
        return ct.convertToAssets(1e18);
    }

    function _crashAndCatchUp(int256 amountIn) internal {
        _swap(false, -amountIn); // price of token0 jumps up (tick rises a lot in one swap)
        for (uint256 i; i < 160; ++i) {
            vm.warp(block.timestamp + 65);
            pp.pokeOracle();
        }
    }

    /// thin == true: alice posts 3.5e21 token0 for a 1e22 short (protocol loss after the gap);
    /// thin == false (control): alice posts 2e22 token0, same position, same swap path, stays solvent
    function _openAll(bool thin) internal {
        _mint(bob, _list1(tShortB), tShortB, 4e21, 0);
        _mint(carol, _list1(tLong), tLong, 1e21, 0);
        _mint(eve, _list1(tLong), tLong, 1e21, 0);
        _depositOnly0(alice, thin ? 3.5e21 : 2e22);
        _mint(alice, _list1(tAlice), tAlice, 1e22, 0);
    }

    function _liquidateAlice() internal {
        token0.mint(dave, 1e23);
        token1.mint(dave, 1e23);
        vm.startPrank(dave);
        token0.approve(address(ct0), type(uint256).max);
        token1.approve(address(ct1), type(uint256).max);
        vm.stopPrank();
        vm.prank(dave);
        pp.dispatchFrom(new TokenId[](0), alice, _list1(tAlice), new TokenId[](0), LeftRightUnsigned.wrap(0));
    }

    function _closeCost(address u) internal returns (int256 cost) {
        uint256 before = ct0.convertToAssets(ct0.balanceOf(u));
        _burn(u, new TokenId[](0), tLong);
        uint256 afterV = ct0.convertToAssets(ct0.balanceOf(u));
        cost = int256(before) - int256(afterV);
    }

    function _poolData0() internal view returns (uint256 dep, uint256 amm, uint256 credited) {
        (dep, amm, credited, ) = ct0.getPoolData();
    }

    /// C-01: after a protocol-loss liquidation lowers the ct0 share price, two IDENTICAL longs are closed in the same block:
    /// the first closer pays nothing, the last closer pays the whole credited-share shortfall (~2.8e19 token0, not "a few wei").
    function test_C01_lastLongCloserPaysAllLongsShareOfProtocolLoss() public {
        _openAll(true);
        uint256 p0 = _price(ct0);
        _crashAndCatchUp(6.5e23);
        assertEq(pp.getCurrentTick(), 9889);
        _liquidateAlice();
        uint256 p1 = _price(ct0);
        emit log_named_uint("ct0 share price before (assets per 1e18 shares)", p0);
        emit log_named_uint("ct0 share price after protocol-loss liquidation", p1);
        assertLt(p1, p0, "protocol loss lowered ct0 share price");
        (, , uint256 credited) = _poolData0();
        emit log_named_uint("s_creditedShares before closes", credited);
        int256 ce = _closeCost(eve);
        (, , uint256 creditedMid) = _poolData0();
        emit log_named_uint("s_creditedShares after eve (first) close", creditedMid);
        // what carol's close should remove from s_creditedShares vs what is left for her: the gap is charged to her
        uint256 expectedHaircut = ct0.convertToAssets(ct0.convertToShares(1e21) - creditedMid);
        int256 cc = _closeCost(carol);
        emit log_named_int("eve   close cost, token0 wei (first closer)", ce);
        emit log_named_int("carol close cost, token0 wei (last closer) ", cc);
        assertGt(credited / 2 - creditedMid, 1e25, "first closer removed more credited shares than she added");
        assertEq(ct1.balanceOf(eve), ct1.balanceOf(carol), "no token1 leg in play");
        assertLt(ce, 1e15, "first closer pays ~nothing");
        assertGt(cc, 2e19, "last closer pays > 20 token0 for an identical position");
        // harm in numbers: carol pays (cost_last - cost_first) more than eve for the identical position;
        // that extra is the credited-share shortfall left after eve's close (a few wei of rounding allowed)
        emit log_named_uint("expected haircut from credited-share shortfall (token0 wei)", expectedHaircut);
        emit log_named_uint("carol extra cost per 1e18 of her 1e21 long notional", uint256(cc - ce) * 1e18 / 1e21);
        assertEq(ce, 0, "first closer pays exactly 0");
        assertApproxEqAbs(uint256(cc - ce), expectedHaircut, 1e3, "last closer pays the whole credited-share shortfall");
        assertEq(cc - ce, 27838361898656950576, "carol loses 27.838 token0 vs eve (2.78% of her long notional)");
    }

    /// control: same price gap and oracle catch-up but no thin seller -> no protocol loss: both identical closes cost ~0
    function test_C01_control_noProtocolLoss() public {
        _openAll(false);
        _crashAndCatchUp(6.5e23);
        assertEq(pp.getCurrentTick(), 9889);
        int256 ce = _closeCost(eve);
        int256 cc = _closeCost(carol);
        emit log_named_int("control eve close cost", ce);
        emit log_named_int("control carol close cost", cc);
        assertLt(cc, 1e15);
        assertLt(ce, 1e15);
    }

    /// order decides who pays: carol closes first and eve (last) pays
    function test_C01_orderDecidesWhoPays() public {
        _openAll(true);
        _crashAndCatchUp(6.5e23);
        _liquidateAlice();
        int256 cc = _closeCost(carol);
        int256 ce = _closeCost(eve);
        emit log_named_int("carol (first) cost", cc);
        emit log_named_int("eve (last) cost", ce);
        assertLt(cc, 1e15);
        assertGt(ce, 2e19);
    }

    /// a small last long holder cannot close at all: the shortfall from a large early long exceeds her whole collateral
    function test_C01_smallLastLongCannotClose() public {
        address frank = address(0xF4A);
        _depositOnly0(frank, 1.5e20);
        _mint(bob, _list1(tShortB), tShortB, 2.5e22, 0);
        _mint(eve, _list1(tLong), tLong, 2e22, 0);
        _mint(frank, _list1(tLong), tLong, 1e21, 0);
        _depositOnly0(alice, 3.5e21);
        _mint(alice, _list1(tAlice), tAlice, 1e22, 0);
        _crashAndCatchUp(6.5e23);
        _liquidateAlice();
        _burn(eve, new TokenId[](0), tLong);
        uint256 frankAssets = ct0.convertToAssets(ct0.balanceOf(frank));
        emit log_named_uint("frank collateral (token0 wei)", frankAssets);
        TokenId[] memory one = _list1(tLong);
        uint128[] memory sizes = new uint128[](1);
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(0)];
        (, , uint256 credLeft) = _poolData0();
        uint256 deficitShares = ct0.convertToShares(1e21) - credLeft;
        emit log_named_uint("shortfall charged to frank (token0 wei)", ct0.convertToAssets(deficitShares));
        assertGt(ct0.convertToAssets(deficitShares), frankAssets, "shortfall exceeds frank's whole collateral");
        vm.prank(frank);
        try pp.dispatch(one, new TokenId[](0), sizes, lim, false, 0) {
            fail();
        } catch (bytes memory err) {
            assertEq(bytes4(err), Errors.NotEnoughTokens.selector, "close reverts NotEnoughTokens");
        }
        (, , , , , , uint128 stillOpen) = pp.positionData(frank, tLong);
        assertEq(stillOpen, 1e21, "frank's long is stuck open");
    }
}
