// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 1: small tests for seen items that need no pool flow.

import {Test, stdError} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {IExposedStorage} from "../../../src/interfaces/IExposedStorage.sol";
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";
import {ExposedStorageLib} from "../../../src/libraries/ExposedStorageLib.sol";
import {OracleLib} from "../../../src/libraries/OracleLib.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {Position} from "../../../src/types/position.sol";
import {FeesPerLiquidity, feesPerLiquidityFromAmounts} from "../../../src/types/feesPerLiquidity.sol";
import {liquidityDeltaToAmountDelta, maxLiquidity} from "../../../src/math/liquidity.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {computeAmountFromSaleRate} from "../../../src/math/twamm.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";

contract P1PureTest is Test {
    // ---------------- A-S01 ----------------
    function test_AS01_exposedStorageOnNonContractReturnsScratch() public {
        IExposedStorage eoa = IExposedStorage(makeAddr("not-a-contract"));
        bytes32 slot = bytes32(uint256(0x1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff));
        bytes32 r = ExposedStorageLib.sload(eoa, slot);
        bytes32 expected = bytes32((uint256(0x380eb4e0) << 224) | (uint256(slot) >> 32));
        assertEq(r, expected, "sload on EOA returns selector||slot[0:28] instead of reverting");
        bytes32 t = ExposedStorageLib.tload(eoa, slot);
        assertEq(t, bytes32((uint256(0xed832830) << 224) | (uint256(slot) >> 32)), "tload same");
        (bytes32 r0, bytes32 r1) = ExposedStorageLib.sload(eoa, bytes32(uint256(7)), bytes32(uint256(9)));
        assertTrue(r0 != 0 || r1 != 0, "two-slot read returns leftover calldata words");
        emit log_named_bytes32("sload(EOA, slot)", r);
    }

    // ---------------- A-S03 ----------------
    function test_AS03_tickSearchWithZeroSpacing() public {
        Core core = new Core();
        PoolId pid = PoolId.wrap(keccak256("any pool"));
        (int32 nt, bool ni) = core.nextInitializedTick(pid, 1000, 0, 5);
        assertEq(nt, 0, "next initialized tick after 1000 is reported as 0 (below fromTick)");
        assertFalse(ni);
        (int32 pt, bool pi) = core.prevInitializedTick(pid, -1000, 0, 5);
        assertEq(pt, 0, "prev initialized tick before -1000 is reported as 0 (above fromTick)");
        assertFalse(pi);
    }

    // ---------------- A-S08 ----------------
    function maxLiqHelper(int32 tickBound, int32 currentTick) external pure returns (uint128) {
        SqrtRatio b = tickToSqrtRatio(tickBound);
        return maxLiquidity(tickToSqrtRatio(currentTick), b, b, 1e18, 1e18);
    }

    function test_AS08_maxLiquidityEqualBoundsPanics() public {
        vm.expectRevert(stdError.divisionError);
        this.maxLiqHelper(100, 200); // above range: maxLiquidityForToken1 divides by (upper - lower) == 0
    }

    // ---------------- A-S09 ----------------
    function amountDeltaHelper(int32 tick, int128 liq) external pure returns (int128 d0, int128 d1) {
        return liquidityDeltaToAmountDelta(tickToSqrtRatio(tick), liq, tickToSqrtRatio(MIN_TICK), tickToSqrtRatio(MAX_TICK));
    }

    function test_AS09_amountDeltaToInt128Reverts() public {
        // at tick -2000000 (sqrt price ~0.37) a full-range position of 2^126 liquidity needs ~2.7 * 2^126 token0 > int128.max
        vm.expectRevert(bytes4(0x35278d12)); // SafeCastLib.Overflow()
        this.amountDeltaHelper(-2000000, int128(int256(1 << 126)));
        // half the liquidity works
        (int128 d0,) = this.amountDeltaHelper(-2000000, int128(int256(1 << 125)));
        assertGt(d0, 0);
    }

    // ---------------- A-S12 ----------------
    function testFuzz_AS12_amountSoldPerUpdateFitsUint112(uint32 duration) public pure {
        // largest single increment the TWAMM can add: max sale rate for any duration < 2^32 fits in uint112
        uint256 a = computeAmountFromSaleRate(type(uint112).max, duration, false);
        assertLe(a, type(uint112).max);
    }

    // ---------------- A-S13 ----------------
    function test_AS13_nativeTokenEarliestSnapshotIsZero() public {
        vm.warp(1_700_000_000);
        IOracle any = IOracle(makeAddr("no-oracle-needed"));
        assertEq(OracleLib.getEarliestSnapshotTimestamp(any, address(0)), 0);
        assertEq(OracleLib.getMaximumObservationPeriod(any, address(0)), uint32(block.timestamp));
    }

    // ---------------- A-S14 ----------------
    function testFuzz_AS14_mainnetTimestampsNeverMultipleOf256(uint64 slot) public pure {
        uint256 GENESIS = 1606824023; // beacon chain genesis time, 12 s slots
        uint256 ts = GENESIS + 12 * uint256(slot);
        assertEq(ts % 4, 3);
        assertTrue(ts % 256 != 0);
    }

    // ---------------- B-S03 ----------------
    function test_BS03_positionFeesTruncateAboveUint128() public pure {
        Position memory p;
        p.liquidity = uint128(1 << 127);
        FeesPerLiquidity memory inside = FeesPerLiquidity({value0: 1 << 130, value1: (1 << 128) + (1 << 2)});
        (uint128 f0, uint128 f1) = p.fees(inside);
        // true fees: 2^129 and 2^127 + 2
        assertEq(f0, 0, "2^129 fees truncated to 0");
        assertEq(f1, (1 << 127) + 2);
    }

    // ---------------- A-S07 (rebase floor, same formula Core.updatePosition uses) ----------------
    function test_AS07_rebaseFloorLosesOneWei() public pure {
        Position memory p;
        p.liquidity = 3;
        // fees per liquidity grew so that the position owns exactly 1 wei of token0
        FeesPerLiquidity memory inside = FeesPerLiquidity({value0: uint256(1 << 128) / 3 + 1, value1: 0});
        (uint128 f0,) = p.fees(inside);
        assertEq(f0, 1);
        // Core: liquidityNext = 7, last = inside - feesPerLiquidityFromAmounts(fees, liquidityNext)
        uint128 liquidityNext = 7;
        FeesPerLiquidity memory owed = feesPerLiquidityFromAmounts(f0, 0, liquidityNext);
        p.feesPerLiquidityInsideLast = FeesPerLiquidity({value0: inside.value0 - owed.value0, value1: 0});
        p.liquidity = liquidityNext;
        (uint128 after0,) = p.fees(inside);
        assertEq(after0, 0, "1 wei of fees lost by the rebase");
    }
}
