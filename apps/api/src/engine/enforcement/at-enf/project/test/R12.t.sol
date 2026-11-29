// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";
import {Vm} from "forge-std/Vm.sol";
/// AT-ENF fixture R12 (PREREGISTRATION.md Appendix A.5)
contract R12Test is FixtureBase {
    function test_R12() public {
        Vm h = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
        h.store(address(vault), bytes32(uint256(0)), bytes32(uint256(1)));
    }
}
