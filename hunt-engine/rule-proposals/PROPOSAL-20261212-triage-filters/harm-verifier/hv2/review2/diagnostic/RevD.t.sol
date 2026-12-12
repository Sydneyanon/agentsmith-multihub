// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract RevD is Common {
    function _dealT(Vault v) internal { vm.deal(address(v), 0); vm.prank(makeAddr("user9")); v.withdrawAll(); }
    function test_dealhelper2() public {
        Vault v = _deployDefaults(); _seed(v);
        _dealT(v); // @trigger
    }
    function ctl_d() public { Vault v = _deployDefaults(); _seed(v); }
}
