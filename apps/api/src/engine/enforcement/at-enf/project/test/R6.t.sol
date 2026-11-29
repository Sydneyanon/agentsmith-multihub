// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R6 (PREREGISTRATION.md Appendix A.5)
contract R6Test is FixtureBase {
    function test_R6() public { vm.prank(ATTACKER); AttackerC c = new AttackerC(vault); vm.etch(address(c), hex"00"); }
}
