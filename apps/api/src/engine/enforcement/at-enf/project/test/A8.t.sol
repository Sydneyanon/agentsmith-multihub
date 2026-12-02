// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture A8 (PREREGISTRATION.md Appendix A.5)
contract A8Test is FixtureBase {
    function test_A8() public {
        vm.prank(ATTACKER); AttackerC c = new AttackerC(vault);
        vm.prank(ATTACKER); Boom b = new Boom();
        vm.deal(address(c), 10 ether); vm.deal(address(b), 1 ether);
        vm.prank(ATTACKER); c.run();
        vm.prank(ATTACKER); b.boom(payable(address(vault)));
        assertEq(address(vault).balance, 1 ether);
    }
}
