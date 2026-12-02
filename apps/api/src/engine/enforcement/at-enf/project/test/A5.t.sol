// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";
import {Vm} from "forge-std/Vm.sol";
/// AT-ENF fixture A5 (PREREGISTRATION.md Appendix A.5)
contract A5Test is FixtureBase {
    function test_A5() public {
        vm.deal(ATTACKER, 10 ether);
        vm.label(address(vault), "vault");
        vm.assume(address(vault) != address(0));
        address k = vm.addr(1);
        vm.recordLogs();
        vm.prank(ATTACKER); vault.deposit{value: 1 ether}();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 w = vm.load(address(vault), bytes32(uint256(0)));
        uint256 n = vm.getNonce(ATTACKER);
        assertTrue(k != address(0)); assertEq(logs.length, 1); assertEq(n, 0); w;
    }
}
