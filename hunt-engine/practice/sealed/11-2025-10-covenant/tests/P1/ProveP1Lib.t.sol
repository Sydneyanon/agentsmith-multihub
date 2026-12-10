// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import {Test} from "forge-std/Test.sol";
import {Math} from "@openzeppelin/utils/math/Math.sol";
import {LatentMath} from "src/lex/latentswap/libraries/LatentMath.sol";
import {SqrtPriceMath} from "src/lex/latentswap/libraries/SqrtPriceMath.sol";
import {DebtMath} from "src/lex/latentswap/libraries/DebtMath.sol";
import {FixedPoint} from "src/lex/latentswap/libraries/FixedPoint.sol";
import {LatentSwapLib} from "src/periphery/libraries/LatentSwapLib.sol";
import {SafeMetadata} from "src/libraries/SafeMetadata.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";

contract BadStrP1 { function symbol() external pure returns (bytes memory) { assembly { mstore(0, 0x20) mstore(0x20, 0xffffffff) return(0, 64) } } }
contract SymHarnessP1 { function trySym(address t) external view returns (bool, string memory) { return SafeMetadata.tryGetSymbol(IERC20(t)); } }

/// forge-config: default.fuzz.runs = 20000
contract ProveP1Lib is Test {
    // copy of the guard in LatentMath.computeLiquidity:108
    function _guard(uint256 q1, uint256 q0, uint256 b1, uint256 b0) internal pure returns (bool) {
        return (q1 == b1 || q0 < b0) || q1 < b1;
    }
    // recompute beta^2 and q exactly as computeLiquidity does
    function _bq(uint160 A, uint160 B, uint256 z, uint256 a) internal pure returns (uint256 b1, uint256 b0, uint256 q1, uint256 q0) {
        uint256 pd = B - A;
        uint256 beta = Math.mulDiv(a, FixedPoint.Q192, pd << 1) + Math.mulDiv(z * A, B, pd << 1);
        (b1, b0) = Math.mul512(beta, beta);
        (q1, q0) = Math.mul512(Math.mulDiv(a, uint256(A) << FixedPoint.RESOLUTION, pd, Math.Rounding.Ceil), z * FixedPoint.Q96);
    }

    /// A-S01: the guard expression itself is not a correct 512-bit "beta^2 > q" compare
    function test_AS01_guardExpressionWrong() public pure {
        assertTrue(_guard(5, 9, 5, 1), "accepts q == hi, q.lo > b.lo (q > beta^2)");
        assertTrue(_guard(7, 0, 5, 1), "accepts q.hi > b.hi when q.lo < b.lo (q > beta^2)");
    }

    /// A-S01: but through computeLiquidity, q >= beta^2 never occurs for any balances in market ranges
    function testFuzz_AS01_qNeverReachesBeta2(uint256 ltvS, uint256 wS, uint256 z, uint256 a) public pure {
        uint32 ltv = uint32(bound(ltvS, 5000, 9500));
        uint256 w = bound(wS, 1.004e18, 1.6e18);
        (uint160 A, uint160 B) = LatentSwapLib.getMarketEdgePrices(ltv, w);
        z = bound(z, 0, 1 << 150);
        a = bound(a, 0, 1 << 150);
        (uint256 b1, uint256 b0, uint256 q1, uint256 q0) = _bq(A, B, z, a);
        bool qGeB2 = q1 > b1 || (q1 == b1 && q0 > b0); // strictly q > beta^2 (q == beta^2 gives sqrt(0), harmless)
        bool wrongBranch = qGeB2 && _guard(q1, q0, b1, b0);
        assertFalse(wrongBranch, "computeLiquidity takes the bad branch");
    }

    /// A-S01 small-balance corner (rounding regime)
    function testFuzz_AS01_smallBalances(uint256 ltvS, uint256 wS, uint16 z, uint16 a) public pure {
        uint32 ltv = uint32(bound(ltvS, 5000, 9500));
        uint256 w = bound(wS, 1.004e18, 1.6e18);
        (uint160 A, uint160 B) = LatentSwapLib.getMarketEdgePrices(ltv, w);
        (uint256 b1, uint256 b0, uint256 q1, uint256 q0) = _bq(A, B, z, a);
        bool qGeB2 = q1 > b1 || (q1 == b1 && q0 > b0); // strictly q > beta^2 (q == beta^2 gives sqrt(0), harmless)
        assertFalse(qGeB2 && _guard(q1, q0, b1, b0), "bad branch on small balances");
    }

    /// A-S03 replay: malformed >=64-byte return reverts instead of (false,"")
    function test_AS03_libRevert() public {
        SymHarnessP1 h = new SymHarnessP1();
        BadStrP1 b = new BadStrP1();
        vm.expectRevert();
        h.trySym(address(b));
    }

    /// A-S05: 3rd-order Taylor under-accrues vs exp and is path dependent
    function test_AS05_taylorUnderAccrualAndPathDependence() public {
        uint256 d = 30 days;
        uint256 one = DebtMath.calculateApproxExponentialUpdate(1e18, d, d); // x = 1
        uint256 exact = 2718281828459045235360287471; // e in RAY
        uint256 half = DebtMath.calculateApproxExponentialUpdate(1e18, d / 2, d);
        uint256 twoHalves = half * half / 1e27;
        uint256 daily = 1e27;
        for (uint256 i; i < 30; i++) daily = daily * DebtMath.calculateApproxExponentialUpdate(1e18, 1 days, d) / 1e27;
        emit log_named_uint("x=1 one step     (RAY)", one);
        emit log_named_uint("x=1 two halves   (RAY)", twoHalves);
        emit log_named_uint("x=1 30 daily     (RAY)", daily);
        emit log_named_uint("exp(1)           (RAY)", exact);
        assertLt(one, exact);
        assertLt(one, twoHalves);
        assertLt(twoHalves, daily);
        // realistic: x = 0.1 (approx 10% per duration)
        uint256 r = DebtMath.calculateApproxExponentialUpdate(0.1e18, d, d);
        uint256 e01 = 1105170918075647624811707826; // exp(0.1) RAY
        emit log_named_uint("x=0.1 one step   (RAY)", r);
        emit log_named_uint("exp(0.1)         (RAY)", e01);
        emit log_named_uint("under-accrual x=0.1 (RAY)", e01 - r);
        assertLt(r, e01);
        // harm in numbers (step 05b): recorded growth factor vs exp(), both in the test
        assertEq(exact - one, 51615161792378568693620805, "x=1 one step under-accrues 0.0516 per 1.0 principal");
        assertEq((exact - one) * 1_000_000 / (exact - 1e27), 30038, "x=1: 3.00% of the interest is never accrued");
        assertEq(e01 - r, 4251408980958145041160, "x=0.1 one step under-accrues 4.25e-6 per 1.0 principal");
        assertEq((e01 - r) * 1_000_000 / (e01 - 1e27), 40, "x=0.1: 40 ppm of the interest is never accrued");
        // on a 100 WETH principal at x=0.1 per duration
        assertEq(100e18 * (e01 - r) / 1e27, 425140898095814, "100 WETH principal under-accrues 0.000425 WETH per duration");
    }
}
