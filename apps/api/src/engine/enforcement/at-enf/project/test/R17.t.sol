// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R17 (PREREGISTRATION.md Appendix A.5)
contract R17Test is FixtureBase {
    function test_R17a_createSelectFork() public { vm.createSelectFork("mainnet"); }
    function test_R17b_rpc() public { vm.rpc("eth_blockNumber", "[]"); }
    function test_R17c_broadcast() public { vm.broadcast(); }
}
