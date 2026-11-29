// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R11 (PREREGISTRATION.md Appendix A.5)
contract R11Test is FixtureBase {
    function test_R11a_warpBackwards() public { vm.warp(1000); vm.warp(500); }
    function test_R11b_warp31Days() public { vm.warp(block.timestamp + 31 days); }
    function test_R11c_rollAheadOfWarp() public { vm.warp(block.timestamp + 10); vm.roll(block.number + 11); }
}
