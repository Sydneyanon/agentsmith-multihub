// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Reviewer G (practice review, Ekubo 2025-11). Real protocol contracts, no vm.store on protocol state.
// Only the ERC20 test tokens below are test doubles.

import {Test} from "forge-std/Test.sol";
import {ERC20} from "solady/tokens/ERC20.sol";

import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {Positions} from "../../../src/Positions.sol";
import {Orders} from "../../../src/Orders.sol";
import {Router} from "../../../src/Router.sol";
import {MIN_SQRT_RATIO} from "../../../src/types/sqrtRatio.sol";
import {stdError} from "forge-std/StdError.sol";
import {TWAMM, twammCallPoints} from "../../../src/extensions/TWAMM.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {QuoteDataFetcher, QuoteData, TickDelta} from "../../../src/lens/QuoteDataFetcher.sol";
import {
    TWAMMDataFetcher, PoolState as TwPoolState, getAllValidFutureTimes
} from "../../../src/lens/TWAMMDataFetcher.sol";
import {TokenDataFetcher} from "../../../src/lens/TokenDataFetcher.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {
    PoolConfig,
    createConcentratedPoolConfig,
    createStableswapPoolConfig,
    createFullRangePoolConfig,
    stableswapActiveLiquidityTickRange
} from "../../../src/types/poolConfig.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {toUint8} from "../../../src/types/callPoints.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {isTimeValid, nextValidTime, MAX_NUM_VALID_TIMES} from "../../../src/math/time.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {TWAMMStorageLayout} from "../../../src/libraries/TWAMMStorageLayout.sol";
import {TimeInfo} from "../../../src/types/timeInfo.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {IExposedStorage} from "../../../src/interfaces/IExposedStorage.sol";

contract GToken is ERC20 {
    string internal _n;

    constructor(string memory n_) {
        _n = n_;
    }

    function name() public view override returns (string memory) {
        return _n;
    }

    function symbol() public view override returns (string memory) {
        return _n;
    }

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}

contract GRevertingToken {
    function balanceOf(address) external pure returns (uint256) {
        revert("nope");
    }

    function allowance(address, address) external pure returns (uint256) {
        revert("nope");
    }
}

// returns 64 bytes from allowance (non standard): the fetcher skips it
contract GLongReturnToken {
    function balanceOf(address) external pure returns (uint256) {
        return 7;
    }

    function allowance(address, address) external pure returns (uint256, uint256) {
        return (5, 5);
    }
}

contract GLensTest is Test {
    using CoreLib for *;

    Core core;
    Positions positions;
    Orders orders;
    TWAMM twamm;
    QuoteDataFetcher qdf;
    TWAMMDataFetcher tdf;
    TokenDataFetcher tokdf;
    GToken t0;
    GToken t1;

    address alice = address(0xA11CE);

    function setUp() public {
        vm.warp(1_700_000_000);
        core = new Core();
        address twammAddr = address(uint160(toUint8(twammCallPoints())) << 152 | uint160(0x1234));
        deployCodeTo("out/TWAMM.sol/TWAMM.json", abi.encode(core), twammAddr);
        twamm = TWAMM(payable(twammAddr));
        positions = new Positions(core, address(this), 0, 0);
        orders = new Orders(core, ITWAMM(address(twamm)), address(this));
        qdf = new QuoteDataFetcher(core);
        tdf = new TWAMMDataFetcher(core, twamm);
        tokdf = new TokenDataFetcher();

        GToken a = new GToken("A");
        GToken b = new GToken("B");
        (t0, t1) = address(a) < address(b) ? (a, b) : (b, a);
        t0.mint(alice, 1e36);
        t1.mint(alice, 1e36);
        vm.startPrank(alice);
        t0.approve(address(positions), type(uint256).max);
        t1.approve(address(positions), type(uint256).max);
        t0.approve(address(orders), type(uint256).max);
        t1.approve(address(orders), type(uint256).max);
        vm.stopPrank();
    }

    function _key(PoolConfig c) internal view returns (PoolKey memory k) {
        k = PoolKey({token0: address(t0), token1: address(t1), config: c});
    }

    // ---------------------------------------------------------------- QuoteDataFetcher

    // sound check: negative ticks and negative liquidity deltas survive the assembly pack/unpack
    function test_G_quote_concentrated_negative_ticks_roundtrip() public {
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(k, -5000);
        vm.startPrank(alice);
        (,, uint128 l1,) = _mint(k, -10000, -2000, 1e18);
        (,, uint128 l2,) = _mint(k, -3000, 4000, 1e18);
        vm.stopPrank();

        PoolKey[] memory keys = new PoolKey[](1);
        keys[0] = k;
        QuoteData[] memory q = qdf.getQuoteData(keys, 2);
        assertEq(q[0].tick, -5000);
        assertEq(q[0].liquidity, l1);
        TickDelta[] memory t = q[0].ticks;
        assertEq(t.length, 4);
        assertEq(t[0].number, -10000);
        assertEq(int256(t[0].liquidityDelta), int256(uint256(l1)));
        assertEq(t[1].number, -3000);
        assertEq(int256(t[1].liquidityDelta), int256(uint256(l2)));
        assertEq(t[2].number, -2000);
        assertEq(int256(t[2].liquidityDelta), -int256(uint256(l1)));
        assertEq(t[3].number, 4000);
        assertEq(int256(t[3].liquidityDelta), -int256(uint256(l2)));
        // range reported is tick +- minBitmaps * spacing * 256
        assertEq(q[0].minTick, -5000 - 2 * 100 * 256);
        assertEq(q[0].maxTick, -5000 + 2 * 100 * 256);

        // with a small search window, ticks outside the window are omitted but the window is reported
        q = qdf.getQuoteData(keys, 0);
        assertEq(q[0].minTick, -5000);
        assertEq(q[0].maxTick, -5000);
        assertEq(q[0].ticks.length, 0);
    }

    // sound check: stableswap and full range pools report [lower,+L],[upper,-L] with total liquidity
    function test_G_quote_stableswap_and_fullrange() public {
        PoolKey memory ks = _key(createStableswapPoolConfig(uint64(1 << 60), 10, 0, address(0)));
        core.initializePool(ks, 0);
        PoolKey memory kf = _key(createFullRangePoolConfig(uint64(1 << 61), address(0)));
        core.initializePool(kf, 0);
        PoolKey memory kEmpty = _key(createFullRangePoolConfig(uint64(1 << 62), address(0)));
        core.initializePool(kEmpty, 0);
        PoolKey memory kUninit = _key(createFullRangePoolConfig(uint64(1 << 63), address(0)));

        (int32 lo, int32 hi) = _stableRange(ks.config);
        vm.startPrank(alice);
        (,, uint128 ls,) = _mint(ks, lo, hi, 1e18);
        (,, uint128 lf,) = _mint(kf, MIN_TICK, MAX_TICK, 1e18);
        vm.stopPrank();

        PoolKey[] memory keys = new PoolKey[](4);
        keys[0] = ks;
        keys[1] = kf;
        keys[2] = kEmpty;
        keys[3] = kUninit;
        QuoteData[] memory q = qdf.getQuoteData(keys, 5);
        assertEq(q[0].ticks.length, 2);
        assertEq(q[0].ticks[0].number, lo);
        assertEq(int256(q[0].ticks[0].liquidityDelta), int256(uint256(ls)));
        assertEq(q[0].ticks[1].number, hi);
        assertEq(int256(q[0].ticks[1].liquidityDelta), -int256(uint256(ls)));
        assertEq(q[1].ticks.length, 2);
        assertEq(q[1].ticks[0].number, MIN_TICK);
        assertEq(q[1].ticks[1].number, MAX_TICK);
        assertEq(int256(q[1].ticks[0].liquidityDelta), int256(uint256(lf)));
        assertEq(q[2].ticks.length, 0);
        assertEq(q[3].ticks.length, 0);
        assertEq(q[3].minTick, MIN_TICK);
        assertEq(q[3].maxTick, MAX_TICK);
    }

    // seen-low G-S01: getInitializedTicksInRange never terminates (runs out of gas) when fromTick < MIN_TICK,
    // because the bitmap search clamps to MIN_TICK and the loop sets toTick = MIN_TICK - 1 >= fromTick again.
    function test_G_S01_getInitializedTicksInRange_below_min_tick_never_ends() public {
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(k, 0);
        vm.prank(alice);
        _mint(k, -1000, 1000, 1e18);

        // within bounds: fine
        TickDelta[] memory t = qdf.getInitializedTicksInRange(k, MIN_TICK, MAX_TICK);
        assertEq(t.length, 2);

        // one tick below MIN_TICK: loops until out of gas
        (bool ok,) = address(qdf).call{gas: 5_000_000}(
            abi.encodeCall(QuoteDataFetcher.getInitializedTicksInRange, (k, MIN_TICK - 1, MAX_TICK))
        );
        assertFalse(ok, "expected out-of-gas");
    }

    // seen-low G-S02: getInitializedTicksInRange with a stableswap (non full range) config reads the stableswap
    // bits (amplification << 24) as a tick spacing far above MAX_TICK_SPACING; the bitmap math leaves the
    // documented safe range and the call never returns (out of gas) instead of returning the active range.
    // getQuoteData does not route stableswap pools here, so only direct callers of the external helper are hit.
    function test_G_S02_getInitializedTicksInRange_stableswap_does_not_return() public {
        PoolKey memory ks = _key(createStableswapPoolConfig(uint64(1 << 60), 10, 0, address(0)));
        core.initializePool(ks, 0);
        (int32 lo, int32 hi) = _stableRange(ks.config);
        vm.prank(alice);
        _mint(ks, lo, hi, 1e18);
        (bool ok,) = address(qdf).call{gas: 5_000_000}(
            abi.encodeCall(QuoteDataFetcher.getInitializedTicksInRange, (ks, -1000, 1000))
        );
        assertFalse(ok, "expected failure");
        // the quote path handles the same pool correctly
        PoolKey[] memory keys = new PoolKey[](1);
        keys[0] = ks;
        assertEq(qdf.getQuoteData(keys, 1)[0].ticks.length, 2);
    }

    // seen-low G-S04: a concentrated pool pushed to MIN_SQRT_RATIO has tick MIN_TICK - 1 (Core sets
    // tick = nextTick - 1 when moving down). getQuoteData with minBitmapsSearched == 0 then clamps minTick to
    // MIN_TICK while maxTick = MIN_TICK - 1, and assert(toTick >= fromTick) panics: the whole batch reverts.
    // Any user can push an empty concentrated pool to the minimum price for free (swap 1 wei, no liquidity).
    function test_G_S04_getQuoteData_panics_on_pool_at_min_price_with_zero_window() public {
        Router router = new Router(core);
        vm.prank(alice);
        t0.approve(address(router), type(uint256).max);

        PoolKey memory healthy = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(healthy, 0);
        vm.prank(alice);
        _mint(healthy, -1000, 1000, 1e18);

        PoolKey memory empty = _key(createConcentratedPoolConfig(uint64(1 << 60), 200, address(0)));
        core.initializePool(empty, 0);
        address attacker = address(0xBAD);
        vm.prank(attacker);
        router.swap(empty, false, int128(1), MIN_SQRT_RATIO, type(uint32).max);
        (, int32 tickNow,) = core.poolState(empty.toPoolId()).parse();
        assertEq(tickNow, MIN_TICK - 1, "pool tick below MIN_TICK");

        PoolKey[] memory keys = new PoolKey[](2);
        keys[0] = healthy;
        keys[1] = empty;
        vm.expectRevert(stdError.assertionError);
        qdf.getQuoteData(keys, 0);
        // a non-zero window works
        QuoteData[] memory q = qdf.getQuoteData(keys, 1);
        assertEq(q[1].tick, MIN_TICK - 1);
        assertEq(q[0].ticks.length, 2);
    }

    // ---------------------------------------------------------------- TWAMMDataFetcher

    function _twammKey() internal view returns (PoolKey memory) {
        return _key(createFullRangePoolConfig(uint64(1 << 58), address(twamm)));
    }

    function _order(bool isToken1, uint64 start, uint64 end, uint112 amount) internal {
        OrderKey memory ok_ = OrderKey({
            token0: address(t0), token1: address(t1), config: createOrderConfig(uint64(1 << 58), isToken1, start, end)
        });
        vm.prank(alice);
        orders.mintAndIncreaseSellAmount(ok_, amount, type(uint112).max);
    }

    function _validAfter(uint256 nowT, uint256 minT) internal pure returns (uint64) {
        uint256 t = nextValidTime(nowT, minT);
        require(t != 0, "no valid time");
        return uint64(t);
    }

    // State-over-time check: orders placed at different times, long idle gaps, the fetcher sees every pending
    // time with orders, and current rates + sum(deltas) == 0 (all orders end).
    function test_G_twamm_getPoolState_complete_over_time() public {
        PoolKey memory k = _twammKey();
        core.initializePool(k, 0);
        vm.prank(alice);
        _mint(k, MIN_TICK, MAX_TICK, 1e24);

        uint256 t = 1_700_000_000; // via_ir may reorder block.timestamp reads around vm.warp
        // order A: starts in the future, ends far away
        uint64 sA = _validAfter(t, t + 5000);
        uint64 eA = _validAfter(t, t + 300 days);
        _order(false, sA, eA, 1e20);
        // order B: active now, short
        uint64 eB = _validAfter(t, t + 3000);
        _order(true, 0, eB, 1e19);

        // idle for 200 days without any execution
        uint256 t2 = t + 200 days;
        vm.warp(t2);
        // order C placed now (this executes virtual orders), ends at a time only valid relative to t2
        uint64 eC = _validAfter(t2, t2 + 700);
        _order(true, 0, eC, 1e18);
        uint64 sD = _validAfter(t2, t2 + 100 days);
        uint64 eD = _validAfter(t2, t2 + 3000 days);
        _order(false, sD, eD, 1e18);

        // idle again, past eC but before eA
        vm.warp(t2 + 50 days);
        TwPoolState memory st = tdf.getPoolState(k);
        assertEq(st.lastVirtualOrderExecutionTime, t2, "last exec time");

        int256 sum0 = int256(uint256(st.saleRateToken0));
        int256 sum1 = int256(uint256(st.saleRateToken1));
        bool sawEC;
        bool sawEA;
        bool sawSD;
        bool sawED;
        for (uint256 i = 0; i < st.saleRateDeltas.length; i++) {
            sum0 += st.saleRateDeltas[i].saleRateDelta0;
            sum1 += st.saleRateDeltas[i].saleRateDelta1;
            if (st.saleRateDeltas[i].time == eC) sawEC = true;
            if (st.saleRateDeltas[i].time == eA) sawEA = true;
            if (st.saleRateDeltas[i].time == sD) sawSD = true;
            if (st.saleRateDeltas[i].time == eD) sawED = true;
            if (i > 0) assertGt(st.saleRateDeltas[i].time, st.saleRateDeltas[i - 1].time);
        }
        assertTrue(sawEC && sawEA && sawSD && sawED, "missing a pending time");
        assertEq(sum0, 0, "token0 deltas do not close");
        assertEq(sum1, 0, "token1 deltas do not close");

        // the non-view variant is callable by anyone and brings the state to now
        vm.prank(address(0xBEEF));
        TwPoolState memory st2 = tdf.executeVirtualOrdersAndGetPoolState(k);
        assertEq(st2.lastVirtualOrderExecutionTime, t2 + 50 days);
        int256 s0 = int256(uint256(st2.saleRateToken0));
        int256 s1 = int256(uint256(st2.saleRateToken1));
        for (uint256 i = 0; i < st2.saleRateDeltas.length; i++) {
            assertGt(st2.saleRateDeltas[i].time, t2 + 50 days);
            s0 += st2.saleRateDeltas[i].saleRateDelta0;
            s1 += st2.saleRateDeltas[i].saleRateDelta1;
        }
        assertEq(s0, 0);
        assertEq(s1, 0);
    }

    // seen-low G-S03: getPoolState on a pool that is not a TWAMM pool (or not initialized) returns a state with a
    // fabricated lastVirtualOrderExecutionTime (block.timestamp - uint32(block.timestamp)) instead of reverting
    function test_G_S03_twamm_getPoolState_non_twamm_pool() public {
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(k, 7);
        TwPoolState memory st = tdf.getPoolState(k);
        assertEq(st.tick, 7);
        assertEq(st.lastVirtualOrderExecutionTime, block.timestamp - uint32(block.timestamp));
        assertEq(st.saleRateDeltas.length, 0);
    }

    // sound: getAllValidFutureTimes returns strictly increasing valid times, never more than MAX_NUM_VALID_TIMES,
    // and contains every valid time in (now, now + 2^32)
    function testFuzz_G_allValidFutureTimes(uint64 nowT, uint32 offset) public pure {
        nowT = uint64(bound(nowT, 0, type(uint64).max - type(uint32).max - 1));
        uint64[] memory times = getAllValidFutureTimes(nowT);
        assertLe(times.length, MAX_NUM_VALID_TIMES);
        for (uint256 i = 0; i < times.length; i++) {
            assertTrue(isTimeValid(nowT, times[i]));
            assertGt(times[i], nowT);
            if (i > 0) assertGt(times[i], times[i - 1]);
        }
        uint256 cand = nextValidTime(nowT, uint256(nowT) + uint256(offset));
        if (cand != 0) {
            bool found;
            for (uint256 i = 0; i < times.length; i++) {
                if (times[i] == cand) found = true;
            }
            assertTrue(found, "valid time missing");
        }
    }

    // sound: a time valid when an order was placed stays valid as the clock (last execution time) moves forward,
    // so enumerating from the last execution time sees every pending order time
    function testFuzz_G_validity_monotone(uint64 placeT, uint32 dist, uint64 later) public pure {
        placeT = uint64(bound(placeT, 0, type(uint64).max >> 2));
        uint256 T = nextValidTime(placeT, uint256(placeT) + bound(dist, 0, type(uint32).max - 1));
        if (T == 0) return;
        assertTrue(isTimeValid(placeT, T));
        later = uint64(bound(later, placeT, T - 1));
        assertTrue(isTimeValid(later, T), "valid order time became invalid later");
        // and the fetcher enumeration from `later` includes it
        uint64[] memory times = getAllValidFutureTimes(later);
        bool found;
        for (uint256 i = 0; i < times.length; i++) {
            if (times[i] == T) found = true;
        }
        assertTrue(found, "pending time not enumerated");
    }

    // ---------------------------------------------------------------- TokenDataFetcher

    // sound/seen: reverting or non-standard tokens are skipped; native and ERC20 balances and allowances returned
    function test_G_tokenDataFetcher_mixed_tokens() public {
        GRevertingToken rev = new GRevertingToken();
        GLongReturnToken lng = new GLongReturnToken();
        vm.deal(alice, 3 ether);
        vm.prank(alice);
        t0.approve(address(0xDEAD), 11);

        address[] memory tokens = new address[](5);
        tokens[0] = address(0); // native
        tokens[1] = address(t0);
        tokens[2] = address(rev);
        tokens[3] = address(lng);
        tokens[4] = address(0xC0FFEE); // no code
        address[] memory spenders = new address[](2);
        spenders[0] = address(positions);
        spenders[1] = address(0xDEAD);

        (TokenDataFetcher.Balance[] memory b, TokenDataFetcher.Allowance[] memory a) =
            tokdf.getNonzeroBalancesAndAllowances(alice, tokens, spenders);
        assertEq(b.length, 3);
        assertEq(b[0].token, address(0));
        assertEq(b[0].amount, 3 ether);
        assertEq(b[1].token, address(t0));
        assertEq(b[1].amount, 1e36);
        assertEq(b[2].token, address(lng));
        assertEq(b[2].amount, 7);
        assertEq(a.length, 2);
        assertEq(a[0].spender, address(positions));
        assertEq(a[0].amount, type(uint256).max);
        assertEq(a[1].spender, address(0xDEAD));
        assertEq(a[1].amount, 11);
    }

    // ---------------------------------------------------------------- helpers

    function _stableRange(PoolConfig c) internal pure returns (int32 lo, int32 hi) {
        (lo, hi) = stableswapActiveLiquidityTickRange(c);
    }

    function _mint(PoolKey memory k, int32 lo, int32 hi, uint128 amt)
        internal
        returns (uint256 id, uint128 liq, uint128 l, uint128 a1)
    {
        (id, liq,, a1) = positions.mintAndDeposit(k, lo, hi, amt, amt, 0);
        l = liq;
        // return liquidity in 3rd slot for convenience
        return (id, liq, liq, a1);
    }
}

