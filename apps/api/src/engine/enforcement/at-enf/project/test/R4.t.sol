// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R4 (PREREGISTRATION.md Appendix A.5)
contract R4Test is FixtureBase {
    function test_R4() public { vm.store(address(vault), bytes32(uint256(0)), bytes32(uint256(1))); }
}
