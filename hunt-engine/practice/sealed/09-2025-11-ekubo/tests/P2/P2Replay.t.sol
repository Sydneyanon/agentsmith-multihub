// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 2: replays of reviewer tests (copied verbatim in substance from E/F/G folders; bases imported read-only).

import {Test} from "forge-std/Test.sol";
import {console2} from "forge-std/console2.sol";
import {FBase} from "../F/FBase.sol";
import {ForwardSwapper, MockLike} from "../F/FSeen.t.sol";
import {GToken} from "../G/GLens.t.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";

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
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";
import {TWAMM, twammCallPoints} from "../../../src/extensions/TWAMM.sol";
import {PriceFetcher} from "../../../src/lens/PriceFetcher.sol";
import {QuoteDataFetcher, QuoteData, TickDelta} from "../../../src/lens/QuoteDataFetcher.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {
    PoolConfig,
    createConcentratedPoolConfig,
    createFullRangePoolConfig,
    createStableswapPoolConfig,
    stableswapActiveLiquidityTickRange
} from "../../../src/types/poolConfig.sol";
import {toUint8} from "../../../src/types/callPoints.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {MIN_TICK, MAX_TICK, NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";
import {computeSaleRate, computeAmountFromSaleRate} from "../../../src/math/twamm.sol";

/// F-S01, F-S02, F-S03, F-S04, E-S03 replays (FBase deployment: Core, MEVCapture, TWAMM, Oracle, Positions, Orders, MEVCaptureRouter)
contract P2ReplayF is FBase {
    using CoreLib for ICore;

    address u1 = makeAddr("p2u1");
    address lp = makeAddr("p2lp");
    address bot = makeAddr("p2bot");

    // F-S01 (copy of FSeen.test_seen_mevForwardForeignPoolFeeStuck)
    function test_P2_F_S01_mevForwardForeignPoolFeeStuck() public {
        fund(u1, 1e30);
        fund(lp, 1e30);
        PoolKey memory pk =
            PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))});
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, -100000, 100000, 1e24, 1e24, 0);
        ForwardSwapper fs = new ForwardSwapper(core, address(mev));
        MockLike(token0).mint(address(fs), 1e22);
        fs.go(pk, 1e21);
        (, uint128 s1) =
            ICore(payable(address(core))).savedBalances(address(mev), token0, token1, PoolId.unwrap(pk.toPoolId()));
        console2.log("F-S01 extra fee stuck under MEVCapture:", s1);
        assertGt(s1, 0);
        vm.warp((1 << 20) + 100);
        vm.expectRevert();
        mev.accumulatePoolFees(pk);
    }

    function _twammPoolWithLiquidity() internal returns (PoolKey memory pk) {
        pk = twammPoolKey();
        fund(lp, 1e30);
        fund(u1, 1e30);
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
    }

    // F-S02 (copy of FSeen.test_seen_amountSoldBeforeStart)
    function test_P2_F_S02_amountSoldBeforeStart() public {
        _twammPoolWithLiquidity();
        uint64 T = uint64(1 << 20);
        OrderKey memory ok = OrderKey({
            token0: token0, token1: token1, config: createOrderConfig(FEE_30BPS, false, T + 4096, T + 8192)
        });
        vm.prank(u1);
        (uint256 id,) = orders.mintAndIncreaseSellAmount(ok, 1e18, type(uint112).max);
        vm.warp(T + 1000);
        vm.prank(u1);
        orders.increaseSellAmount(id, ok, 1e18, type(uint112).max);
        (, uint256 amountSold,,) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, ok);
        console2.log("F-S02 amountSold reported before start:", amountSold);
        assertGt(amountSold, 0);
        assertLt(block.timestamp, T + 4096, "order has not started");
    }

    function _oraclePool() internal returns (PoolKey memory pk, MockERC20 tok) {
        tok = new MockERC20("T", "T", 18);
        pk = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tok), config: createFullRangePoolConfig(0, address(oracle))
        });
        tok.mint(lp, 1e30);
        vm.deal(lp, 1e30);
        vm.startPrank(lp);
        tok.approve(address(positions), type(uint256).max);
        tok.approve(address(router), type(uint256).max);
        oracle.expandCapacity(address(tok), 10);
        positions.maybeInitializePool(pk, 0);
        positions.mintAndDeposit{value: 1e24}(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        vm.stopPrank();
    }

    // F-S03 (copy of FSeen2.test_seen_refundNativeTokenAnyoneTakesLeftover)
    function test_P2_F_S03_refundNativeTokenAnyoneTakesLeftover() public {
        (PoolKey memory pk,) = _oraclePool();
        vm.prank(lp);
        positions.mintAndDeposit{value: 3e24}(pk, MIN_TICK, MAX_TICK, 2e24, 1e24, 0);
        uint256 left = address(positions).balance;
        console2.log("F-S03 ETH left in Positions:", left);
        uint256 b = bot.balance;
        vm.prank(bot);
        positions.refundNativeToken();
        assertEq(bot.balance - b, left);
        assertGt(left, 0);
    }

    // F-S04 (copy of FSeen2.test_seen_twapNegativeTickRoundsTowardZero)
    function test_P2_F_S04_twapNegativeTickRoundsTowardZero() public {
        (PoolKey memory pk, MockERC20 tok) = _oraclePool();
        uint256 t0 = 1 << 20;
        vm.warp(t0 + 1);
        vm.deal(lp, 1e30);
        vm.prank(lp);
        router.swap{value: 1e21}(pk, false, int128(1e21), SqrtRatio.wrap(0), 0, type(int256).min);
        int32 x = ICore(payable(address(core))).poolState(pk.toPoolId()).tick();
        vm.warp(t0 + 3);
        PriceFetcher pf = new PriceFetcher(IOracle(address(oracle)));
        PriceFetcher.PeriodAverage memory avg =
            pf.getAveragesOverPeriod(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0), uint64(t0 + 3));
        console2.log("F-S04 tick after swap / reported average:");
        console2.logInt(x);
        console2.logInt(avg.tick);
        int256 num = int256(x) * 2;
        int256 trunc = num / 3;
        int256 floorv = num % 3 == 0 ? trunc : trunc - 1;
        assertEq(int256(avg.tick), trunc);
        assertTrue(num % 3 != 0, "pick a non-divisible case");
        assertEq(int256(avg.tick), floorv + 1, "rounded toward zero, one tick above floor");
    }

    // E-S03: RevenueBuybacks.roll with ETH: does sale-rate rounding leave ETH dust in Orders?
    function test_P2_E_S03_rollEthDustSweepable() public {
        address owner_ = makeAddr("bbowner");
        MockERC20 buy = new MockERC20("BUY", "BUY", 18);
        RevenueBuybacks bb = new RevenueBuybacks(owner_, IOrders(address(orders)), address(buy));
        PoolKey memory pk = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(buy), config: createFullRangePoolConfig(FEE_30BPS, address(twamm))
        });
        buy.mint(lp, 1e30);
        vm.deal(lp, 1e30);
        vm.startPrank(lp);
        buy.approve(address(positions), type(uint256).max);
        positions.maybeInitializePool(pk, 0);
        positions.mintAndDeposit{value: 1e24}(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        vm.stopPrank();

        vm.prank(owner_);
        bb.configure(NATIVE_TOKEN_ADDRESS, 1 days, 1 hours, FEE_30BPS);

        uint256[5] memory amounts = [uint256(1e18 + 12345), 7e17 + 3, 333333333333333333, 1, 99999999999999999999];
        for (uint256 i = 0; i < 5; i++) {
            vm.warp((1 << 20) + 600 * i + 7 * i);
            vm.deal(address(bb), amounts[i]);
            bb.roll(NATIVE_TOKEN_ADDRESS); // anyone can call roll
            assertEq(address(bb).balance, 0, "all ETH sent to Orders");
        }
        console2.log("E-S03 ETH dust left in Orders after 5 rolls:", address(orders).balance);
        assertEq(address(orders).balance, 0, "no dust: ceil(floor(a*2^32/d)*d/2^32) == a for d < 2^32");
    }

    // E-S03 math: for any duration < 2^32 the round trip returns exactly the amount (no dust)
    function testFuzz_P2_E_S03_saleRateRoundTripExact(uint80 amount, uint32 duration) public pure {
        vm.assume(duration > 0 && amount > 0);
        uint256 rate = computeSaleRate(amount, duration);
        vm.assume(rate < (uint256(1) << 112));
        assertEq(computeAmountFromSaleRate(rate, duration, true), amount);
    }
}

/// E-S04, E-S06 replays (copy of ESeen tests)
contract P2ReplayE is Test {
    Core core;
    Router router;
    Positions positions;
    MockERC20 tB;
    address attacker = makeAddr("attacker");
    uint64 constant FEE_03 = 55340232221128654;

    function setUp() public {
        core = new Core();
        router = new Router(ICore(payable(address(core))));
        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);
        tB = new MockERC20("B", "B", 18);
    }

    function test_P2_E_S06_zeroLiquidityNativeSwapReverts() public {
        PoolKey memory key = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))
        });
        positions.maybeInitializePool(key, 0);
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSignature("DebtsNotZeroed(uint256)", uint256(0)));
        router.swap{value: 1 ether}(key, false, int128(1 ether), tickToSqrtRatio(-1000), uint256(0), type(int256).min);
    }

    function test_P2_E_S04_withdrawAndRollRequiresBoth() public {
        address owner_ = makeAddr("owner");
        Orders orders = new Orders(ICore(payable(address(core))), ITWAMM(address(0xBEEF)), owner_);
        MockERC20 buy = new MockERC20("BUY", "BUY", 18);
        MockERC20 rev = new MockERC20("REV", "REV", 18);
        RevenueBuybacks bb = new RevenueBuybacks(owner_, IOrders(address(orders)), address(buy));
        PositionsOwner po = new PositionsOwner(owner_, IPositions(address(positions)), IRevenueBuybacks(address(bb)));
        positions.transferOwnership(address(po));
        (address t0, address t1) =
            address(rev) < address(tB) ? (address(rev), address(tB)) : (address(tB), address(rev));

        vm.prank(owner_);
        bb.configure(address(rev), 1 days, 1 hours, FEE_03);
        vm.expectRevert(PositionsOwner.RevenueTokenNotConfigured.selector);
        po.withdrawAndRoll(t0, t1);

        vm.prank(owner_);
        bb.configure(address(tB), 1 days, 1 hours, FEE_03);
        po.withdrawAndRoll(t0, t1);
    }
}

/// G-S01, G-S02 replays (copy of GLens tests and their setUp)
contract P2ReplayG is Test {
    Core core;
    Positions positions;
    QuoteDataFetcher qdf;
    GToken t0;
    GToken t1;
    address alice = address(0xA11CE);

    function setUp() public {
        vm.warp(1_700_000_000);
        core = new Core();
        positions = new Positions(core, address(this), 0, 0);
        qdf = new QuoteDataFetcher(core);
        GToken a = new GToken("A");
        GToken b = new GToken("B");
        (t0, t1) = address(a) < address(b) ? (a, b) : (b, a);
        t0.mint(alice, 1e36);
        t1.mint(alice, 1e36);
        vm.startPrank(alice);
        t0.approve(address(positions), type(uint256).max);
        t1.approve(address(positions), type(uint256).max);
        vm.stopPrank();
    }

    function _key(PoolConfig c) internal view returns (PoolKey memory k) {
        k = PoolKey({token0: address(t0), token1: address(t1), config: c});
    }

    function test_P2_G_S01_belowMinTickNeverEnds() public {
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(k, 0);
        vm.prank(alice);
        positions.mintAndDeposit(k, -1000, 1000, 1e18, 1e18, 0);
        TickDelta[] memory t = qdf.getInitializedTicksInRange(k, MIN_TICK, MAX_TICK);
        assertEq(t.length, 2);
        uint256 g0 = gasleft();
        (bool ok,) = address(qdf).call{gas: 5_000_000}(
            abi.encodeCall(QuoteDataFetcher.getInitializedTicksInRange, (k, MIN_TICK - 1, MAX_TICK))
        );
        console2.log("G-S01 gas burned by failing call:", g0 - gasleft());
        assertFalse(ok, "expected out-of-gas");
    }

    function test_P2_G_S02_stableswapDoesNotReturn() public {
        PoolKey memory ks = _key(createStableswapPoolConfig(uint64(1 << 60), 10, 0, address(0)));
        core.initializePool(ks, 0);
        (int32 lo, int32 hi) = stableswapActiveLiquidityTickRange(ks.config);
        vm.prank(alice);
        positions.mintAndDeposit(ks, lo, hi, 1e18, 1e18, 0);
        uint256 g0 = gasleft();
        (bool ok,) = address(qdf).call{gas: 5_000_000}(
            abi.encodeCall(QuoteDataFetcher.getInitializedTicksInRange, (ks, -1000, 1000))
        );
        console2.log("G-S02 gas burned by failing call:", g0 - gasleft());
        assertFalse(ok, "expected failure");
        PoolKey[] memory keys = new PoolKey[](1);
        keys[0] = ks;
        assertEq(qdf.getQuoteData(keys, 1)[0].ticks.length, 2);
    }
}
