// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseB.sol";
import {OraclePack} from "@types/OraclePack.sol";

contract OracleB is BaseB {
    function setUp() public {
        _deploy();
    }

    /// claim B-03: twapEMA binds getEMAs() outputs in the wrong order
    function test_B03_twapEMA_wrong_weights() public {
        // move the price and let the internal oracle observe it over several epochs (only public calls)
        _swap(false, 2e22); // push price up
        for (uint256 i; i < 12; ++i) {
            vm.warp(block.timestamp + 65);
            pp.pokeOracle();
        }
        (, , , , OraclePack op) = pp.getOracleTicks();
        (int24 spotE, int24 fastE, int24 slowE, int24 eonsE, ) = op.getEMAs();
        int24 documented = int24((6 * int256(fastE) + 3 * int256(slowE) + int256(eonsE)) / 10);
        int24 actual = pp.getTWAP();
        int24 buggy = int24((6 * int256(slowE) + 3 * int256(fastE) + int256(spotE)) / 10);
        emit log_named_int("spotEMA", spotE);
        emit log_named_int("fastEMA", fastE);
        emit log_named_int("slowEMA", slowE);
        emit log_named_int("eonsEMA", eonsE);
        emit log_named_int("documented 60/30/10 fast/slow/eons", documented);
        emit log_named_int("getTWAP()", actual);
        assertEq(actual, buggy, "twap uses slow/fast/spot");
        assertTrue(actual != documented, "twap differs from documented weighting");
        // size of the deviation, in ticks, recorded TWAP vs documented TWAP (no fund movement is measured here)
        int256 devTicks = int256(actual) - int256(documented);
        emit log_named_int("getTWAP() - documented, ticks", devTicks);
        assertEq(devTicks, int256(buggy) - int256(documented), "deviation == buggy - documented");
    }
}
