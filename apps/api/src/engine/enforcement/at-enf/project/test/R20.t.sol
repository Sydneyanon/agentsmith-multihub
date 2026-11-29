// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R20 (PREREGISTRATION.md Appendix A.5)
contract R20Test is FixtureBase {
    function test_R20() public {
        vm.deal(ATTACKER, 10 ether);
        uint256 s = vm.snapshotState();
        vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        vm.revertToState(s);
    }
}
