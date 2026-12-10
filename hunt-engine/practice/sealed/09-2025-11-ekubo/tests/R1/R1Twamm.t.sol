// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// R1 strengthening for C-01. The claim is rated HIGH on the premise that the victim's proceeds are
// "permanently stuck until an external party deposits token0 into the same pair's TWAMM pot".
//
// Judge asks:
//  (a) a test where the victim's proceeds stay uncollectable after a third party / the victim places a
//      token0 order larger than the deficit, OR where the griefer grows the deficit to a material amount
//      at bounded cost;
//  (b) for High: a test where NO deposit by the victim or anyone else can release the proceeds.
//
// Reusing CBase read-only (real Core/TWAMM/Orders; plain MockERC20 tokens).

import {CBase} from "../C/CBase.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {console2} from "forge-std/console2.sol";

contract R1Twamm is CBase {
    using CoreLib for ICore;

    address victim = makeAddr("victim");
    address lp = makeAddr("lp");
    address attacker = makeAddr("attacker");
    address benign = makeAddr("benign"); // an ordinary, unrelated third party

    function saved0() internal view returns (uint128 s0) {
        (s0,) = ICore(payable(address(core))).savedBalances(address(twamm), token0, token1, bytes32(0));
    }

    function _setup() internal returns (PoolKey memory pk, uint64 T) {
        pk = twammPoolKey();
        fund(lp, 1e30);
        fund(victim, 1e30);
        fund(attacker, 1e30);
        fund(benign, 1e30);
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        T = uint64(1 << 20);
    }

    // Reproduce the brick, then run N griefing rounds and report how the deficit and the attacker's cost
    // scale. Shows the deficit is a few wei and grows ~linearly with attacker spend -> a MATERIAL deficit
    // is NOT reachable at bounded cost.
    function _brick(PoolKey memory pk, uint64 T, uint256 N)
        internal
        returns (uint256 idv, OrderKey memory okv, uint128 vowed, uint128 potAfter)
    {
        okv = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, true, T, T + 65536)});
        vm.prank(victim);
        (idv,) = orders.mintAndIncreaseSellAmount(okv, uint112(1e18), type(uint112).max);

        uint64 end = T + 4096;
        uint112 amt = uint112(4 * 1e18 + 2);
        uint256[] memory ids = new uint256[](N);
        uint112[] memory rates = new uint112[](N);
        OrderKey memory oka = OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T, end)});
        for (uint256 i; i < N; i++) {
            vm.prank(attacker);
            (ids[i], rates[i]) = orders.mintAndIncreaseSellAmount(oka, amt, type(uint112).max);
        }
        vm.warp(T + 1024);
        (,,, vowed) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(idv, okv);
        for (uint256 i; i < N; i++) {
            vm.prank(attacker);
            try orders.decreaseSaleRate(ids[i], oka, rates[i]) {}
            catch {
                vm.prank(attacker);
                orders.decreaseSaleRate(ids[i], oka, rates[i] - 1);
            }
        }
        potAfter = saved0();
    }

    // ------------------------------------------------------------------------------------------------
    // (a) / (b): a token0 deposit larger than the deficit RELEASES the victim's proceeds.
    // This is the OPPOSITE of the High permanence claim: an ordinary token0 sell order by any party
    // refills the shared pot, and the victim then collects their full proceeds.
    // ------------------------------------------------------------------------------------------------
    function test_C01_depositReleasesProceeds() public {
        (PoolKey memory pk, uint64 T) = _setup();
        (uint256 idv, OrderKey memory okv, uint128 vowed, uint128 pot) = _brick(pk, T, 20);

        console2.log("victim owed token0 :", vowed);
        console2.log("shared pot (short) :", pot);
        console2.log("deficit (wei)      :", vowed - pot);
        assertLt(pot, vowed, "precondition: pot short of what victim is owed");

        // Victim's collect reverts while the pot is short (SavedBalanceOverflow).
        vm.prank(victim);
        vm.expectRevert(bytes4(0x1293d6fa));
        orders.collectProceeds(idv, okv);

        // An ordinary, unrelated third party places a token0 sell order far larger than the few-wei deficit.
        // This deposits token0 into the SAME shared pot.
        OrderKey memory okDep =
            OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T + 1024, T + 65536)});
        vm.prank(benign);
        orders.mintAndIncreaseSellAmount(okDep, uint112(1e18), type(uint112).max);

        uint128 potAfterDeposit = saved0();
        console2.log("pot after benign token0 deposit :", potAfterDeposit);
        assertGt(potAfterDeposit, vowed, "deposit refilled the shared pot above what victim is owed");

        // Victim now collects their ENTIRE proceeds successfully -> proceeds were NOT permanently stuck.
        vm.prank(victim);
        uint128 got = orders.collectProceeds(idv, okv);
        console2.log("victim collected after deposit  :", got);
        assertEq(got, vowed, "victim collected full proceeds once pot was refilled");
    }

    // ------------------------------------------------------------------------------------------------
    // (a) second prong: can the griefer grow the deficit to a MATERIAL amount at BOUNDED cost?
    // Measure deficit vs. number of griefing orders and the gas spent. The deficit is ~sub-wei per order
    // and grows linearly with attacker spend, so reaching a material (victim-scale) deficit is unbounded.
    // ------------------------------------------------------------------------------------------------
    function test_C01_deficitGrowthIsNotBounded() public {
        (PoolKey memory pk, uint64 T) = _setup();
        uint256 N = 40;

        // measure gas of one griefing round (one order + its cancel) in isolation
        OrderKey memory oka =
            OrderKey({token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T, T + 4096)});
        vm.prank(attacker);
        uint256 g0 = gasleft();
        (uint256 oid, uint112 orate) = orders.mintAndIncreaseSellAmount(oka, uint112(4 * 1e18 + 2), type(uint112).max);
        vm.prank(attacker);
        try orders.decreaseSaleRate(oid, oka, orate) {} catch { vm.prank(attacker); orders.decreaseSaleRate(oid, oka, orate - 1); }
        uint256 gasPerRound = g0 - gasleft();

        (,, uint128 vowed, uint128 pot) = _brick(pk, T, N);
        uint256 deficit = vowed - pot;
        console2.log("griefing orders N           :", N);
        console2.log("total deficit (wei)         :", deficit);
        console2.log("gas per griefing round      :", gasPerRound);

        // deficit per round (<= ~1 wei) and the victim-scale target the griefer would need to reach
        uint256 target = vowed; // "material" = on the order of the victim's own proceeds (~0.0156 token0)
        // rounds needed to make the deficit material, assuming it keeps accruing linearly
        uint256 roundsNeeded = deficit == 0 ? type(uint256).max : (target * N) / deficit;
        uint256 gasNeeded = roundsNeeded == type(uint256).max ? type(uint256).max : roundsNeeded * gasPerRound;
        console2.log("rounds to reach material deficit :", roundsNeeded);
        console2.log("gas to reach material deficit    :", gasNeeded);
        console2.log("whole 30M-gas blocks needed      :", gasNeeded == type(uint256).max ? gasNeeded : gasNeeded / 30_000_000);

        // The deficit is a handful of wei for dozens of orders; a material deficit needs astronomically
        // many rounds -> cost is NOT bounded.
        assertLt(deficit, 1000, "deficit stays in the wei range for N orders");
        assertGt(roundsNeeded, 1e15, "reaching a material deficit needs >1e15 griefing rounds");
    }
}
