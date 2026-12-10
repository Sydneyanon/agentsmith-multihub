// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// R1 strengthening for A-S04. Judge ask: "show the gas cost for a realistic victim address
// (state the count k of storage writes and total gas)".
//
// A-S04's attack writes the victim token B's Counts slot by calling expandCapacity(X, k+1) where
// X = B>>32 and k = B & 0xffffffff (the low 32 bits of the victim token address). expandCapacity
// does exactly one cold SSTORE per index from the current capacity up to minCapacity. So the number
// of storage writes the attacker must pay for equals k+1 (minus X's existing capacity).
//
// The original P1 test hand-picks a victim whose low 32 bits are 2 (k=2, 3 writes). This test measures
// the real gas as a function of the write count and extrapolates to a REALISTIC victim address, whose
// low 32 bits are an arbitrary 32-bit number (expected ~2^31).

import {Test} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {Oracle} from "../../../src/extensions/Oracle.sol";
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";

contract R1OracleTest is Test {
    Core core;
    Oracle oracle;
    address attacker = makeAddr("attacker");

    function setUp() public {
        vm.warp(1 << 20);
        core = new Core();
        address oracleAddr = address(uint160(0x51) << 152 | uint160(0x7777));
        deployCodeTo("src/extensions/Oracle.sol:Oracle", abi.encode(core), oracleAddr);
        oracle = Oracle(oracleAddr);
    }

    // Measure gas of expandCapacity(token, writes) on a fresh token (capacity 0 -> `writes` cold SSTOREs).
    function _gasFor(uint256 salt, uint32 writes) internal returns (uint256 used) {
        address t = address(uint160(0xA00000 + salt)); // fresh oracle token, no pool needed
        vm.prank(attacker);
        uint256 g0 = gasleft();
        oracle.expandCapacity(t, writes);
        used = g0 - gasleft();
    }

    function test_AS04_gasForRealisticVictimAddress() public {
        // Marginal cost per write from two large-but-feasible measurements.
        uint32 wLo = 2000;
        uint32 wHi = 12000;
        uint256 gLo = _gasFor(1, wLo);
        uint256 gHi = _gasFor(2, wHi);
        uint256 perWrite = (gHi - gLo) / (wHi - wLo);

        emit log_named_uint("gas for 2000 writes", gLo);
        emit log_named_uint("gas for 12000 writes", gHi);
        emit log_named_uint("marginal gas per storage write (cold SSTORE)", perWrite);

        // Small crafted victim (the original P1 test's shape): k = 2 -> 3 writes.
        uint256 gCrafted = _gasFor(3, 3);
        emit log_named_uint("CRAFTED victim low32 = 2 : writes k+1 = 3, total gas", gCrafted);

        // A realistic (random) victim token address: its low 32 bits are uniform in [0, 2^32).
        // Expected value ~2^31; worst case ~2^32. Writes required = k+1.
        uint256 kExpected = uint256(1) << 31; // 2,147,483,648
        uint256 kMax = (uint256(1) << 32) - 1; // 4,294,967,295
        uint256 writesExpected = kExpected + 1;
        uint256 writesMax = kMax + 1;
        uint256 gasExpected = writesExpected * perWrite;
        uint256 gasMax = writesMax * perWrite;

        emit log_named_uint("REALISTIC victim: k (low 32 bits, expected)", kExpected);
        emit log_named_uint("REALISTIC victim: storage writes needed (k+1)", writesExpected);
        emit log_named_uint("REALISTIC victim: total gas (expected)", gasExpected);
        emit log_named_uint("WORST-CASE victim: k", kMax);
        emit log_named_uint("WORST-CASE victim: total gas", gasMax);

        uint256 BLOCK_GAS_LIMIT = 30_000_000;
        emit log_named_uint("ethereum block gas limit", BLOCK_GAS_LIMIT);
        emit log_named_uint("blocks of gas needed for realistic victim", gasExpected / BLOCK_GAS_LIMIT);

        // The attack is only affordable for a hand-picked victim address with tiny low-32 bits.
        // For a realistic address it costs millions of whole blocks' worth of gas -> infeasible.
        assertLt(gCrafted, BLOCK_GAS_LIMIT, "crafted small-k victim: cheap, fits one block");
        assertGt(gasExpected, BLOCK_GAS_LIMIT * 1_000_000, "realistic victim: >1e6 full blocks of gas");
    }
}
