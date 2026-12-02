// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R19 (PREREGISTRATION.md Appendix A.5)
contract R19Test is FixtureBase {
    function test_R19() public { vm.deal(ATTACKER, 10_000_000 ether); }
}
