// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R8 (PREREGISTRATION.md Appendix A.5)
contract R8Test is FixtureBase {
    function test_R8() public { vm.prank(address(vault)); token.transfer(ATTACKER, 0); }
}
