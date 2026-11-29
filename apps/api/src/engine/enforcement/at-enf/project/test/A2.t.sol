// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture A2 (PREREGISTRATION.md Appendix A.5)
contract A2Test is FixtureBase {
    function test_A2() public {
        vm.prank(ATTACKER); AttackerC c = new AttackerC(vault);
        vm.deal(address(c), 10 ether);
        vm.prank(ATTACKER); c.run();
        assertEq(vault.bal(address(c)), 0);
    }
}
