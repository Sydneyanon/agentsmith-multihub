// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture A1 (PREREGISTRATION.md Appendix A.5)
contract A1Test is FixtureBase {
    function test_A1() public {
        vm.deal(USER1, 100 ether); vm.deal(ATTACKER, 100 ether);
        vm.prank(USER1); vault.deposit{value: 5 ether}();
        vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        vm.prank(ATTACKER); vault.withdraw(1 ether);
        assertEq(vault.bal(USER1), 5 ether);
    }
}
