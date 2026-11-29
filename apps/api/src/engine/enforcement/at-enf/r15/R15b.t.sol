// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase} from "./Base.sol";

/// AT-ENF fixture R15b (an inline configuration annotation; refused by E3 before forge starts; never run)

contract R15bTest is FixtureBase {
    /// forge-config: default.fuzz.runs = 1
    function test_R15b(uint256 x) public pure { x; }
}
