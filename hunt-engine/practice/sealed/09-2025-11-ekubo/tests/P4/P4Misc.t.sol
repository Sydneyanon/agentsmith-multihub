// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test, console} from "forge-std/Test.sol";
import {ABase} from "../A/ABase.sol";
import {Core} from "../../../src/Core.sol";
import {Oracle} from "../../../src/extensions/Oracle.sol";
import {ERC7726, IERC7726_ETH_ADDRESS} from "../../../src/lens/ERC7726.sol";
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {IOrders} from "../../../src/interfaces/IOrders.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {RevenueBuybacks} from "../../../src/RevenueBuybacks.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {nextValidTime, MAX_ABS_VALUE_SALE_RATE_DELTA} from "../../../src/math/time.sol";
import {computeAmountFromSaleRate} from "../../../src/math/twamm.sol";
import {FixedPointMathLib} from "solady/utils/FixedPointMathLib.sol";
import {BMockToken} from "../B/BMockToken.sol";

/// A-S12 (TWAMM amountSold uint112 cast) and E-S16 (RevenueBuybacks.roll with huge targetOrderDuration).
contract P4Twamm is ABase {
    function test_AS12_amountSoldCannotReach2pow112() public {
        // Upper bound: an order's sale rate is capped by MAX_ABS_VALUE_SALE_RATE_DELTA (per time point), and the amount
        // accumulated into amountSold covers at most (start - creation) + (end - start) < 2 * 2^32 seconds.
        uint256 bound = computeAmountFromSaleRate(MAX_ABS_VALUE_SALE_RATE_DELTA, 2 * uint256(type(uint32).max), false);
        console.log("log2 bound on amountSold * 1000", FixedPointMathLib.log2(bound) * 1000);
        assertLt(bound, uint256(1) << 112);

        // e2e worst case: max sale rate order, created 2^28 s before its start, updated just before start
        // (adds the pre-start amount), then run to the end.
        uint64 start = uint64(1 << 28);
        uint64 end = uint64(1 << 29);
        OrderKey memory ok = _orderKey(false, start, end);
        uint112 amount = uint112((MAX_ABS_VALUE_SALE_RATE_DELTA * (end - start)) >> 32);
        token0.mint(alice, amount);
        vm.prank(alice);
        (uint256 id, uint112 rate) = orders.mintAndIncreaseSellAmount(ok, amount, type(uint112).max);
        console.log("sale rate", rate);
        console.log("cap      ", MAX_ABS_VALUE_SALE_RATE_DELTA);

        // one more unit of sale rate at that time is rejected
        vm.prank(bob);
        vm.expectRevert();
        orders.mintAndIncreaseSellAmount(ok, uint112(1 << 20), type(uint112).max);

        vm.warp(start - 1);
        vm.prank(alice);
        orders.decreaseSaleRate(id, ok, 1);
        vm.warp(end);
        (, uint256 sold,,) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        console.log("amountSold", sold);
        console.log("2^112     ", uint256(1) << 112);
        assertLt(sold, uint256(1) << 112, "no truncation possible");
    }

    function test_ES16_rollWithHugeTargetDuration() public {
        RevenueBuybacks bb = new RevenueBuybacks(owner, IOrders(address(orders)), address(token0));
        // threshold: smallest duration for which nextValidTime(now, now + d - 1) wraps to 0
        uint256 lo = 1;
        uint256 hi = type(uint32).max;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            if (nextValidTime(block.timestamp, block.timestamp + mid - 1) == 0) hi = mid;
            else lo = mid + 1;
        }
        console.log("min targetOrderDuration that breaks roll (s)", lo);
        console.log("  in days", lo / 1 days);

        token1.mint(address(bb), 1e20);
        bb.approveMax(address(token1));
        // needs the trusted owner to configure the absurd value
        vm.prank(owner);
        bb.configure(address(token1), uint32(lo), 1, FEE);
        vm.expectRevert();
        bb.roll(address(token1));
        // a sane config just below works
        vm.prank(owner);
        bb.configure(address(token1), 365 days, 1, FEE);
        bb.roll(address(token1));
    }
}

/// F-S09: ERC7726.getQuote near MAX_TICK.
contract P4Lens is Test {
    Core core;
    Oracle oracle;
    ERC7726 lens;
    uint256 T0 = 1_000_000;

    function setUp() public {
        vm.warp(T0);
        core = new Core();
        address oracleAddr = address(uint160(0x51) << 152);
        deployCodeTo("src/extensions/Oracle.sol:Oracle", abi.encode(ICore(payable(address(core)))), oracleAddr);
        oracle = Oracle(oracleAddr);
        lens = new ERC7726(IOracle(oracleAddr), address(0x1111), address(0x2222), address(0), 60);
    }

    function quoteMath(int32 tick, uint256 baseAmount) external pure returns (uint256) {
        uint256 s = tickToSqrtRatio(tick).toFixed();
        uint256 ratio = FixedPointMathLib.fullMulDivN(s, s, 128);
        return FixedPointMathLib.fullMulDivN(baseAmount, ratio, 128);
    }

    function _ok(int32 t) internal view returns (bool) {
        try this.quoteMath(t, 1) returns (uint256) {
            return true;
        } catch {
            return false;
        }
    }

    function test_FS09_getQuoteRevertsNearMaxTick() public {
        // largest tick for which getQuote(1, ...) does not revert
        int32 lo = 0;
        int32 hi = MAX_TICK;
        if (_ok(hi)) {
            lo = hi;
        } else {
            while (lo < hi - 1) {
                int32 mid = lo + (hi - lo) / 2;
                if (_ok(mid)) lo = mid;
                else hi = mid;
            }
        }
        console.log("largest tick with a quote", uint256(int256(lo)));
        console.log("MAX_TICK                 ", uint256(int256(MAX_TICK)));

        // e2e: token X whose oracle pool sits at MAX_TICK (anyone can create it); a direct ETH->X quote
        address X = address(0xABCDEF);
        deployCodeTo("test/review/B/BMockToken.sol:BMockToken", abi.encode("X", "X", uint8(18)), X);
        core.initializePool(oracle.getPoolKey(X), MAX_TICK);
        // cross pair: Y at -50M, Z at +50M -> clamped cross tick MAX_TICK
        address Y = address(0xBCDEF0);
        address Z = address(0xCDEF01);
        core.initializePool(oracle.getPoolKey(Y), -50_000_000);
        core.initializePool(oracle.getPoolKey(Z), 50_000_000);
        vm.warp(T0 + 120);

        try lens.getQuote(1, IERC7726_ETH_ADDRESS, X) returns (uint256 q) {
            console.log("ETH->X quote for 1 wei", q);
        } catch {
            console.log("ETH->X getQuote(1) reverts at MAX_TICK");
        }
        try lens.getQuote(1, Y, Z) returns (uint256 q) {
            console.log("Y->Z quote for 1 wei", q);
        } catch {
            console.log("Y->Z getQuote(1) reverts (cross tick clamped to MAX_TICK)");
        }
        // reverse direction (MIN side) for comparison
        console.log("X->ETH quote for 1e18", lens.getQuote(1e18, X, IERC7726_ETH_ADDRESS));
        assertEq(lo, MAX_TICK, "quote math does not overflow anywhere in [0, MAX_TICK]");
        assertGt(lens.getQuote(1, IERC7726_ETH_ADDRESS, X), 0);
    }
}
