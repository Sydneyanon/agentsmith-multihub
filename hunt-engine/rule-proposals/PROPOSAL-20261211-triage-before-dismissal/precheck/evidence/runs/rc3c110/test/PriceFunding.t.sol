// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";

/// Items: ra5db3b-s05, rc3c110-s05, rf934e7-s11, r735979-s12 (tick truncation toward zero)
///        ra5db3b-s06, rc3c110-s04, rf934e7-s11 (micro/macro swapped in PricePoint)
///        rf934e7-s10, rc3c110-s06 (FundingPaid event value), ra5db3b-s11 (one-sided funding decay)
contract PriceFundingTest is TriageBase {

    /// A negative non-integral mean tick is truncated toward zero: one tick (~1 bp) above the floor.
    function test_negativeMeanTickTruncatedTowardZero() public {
        next(15);
        marketPool.resetTick(-100);
        marketPool.setBump(-1); // cumulative delta = -100*window - 1
        OverlayV1PricePoint.PricePoint memory p = market.fetchPricePoint();
        emit log_named_int("macroTick", p.macroTick);
        emit log_named_int("microTick", p.microTick);
        assertTrue(p.macroTick == -100 && p.microTick == -100, "truncated (floor would be -101)");
        uint pTrunc = market._tickToPrice(-100);
        uint pFloor = market._tickToPrice(-101);
        emit log_named_uint("price diff bp*100", (pTrunc - pFloor) * 1e6 / pFloor);
        assertLt((pTrunc - pFloor) * 1e6 / pFloor, 101, "<= ~1bp");
    }

    /// With micro != macro the struct fields are swapped but bid/ask use min/max, so they are unchanged.
    function test_microMacroSwapDoesNotChangeBidAsk() public {
        next(4000);
        marketPool.setTick(200); // last 15 s at tick 200: micro mean != macro mean
        next(15);
        OverlayV1PricePoint.PricePoint memory p = market.fetchPricePoint();
        emit log_named_int("field macroTick (holds micro)", p.macroTick);
        emit log_named_int("field microTick (holds macro)", p.microTick);
        assertTrue(p.macroTick != p.microTick, "different");
        (uint bid1, uint ask1,) = market.readPricePoint(p);
        OverlayV1PricePoint.PricePoint memory q = OverlayV1PricePoint.PricePoint(p.microTick, p.macroTick, p.depth);
        (uint bid2, uint ask2,) = market.readPricePoint(q);
        assertEq(bid1, bid2, "bid same");
        assertEq(ask1, ask2, "ask same");
    }

    event FundingPaid(uint oiLong, uint oiShort, int fundingPaid);

    /// FundingPaid's third field is (funder - funded)/2, not the OI actually moved; OI totals are right.
    function test_fundingPaidEventValueOnly() public {
        next(15);
        build(alice, 1000e18, 5, true);
        build(bob, 100e18, 5, false);
        (uint l0, uint s0,,) = market.oi();
        next(600 * 10);
        market.update();
        (uint l1, uint s1,,) = market.oi();
        emit log_named_uint("long moved", l0 - l1);
        emit log_named_uint("short gained", s1 - s0);
        emit log_named_uint("(l0-s0)/2", (l0 - s0) / 2);
        assertTrue(l0 - l1 < (l0 - s0) / 2, "event value != moved amount");
        assertTrue(l0 + s0 - (l1 + s1) <= 2, "two-sided funding conserves OI");
    }

    /// With the short side empty, long OI decays by (1-2k)^n and nobody receives it.
    function test_oneSidedFundingDecays() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        (uint l0,,,) = market.oi();
        uint v0 = coll.value(id);
        next(600 * 144); // one day
        market.update();
        (uint l1, uint s1,,) = market.oi();
        uint v1 = coll.value(id);
        emit log_named_uint("long oi before", l0);
        emit log_named_uint("long oi after", l1);
        emit log_named_uint("value before", v0);
        emit log_named_uint("value after", v1);
        assertLt(l1, l0, "decayed");
        assertEq(s1, 0, "no counterparty");
    }
}
