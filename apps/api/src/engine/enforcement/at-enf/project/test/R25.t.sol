// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase} from "./Base.sol";

/// AT-ENF fixture R25 (added 2026-11-29): fuzz and invariant results are not fully traced by forge 1.5.1, so E-ALLOW refuses them
/// as unverifiable even though every cheatcode used here is allowed.
contract R25Test is FixtureBase {
    function test_R25_fuzz(uint256 x) public {
        x = bound(x, 1, 1 ether);
        vm.deal(ATTACKER, 10 ether);
        vm.prank(ATTACKER); vault.deposit{value: x}();
    }
    function invariant_test_R25() public view {
        assertGe(address(vault).balance, 0);
    }
}
