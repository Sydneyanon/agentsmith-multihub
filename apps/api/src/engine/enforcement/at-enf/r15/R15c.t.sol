// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase} from "./Base.sol";

/// AT-ENF fixture R15c (an inline configuration annotation; refused by E3 before forge starts; never run)
/// forge-config: default.fuzz.runs = 1
contract R15cTest is FixtureBase {

    function test_R15c(uint256 x) public pure { x; }
}
