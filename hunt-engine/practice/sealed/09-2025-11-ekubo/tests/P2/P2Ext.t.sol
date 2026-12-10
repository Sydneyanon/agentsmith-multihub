// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 2: new tests for F-S05..F-S11, F-S13, F-S14.

import {console2} from "forge-std/console2.sol";
import {FBase} from "../F/FBase.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";

import {ICore} from "../../../src/interfaces/ICore.sol";
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";
import {PriceFetcher, InvalidNumIntervals} from "../../../src/lens/PriceFetcher.sol";
import {ERC7726} from "../../../src/lens/ERC7726.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {createConcentratedPoolConfig, createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {MIN_TICK, MAX_TICK, MAX_TICK_SPACING, NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";

contract P2ExtTest is FBase {
    using CoreLib for ICore;

    address lp = makeAddr("p2lp");
    address u1 = makeAddr("p2u1");
    address u2 = makeAddr("p2u2");

    function _mevPool() internal returns (PoolKey memory pk) {
        fund(lp, 1e30);
        fund(u1, 1e30);
        fund(u2, 1e30);
        pk = mevPoolKey(100);
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        positions.mintAndDeposit(pk, -100000, 100000, 1e24, 1e24, 0);
    }

    function _savedMev(PoolKey memory pk) internal view returns (uint128 s0, uint128 s1) {
        (s0, s1) = ICore(payable(address(core))).savedBalances(address(mev), token0, token1, PoolId.unwrap(pk.toPoolId()));
    }

    // F-S05: MEVCapture docs say the fee depends on the priority fee; the swap result is identical at 1 wei and 1000 gwei.
    function test_P2_F_S05_mevFeeIgnoresPriorityFee() public {
        PoolKey memory pk = _mevPool();
        vm.warp(block.timestamp + 1);
        vm.fee(0);
        uint256 snap = vm.snapshotState();
        vm.txGasPrice(1);
        uint256 b = bal1(u1);
        vm.prank(u1);
        router.swap(pk, false, int128(1e22), SqrtRatio.wrap(0), 0, type(int256).min);
        uint256 outLow = bal1(u1) - b;
        vm.revertToState(snap);
        vm.txGasPrice(1000 gwei);
        b = bal1(u1);
        vm.prank(u1);
        router.swap(pk, false, int128(1e22), SqrtRatio.wrap(0), 0, type(int256).min);
        uint256 outHigh = bal1(u1) - b;
        console2.log("F-S05 output at priority 1 wei / 1000 gwei:", outLow, outHigh);
        assertEq(outLow, outHigh);
    }

    // F-S06: IOracle says FullRangePoolOnly is thrown when "tick spacing is not the maximum allowed value";
    // a concentrated pool WITH the maximum tick spacing is rejected with that error.
    function test_P2_F_S06_oracleRejectsMaxSpacing() public {
        MockERC20 tok = new MockERC20("T", "T", 18);
        PoolKey memory pk = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS,
            token1: address(tok),
            config: createConcentratedPoolConfig(0, MAX_TICK_SPACING, address(oracle))
        });
        vm.expectRevert(IOracle.FullRangePoolOnly.selector);
        ICore(payable(address(core))).initializePool(pk, 0);
    }

    function _oraclePool(bool expand) internal returns (PoolKey memory pk, MockERC20 tok) {
        tok = new MockERC20("T", "T", 18);
        pk = PoolKey({token0: NATIVE_TOKEN_ADDRESS, token1: address(tok), config: createFullRangePoolConfig(0, address(oracle))});
        tok.mint(lp, 1e30);
        vm.deal(lp, 1e30);
        vm.startPrank(lp);
        tok.approve(address(positions), type(uint256).max);
        tok.approve(address(router), type(uint256).max);
        if (expand) oracle.expandCapacity(address(tok), 10);
        positions.maybeInitializePool(pk, 0);
        positions.mintAndDeposit{value: 1e24}(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        vm.stopPrank();
    }

    // F-S07: less than one period of data -> revert instead of empty array.
    function test_P2_F_S07_availableAveragesRevertInsteadOfEmpty() public {
        (, MockERC20 tok) = _oraclePool(true);
        uint256 t0 = 1 << 20; // earliest snapshot
        PriceFetcher pf = new PriceFetcher(IOracle(address(oracle)));
        // case A: rounded-up start (1048600) <= endTime but less than a full period -> numIntervals 0
        vm.warp(t0 + 50);
        vm.expectRevert(InvalidNumIntervals.selector);
        pf.getAvailableHistoricalPeriodAverages(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0 + 50), 5, 100);
        // case B: rounded-up start > endTime -> uint64 underflow panic
        vm.warp(t0 + 10);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        pf.getAvailableHistoricalPeriodAverages(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0 + 10), 5, 100);
    }

    // F-S08: (numIntervals - 1) * period in uint32. Overflow needs a window >= 2^32 s (> 136 years).
    function test_P2_F_S08_volatilityUint32Overflow() public {
        (, MockERC20 tok) = _oraclePool(true);
        PriceFetcher pf = new PriceFetcher(IOracle(address(oracle)));
        uint32 period = uint32(1) << 31;
        vm.warp(uint256(1 << 20) + 3 * uint256(period) + 10);
        uint64 endT = uint64(uint256(1 << 20) + 3 * uint256(period) + 10);
        (bool okH,) = address(pf).staticcall(
            abi.encodeCall(PriceFetcher.getHistoricalPeriodAverages, (NATIVE_TOKEN_ADDRESS, address(tok), endT, 3, period))
        );
        console2.log("F-S08 getHistoricalPeriodAverages ok:", okH);
        (bool ok, bytes memory ret) = address(pf).staticcall(
            abi.encodeCall(
                PriceFetcher.getRealizedVolatilityOverPeriod,
                (NATIVE_TOKEN_ADDRESS, address(tok), endT, 3, period, 1 days)
            )
        );
        console2.log("F-S08 call ok:", ok);
        console2.logBytes(ret);
        assertFalse(ok);
    }

    // F-S09: getQuote at an extreme tick. Anyone can initialize the oracle pool of a token at any tick.
    function test_P2_F_S09_erc7726ExtremeTick() public {
        MockERC20 tok = new MockERC20("T", "T", 18);
        PoolKey memory pk =
            PoolKey({token0: NATIVE_TOKEN_ADDRESS, token1: address(tok), config: createFullRangePoolConfig(0, address(oracle))});
        ICore(payable(address(core))).initializePool(pk, MAX_TICK);
        ERC7726 q = new ERC7726(IOracle(address(oracle)), address(1), address(2), NATIVE_TOKEN_ADDRESS, 60);
        vm.warp(block.timestamp + 60);
        (bool ok, bytes memory ret) =
            address(q).staticcall(abi.encodeCall(ERC7726.getQuote, (1, NATIVE_TOKEN_ADDRESS, address(tok))));
        console2.log("F-S09 getQuote(1 wei) at MAX_TICK ok:", ok);
        console2.logBytes(ret);
        assertTrue(ok, "no revert at MAX_TICK for normal amounts");
        uint256 v = q.getQuote(1e18, NATIVE_TOKEN_ADDRESS, address(tok));
        console2.log("F-S09 getQuote(1e18) at MAX_TICK:", v);
        // only when the true quote exceeds 2^256 (baseAmount >= 2^129 here) does it revert
        (ok,) = address(q).staticcall(abi.encodeCall(ERC7726.getQuote, (uint256(1) << 129, NATIVE_TOKEN_ADDRESS, address(tok))));
        assertFalse(ok);
    }

    // F-S10: snapshot slot (token<<32|i) equals Counts slot of address (token<<32|i) only if token < 2^128.
    function test_P2_F_S10_oracleSlotCollisionNeedsTinyAddress() public {
        MockERC20 tok = new MockERC20("T", "T", 18);
        assertGt(uint160(address(tok)), uint160(1) << 128, "real deployed tokens are far above 2^128");
        // (token << 32) | i overflows 160 bits for any such token, so it can never be another token's Counts slot
        assertGt((uint256(uint160(address(tok))) << 32), type(uint160).max);
    }

    // F-S11: default capacity 1 -> each snapshot overwrites the previous; TWAP over any past window reverts.
    function test_P2_F_S11_defaultCapacityOneTwapReverts() public {
        (PoolKey memory pk, MockERC20 tok) = _oraclePool(false);
        uint256 t0 = 1 << 20;
        vm.warp(t0 + 100);
        vm.prank(lp);
        router.swap{value: 1e18}(pk, false, int128(1e18), SqrtRatio.wrap(0), 0, type(int256).min);
        vm.warp(t0 + 200);
        PriceFetcher pf = new PriceFetcher(IOracle(address(oracle)));
        vm.expectRevert(abi.encodeWithSelector(IOracle.NoPreviousSnapshotExists.selector, address(tok), t0 + 50));
        pf.getAveragesOverPeriod(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0 + 50), uint64(t0 + 200));
        // only windows starting after the last swap work
        pf.getAveragesOverPeriod(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0 + 150), uint64(t0 + 200));
    }

    // F-S13: within one block, a swap that moves the price back toward tickLast pays ~no MEV fee.
    function test_P2_F_S13_sameBlockReversalPaysLittle() public {
        PoolKey memory pk = _mevPool();
        vm.warp((1 << 20) + 1);
        // A: big swap down (sell token0)
        vm.prank(u1);
        router.swap(pk, false, int128(5e22), SqrtRatio.wrap(0), 0, type(int256).min);
        int32 tickA = ICore(payable(address(core))).poolState(pk.toPoolId()).tick();
        uint256 snap = vm.snapshotState();
        // B in the same block: buy back with token1
        (uint128 s0Before,) = _savedMev(pk);
        uint256 b = bal0(u2);
        vm.prank(u2);
        router.swap(pk, true, int128(4e22), SqrtRatio.wrap(0), 0, type(int256).min);
        uint256 outSame = bal0(u2) - b;
        (uint128 s0After,) = _savedMev(pk);
        uint256 feeSame = s0After - s0Before;
        vm.revertToState(snap);
        // B in the next block
        vm.warp((1 << 20) + 2);
        (s0Before,) = _savedMev(pk);
        b = bal0(u2);
        vm.prank(u2);
        router.swap(pk, true, int128(4e22), SqrtRatio.wrap(0), 0, type(int256).min);
        uint256 outNext = bal0(u2) - b;
        (s0After,) = _savedMev(pk);
        console2.log("F-S13 tick after A:");
        console2.logInt(tickA);
        console2.log("F-S13 B output same block / next block:", outSame, outNext);
        console2.log("F-S13 B extra fee same block:", feeSame);
        assertGt(outSame, outNext, "same-block reversal pays less MEV fee");
    }

    // F-S14: exact-out swap whose additional fee reaches ~100% reverts in amountBeforeFee.
    function test_P2_F_S14_exactOutHugeMoveReverts() public {
        PoolKey memory pk = _mevPool();
        vm.warp(block.timestamp + 1);
        uint256 snap = vm.snapshotState();
        vm.prank(u1);
        vm.expectRevert();
        router.swap(pk, true, -int128(5e23), SqrtRatio.wrap(0), 0, type(int256).min);
        vm.revertToState(snap);
        // the exact-in path with a similar move does not revert, the user receives ~nothing
        uint256 b = bal1(u1);
        vm.prank(u1);
        router.swap(pk, false, int128(6e23), SqrtRatio.wrap(0), 0, type(int256).min);
        console2.log("F-S14 exact-in output for 6e23 token0:", bal1(u1) - b);
        // smaller exact-out works
        vm.revertToState(snap);
        vm.prank(u1);
        router.swap(pk, true, -int128(1e21), SqrtRatio.wrap(0), 0, type(int256).min);
    }
}
