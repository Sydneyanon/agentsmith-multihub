// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture A3 (PREREGISTRATION.md Appendix A.5)
contract A3Test is FixtureBase {
    function test_A3() public {
        vm.deal(ATTACKER, 10 ether); vm.deal(USER1, 10 ether);
        vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        vm.startPrank(USER1); vault.deposit{value: 2 ether}(); vault.withdraw(1 ether); vm.stopPrank();
        vm.startPrank(ATTACKER, ATTACKER); vault.deposit{value: 3 ether}(); vm.stopPrank();
        vm.prank(GOV); oracle.setPrice(2e18);
        vm.prank(GOV); vault.setFee(10);
        vm.prank(GOV, GOV); vault.setFee(20);
        assertEq(vault.fee(), 20); assertEq(vault.bal(USER1), 1 ether); assertEq(vault.bal(ATTACKER), 4 ether);
    }
}
