// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {CBase} from "./CBase.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {console} from "forge-std/console.sol";

// Exploratory: can token0-side over-refund rounding (F-05/F-17) drain the SHARED saved0 balance below what a
// token1-selling victim is owed, so the victim's collectProceeds (paid in token0) reverts permanently?
// (F-98 / F-81 escalation of the proven-Low same-side cancel revert.)
contract CExploreTest is CBase {
    function test_explore_crossSideStrand() public {
        uint64 start = uint64(block.timestamp);
        uint64 end = start + 65536;

        // Victim sells token1 (buys token0). Their bought token0 accrues into shared saved0.
        OrderKey memory okV = _orderKey(true, 0, end);
        vm.prank(victim);
        (uint256 idV, uint112 rateV) = orders.mintAndIncreaseSellAmount(okV, 1e18, type(uint112).max);
        console.log("victim rate token1", rateV);

        // Attacker opens several token0 orders with fractional remaining amounts (rate = k<<16 over 65536s).
        OrderKey memory okA = _orderKey(false, 0, end);
        uint112[5] memory rates;
        uint256[5] memory ids;
        for (uint256 i; i < 5; i++) {
            vm.prank(attacker);
            (ids[i], rates[i]) = orders.mintAndIncreaseSellAmount(okA, uint112(3 + i), type(uint112).max); // amounts 3..7
        }

        (uint128 s0, uint128 s1) = _saved();
        console.log("after deposits saved0/saved1", s0, s1);

        // advance halfway so there is a remaining amount to refund and some executed
        vm.warp(uint256(start) + 32768);

        // attacker cancels all token0 orders (over-refunding ceil each time)
        uint256 refundTotal;
        for (uint256 i; i < 5; i++) {
            vm.prank(attacker);
            try orders.decreaseSaleRate(ids[i], okA, rates[i]) returns (uint112 r) {
                refundTotal += r;
                (s0, s1) = _saved();
                console.log("cancel i / saved0 / saved1", i, s0, s1);
            } catch {
                console.log("attacker cancel reverted at i", i);
                break;
            }
        }
        console.log("attacker refund total token0", refundTotal);

        (s0, s1) = _saved();
        console.log("final saved0/saved1", s0, s1);

        // victim tries to collect their bought token0
        (,,, uint128 owed) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idV, okV);
        console.log("victim owed token0", owed);
        vm.prank(victim);
        uint128 got = orders.collectProceeds(idV, okV);
        console.log("victim collected token0", got);
        // SOUND: the token1 side always leaves >= its owed token0 as slack in saved0 (bought token0 enters saved0
        // un-floored; it is paid out floored on collect), so token0-side ceil over-refunds (A-05/F-17) can never
        // drain saved0 below a token1 seller's proceeds. The cross-side strand F-81/F-98 does not hold.
        assertEq(got, owed, "victim collects exactly what the pool owes - no cross-side strand");
    }

    // SOUND check: the A-05/F-17 rounding deficit (ceil refund) can only revert a REFUND that would push saved0
    // below zero; it can never brick the pool, because virtual-order execution removes only floor(rate*dt) of the
    // deposited token0 (sum of floors <= deposited ceil), so beforeSwap's virtual execution never underflows saved0.
    function test_sound_roundingDeficitDoesNotBrickPool() public {
        uint64 end = uint64(block.timestamp) + 65536;
        OrderKey memory ok = _orderKey(false, 0, end);
        // two same-side orders that create a 1-wei ceil deficit (A-05 construction)
        vm.prank(attacker);
        (uint256 idA, uint112 rateA) = orders.mintAndIncreaseSellAmount(ok, 3, type(uint112).max);
        vm.prank(victim);
        (uint256 idB, uint112 rateB) = orders.mintAndIncreaseSellAmount(ok, 5, type(uint112).max);

        vm.warp((1 << 20) + 32768);
        vm.prank(attacker);
        orders.decreaseSaleRate(idA, ok, rateA); // over-refund drains saved0 to the deficit edge

        (uint128 s0, uint128 s1) = _saved();
        console.log("saved0/saved1 at deficit edge", s0, s1);

        // A swap triggers beforeSwap -> lockAndExecuteVirtualOrders. If execution could underflow saved0 the pool
        // would be permanently bricked. It does not: the swap succeeds.
        vm.prank(lp);
        positions.mintAndDeposit(poolKey, MIN_TICK, MAX_TICK, 1e18, 1e18, 0); // beforeUpdatePosition executes VOs - must not revert

        // victim (same-side) can still partially cancel; only the final wei is unrefundable (proven-Low F-17)
        vm.prank(victim);
        uint112 refund = orders.decreaseSaleRate(idB, ok, rateB - (1 << 16));
        console.log("victim partial refund", refund);
        assertGt(refund, 0, "pool still functional after the dust deficit");
        rateB;
    }
}
