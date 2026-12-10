// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 3: Router / NFT items of reviewer S1 (S1-S01, S1-S02, S1-S04, notes-s1 1/2/3/4/13). Inherits S1's setup
// (read-only import), so S1's own tests (incl. test_S1_01 sandwich) are replayed here unchanged.

import {S1ReviewTest} from "../S1/S1Review.t.sol";
import {Router, RouteNode, TokenAmount, Swap} from "../../../src/Router.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {createSwapParameters} from "../../../src/types/swapParameters.sol";
import {PoolBalanceUpdate} from "../../../src/types/poolBalanceUpdate.sol";

contract P3RouterTest is S1ReviewTest {
    // notes-s1:13 / S1-S01: every single-hop overload accepts a partial exact-out fill
    function test_P3_S1_S01_allSingleHopOverloadsUnderDeliver() public {
        uint256 snap = vm.snapshotState();
        uint256 b1 = token1.balanceOf(victim);
        uint256 b0 = token0.balanceOf(victim);
        vm.startPrank(victim);
        // overload (PoolKey, SwapParameters, int256)
        router.swap(
            poolKey,
            createSwapParameters({
                _sqrtRatioLimit: SqrtRatio.wrap(0), _amount: -5_000e18, _isToken1: true, _skipAhead: 0
            }),
            -6_000e18
        );
        vm.stopPrank();
        uint256 got = token1.balanceOf(victim) - b1;
        uint256 paid = b0 - token0.balanceOf(victim);
        emit log_named_uint("asked 5000e18 token1, got", got);
        emit log_named_uint("paid token0", paid);
        assertLt(got, 1_001e18, "under-delivered by >3999e18 without revert");
        assertGt(got, 999e18);

        // overload (PoolKey, bool, int128, SqrtRatio, uint256, int256) from the same fresh state
        vm.revertToState(snap);
        b1 = token1.balanceOf(victim);
        b0 = token0.balanceOf(victim);
        vm.prank(victim);
        router.swap(poolKey, true, int128(-5_000e18), SqrtRatio.wrap(0), uint256(0), int256(-6_000e18));
        got = token1.balanceOf(victim) - b1;
        emit log_named_uint("overload(PoolKey,bool,...) asked 5000e18, got", got);
        emit log_named_uint("paid token0", b0 - token0.balanceOf(victim));
        assertLt(got, 1_001e18);
        // overload without threshold (PoolKey,bool,int128,SqrtRatio,uint256)
        vm.revertToState(snap);
        b1 = token1.balanceOf(victim);
        vm.prank(victim);
        router.swap(poolKey, true, int128(-5_000e18), SqrtRatio.wrap(0), uint256(0));
        got = token1.balanceOf(victim) - b1;
        emit log_named_uint("overload(no threshold) asked 5000e18, got", got);
        assertLt(got, 1_001e18);
    }

    // contrast: multihopSwap enforces full fills
    function test_P3_S1_S01_multihopRejectsPartial() public {
        RouteNode[] memory route = new RouteNode[](1);
        route[0] = RouteNode({poolKey: poolKey, sqrtRatioLimit: SqrtRatio.wrap(0), skipAhead: 0});
        vm.prank(victim);
        vm.expectRevert(Router.PartialSwapsDisallowed.selector);
        router.multihopSwap(Swap({route: route, tokenAmount: TokenAmount({token: address(token1), amount: -5_000e18})}), -6_000e18);
    }

    // S1-S02: foreign token treated as token0, and as exact-out too
    function test_P3_S1_S02_foreignTokenTreatedAsToken0() public {
        uint256 b0 = token0.balanceOf(victim);
        uint256 b1 = token1.balanceOf(victim);
        vm.prank(victim);
        router.swap(
            RouteNode({poolKey: poolKey, sqrtRatioLimit: SqrtRatio.wrap(0), skipAhead: 0}),
            TokenAmount({token: address(0xdead), amount: 1e18}),
            type(int256).min
        );
        assertEq(b0 - token0.balanceOf(victim), 1e18, "1e18 token0 spent for a 0xdead amount");
        assertGt(token1.balanceOf(victim) - b1, 0.99e18);
        // multihop path rejects the same input
        RouteNode[] memory route = new RouteNode[](1);
        route[0] = RouteNode({poolKey: poolKey, sqrtRatioLimit: SqrtRatio.wrap(0), skipAhead: 0});
        vm.prank(victim);
        vm.expectRevert();
        router.multihopSwap(Swap({route: route, tokenAmount: TokenAmount({token: address(0xdead), amount: 1e18})}), type(int256).min);
    }

    // S1-S04: ETH attached to burn or mint is left in Positions and anyone sweeps it
    function test_P3_S1_S04_burnAndMintValueSweepable() public {
        vm.deal(victim, 2 ether);
        vm.startPrank(victim);
        uint256 id = positions.mint{value: 1 ether}(bytes32(uint256(11)));
        positions.burn{value: 1 ether}(id);
        vm.stopPrank();
        assertEq(address(positions).balance, 2 ether);
        uint256 a = attacker.balance;
        vm.prank(attacker);
        positions.refundNativeToken();
        assertEq(attacker.balance - a, 2 ether, "attacker sweeps 2 ETH of the victim");
        assertEq(address(positions).balance, 0);
    }
}
