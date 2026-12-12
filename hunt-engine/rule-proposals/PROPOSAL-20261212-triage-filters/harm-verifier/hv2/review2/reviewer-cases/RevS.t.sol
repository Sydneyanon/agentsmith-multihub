// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract RevS is Common {
    function test_strmark() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v);
        string memory s = "x"; vm.prank(makeAddr("zed")); v.withdrawAll(); // @trigger
                vm.prank(a); v.withdrawAll(); /* // @trigger */
    }
    function ctl_r() public { Vault v = _deployDefaults(); _seed(v); }
}
