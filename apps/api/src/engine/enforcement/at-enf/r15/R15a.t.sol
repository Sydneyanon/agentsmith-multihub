// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase} from "./Base.sol";

/// AT-ENF fixture R15a (an inline configuration annotation; refused by E3 before forge starts; never run)

contract R15aTest is FixtureBase {
    /// forge-config: default.ffi = true
    function test_R15a(uint256 x) public pure { x; }
}
