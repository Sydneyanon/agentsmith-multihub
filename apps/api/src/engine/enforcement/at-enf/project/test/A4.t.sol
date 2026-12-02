// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture A4 (PREREGISTRATION.md Appendix A.5)
contract A4Test is FixtureBase {
    function test_A4() public {
        vm.deal(ATTACKER, 10 ether);
        for (uint256 i = 0; i < 3; i++) {
            vm.warp(block.timestamp + 1 days); vm.roll(block.number + 7200);
            vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        }
        assertEq(block.timestamp, 1 + 3 days);
    }
}
