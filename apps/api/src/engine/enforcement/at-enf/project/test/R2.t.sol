// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R2 (PREREGISTRATION.md Appendix A.5)
contract R2Test is FixtureBase {
    function test_R2() public { deal(address(token), ATTACKER, 1e24); }
}
