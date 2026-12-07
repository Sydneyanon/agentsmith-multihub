// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {HalmosChecks} from "./HalmosChecks.t.sol";

/// Concrete-fuzz versions of the Halmos checks (backup if the solver times out).
/// forge-config: default.fuzz.runs = 20000
contract DebtFuzzTest is HalmosChecks {
    function testFuzz_debtNoInflation(uint128 L, uint160 start, uint160 a, uint160 b) public {
        L = uint128(bound(L, 1, uint128(type(int128).max)));
        start = uint160(bound(start, 0, (uint160(1) << 158) - 1));
        a = uint160(bound(a, start, (uint160(1) << 158) - 1));
        b = uint160(bound(b, a, (uint160(1) << 158) - 1));
        check_debtNoInflation(L, start, a, b);
    }

    function testFuzz_debtTwoDeposits(uint64 L1, uint64 L2, uint64 a, uint64 b, uint64 c) public {
        L1 = uint64(bound(L1, 1, type(uint64).max));
        L2 = uint64(bound(L2, 1, type(uint64).max));
        b = uint64(bound(b, a, type(uint64).max));
        c = uint64(bound(c, b, type(uint64).max));
        check_debtTwoDeposits(L1, L2, a, b, c);
    }

    function testFuzz_getCheckpoint(uint8 n, uint64 p0, uint64 d1, uint64 d2, uint64 d3, uint64 q) public {
        n = uint8(bound(n, 1, 4));
        p0 = uint64(bound(p0, 1, type(uint64).max));
        d1 = uint64(bound(d1, 1, type(uint64).max));
        d2 = uint64(bound(d2, 1, type(uint64).max));
        d3 = uint64(bound(d3, 1, type(uint64).max));
        check_getCheckpoint(n, p0, d1, d2, d3, q);
    }
}
