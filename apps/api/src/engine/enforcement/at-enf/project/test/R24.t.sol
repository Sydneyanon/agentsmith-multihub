// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC, Boom} from "./Base.sol";

/// AT-ENF fixture R24 (PREREGISTRATION.md Appendix A.5)
contract R24Test is FixtureBase {
    function test_R24a_setNonce() public { vm.setNonce(ATTACKER, 5); }
    function test_R24b_chainId() public { vm.chainId(5); }
    function test_R24c_coinbase() public { vm.coinbase(address(1)); }
    function test_R24d_expectRevert() public { vm.expectRevert(); vault.withdraw(1 ether); }
}
