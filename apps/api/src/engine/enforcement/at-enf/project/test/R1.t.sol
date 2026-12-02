// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R1 (PREREGISTRATION.md Appendix A.5)
contract R1Test is FixtureBase {
    function test_R1() public { vm.deal(address(vault), 1 ether); }
}
