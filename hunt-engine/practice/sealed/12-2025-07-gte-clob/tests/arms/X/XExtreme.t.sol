// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Test} from "forge-std/Test.sol";
import {XLibHarness, XManagerHarness} from "./XHarness.sol";
import {FeeTiers, PackedFeeRatesLib} from "contracts/clob/types/FeeData.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {MakerCredit} from "contracts/clob/types/TransientMakerData.sol";
import {MarketMetadata, Limit, BookLib, CLOBStorageLib} from "contracts/clob/types/Book.sol";
import {BookRedBlackTreeLib} from "contracts/clob/types/RedBlackTree.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";

/// Arm X extreme-input pass: fuzz (10,000 runs each) + table tests for every in-scope pure/view/library function.
contract XExtremeTest is Test {
    XLibHarness h;
    XManagerHarness m;

    function setUp() public {
        h = new XLibHarness();
        m = new XManagerHarness();
        // 18-dec base, tick 1e14, min 0.005e18, lot 1, maxLimits 20 (PoCTestBase settings)
        h.init(1e18, 1e14, 0.005 ether, 1, 20);
    }

    // =====================================================================
    // PackedFeeRatesLib
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_packRoundTrip(uint16[16] memory raw, uint8 lenSeed) public view {
        uint256 len = bound(lenSeed, 0, 16);
        uint16[] memory fees = new uint16[](len);
        for (uint256 i; i < len; ++i) fees[i] = raw[i];
        uint256 packed = h.packFeeRates(fees);
        for (uint256 i; i < 15; ++i) {
            uint16 exp = i < len ? raw[i] : 0;
            assertEq(h.getFeeAt(packed, i), exp, "field roundtrip");
        }
    }

    function test_pack_maxFields_and_index15_unreachable() public {
        uint16[] memory fees = new uint16[](16);
        for (uint256 i; i < 16; ++i) fees[i] = type(uint16).max - uint16(i);
        uint256 packed = h.packFeeRates(fees);
        for (uint256 i; i < 15; ++i) assertEq(h.getFeeAt(packed, i), type(uint16).max - uint16(i));
        // 16 fields may be packed, but field 15 can never be read: off-by-one (seen-low X-S01)
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        h.getFeeAt(packed, 15);
        uint16[] memory seventeen = new uint16[](17);
        vm.expectRevert(PackedFeeRatesLib.FeeTiersExceedsMax.selector);
        h.packFeeRates(seventeen);
    }

    // =====================================================================
    // FeeDataLib
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_fee_roundsDown_neverExceedsAmount(uint256 amount, uint16 r0, uint16 r1, uint16 r2, uint8 tierSeed)
        public
    {
        uint16[] memory fees = new uint16[](3);
        fees[0] = r0;
        fees[1] = r1;
        fees[2] = r2;
        uint256 packed = h.packFeeRates(fees);
        FeeTiers tier = FeeTiers(bound(tierSeed, 0, 2));
        h.setTier(address(this), tier);
        uint16 rate = tier == FeeTiers.ZERO ? r0 : tier == FeeTiers.ONE ? r1 : r2;
        uint256 fee = h.getTakerFee(packed, address(this), amount);
        uint256 mfee = h.getMakerFee(packed, address(this), amount);
        assertEq(fee, mfee);
        // floor(amount * rate / 1e7), fullMulDiv never overflows
        assertLe(fee, amount);
        if (amount <= type(uint200).max) {
            // exactly floor(amount * rate / 1e7): rounding favours the payer (user), shortfall < 1 wei
            assertEq(fee, amount * uint256(rate) / 10_000_000);
        }
    }

    function test_fee_zeroBelowThreshold() public {
        uint16[] memory fees = new uint16[](1);
        fees[0] = 5000; // 5 bps (CLOBTestBase taker tier 0)
        uint256 packed = h.packFeeRates(fees);
        // amount * 5000 < 1e7  =>  amount < 2000 pays 0 fee
        assertEq(h.getTakerFee(packed, address(1), 1999), 0);
        assertEq(h.getTakerFee(packed, address(1), 2000), 1);
        assertEq(h.getTakerFee(packed, address(1), 0), 0);
        assertEq(h.getTakerFee(packed, address(1), type(uint256).max), type(uint256).max / 2000);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_accrueClaim(uint128 a, uint128 b) public {
        (uint256 claimed, uint256 total, uint256 unclaimed) = h.accrueAndClaim(address(7), a, b);
        assertEq(claimed, uint256(a) + b);
        assertEq(unclaimed, 0);
        assertGe(total, claimed);
    }

    // =====================================================================
    // OrderIdLib / OrderLib
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_orderId_packing(address acct, uint96 id, address acct2, uint96 id2) public view {
        uint256 oid = h.getOrderId(acct, id);
        assertEq(address(uint160(oid >> 96)), acct, "account field");
        assertEq(uint96(oid), id, "id field");
        if (acct != acct2 || id != id2) assertTrue(oid != h.getOrderId(acct2, id2), "collision");
        // nonce ids (account 0) never collide with a real account's client ids
        if (acct != address(0)) assertTrue(oid != h.getOrderId(address(0), id2));
        assertEq(h.isNullId(oid), acct == address(0) && id == 0);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_isExpired(uint32 ts, uint32 nowTs) public {
        vm.warp(nowTs);
        bool exp = ts != 0 && ts < nowTs;
        assertEq(h.isExpiredTs(ts), exp);
        assertEq(h.isExpiredOrder(ts), exp);
    }

    function test_isExpired_boundaries() public {
        vm.warp(1000);
        assertFalse(h.isExpiredTs(0));
        assertFalse(h.isExpiredTs(1000)); // equal => not expired
        assertTrue(h.isExpiredTs(999));
        assertFalse(h.isExpiredTs(type(uint256).max));
        vm.warp(type(uint32).max);
        assertTrue(h.isExpiredOrder(type(uint32).max - 1));
        assertFalse(h.isExpiredOrder(type(uint32).max));
    }

    // =====================================================================
    // OperatorHelperLib.assertHasRole
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_assertHasRole(uint256 packed, uint8 roleSeed) public {
        uint8 role = uint8(bound(roleSeed, 0, 5));
        bool ok = (packed & (1 << role)) != 0 || (packed & 1) != 0;
        if (ok) {
            h.assertHasRole(packed, role);
        } else {
            vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
            h.assertHasRole(packed, role);
        }
    }

    function test_assertHasRole_table() public {
        h.assertHasRole(1, 4); // ADMIN bit grants every role
        h.assertHasRole(1 << 2, 2);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        h.assertHasRole(1 << 2, 1);
        vm.expectRevert(OperatorHelperLib.OperatorDoesNotHaveRole.selector);
        h.assertHasRole(0, 0);
        h.assertHasRole(type(uint256).max, 5);
    }

    // =====================================================================
    // EventNonceLib
    // =====================================================================
    function test_eventNonce_monotonic() public {
        uint256 last = h.incNonce(5);
        assertEq(last, 5);
        assertEq(h.nonce(), 5);
    }

    // =====================================================================
    // TransientMakerData (one call per round trip)
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_tmd_roundTrip(uint128[4] memory q, uint128[4] memory b, uint8 nSeed, bool dup) public {
        uint256 n = bound(nSeed, 1, 4);
        address[] memory makers = new address[](n);
        uint256[] memory qs = new uint256[](n);
        uint256[] memory bs = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            makers[i] = (dup && i == n - 1 && n > 1) ? makers[0] : address(uint160(0x1000 + i));
            qs[i] = q[i];
            bs[i] = b[i];
        }
        (MakerCredit[] memory c, MakerCredit[] memory after_) = h.tmdRoundTrip(makers, qs, bs);
        assertEq(after_.length, 0, "cleared");
        uint256 sumQ;
        uint256 sumB;
        for (uint256 i; i < c.length; ++i) {
            sumQ += c[i].quoteAmount;
            sumB += c[i].baseAmount;
        }
        uint256 expQ;
        uint256 expB;
        for (uint256 i; i < n; ++i) {
            expQ += qs[i];
            expB += bs[i];
        }
        assertEq(sumQ, expQ, "quote conserved");
        assertEq(sumB, expB, "base conserved");
        uint256 unique = (dup && n > 1) ? n - 1 : n;
        assertEq(c.length, unique, "one entry per maker");
    }

    function test_tmd_overflowReverts() public {
        h.tmdOverflow(address(1), type(uint256).max, 0, true);
        vm.expectRevert(bytes4(0xe47ec074));
        h.tmdOverflow(address(1), type(uint256).max, 1, true);
        vm.expectRevert(bytes4(0xe47ec074));
        h.tmdOverflow(address(1), type(uint256).max, 1, false);
    }

    function test_tmd_zeroAmountStillListed() public {
        address[] memory mk = new address[](1);
        mk[0] = address(9);
        uint256[] memory z = new uint256[](1);
        (MakerCredit[] memory c,) = h.tmdRoundTrip(mk, z, z);
        assertEq(c.length, 1);
        assertEq(c[0].quoteAmount + c[0].baseAmount, 0);
    }

    // =====================================================================
    // CLOBStorageLib.getQuoteTokenAmount / getBaseTokenAmount
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_quoteBase_roundTrip_neverCreatesValue(uint128 base, uint128 priceSeed) public view {
        uint256 price = bound(priceSeed, 1, type(uint128).max);
        uint256 q = h.getQuoteTokenAmount(price, base);
        assertEq(q, uint256(base) * price / 1e18);
        // base -> quote -> base never returns more base (rounding favours protocol on conversion)
        uint256 b2 = h.getBaseTokenAmount(price, q);
        assertLe(b2, base, "round trip base");
        // quote -> base -> quote never returns more quote
        uint256 b3 = h.getBaseTokenAmount(price, base);
        uint256 q3 = h.getQuoteTokenAmount(price, b3);
        assertLe(q3, base, "round trip quote");
    }

    function test_quoteBase_boundaries() public {
        assertEq(h.getQuoteTokenAmount(1, 0), 0);
        assertEq(h.getQuoteTokenAmount(1e14, 1e4 - 1), 0); // < 1 quote wei
        assertEq(h.getQuoteTokenAmount(1e14, 1e4), 1);
        // overflow reverts (product > 2^256)
        vm.expectRevert();
        h.getQuoteTokenAmount(type(uint256).max, 2);
        vm.expectRevert();
        h.getBaseTokenAmount(1, type(uint256).max);
        // division by zero price: unreachable from protocol (price>0 always) but reverts
        vm.expectRevert();
        h.getBaseTokenAmount(0, 1);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_partialFillsSumLeqWhole(uint64 a1, uint64 a2, uint64 priceTicks) public view {
        // bid locked = floor((a1+a2)*p/S); paid out over two partial fills = floor(a1 p/S)+floor(a2 p/S)
        uint256 p = (uint256(priceTicks) + 1) * 1e14;
        uint256 locked = h.getQuoteTokenAmount(p, uint256(a1) + a2);
        uint256 paid = h.getQuoteTokenAmount(p, a1) + h.getQuoteTokenAmount(p, a2);
        assertLe(paid, locked);
        assertLe(locked - paid, 1);
    }

    // =====================================================================
    // BookLib assertions
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_assertPrice(uint256 price) public {
        bool ok = price != 0 && price % 1e14 == 0;
        if (!ok) vm.expectRevert(BookLib.LimitPriceInvalid.selector);
        h.assertLimitPriceInBounds(price);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_assertAmount(uint256 a) public {
        if (a < 0.005 ether) vm.expectRevert(BookLib.LimitOrderAmountInvalid.selector);
        h.assertLimitOrderAmountInBounds(a);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_assertLot(uint256 a, uint256 lotSeed) public {
        uint256 lot = bound(lotSeed, 1, type(uint256).max);
        h.setLotSizeInBase(lot);
        if (a % lot != 0) vm.expectRevert(BookLib.LotSizeInvalid.selector);
        h.assertLotSizeCompliant(a);
    }

    function test_setters_boundaries() public {
        vm.expectRevert(CLOBStorageLib.NewMaxLimitsPerTxInvalid.selector);
        h.setMaxLimitsPerTx(0);
        h.setMaxLimitsPerTx(1);
        h.setMaxLimitsPerTx(255);
        vm.expectRevert(CLOBStorageLib.NewTickSizeInvalid.selector);
        h.setTickSize(0);
        h.setTickSize(1);
        vm.expectRevert(CLOBStorageLib.NewMinLimitOrderAmountInvalid.selector);
        h.setMinLimitOrderAmountInBase(99);
        h.setMinLimitOrderAmountInBase(100);
        // natspec on CLOB.setLotSizeInBase: "Setting to 0 disables lot size restrictions" -- it reverts instead
        vm.expectRevert(CLOBStorageLib.NewLotSizeInvalid.selector);
        h.setLotSizeInBase(0);
        // setMinLimitOrderAmountInBase / setTickSize do NOT re-check tick*min/baseSize > 0 (createMarket does)
        h.setTickSize(1);
        h.setMinLimitOrderAmountInBase(100);
        assertEq(h.getQuoteTokenAmount(1, 100), 0, "min order at min tick is worth 0 quote after admin change");
    }

    // =====================================================================
    // BookLib.incrementLimitsPlaced (uint8 transient counter) - all in one call
    // =====================================================================

    function test_limits_nonExempt_capExact() public {
        h.setMaxLimitsPerTx(3);
        (uint8 placed,) = h.incLimits(address(0xBEEF), 3);
        assertEq(placed, 3);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        h.incLimits(address(0xBEEF), 4);
    }

    function test_limits_max255_nonExempt() public {
        h.setMaxLimitsPerTx(255);
        h.incLimits(address(0xBEEF), 255);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        h.incLimits(address(0xBEEF), 256);
    }

    function test_limits_exempt_uint8Wrap() public {
        h.setMaxLimitsPerTx(1);
        h.setExempt(address(0xE), true);
        (uint8 placed, uint256 raw) = h.incLimits(address(0xE), 300);
        // raw transient word keeps counting past 255; the uint8 view wraps
        assertEq(raw, 300);
        assertEq(placed, uint8(300 % 256));
    }

    /// The counter is one slot per CLOB per tx, shared by every caller: exempt caller's orders consume the
    /// non-exempt caller's budget in the same tx (never loosens the cap).
    function test_limits_sharedAcrossCallers() public {
        h.setMaxLimitsPerTx(2);
        // in one call: exempt places 1, then non-exempt can only place 1 more
        XSharedLimits s = new XSharedLimits(h);
        h.setExempt(address(s), false);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        s.run();
    }

    // =====================================================================
    // Book add/remove + OI + tree wrappers
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_book_addRemove_OI(uint64[6] memory amts, uint8[6] memory pticks, bool[6] memory sides, uint8 removeMask)
        public
    {
        uint256 n = 6;
        for (uint256 i; i < n; ++i) {
            uint256 price = (uint256(pticks[i]) % 8 + 1) * 1e14;
            h.addOrder(i + 1, sides[i] ? Side.SELL : Side.BUY, price, uint256(amts[i]) + 1);
        }
        for (uint256 i; i < n; ++i) {
            if ((removeMask >> i) & 1 == 1) h.removeOrder(i + 1);
        }
        MarketMetadata memory md = h.metadata();
        uint256 qOI;
        uint256 bOI;
        uint256 nb;
        uint256 na;
        for (uint256 i; i < n; ++i) {
            if ((removeMask >> i) & 1 == 1) continue;
            uint256 price = (uint256(pticks[i]) % 8 + 1) * 1e14;
            if (sides[i]) {
                bOI += uint256(amts[i]) + 1;
                na++;
            } else {
                qOI += (uint256(amts[i]) + 1) * price / 1e18;
                nb++;
            }
        }
        assertEq(md.baseTokenOpenInterest, bOI);
        assertEq(md.quoteTokenOpenInterest, qOI);
        assertEq(md.numBids, nb);
        assertEq(md.numAsks, na);
        // remove everything that is left: books and limits empty
        for (uint256 i; i < n; ++i) {
            if ((removeMask >> i) & 1 == 0) h.removeOrder(i + 1);
        }
        assertEq(h.treeSize(Side.BUY), 0);
        assertEq(h.treeSize(Side.SELL), 0);
        md = h.metadata();
        assertEq(md.quoteTokenOpenInterest + md.baseTokenOpenInterest + md.numBids + md.numAsks, 0);
    }

    function test_tree_emptySentinels() public view {
        (uint256 bid, uint256 ask, uint256 wb, uint256 wa) = h.best();
        assertEq(bid, 0);
        assertEq(ask, type(uint256).max);
        assertEq(wb, type(uint256).max); // worst bid of empty book = MAX (minimum() sentinel)
        assertEq(wa, 0);
    }

    function test_tree_extremeKeys() public {
        h.tInsert(1);
        h.tInsert(type(uint256).max);
        (uint256 sz, uint256 mn, uint256 mx,) = h.tView(1);
        assertEq(sz, 2);
        assertEq(mn, 1);
        assertEq(mx, type(uint256).max);
        assertEq(h.tNextBiggest(1), type(uint256).max);
        assertEq(h.tNextBiggest(type(uint256).max), type(uint256).max); // is maximum -> MAX sentinel
        assertEq(h.tNextSmallest(type(uint256).max), 1);
        assertEq(h.tNextSmallest(1), 0); // is minimum -> MIN sentinel
        // key absent and above maximum: returns 0 (Solady value(empty ptr)) rather than MAX sentinel
        h.tRemove(type(uint256).max);
        assertEq(h.tNextBiggest(5), 0, "absent key above max -> 0 (inconsistent sentinel)");
        // key absent and below minimum: 0 key reverts
        vm.expectRevert(BookRedBlackTreeLib.NodeKeyInvalid.selector);
        h.tNextSmallest(0);
        // zero cannot be inserted (Solady)
        vm.expectRevert();
        h.tInsert(0);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_tree_nextMatchesSorted(uint64[5] memory keys, uint64 probe) public {
        uint256[] memory ks = new uint256[](5);
        uint256 cnt;
        for (uint256 i; i < 5; ++i) {
            uint256 k = uint256(keys[i]) + 1;
            bool dup;
            for (uint256 j; j < cnt; ++j) if (ks[j] == k) dup = true;
            if (dup) continue;
            h.tInsert(k);
            ks[cnt++] = k;
        }
        uint256 p = ks[uint256(probe) % cnt];
        uint256 nb = type(uint256).max;
        uint256 ns = 0;
        for (uint256 j; j < cnt; ++j) {
            if (ks[j] > p && ks[j] < nb) nb = ks[j];
            if (ks[j] < p && ks[j] > ns) ns = ks[j];
        }
        assertEq(h.tNextBiggest(p), nb);
        assertEq(h.tNextSmallest(p), ns);
    }

    // =====================================================================
    // getNextOrders / getOrdersPaginated
    // =====================================================================

    function test_nextOrders_and_paginated() public {
        h.addOrder(1, Side.SELL, 1e14, 1e16);
        h.addOrder(2, Side.SELL, 1e14, 1e16);
        h.addOrder(3, Side.SELL, 3e14, 1e16);
        Order[] memory o = h.nextOrders(1, 10);
        // array is not truncated: trailing empty entries
        assertEq(o.length, 10);
        assertEq(o[2].id.unwrap(), 3);
        assertEq(o[3].id.unwrap(), 0);
        (Order[] memory r, Order memory nx) = h.paginated(1, 10);
        assertEq(r.length, 3, "paginated truncates");
        assertEq(nx.id.unwrap(), 0);
        (r, nx) = h.paginated(1, 2);
        assertEq(r.length, 2);
        assertEq(nx.id.unwrap(), 3);
        (r,) = h.paginated(1, 0);
        assertEq(r.length, 0);
        // bids: paginate goes to next smaller price
        h.addOrder(10, Side.BUY, 5e14, 1e16);
        h.addOrder(11, Side.BUY, 2e14, 1e16);
        (r, nx) = h.paginated(10, 5);
        assertEq(r.length, 2);
        assertEq(r[1].id.unwrap(), 11);
        // getNextOrders on BUY side walks to HIGHER bid prices (towards better bids), i.e. it reports
        // already-passed levels, unlike getOrdersPaginated
        o = h.nextOrders(11, 3);
        assertEq(o[1].id.unwrap(), 10);
        vm.expectRevert();
        h.nextOrders(999, 1); // non-existent start
    }

    // =====================================================================
    // CLOBManager internal assertions
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_assertValidSettings(uint8 maxL, uint256 minAmt, uint256 tick, uint256 lot, uint8 dec) public {
        uint256 baseSize = 10 ** uint256(bound(dec, 0, 30));
        SettingsParams memory s = SettingsParams(address(1), maxL, minAmt, tick, lot);
        bool zeroValue;
        // fullMulDiv reverts on overflow of the result
        (bool ok,) = address(m).call(abi.encodeCall(XManagerHarness.assertValidSettings, (s, baseSize)));
        if (ok) {
            assertGe(minAmt, 100);
            assertGt(maxL, 0);
            assertGt(tick, 0);
            assertGt(lot, 0);
            zeroValue = false;
        }
        zeroValue; // silence
    }

    function test_assertValidSettings_table() public {
        SettingsParams memory s = SettingsParams(address(1), 1, 100, 1e16, 1);
        m.assertValidSettings(s, 1e18); // 1e16*100/1e18 = 1 -> ok
        s.tickSize = 1e16 - 1;
        vm.expectRevert(CLOBManager.InvalidSettings.selector);
        m.assertValidSettings(s, 1e18); // 0 -> invalid
        s.tickSize = 1e16;
        s.minLimitOrderAmountInBase = 99;
        vm.expectRevert(CLOBManager.InvalidSettings.selector);
        m.assertValidSettings(s, 1e16);
        // lot size larger than min order is accepted (min order then unreachable below lot)
        s.minLimitOrderAmountInBase = 100;
        s.lotSizeInBase = type(uint256).max;
        m.assertValidSettings(s, 1e18);
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_tokenHash_symmetric(address a, address b) public {
        assertEq(m.tokenHash(a, b), m.tokenHash(b, a));
        if (a == b) vm.expectRevert(CLOBManager.InvalidPair.selector);
        else if (a == address(0) || b == address(0)) vm.expectRevert(CLOBManager.InvalidTokenAddress.selector);
        m.assertValidTokenPair(a, b);
    }

    // =====================================================================
    // HopLib.getHopType
    // =====================================================================

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_hopType(uint8 t, bytes memory rest) public {
        bytes memory hop = bytes.concat(bytes1(t), rest);
        if (t > 2) vm.expectRevert(); // enum conversion panic 0x21
        uint8 r = h.hopType(hop);
        if (t <= 2) assertEq(r, t);
    }

    function test_hopType_empty() public {
        vm.expectRevert();
        h.hopType("");
    }
}

contract XSharedLimits {
    XLibHarness h;

    constructor(XLibHarness _h) {
        h = _h;
    }

    function run() external {
        h.setExempt(address(this), true);
        h.incLimits(address(this), 2); // exempt: placed 2 (== max)
        h.setExempt(address(this), false);
        // exempt status is cached in transient storage per `who`; use a different non-exempt `who`
        h.incLimits(address(0xD00D), 1); // counter 2 >= max 2 and not exempt -> revert
    }
}
