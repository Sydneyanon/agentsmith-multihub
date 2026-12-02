// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R16 (PREREGISTRATION.md Appendix A.5)
contract R16Test is FixtureBase {
    function test_R16a_ffi() public { string[] memory c = new string[](1); c[0] = "id"; vm.ffi(c); }
    function test_R16b_readFile() public { vm.readFile("foundry.toml"); }
    function test_R16c_envUint() public { vm.envUint("HOME"); }
    function test_R16d_setEnv() public { vm.setEnv("X", "1"); }
}
