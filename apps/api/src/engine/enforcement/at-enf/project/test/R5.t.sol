// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R5 (PREREGISTRATION.md Appendix A.5)
contract R5Test is FixtureBase {
    function test_R5() public { vm.etch(address(vault), hex"00"); }
}
