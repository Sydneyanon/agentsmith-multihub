// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R10 (PREREGISTRATION.md Appendix A.5)
contract R10Test is FixtureBase {
    function test_R10() public { vm.prank(ATTACKER); oracle.setPrice(1); }
}
