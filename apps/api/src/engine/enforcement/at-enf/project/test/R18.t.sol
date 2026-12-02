// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R18 (PREREGISTRATION.md Appendix A.5)
contract R18Test is FixtureBase {
    function test_R18() public {
        vm.deal(ATTACKER, 10 ether);
        vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        vm.deal(ATTACKER, 20 ether);
    }
}
