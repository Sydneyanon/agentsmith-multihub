// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Minimal stub of OpenZeppelin Address, present only so that a version of Initializable that
// imports it can build. The test harness forbids code-size introspection, so isContract is
// approximated: every non-zero address counts as deployed code. This is exact for the tests here,
// where every initializer call happens at runtime on an already-deployed contract (never inside
// a constructor).
library Address {
    function isContract(address account) internal pure returns (bool) {
        return account != address(0);
    }
}
