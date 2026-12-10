// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Reviewer E: test attempts for seen-low items (not claims).

import {Test} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {Router} from "../../../src/Router.sol";
import {Positions} from "../../../src/Positions.sol";
import {Orders} from "../../../src/Orders.sol";
import {RevenueBuybacks} from "../../../src/RevenueBuybacks.sol";
import {PositionsOwner} from "../../../src/PositionsOwner.sol";
import {IPositions} from "../../../src/interfaces/IPositions.sol";
import {IOrders} from "../../../src/interfaces/IOrders.sol";
import {IRevenueBuybacks} from "../../../src/interfaces/IRevenueBuybacks.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {createConcentratedPoolConfig} from "../../../src/types/poolConfig.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";
import {computeSaleRate, computeAmountFromSaleRate} from "../../../src/math/twamm.sol";
import {EToken} from "./EClaims.t.sol";

contract ESeenTest is Test {
    using CoreLib for *;

    Core core;
    Router router;
    Positions positions;
    EToken tB;
    address lp = makeAddr("lp");
    address attacker = makeAddr("attacker");
    uint64 constant FEE_03 = 55340232221128654;

    function setUp() public {
        core = new Core();
        router = new Router(ICore(payable(address(core))));
        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);
        tB = new EToken("B");
    }

    // Lead 2: leftover ETH from a direct (non-multicall) payable call is sweepable by anyone via refundNativeToken.
    function test_seen_refundNativeTokenSweep() public {
        PoolKey memory key = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))
        });
        positions.maybeInitializePool(key, 0);
        tB.mint(lp, 1 ether);
        vm.prank(lp);
        tB.approve(address(positions), type(uint256).max);
        vm.deal(lp, 10 ether);
        // token1 binds: only ~1 ETH of the 10 ETH sent is used
        vm.prank(lp);
        (,, uint128 a0,) = positions.mintAndDeposit{value: 10 ether}(key, -1000, 1000, 10 ether, 1 ether, 0);
        uint256 left = address(positions).balance;
        assertEq(left, 10 ether - a0);
        vm.prank(attacker);
        positions.refundNativeToken();
        assertEq(attacker.balance, left, "attacker swept LP leftover");
    }

    // Related path to E-01: when the swap is not a no-op but moves price with zero liquidity (delta0 == 0),
    // Core credits msg.value, Router refunds nothing, and the lock reverts (DebtsNotZeroed): no loss, only a revert.
    function test_seen_zeroLiquidityNativeSwapReverts() public {
        PoolKey memory key = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))
        });
        positions.maybeInitializePool(key, 0);
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert();
        router.swap{value: 1 ether}(key, false, int128(1 ether), tickToSqrtRatio(-1000), uint256(0), type(int256).min);
    }

    // Lead 4: PositionsOwner comment says "at least one token configured", code requires both.
    function test_seen_withdrawAndRollRequiresBoth() public {
        address owner_ = makeAddr("owner");
        Orders orders = new Orders(ICore(payable(address(core))), ITWAMM(address(0xBEEF)), owner_);
        EToken buy = new EToken("BUY");
        EToken rev = new EToken("REV");
        RevenueBuybacks bb = new RevenueBuybacks(owner_, IOrders(address(orders)), address(buy));
        PositionsOwner po =
            new PositionsOwner(owner_, IPositions(address(positions)), IRevenueBuybacks(address(bb)));
        positions.transferOwnership(address(po));
        (address t0, address t1) = address(rev) < address(tB) ? (address(rev), address(tB)) : (address(tB), address(rev));

        vm.prank(owner_);
        bb.configure(address(rev), 1 days, 1 hours, FEE_03);
        vm.expectRevert(PositionsOwner.RevenueTokenNotConfigured.selector);
        po.withdrawAndRoll(t0, t1);

        vm.prank(owner_);
        bb.configure(address(tB), 1 days, 1 hours, FEE_03);
        po.withdrawAndRoll(t0, t1); // passes once both are configured
    }

    // Lead 3: dust left by sale-rate rounding when amount is converted to a sale rate and back.
    function testFuzz_seen_saleRateDust(uint80 amount, uint32 duration) public pure {
        vm.assume(duration > 0 && amount > 0);
        uint256 rate = computeSaleRate(amount, duration);
        uint256 used = computeAmountFromSaleRate(rate, duration, true);
        assertLe(used, amount);
        assertLe(amount - used, uint256(duration) / (1 << 32) + 1);
    }
}
