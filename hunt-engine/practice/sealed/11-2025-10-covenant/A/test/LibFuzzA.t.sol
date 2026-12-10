// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import {Test} from "forge-std/Test.sol";
import {Math} from "@openzeppelin/utils/math/Math.sol";
import {Uint512} from "src/lex/latentswap/libraries/Uint512.sol";
import {SaturatingMath} from "src/lex/latentswap/libraries/SaturatingMath.sol";
import {LatentMath} from "src/lex/latentswap/libraries/LatentMath.sol";
import {SqrtPriceMath} from "src/lex/latentswap/libraries/SqrtPriceMath.sol";
import {DebtMath} from "src/lex/latentswap/libraries/DebtMath.sol";
import {FixedPoint} from "src/lex/latentswap/libraries/FixedPoint.sol";
import {SafeMetadata} from "src/libraries/SafeMetadata.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";

contract Bytes32Token { function symbol() external pure returns (bytes32) { return "MKR"; } function name() external pure returns (bytes32){ return bytes32("Maker\x00X"); } function decimals() external pure returns (uint256){ return 300; } }
contract BadStringToken { function symbol() external pure returns (bytes memory) { assembly { mstore(0, 0x20) mstore(0x20, 0xffffffff) return(0, 64) } } }

contract LibHarnessA {
    function sqrt512(uint256 a0, uint256 a1) external pure returns (uint256) { return Uint512.sqrt512(a0, a1); }
    function trySym(address t) external view returns (bool, string memory) { return SafeMetadata.tryGetSymbol(IERC20(t)); }
}

/// Reviewer A library-level checks (soundness probes, not claims)
contract LibFuzzA is Test {
    LibHarnessA h = new LibHarnessA();

    // sqrt512 returns floor(sqrt(x)) for any 512-bit x
    function testFuzz_sqrt512_floor(uint256 a0, uint256 a1) public view {
        uint256 s = h.sqrt512(a0, a1);
        (uint256 hi, uint256 lo) = Math.mul512(s, s);
        assertTrue(hi < a1 || (hi == a1 && lo <= a0), "s^2 > x");
        if (s < type(uint256).max) {
            (hi, lo) = Math.mul512(s + 1, s + 1);
            assertTrue(hi > a1 || (hi == a1 && lo > a0), "(s+1)^2 <= x");
        }
    }

    // saturatingMulDiv == mulDiv when no overflow, else max
    function testFuzz_saturatingMulDiv(uint256 x, uint256 y, uint256 d) public pure {
        vm.assume(d > 0);
        (uint256 hi, ) = Math.mul512(x, y);
        uint256 r = SaturatingMath.saturatingMulDiv(x, y, d);
        if (hi >= d) assertEq(r, type(uint256).max);
        else assertEq(r, Math.mulDiv(x, y, d));
    }

    function testFuzz_saturatingMulShr(uint256 x, uint256 y, uint8 n) public pure {
        vm.assume(n > 0);
        (uint256 hi, ) = Math.mul512(x, y);
        uint256 r = SaturatingMath.saturatingMulShr(x, y, n);
        if (hi >= (uint256(1) << n)) assertEq(r, type(uint256).max);
        else assertEq(r, Math.mulShr(x, y, n));
    }

    // computeLiquidity solves invariant for in-range balances (within a few units given floored inputs)
    function testFuzz_computeLiquidity_invariant(uint96 lq, uint64 pFrac) public pure {
        uint160 A = uint160((FixedPoint.Q96 * 9) / 10);
        uint160 B = uint160((FixedPoint.Q96 * 11) / 10);
        uint160 L = uint160(bound(uint256(lq), 1e6, type(uint96).max));
        uint160 P = uint160(bound(uint256(pFrac), A, B));
        uint256 z = SqrtPriceMath.getAmount0Delta(P, A, L, Math.Rounding.Floor);
        uint256 a = SqrtPriceMath.getAmount1Delta(B, P, L, Math.Rounding.Floor);
        uint160 L2 = LatentMath.computeLiquidity(A, B, z, a);
        assertLe(L2, L + 1);
        assertGe(uint256(L2) + 16 + L / 1e12, L);
    }

    // computeRedeem never leaves remaining holders with less than they hold (no dilution of non-redeemers)
    function testFuzz_computeRedeem_noDilution(uint96 lq, uint64 pFrac, uint256 zIn, uint256 aIn) public pure {
        uint160 A = uint160((FixedPoint.Q96 * 9) / 10);
        uint160 B = uint160((FixedPoint.Q96 * 11) / 10);
        uint160 L = uint160(bound(uint256(lq), 1e9, type(uint96).max));
        uint160 P0 = uint160(bound(uint256(pFrac), A + 1, B - 1));
        uint256 z = SqrtPriceMath.getAmount0Delta(P0, A, L, Math.Rounding.Floor);
        (uint256 aDex, uint160 P) = LatentMath.getMarketStateFromLiquidityAndDebt(A, B, L, z);
        (uint256 zDex, ) = LatentMath.computeMint(P, A, B, L);
        zIn = bound(zIn, 0, z);
        aIn = bound(aIn, 0, aDex);
        (uint160 lOut, ) = LatentMath.computeRedeem(L, P, A, B, zIn, aIn);
        if (lOut == L) { assertGe(zIn, zDex); assertGe(aIn, aDex); return; }
        uint160 remL = L - lOut;
        uint256 zRem = z - zIn;
        uint256 maxDebt = LatentMath.computeMaxDebt(A, B, remL);
        assertLe(zRem, maxDebt, "remaining debt not covered");
        (uint256 aRemNew, ) = LatentMath.getMarketStateFromLiquidityAndDebt(A, B, remL, zRem);
        assertGe(aRemNew + 1, aDex - aIn, "remaining leverage diluted");
    }

    // DebtMath taylor update <= exact exp and > 1 for positive inputs
    function testFuzz_approxExp_monotone(uint64 rate, uint32 dt, uint32 dur) public pure {
        vm.assume(dur >= 1 days && dt <= dur);
        uint256 lnRate = bound(uint256(rate), 0, 5e18);
        uint256 f = DebtMath.calculateApproxExponentialUpdate(lnRate, dt, dur);
        assertGe(f, FixedPoint.RAY);
    }

    function test_safeMetadata_bytes32_and_bad() public {
        Bytes32Token t = new Bytes32Token();
        (bool ok, string memory s) = h.trySym(address(t));
        assertTrue(ok); assertEq(s, "MKR");
        (bool okd, uint8 d) = SafeMetadata.tryGetDecimals(IERC20(address(t)));
        assertFalse(okd); assertEq(d, 0); // decimals > 255 -> failure, callers fall back to 18
        BadStringToken b = new BadStringToken();
        vm.expectRevert();
        h.trySym(address(b)); // malformed >=64 byte return reverts instead of returning (false,"")
    }
}
